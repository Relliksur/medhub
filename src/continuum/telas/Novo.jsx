import React, { useRef, useState } from 'react';
import { api } from '../api';
import { MODELOS } from '../engine/modelos';
import { avisar, MenuGeral, Topo, ir } from '../partes/base';

export default function Novo() {
  const [criando, setCriando] = useState(false);
  const arq = useRef(null);
  const criar = async (corpo) => {
    if (criando) return;
    setCriando(true);
    try { const p = await api('POST', '/planos', corpo); ir(`plano/${p.id}/conversa`); } catch (e) { avisar(e.message); setCriando(false); }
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
        <button type="button" className="do-zero" disabled={criando} onClick={() => criar({})}><b>Do zero</b><span>Você descreve o seu paciente e eu sugiro o resto a partir disso.</span></button>
        <h2>Ou a partir de um modelo</h2>
        <p className="fraco">O plano já vem rascunhado. Cada campo fica marcado para você confirmar ou trocar. Os valores são ilustrativos.</p>
        <ul className="modelos">{MODELOS.map((m) => <li key={m.id}><button type="button" disabled={criando} onClick={() => criar({ modelo: m.id })}><b>{m.t}</b><span>{m.d}</span></button></li>)}</ul>
        <p className="fraco">Já tem um arquivo de plano? <button type="button" className="lk" onClick={() => arq.current.click()}>Abrir arquivo</button><input ref={arq} type="file" accept=".json,application/json" hidden onChange={abrir} /></p>
      </main>
    </>
  );
}
