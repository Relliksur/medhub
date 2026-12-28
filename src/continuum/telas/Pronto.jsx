// O plano pronto: desenho e explicação, números, Raio-X, roteiro da consulta e acompanhamento.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { usePlano } from '../usePlano';
import { bloco, BLOCOS, blocosProntos, brl, brl2, calcular, FATORES, INDICADORES, num, NUMEROS_PAINEL, planoExemplo, raioX, RETENCAO, semanaISO, taxas, tem, troca } from '../engine/plano';
import { diagnostico, explicar, falaCompleta, frase, objecoes, renovacaoFala, roteiro, roteiroTexto, sugerirRaioX, textoWhatsApp } from '../engine/motor';
import { PERGUNTAS } from '../engine/raiox-perguntas';
import { indiceDoPasso, PASSOS } from '../engine/passos';
import { Arcos, copiar, dia, Medidor, Topo, ir } from '../partes/base';
import { Balanca, Campo, Custos, Dinheiro, Economia, ListaValores, Numero } from '../partes/Campos';
import { Canvas, Jornada } from '../partes/Canvas';
import Explicacao from './Explicacao';
import { Passar } from './Convite';
import { Conflito, Estado, Falhou, passoPendente } from './Conversa';

const ABAS = [['', 'Plano'], ['explicacao', 'Explicação'], ['numeros', 'Números'], ['raio-x', 'Raio-X'], ['roteiro', 'Roteiro'], ['acompanhar', 'Acompanhar']];

export default function Pronto({ id, aba = '', conta }) {
  const h = usePlano(id);
  if (h.erro) return <Falhou erro={h.erro} />;
  if (!h.plano) return <><Topo /><main className="centro" aria-busy="true"><p className="fraco">Abrindo o plano…</p></main></>;
  const irAo = (bk, passo) => { h.definir((x) => ({ ...x, atual: bk, passo: { ...x.passo, [bk]: passo ? indiceDoPasso(bk, passo) : passoPendente(x, bk) } })); ir(`plano/${id}/conversa`); };
  return <><Tela id={id} base={`plano/${id}`} aba={aba} p={h.plano} mudar={h.mudar} definir={h.definir} gravar={h.gravar} estado={h.estado} irAo={irAo} info={h.info} setInfo={h.setInfo} guia={conta?.role === 'facilitador'} /><Conflito conflito={h.conflito} resolver={h.resolver} /></>;
}
// Plano de exemplo: dá para mexer nos controles, mas nada é gravado.
export function Exemplo({ aba = '' }) {
  const [p, setP] = useState(planoExemplo);
  const mudar = (c, v) => setP((x) => troca(x, c, v));
  return <Tela base="exemplo" aba={aba} p={p} mudar={mudar} definir={setP} irAo={() => ir('novo')} exemplo />;
}

