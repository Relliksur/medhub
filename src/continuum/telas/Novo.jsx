import React, { useRef, useState } from 'react';
import { api } from '../api';
import { MODELOS } from '../engine/modelos';
import { avisar, copiar, MenuGeral, Topo, ir } from '../partes/base';

// O que a pessoa precisa levantar antes: na reunião, esses números viram chute e tomam tempo.
const ANTES = 'Para a nossa reunião render, me mande antes, por favor:\n\n1. Quanto você cobra pela consulta hoje, e quanto gostaria de cobrar\n2. Quanto cobra por sessão cada profissional que trabalharia com você (fisioterapeuta, nutricionista, enfermeiro...)\n3. O imposto que você paga sobre o que recebe. O seu contador sabe\n4. A taxa do cartão no parcelamento em 12 vezes\n\nE separe na memória a história de um paciente que ficou muito bem com você. É por ela que a gente começa.';

export default function Novo({ conta }) {
  const guia = conta.role === 'facilitador';
  const [med, setMed] = useState({ medico: '', esp: '' });
  const [criando, setCriando] = useState(false);
  const arq = useRef(null);
  const criar = async (corpo) => {
    if (criando) return;
    setCriando(true);
    try { const p = await api('POST', '/planos', { ...corpo, ...(guia ? med : {}) }); ir(`plano/${p.id}/conversa`); } catch (e) { avisar(e.message); setCriando(false); }
  };
  const abrir = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const o = JSON.parse(await f.text());
      const plano = o?.plano ?? o;
      if (!plano || typeof plano !== 'object' || !(plano.paciente || plano.promessa || plano.calc)) throw new Error();
      criar({ data: plano });
    } catch { avisar('Este arquivo não é um plano do Continuum'); }
  };
  return (
    <>
      <Topo><MenuGeral /></Topo>
      <main className="pagina estreita">
        <h1>Por onde você quer começar?</h1>
        {guia && <div className="para-quem"><div className="campo"><label htmlFor="nm">Plano de qual médico?</label><input id="nm" autoFocus maxLength={120} autoComplete="off" placeholder="Dr. João Lima" value={med.medico} onChange={(e) => setMed({ ...med, medico: e.target.value })} /></div><div className="campo"><label htmlFor="es">Especialidade e cidade</label><input id="es" maxLength={120} autoComplete="off" placeholder="Ortopedia, Campinas" value={med.esp} onChange={(e) => setMed({ ...med, esp: e.target.value })} /></div></div>}
        {guia && <details className="exemplo antes"><summary>Antes da reunião, mande estas 4 perguntas</summary><p>{ANTES}</p><button type="button" className="bt mini" onClick={() => copiar(ANTES, 'Mensagem copiada')}>Copiar mensagem</button></details>}
        <button type="button" className="do-zero" disabled={criando} onClick={() => criar({})}><b>Do zero</b><span>Você responde perguntas abertas, com as suas palavras, e eu organizo tudo no plano, no roteiro e no documento.</span></button>
        <h2>Ou a partir de um modelo</h2>
        <p className="fraco">O plano já vem rascunhado. Cada campo fica marcado para você confirmar ou trocar. Os valores são ilustrativos.</p>
        <ul className="modelos">{MODELOS.map((m) => <li key={m.id}><button type="button" disabled={criando} onClick={() => criar({ modelo: m.id })}><b>{m.t}</b><span>{m.d}</span></button></li>)}</ul>
        <p className="fraco">Já tem um arquivo de plano? <button type="button" className="lk" onClick={() => arq.current.click()}>Abrir arquivo</button><input ref={arq} type="file" accept=".json,application/json" hidden onChange={abrir} /></p>
      </main>
    </>
  );
}
