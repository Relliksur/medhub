import React, { useState } from 'react';
import { api } from '../api';
import { limparRascunhos } from '../usePlano';
import { avisar, Janela, MenuGeral, Topo, ir } from '../partes/base';
import { Numero } from '../partes/Campos';

const REF = [['consulta', 'Consulta avulsa', 'R$'], ['hora', 'Sua hora', 'R$'], ['imp', 'Impostos', '%'], ['taxa', 'Taxa da maquininha', '%'], ['parcelas', 'Parcelas no cartão', 'vezes'], ['desc', 'Desconto à vista', '%']];
const temaAtual = () => document.documentElement.dataset.tema || 'auto';

export default function Conta({ conta, aoMudar }) {
  const [f, setF] = useState({ name: conta.name, specialty: conta.specialty, config: conta.config });
  const [s, setS] = useState({ atual: '', nova: '' });
  const [tema, setTema] = useState(temaAtual);
  const [excluir, setExcluir] = useState(false);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState({});
  const faz = (onde, f_) => async (e) => { e?.preventDefault(); setErro({}); try { await f_(); } catch (x) { setErro({ [onde]: x.message }); } };
  const salvar = faz('dados', async () => { const c = await api('PATCH', '/eu', f); aoMudar(c); setF({ name: c.name, specialty: c.specialty, config: c.config }); avisar('Dados salvos'); });
  const trocar = faz('senha', async () => { await api('POST', '/eu/senha', s); setS({ atual: '', nova: '' }); avisar('Senha trocada. Os outros aparelhos foram desconectados.'); });
  const sair = async () => { try { await api('POST', '/sair', {}); } catch { avisar('Não consegui sair. Confira a internet.'); return; } limparRascunhos(); aoMudar(null); ir('entrar'); };
  const apagar = faz('excluir', async () => { await api('POST', '/eu/excluir', { senha }); limparRascunhos(); aoMudar(null); ir('entrar'); avisar('Conta excluída'); });
  const mudaTema = (t) => { setTema(t); if (t === 'auto') delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = t; try { localStorage.setItem('ct.tema', t); } catch { /* vale só agora */ } };
  return (
    <>
      <Topo><MenuGeral atual="conta" /></Topo>
      <main className="pagina estreita">
        <div className="cabeca"><h1>Minha conta</h1><button className="bt" onClick={sair}>Sair</button></div>
        <p className="fraco">{conta.email}</p>
        <form onSubmit={salvar}>
          <h2>Você</h2>
          <div className="campo"><label htmlFor="n">Como você assina</label><input id="n" required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="campo"><label htmlFor="e">Especialidade e cidade</label><input id="e" maxLength={120} value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} /></div>
          <h2>Seus valores de referência</h2>
          <p className="fraco">Entram em cada plano novo. Os planos que você já criou mantêm os próprios valores.</p>
          <div className="numeros">{REF.map(([k, t, un]) => <div className="campo curto" key={k}><label htmlFor={k}>{t}</label><Numero id={k} un={un} value={f.config[k]} onChange={(v) => setF((x) => ({ ...x, config: { ...x.config, [k]: v } }))} /></div>)}</div>
          {erro.dados && <p className="alerta" role="alert">{erro.dados}</p>}
          <button className="bt cheio">Salvar</button>
        </form>
        <fieldset className="campo escolha"><legend>Aparência</legend>{[['auto', 'Igual ao aparelho'], ['claro', 'Clara'], ['escuro', 'Escura']].map(([k, t]) => <label key={k} className={tema === k ? 'on' : ''}><input type="radio" name="tema" checked={tema === k} onChange={() => mudaTema(k)} />{t}</label>)}</fieldset>
        <form onSubmit={trocar}>
          <h2>Trocar a senha</h2>
          <input type="text" autoComplete="username" value={conta.email} readOnly hidden />
          <div className="campo"><label htmlFor="sa">Senha atual</label><input id="sa" type="password" required autoComplete="current-password" value={s.atual} onChange={(e) => setS({ ...s, atual: e.target.value })} /></div>
          <div className="campo"><label htmlFor="sn">Nova senha</label><input id="sn" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={s.nova} onChange={(e) => setS({ ...s, nova: e.target.value })} /></div>
          {erro.senha && <p className="alerta" role="alert">{erro.senha}</p>}
          <button className="bt">Trocar senha</button>
        </form>
        <section><h2>Excluir a conta</h2><p className="fraco">Apaga a conta e todos os planos, sem volta. Se quiser guardar algum, baixe antes em Meus planos.</p><button className="bt perigo-b" onClick={() => setExcluir(true)}>Excluir minha conta</button></section>
        <Janela titulo="Excluir a conta e todos os planos?" aberta={excluir} aoFechar={() => setExcluir(false)}>
          <form onSubmit={apagar}><p>Não dá para desfazer. Escreva a sua senha para confirmar.</p>
            <div className="campo"><label htmlFor="sx">Senha</label><input id="sx" type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></div>
            {erro.excluir && <p className="alerta" role="alert">{erro.excluir}</p>}
            <div className="acoes"><button className="bt perigo">Excluir tudo</button><button type="button" className="bt" onClick={() => setExcluir(false)}>Cancelar</button></div></form>
        </Janela>
      </main>
    </>
  );
}