function Tela({ id, base, aba, p, mudar, definir, gravar, estado, irAo, exemplo, info, setInfo, guia }) {
  const [passando, setPassando] = useState(false);
  const podePassar = guia && info?.mine;
  const atual = ABAS.some(([k]) => k === aba) ? aba : '';
  const [folha, setFolha] = useState(null); // o que está indo para a impressão
  const abas = useRef(null);
  useEffect(() => { abas.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [atual]);
  useEffect(() => {
    if (!folha) return undefined;
    const fim = () => setFolha(null);
    window.addEventListener('afterprint', fim);
    const t = setTimeout(() => window.print(), 120);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', fim); };
  }, [folha]);
  const x = { info, podePassar, passar: () => setPassando(true), id, p, mudar, definir, gravar, irAo, exemplo, imprimir: setFolha };
  const T = { '': Desenho, explicacao: Explicacao, numeros: Numeros, 'raio-x': RaioX, roteiro: Roteiro, acompanhar: Acompanhar }[atual];
  return (
    <>
      <Topo meio={<><b>{exemplo ? 'Plano de exemplo' : p.promessa.nome.trim() || 'Plano novo'}</b>{!exemplo && <Estado estado={estado} />}</>}>
        <a className="lk" href="#/">Meus planos</a>
        {exemplo ? <a className="bt mini cheio" href="#/novo">Criar o meu</a> : <a className="bt mini" href={`#/plano/${id}/conversa`}>{blocosProntos(p) < 7 ? 'Continuar a conversa' : 'Editar'}</a>}
      </Topo>
      <nav className="abas" aria-label="Partes do plano" ref={abas}>{ABAS.map(([k, t]) => <a key={k} href={`#/${base}${k ? `/${k}` : ''}`} aria-current={k === atual ? 'page' : undefined}>{t}</a>)}</nav>
      <main className="pagina larga"><T {...x} /></main>
      {podePassar && <Passar id={id} p={p} mudar={mudar} gravar={gravar} info={info} aberta={passando} aoFechar={() => setPassando(false)} aoEnviar={(e) => setInfo((y) => ({ ...y, convite: e }))} />}
      {folha && createPortal(<Folha tipo={folha} p={p} />, document.body)}
    </>
  );
}

function Desenho({ p, definir, irAo, imprimir, exemplo, info, podePassar, passar }) {
  const c = calcular(p);
  const d = diagnostico(p);
  const e = explicar(p);
  const falta = BLOCOS.filter((b) => !p.done[b.k]);
  return (
    <>
      <section className="capa">
        <div>
          <h1>{p.promessa.nome.trim() || 'Seu plano ainda não tem nome'}</h1>
          {tem(p.promessa.frase) && <p className="capa-meta">“{falaCompleta(p.promessa.frase)}”</p>}
          <p className="fraco">{[p.meta.medico, p.meta.esp].filter(tem).join(', ')}</p>
        </div>
        <Arcos prontos={BLOCOS.map((b) => !!p.done[b.k])} animar />
      </section>
      {info?.mine && info.mentor && <p className="fraco">{info.mentor} montou este plano com você e continua com acesso, para ajudar.</p>}
      {info && !info.mine && <p className="fraco">Este plano é de {info.dono}. O que você mudar aparece para {info.dono}.</p>}
      {podePassar && info.convite && <p className="nota">Convite enviado para {info.convite}. Quando for aceito, o plano passa para a conta do médico.</p>}
      <div className="acoes">
        {podePassar && <button className="bt cheio" onClick={passar}>{info.convite ? 'Reenviar o convite' : 'Passar para o médico'}</button>}
        <button className={`bt ${podePassar ? '' : 'cheio'}`} onClick={() => imprimir('completo')}>Baixar em PDF</button>
        <button className="bt" onClick={() => imprimir('paciente')}>Folha do paciente</button>
        <a className="bt" href={`https://wa.me/?text=${encodeURIComponent(textoWhatsApp(p))}`} target="_blank" rel="noreferrer">Enviar no WhatsApp</a>
        <button className="bt fino" onClick={() => copiar(textoWhatsApp(p), 'Resumo copiado')}>Copiar resumo</button>
      </div>
      {!exemplo && falta.length > 0 && <p className="nota">Ainda {falta.length > 1 ? 'faltam os blocos' : 'falta o bloco'} {falta.map((b) => b.t).join(', ')}. <button className="lk" onClick={() => irAo(falta[0].k)}>Continuar de onde parei</button></p>}
      <Balanca p={p} />
      <section><h2>A jornada do paciente</h2><Jornada p={p} /></section>
      <section><h2>O desenho do plano</h2><p className="fraco">Leia da direita para a esquerda: do paciente até a entrega.{exemplo ? '' : ' Toque num bloco para editar.'}</p><Canvas p={p} aoClicar={exemplo ? undefined : (k) => irAo(k)} /></section>
      <section className="duas">
        <div><h2>Como este plano funciona</h2>
          <dl className="explica">{e.map((x) => <div key={x.t}><dt>{x.t}</dt><dd>{x.d || <span className="falta">Ainda em branco. {!exemplo && <button className="lk" onClick={() => irAo(x.bloco)}>Preencher</button>}</span>}</dd></div>)}</dl>
        </div>
        <div><h2>O que eu ajustaria antes de oferecer</h2>
          {d.length ? <ol className="ajustes">{d.map((x, i) => <li key={i}><p>{x.texto}</p>{!exemplo && <button className="lk" onClick={() => irAo(x.bloco, x.passo)}>Ir para {bloco(x.bloco).t}</button>}</li>)}</ol>
            : <p>O valor está bem sustentado e os números fecham. O próximo passo é ensaiar o roteiro.</p>}
          {c.cons > 0 && <div className="cartao"><h2>Onde reduzir o custo</h2><Economia p={p} definir={definir} irAo={exemplo ? undefined : irAo} /></div>}
          {c.cons > 0 && <div className="cartao"><Dinheiro p={p} /></div>}
        </div>
      </section>
    </>
  );
}

const CALC = [
  ['O seu tempo', [['jornada.consultas', 'Consultas que você imagina', ''], ['jornada.meses', 'Duração', 'meses'], ['calc.consulta', 'Consulta avulsa', 'R$'], ['calc.hora', 'Sua hora', 'R$'], ['calc.minCheck', 'Check-in semanal', 'min']]],
  ['Exames, materiais e impostos', [['calc.extras', 'Exames e materiais', 'R$'], ['calc.imp', 'Impostos', '%']]],
  ['Pagamento', [['calc.parcelas', 'Parcelas', 'vezes'], ['calc.taxa', 'Taxa da maquininha', '%'], ['calc.desc', 'Desconto à vista', '%']]],
  ['A sua meta', [['calc.meta', 'Faturamento por mês com planos', 'R$'], ['calc.conv', 'Entram a cada 100 ofertas', '']]],
];
function Numeros({ p, mudar, definir, irAo, exemplo }) {
  const c = calcular(p);
  const ctl = PASSOS.receita[0].f.filter((f) => f.tipo === 'range');
  const v = (k) => k.split('.').reduce((a, x) => a[x], p);
  return (
    <>
      <h1>Os números do plano</h1>
      <p className="fraco">Mude qualquer valor e veja o efeito na hora. Impostos e taxas são estimativas: confira com o seu contador.</p>
      <div className="duas calc">
        <div>
          {CALC.map(([t, l], i) => <React.Fragment key={t}>
            <fieldset><legend>{t}</legend><div className="numeros">{l.map(([k, r, un]) => <div className="campo curto" key={k}><label htmlFor={k}>{r}</label><Numero id={k} value={v(k)} un={un} onChange={(x) => mudar(k, x)} /></div>)}</div></fieldset>
            {i === 0 && <>
              <fieldset><legend>A sua equipe</legend><p className="fraco">Uma linha para cada profissional do plano: quantas sessões e quanto você paga por sessão.</p><ListaValores p={p} mudar={mudar} c="parceiros" /></fieldset>
              <fieldset><legend>Os procedimentos</legend><p className="fraco">Uma linha para cada procedimento: quantos e quanto você gasta de insumo em cada um.</p><ListaValores p={p} mudar={mudar} c="procs" /></fieldset>
            </>}
          </React.Fragment>)}
        </div>
        <div className="calc-r">
          <div className="cartao">{ctl.map((f) => <Campo key={f.c} p={p} f={f} mudar={mudar} />)}<Dinheiro p={p} /></div>
          {c.cons > 0 && <div className="cartao"><h2>Para onde vai o valor</h2><Custos p={p} /></div>}
          {c.cons > 0 && <div className="cartao"><h2>Onde reduzir o custo</h2><Economia p={p} definir={definir} irAo={exemplo ? undefined : irAo} /></div>}
          {c.cons > 0 && num(p.calc.meta) > 0 && (
            <div className="cartao"><h2>Para chegar a {brl(num(p.calc.meta))} por mês</h2>
              <ul className="trinca"><li><b>{c.ativos}</b>pacientes em acompanhamento</li><li><b>{c.novosMes}</b>novos por mês</li><li><b>{c.ofertasMes}</b>ofertas por mês</li></ul>
              <p className="fraco">Cada paciente em acompanhamento rende {brl(c.mensal)} por mês.</p></div>
          )}
        </div>
      </div>
    </>
  );
}

function RaioX({ id, p, mudar, gravar, irAo, exemplo }) {
  const r = raioX(p);
  const s = useMemo(() => sugerirRaioX(p), [p]);
  const novas = Object.keys(s).filter((i) => p.rx[i] == null);
  const [vs, setVs] = useState(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (id) api('GET', `/planos/${id}/versoes`).then(setVs, () => setVs([])); }, [id]);
  const salvarVersao = async () => { setSalvando(true); try { await gravar(); setVs(await api('POST', `/planos/${id}/versoes`, {})); } finally { setSalvando(false); } };
  const respondeu = r.faltando < 31;
  return (
    <>
      <h1>Raio-X do plano</h1>
      <p className="fraco">31 perguntas sobre como o plano funciona hoje. A nota mostra onde o valor que o paciente percebe está se perdendo.</p>
      {novas.length > 0 && <div className="nota linha"><p>Pelo que você preencheu, já consigo responder {novas.length} perguntas. Você confere e muda o que quiser.</p><button className="bt" onClick={() => mudar('rx', { ...Object.fromEntries(novas.map((i) => [i, s[i]])), ...p.rx })}>Preencher para mim</button></div>}
      <section className="rx-topo">
        <div className="nota-g"><b>{respondeu ? r.total : '–'}</b><span>de 100</span><small>{r.faltando ? `${r.faltando} ${r.faltando > 1 ? 'perguntas' : 'pergunta'} sem resposta` : 'Tudo respondido'}</small></div>
        <ul className="fatores">{Object.entries(FATORES).map(([k, [t, d]]) => <li key={k}><b>{t}</b><small>{d}</small><Medidor v={r.fatores[k]} rotulo={t} /><em>{r.fatores[k]}</em></li>)}</ul>
      </section>
      {respondeu && <section><h2>O que ajustar primeiro</h2>
        {r.correcoes.length ? <ol className="ajustes colunas">{r.correcoes.map((x) => <li key={x.i}><p>{x.correcao}</p>{!exemplo && <button className="lk" onClick={() => irAo(x.bloco)}>Ir para {bloco(x.bloco).t}</button>}</li>)}</ol> : <p>Nada pendente. Teste um valor-alvo mais alto na faixa.</p>}</section>}
      <section><h2>Perguntas por bloco</h2>
        {BLOCOS.map((b) => { const l = PERGUNTAS.map((q, i) => [q, i]).filter(([q]) => q[0] === b.k); const f = l.filter(([, i]) => p.rx[i] == null).length; return (
          <details key={b.k} className="rx-b" open={b.n === 1}><summary><b>{b.n}. {b.t}</b><span>{f ? `${f} sem resposta` : `${r.blocos[b.k]} de 100`}</span></summary>
            <ul>{l.map(([q, i]) => <li key={i}><span id={`rx${i}`}>{q[1]}</span><div className="tres" role="radiogroup" aria-labelledby={`rx${i}`}>{['Não', 'Em parte', 'Sim'].map((t, v) => <label key={t} className={p.rx[i] === v ? `on v${v}` : ''}><input type="radio" name={`rx${i}`} checked={p.rx[i] === v} onChange={() => mudar(`rx.${i}`, v)} />{t}</label>)}</div></li>)}</ul>
          </details>); })}
      </section>
      {!exemplo && <section><h2>Evolução</h2><p className="fraco">Guarde uma versão quando mudar algo importante e compare as notas.</p>
        <button className="bt" disabled={salvando || !respondeu} onClick={salvarVersao}>{salvando ? 'Guardando…' : 'Guardar esta versão'}</button>
        {vs?.length > 0 && <ol className="versoes">{vs.map((v) => <li key={v.number}><span>Versão {v.number}<small>{dia(v.created_at)}{v.price ? `, ${brl(v.price)}` : ''}</small></span><Medidor v={v.score} rotulo={`Nota da versão ${v.number}`} /><b>{v.score}</b></li>)}</ol>}</section>}
    </>
  );
}

