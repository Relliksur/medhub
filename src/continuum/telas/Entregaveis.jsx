// O que o médico leva no fim: o documento do plano, etapa por etapa, e o checklist para começar.
import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { bloco, tem } from '../engine/plano';
import { checklist, checklistTexto, documento } from '../engine/documento';
import { falaCompleta } from '../engine/motor';
import { copiar } from '../partes/base';
import { Jornada } from '../partes/Canvas';

export function Secoes({ p, irAo }) {
  return documento(p).map((s, n) => (
    <section key={s.id} id={`doc-${s.id}`} className="doc-s">
      <h2><i>{n + 1}</i>{s.t}</h2>
      {s.intro && <p className="doc-intro">{s.intro}</p>}
      {s.pares.length > 0 && <dl>{s.pares.map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v}</dd></div>)}</dl>}
      {s.etapas.length > 0 && <><h3>O caminho do paciente</h3><Jornada p={p} soFases /></>}
      {s.tabelas.map((t) => <div key={t.t} className="doc-t"><h3>{t.t}</h3><div className="rola"><table><thead><tr>{t.cab.map((x, i) => <th key={i}>{x}</th>)}</tr></thead><tbody>{t.l.map((l, i) => <tr key={i}>{l.map((x, j) => (j ? <td key={j} data-r={t.cab[j]}>{x || '—'}</td> : <th key={j} scope="row">{x}</th>))}</tr>)}</tbody></table></div></div>)}
      {irAo && s.falta.length > 0 && <p className="doc-falta">Em branco: {s.falta.join(', ').toLowerCase()}. <button className="lk" onClick={() => irAo(s.bloco)}>Preencher em {bloco(s.bloco).t}</button></p>}
    </section>
  ));
}

export function Documento({ p, irAo, exemplo, imprimir }) {
  return (
    <div className="doc">
      <h1>{p.promessa.nome.trim() || 'O documento do plano'}</h1>
      {tem(p.promessa.frase) && <p className="capa-meta">“{falaCompleta(p.promessa.frase)}”</p>}
      <p className="fraco">É o seu guia para conduzir o plano. O PDF junta este documento, o roteiro da consulta e o checklist. Para entregar ao paciente, use a folha do paciente.</p>
      <div className="acoes"><button className="bt cheio" onClick={() => imprimir('completo')}>Baixar tudo em PDF</button><button className="bt" onClick={() => imprimir('paciente')}>Folha do paciente</button></div>
      <Secoes p={p} irAo={exemplo ? undefined : irAo} />
    </div>
  );
}

export function Tarefas({ p, mudar }) {
  const k = checklist(p);
  const marca = (id, v) => { const x = { ...p.tarefas }; if (v) x[id] = true; else delete x[id]; mudar('tarefas', x); };
  const minhas = (l) => mudar('minhasTarefas', l);
  const Linha = ({ x, aoMudar, tirar }) => (
    <li className={x.ok ? 'ok' : ''}><label><input type="checkbox" checked={x.ok} disabled={!mudar} onChange={(e) => aoMudar(e.target.checked)} /><span><b>{x.t}</b>{x.d && <small>{x.d}</small>}</span></label>
      {tirar && <button type="button" className="tira" aria-label={`Remover ${x.t}`} onClick={tirar}><X size={16} /></button>}</li>
  );
  return (
    <div className="tarefas">
      {k.grupos.map((g) => <section key={g.t}><h2>{g.t}<small>{g.itens.filter((x) => x.ok).length} de {g.itens.length}</small></h2><ul>{g.itens.map((x) => Linha({ x, aoMudar: (v) => marca(x.id, v) })).map((e, i) => React.cloneElement(e, { key: g.itens[i].id }))}</ul></section>)}
      {(mudar || p.minhasTarefas.length > 0) && <section><h2>Minhas tarefas</h2>
        <ul>{p.minhasTarefas.map((x, i) => React.cloneElement(Linha({ x, aoMudar: (v) => minhas(p.minhasTarefas.map((y, j) => (j === i ? { ...y, ok: v } : y))), tirar: mudar && (() => minhas(p.minhasTarefas.filter((_, j) => j !== i))) }), { key: i }))}</ul>
        {mudar && <NovaTarefa somar={(t) => minhas([...p.minhasTarefas, { t, ok: false }])} cheio={p.minhasTarefas.length >= 60} />}</section>}
    </div>
  );
}
function NovaTarefa({ somar, cheio }) {
  const [t, setT] = useState('');
  return <form className="nova-tarefa" onSubmit={(e) => { e.preventDefault(); if (t.trim()) { somar(t.trim()); setT(''); } }}><input aria-label="Nova tarefa" value={t} maxLength={300} placeholder="Ex.: visitar o hospital" onChange={(e) => setT(e.target.value)} /><button className="bt" disabled={cheio || !t.trim()}><Plus size={16} />Somar</button></form>;
}

export function Checklist({ p, mudar }) {
  const k = checklist(p);
  return (
    <>
      <h1>Checklist para começar</h1>
      <p className="fraco">O que precisa estar resolvido para o plano sair do papel. A lista nasce do que você colocou no plano: some um profissional ou um procedimento e as tarefas dele aparecem aqui.</p>
      <div className="progresso"><b>{k.feitos} de {k.total}</b><div className="medidor" role="img" aria-label={`${k.feitos} de ${k.total} tarefas feitas`}><i style={{ width: `${k.total ? (k.feitos / k.total) * 100 : 0}%` }} /></div><button className="bt mini" onClick={() => copiar(checklistTexto(p), 'Checklist copiado')}>Copiar</button></div>
      <Tarefas p={p} mudar={mudar} />
    </>
  );
}