function Fala({ f, irAo, exemplo }) {
  if (f.acao) return <p className="acao">{f.acao}</p>;
  const ult = f.length - 1;
  return <p className="diga">“{f.map((x, i) => {
    if (typeof x !== 'string') return exemplo || x.conta ? <a key={i} className="falta" href={x.conta ? '#/conta' : '#/novo'}>[preencha: {x.falta}]</a> : <button key={i} className="falta" onClick={() => irAo(x.bloco, x.passo)}>[preencha: {x.falta}]</button>;
    // evita ponto dobrado quando o texto da pessoa já termina com pontuação
    const ant = f[i - 1];
    return <React.Fragment key={i}>{i === ult && x === '.' && typeof ant === 'string' && /[.?!”"]$/.test(ant) ? '' : x}</React.Fragment>;
  })}”</p>;
}
function Roteiro({ p, irAo, exemplo }) {
  const ms = roteiro(p);
  const [n, setN] = useState(null); // modo ensaio: um momento por tela
  useEffect(() => {
    if (n === null) return undefined;
    const f = (e) => { if (e.key === 'ArrowRight') setN((x) => Math.min(ms.length - 1, x + 1)); if (e.key === 'ArrowLeft') setN((x) => Math.max(0, x - 1)); if (e.key === 'Escape') setN(null); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [n, ms.length]);
  if (n !== null) {
    const m = ms[n];
    return (
      <div className="ensaio"><p className="onde">Momento {n + 1} de {ms.length}</p><h1>{m.t}</h1><p className="diz">{m.porque}</p>
        {m.falas.map((f, i) => <Fala key={i} f={f} irAo={irAo} exemplo={exemplo} />)}
        <div className="acoes"><button className="bt" disabled={n === 0} onClick={() => setN(n - 1)}>Anterior</button>{n < ms.length - 1 ? <button className="bt cheio" onClick={() => setN(n + 1)}>Próximo</button> : <button className="bt cheio" onClick={() => setN(null)}>Terminar</button>}<button className="bt fino" onClick={() => setN(null)}>Sair do ensaio</button></div>
      </div>
    );
  }
  return (
    <>
      <h1>Roteiro da consulta</h1>
      <p className="fraco">A consulta em 12 passos. O plano e a metodologia que você desenhou são o passo 9; os outros preparam o paciente para ouvir e para decidir. Ensaie em voz alta e troque as palavras que não são suas.</p>
      <div className="acoes"><button className="bt cheio" onClick={() => { setN(0); window.scrollTo(0, 0); }}>Ensaiar</button><button className="bt" onClick={() => copiar(roteiroTexto(p), 'Roteiro copiado')}>Copiar roteiro</button></div>
      <ol className="momentos">{ms.map((m, i) => <li key={i} className={i === 8 ? 'do-plano' : ''}><h2>{m.t}</h2>{i === 8 && <p className="etiqueta">O seu plano entra aqui</p>}<p className="fraco">{m.porque}</p>{m.falas.map((f, j) => <Fala key={j} f={f} irAo={irAo} exemplo={exemplo} />)}</li>)}</ol>
      <section><h2>Se ele hesitar</h2><p className="fraco">Antes de responder, confirme se é a objeção real: “Tirando isso, você quer começar?”</p>
        <dl className="objecoes">{objecoes(p).map(([o, r]) => <div key={o}><dt>{o}</dt><dd>“{r}”</dd></div>)}</dl></section>
    </>
  );
}

const PAINEL = { eleg: 'Pacientes elegíveis atendidos', ofertas: 'Planos oferecidos', fech: 'Entraram no plano', ckEsp: 'Check-ins esperados', ckResp: 'Check-ins respondidos', concl: 'Terminaram o ciclo', aband: 'Saíram antes do fim', renov: 'Renovaram', indic: 'Novos por indicação' };
const nomeSemana = (s) => { // "2026-W53" -> dia em que a semana começa
  const [a, w] = s.split('-W').map(Number); const j4 = new Date(a, 0, 4); const seg = new Date(a, 0, 4 - ((j4.getDay() || 7) - 1) + (w - 1) * 7);
  return `Semana de ${seg.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}`;
};
function Acompanhar({ p, mudar, irAo, exemplo }) {
  const hoje = semanaISO();
  const [s, setS] = useState(hoje);
  const n = p.semanas[s] ?? {};
  const { t, ajuste } = taxas(n);
  const todas = [...new Set([hoje, ...Object.keys(p.semanas)])].sort().reverse();
  const comDados = Object.keys(p.semanas).filter((k) => NUMEROS_PAINEL.some((x) => tem(p.semanas[k][x]))).sort();
  return (
    <>
      <h1>Acompanhar o plano</h1>
      <p className="fraco">Uma vez por semana, preencha nove números. Eles dizem o que ajustar.</p>
      <div className="duas">
        <div>
          <div className="campo"><label htmlFor="sem">Semana</label><select id="sem" value={s} onChange={(e) => setS(e.target.value)}>{todas.map((k) => <option key={k} value={k}>{nomeSemana(k)}{k === hoje ? ' (esta)' : ''}</option>)}</select></div>
          <div className="numeros painel">{NUMEROS_PAINEL.map((k) => <div className="campo curto" key={k}><label htmlFor={`pn-${k}`}>{PAINEL[k]}</label><Numero id={`pn-${k}`} value={n[k] ?? ''} onChange={(v) => mudar('semanas', { ...p.semanas, [s]: { ...Object.fromEntries(NUMEROS_PAINEL.map((x) => [x, ''])), ...n, [k]: v } })} /></div>)}</div>
        </div>
        <div>
          {ajuste && <div className="cartao destaque"><h2>O ajuste desta semana</h2><p><b>{ajuste.t}: {t[ajuste.k]}%</b>, para uma referência de {ajuste.meta}%. {ajuste.dica}</p>{!exemplo && <button className="lk" onClick={() => irAo(ajuste.bloco)}>Ir para {bloco(ajuste.bloco).t}</button>}</div>}
          <ul className="indicadores">{INDICADORES.map((i) => <li key={i.k}><span><b>{i.t}</b><small>{i.conta}</small></span><em className={t[i.k] != null && t[i.k] < i.meta ? 'abaixo' : ''}>{t[i.k] == null ? '—' : `${t[i.k]}%`}</em><small>referência {i.meta}%</small></li>)}</ul>
          <p className="fraco pequeno">As metas são referências iniciais do método, não números de mercado.</p>
        </div>
      </div>
      {comDados.length > 1 && <section><h2>Semana a semana</h2><div className="rola"><table><thead><tr><th>Semana</th>{INDICADORES.map((i) => <th key={i.k}>{i.t}</th>)}</tr></thead><tbody>{comDados.map((k) => { const x = taxas(p.semanas[k]).t; return <tr key={k}><th>{nomeSemana(k).replace('Semana de ', '')}</th>{INDICADORES.map((i) => <td key={i.k}>{x[i.k] == null ? '—' : `${x[i.k]}%`}</td>)}</tr>; })}</tbody></table></div></section>}
      <section><h2>Para o paciente ficar e renovar</h2><p className="fraco">O que estiver em branco é o seu plano de ação. Depoimento e antes e depois, só com consentimento por escrito.</p>
        <div className="tres-col">{RETENCAO.map(([g, l], gi) => <div key={g}><h3>{g}</h3><div className="caixas">{l.map((x, ti) => { const k = `${gi}-${ti}`; return <label key={k} className={p.ret[k] ? 'on' : ''}><input type="checkbox" checked={!!p.ret[k]} onChange={(e) => { const r = { ...p.ret }; if (e.target.checked) r[k] = true; else delete r[k]; mudar('ret', r); }} />{x}</label>; })}</div></div>)}</div></section>
      <section><h2>A conversa de renovação</h2>{renovacaoFala(p).map((f) => <p key={f} className="diga">“{f}”</p>)}</section>
    </>
  );
}

// ---------- impressão ----------
function Folha({ tipo, p }) {
  const c = calcular(p);
  if (tipo === 'paciente') {
    const itens = p.pilha.itens.filter((i) => tem(i.ent));
    return (
      <div className="folha retrato"><style>{'@page{size:A4 portrait;margin:14mm}'}</style>
        <header><b>{p.promessa.nome || 'Plano de acompanhamento'}</b><span>{[p.meta.medico, p.meta.esp].filter(tem).join(', ')}</span></header>
        {tem(p.promessa.frase) && <><h2>O nosso trato</h2><p className="grande">{falaCompleta(p.promessa.frase)}</p></>}
        <h2>O nosso caminho</h2><Jornada p={p} paciente />
        {tem(p.entre.conte) && <><h2>Conte comigo</h2><p>{falaCompleta(p.entre.conte)}</p></>}
        {tem(p.entre.quando) && <><h2>Toda semana a gente se fala</h2><p>A nossa equipe quer saber como você está: {frase(p.entre.quando).toLowerCase()}{tem(p.entre.canal) ? `, pelo ${frase(p.entre.canal)}` : ''}.</p></>}
        <h2>Se der uma crise</h2><p>{tem(p.entre.intercorrencia) ? `${falaCompleta(p.entre.intercorrencia)} ` : ''}Mensagem não é atendimento de emergência: em caso de urgência, vá a um pronto-socorro ou ligue 192.</p>
        {itens.length > 0 && <><h2>O que você tem com o programa</h2><ul>{itens.map((i, n) => <li key={n}>{frase(i.ent)}</li>)}</ul></>}
        <footer>Cada pessoa responde de um jeito, no seu tempo. A gente vai ajustando o caminho juntos.</footer>
      </div>
    );
  }
  return (
    <div className="folha"><style>{'@page{size:A4 landscape;margin:10mm}'}</style>
      <section><header><b>{p.promessa.nome || 'Plano de acompanhamento'}</b><span>{[p.meta.medico, p.meta.esp].filter(tem).join(', ')}</span></header><Canvas p={p} /></section>
      <section><h1>A jornada</h1><Jornada p={p} />
        {c.cons > 0 && <><h1>Os números</h1><table><tbody>
          <tr><th>Faixa que você fala</th><td>{brl(c.alvo)} a {brl(c.X2)}</td><th>Valor-alvo</th><td>{brl(c.alvo)}</td></tr>
          <tr><th>No cartão</th><td>{c.n}x de {brl2(c.parcela)}</td><th>À vista</th><td>{brl(c.aVista)}</td></tr>
          <tr><th>Seu tempo</th><td>{brl(c.tempo)}</td><th>Equipe</th><td>{brl(c.vParceiros)}</td></tr>
          <tr><th>Procedimentos e materiais</th><td>{brl(c.vInsumos)}</td><th>Custo do caso</th><td>{brl(c.piso)}</td></tr>
          <tr><th>Impostos</th><td>{brl(c.impostos)}</td><th>Sobra para você</th><td>{brl(c.sobra)}</td></tr></tbody></table></>}</section>
      <section><h1>Como este plano funciona</h1><dl className="explica">{explicar(p).filter((x) => x.d).map((x) => <div key={x.t}><dt>{x.t}</dt><dd>{x.d}</dd></div>)}</dl></section>
      <section className="fluxo"><h1>Roteiro da consulta</h1><ol className="momentos">{roteiro(p).map((m, i) => <li key={i}><h2>{m.t}</h2><p className="fraco">{m.porque}</p>{m.falas.map((f, j) => <Fala key={j} f={f} exemplo />)}</li>)}</ol>
        <h1>Se ele hesitar</h1><dl className="objecoes">{objecoes(p).map(([o, r]) => <div key={o}><dt>{o}</dt><dd>“{r}”</dd></div>)}</dl>
        <h1>Para o paciente ficar e renovar</h1><div className="tres-col">{RETENCAO.map(([g, l], gi) => <div key={g}><h3>{g}</h3><ul className="quadros">{l.map((x, ti) => <li key={x} className={p.ret[`${gi}-${ti}`] ? 'on' : ''}>{x}</li>)}</ul></div>)}</div></section>
    </div>
  );
}
