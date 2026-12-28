// Campos da conversa: texto com sugestões do motor, números com unidade, controles e listas.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, Plus, Sparkles, X } from 'lucide-react';
import { avisoCFM, avisoNome, avisoTecnico, avisoTrato, brl, brl2, calcular, dec1, NICHO, num, pega, perfilDe, tem, EVIDENCIA, VAZIO } from '../engine/plano';
import { documento } from '../engine/documento';
import { indiceDoPasso } from '../engine/passos';
import { economias, enxugar, valorPercebido } from '../engine/balanca';
import { avisar } from './base';
import { ANALOGIAS, frase, habitosSug, obstaculosSug, parceirosSug, procsSug, sugerir } from '../engine/motor';

const CFM = ['promessa.frase', 'promessa.nome', 'promessa.secretaria', 'entre.conte', 'entre.intercorrencia'];

export function AreaTexto({ value, onChange, min = 2, ...x }) {
  const ref = useRef(null);
  useLayoutEffect(() => { const e = ref.current; e.style.height = 'auto'; e.style.height = `${e.scrollHeight + 2}px`; }, [value]);
  return <textarea ref={ref} rows={min} maxLength={4000} value={value} onChange={(e) => onChange(e.target.value)} {...x} />;
}

export function Numero({ value, onChange, un, id, ph, ...x }) {
  const formata = () => { if (un === 'R$' && tem(value)) { const v = num(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); if (v !== value) onChange(v); } };
  return (
    <span className={`numero ${un === 'R$' ? 'antes' : ''}`}>
      <input id={id} inputMode="decimal" autoComplete="off" value={value} placeholder={ph} maxLength={14} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} onBlur={formata} {...x} />
      {un && <span className="un">{un}</span>}
    </span>
  );
}

// Junta ou tira um pedaço da lista separada por vírgulas ("Dorme mal, falta ao trabalho").
const pedacos = (v) => v.split(',').map((s) => frase(s)).filter(Boolean);
const iguais = (a, b) => a.toLowerCase() === b.toLowerCase();
function alterna(v, parte) {
  const l = pedacos(v);
  const n = l.some((x) => iguais(x, parte)) ? l.filter((x) => !iguais(x, parte)) : [...l, parte];
  return n.map((s, i) => (i ? s[0].toLowerCase() + s.slice(1) : s[0].toUpperCase() + s.slice(1))).join(', ');
}

function Sugestoes({ p, f, valor, usar }) {
  const { textos, partes } = sugerir(p, f.c);
  const [aberto, setAberto] = useState(false);
  const opcoes = textos.filter((t) => frase(t) !== frase(valor));
  if (partes.length && f.uma) return <div className="partes" role="group" aria-label="Escolha uma">{partes.map((x) => { const on = iguais(frase(valor), x); return <button key={x} type="button" className={`parte ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => usar(on ? '' : x)}>{on && <Check size={14} />}{x}</button>; })}</div>;
  if (partes.length) {
    const tem_ = pedacos(valor);
    return <div className="partes" role="group" aria-label="Toque para somar">{partes.map((x) => { const on = tem_.some((y) => iguais(y, x)); return <button key={x} type="button" className={`parte ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => usar(alterna(valor, x))}>{on ? <Check size={14} /> : <Plus size={14} />}{x}</button>; })}</div>;
  }
  if (f.banco) {
    return (
      <details className="banco"><summary>Ver {ANALOGIAS.length} analogias prontas</summary>
        <ul>{ANALOGIAS.map(([q, a]) => <li key={q}><button type="button" onClick={() => usar(tem(valor) && !valor.includes(a) ? `${valor.trim()}\n${a}` : a)}><small>{q}</small>{a}</button></li>)}</ul>
      </details>
    );
  }
  if (!opcoes.length) return null;
  if (tem(valor) && !aberto) return <button type="button" className="mais-sug" onClick={() => setAberto(true)}><Sparkles size={14} />Ver outra sugestão</button>;
  return (
    <div className="sugs">
      <p><Sparkles size={14} />{opcoes.length > 1 ? 'Escolha uma e ajuste do seu jeito' : 'Escrevi com base no que você já contou'}</p>
      {opcoes.slice(0, 3).map((t) => <button key={t} type="button" className="sug" onClick={() => { usar(t); setAberto(false); }}><span>{t}</span><b>Usar</b></button>)}
    </div>
  );
}

export function Campo({ p, f, mudar, definir }) {
  const id = useId();
  if (f.se && !f.se(p)) return null;
  const esp = { nicho: Nicho, pilha: Pilha, parceiros: ListaValores, procs: ListaValores, cuidado: ListaCuidado, retrato: Retrato, dinheiro: Dinheiro, economia: Economia, custos: Custos }[f.tipo];
  if (esp) { const E = esp; return <E p={p} mudar={mudar} definir={definir} c={f.c} />; }
  const v = pega(p, f.c) ?? '';
  const m = (x) => mudar(f.c, x);
  const aConfirmar = p.confirmar.includes(f.c);
  const aviso = (CFM.includes(f.c) ? avisoCFM(v) : null) ?? (f.c === 'promessa.frase' ? avisoTrato(v) : null) ?? (f.c === 'promessa.nome' ? avisoNome(v) : null) ?? (f.simples ? avisoTecnico(v) : null);
  const desc = aviso ? `${id}-a` : f.ajuda ? `${id}-j` : undefined;
  if (f.tipo === 'range') {
    const n = num(v);
    return <div className="campo"><label htmlFor={id}>{f.r}<output>{f.fmt === 'x' ? `${dec1(n)}x` : `${n}%`}</output></label><input id={id} type="range" min={f.min} max={f.max} step={f.passo} value={n} onChange={(e) => m(e.target.value)} aria-valuetext={f.fmt === 'x' ? `${dec1(n)} vezes` : `${n} por cento`} /></div>;
  }
  if (f.tipo === 'sel') {
    return <fieldset className="campo escolha"><legend>{f.r}</legend>{f.op.map(([k, t]) => <label key={k} className={v === k ? 'on' : ''}><input type="radio" name={id} checked={v === k} onChange={() => m(k)} />{t}</label>)}</fieldset>;
  }
  return (
    <div className={`campo ${f.tipo === 'n' ? 'curto' : ''}`}>
      <label htmlFor={id}>{f.r}{f.opc && <small>opcional</small>}
        {aConfirmar && <span className="selo">Confirmar</span>}
      </label>
      {f.tipo === 'n' ? <Numero id={id} value={v} onChange={m} un={f.un} ph={f.ph} aria-describedby={desc} />
        : f.tipo === 't' ? <input id={id} value={v} maxLength={300} placeholder={f.ph} onChange={(e) => m(e.target.value)} aria-describedby={desc} autoComplete="off" />
          : <AreaTexto id={id} value={v} onChange={m} placeholder={f.ph} aria-describedby={desc} />}
      {aConfirmar && <button type="button" className="confirma" onClick={() => m(v)}><Check size={14} />Está certo assim</button>}
      {f.ajuda && <p id={`${id}-j`} className="ajuda">{f.ajuda}</p>}
      {aviso && <p id={`${id}-a`} className="alerta" role="status">{aviso.texto}</p>}
      {f.tipo !== 'n' && <Sugestoes p={p} f={f} valor={v} usar={m} />}
    </div>
  );
}

function Nicho({ p, mudar }) {
  const n = p.paciente.nicho;
  return <div className="caixas">{NICHO.map((t, i) => <label key={i} className={n[i] ? 'on' : ''}><input type="checkbox" checked={n[i]} onChange={(e) => mudar('paciente.nicho', n.map((x, j) => (j === i ? e.target.checked : x)))} />{t}</label>)}</div>;
}

// Listas: mexer em qualquer linha confirma a lista inteira.
function useFocoNovo(n) {
  const ref = useRef(null); const antes = useRef(n);
  useEffect(() => { if (n > antes.current) ref.current?.querySelector('li:last-child textarea, li:last-child input')?.focus(); antes.current = n; }, [n]);
  return ref;
}
const SeloLista = ({ p, c, mudar }) => (p.confirmar.includes(c) ? <p className="confirma-lista"><span className="selo">Confirmar</span><button type="button" className="confirma" onClick={() => mudar(c, pega(p, c))}><Check size={14} />Está certo assim</button></p> : null);

function Pilha({ p, mudar }) {
  const itens = p.pilha.itens;
  const m = (x) => mudar('pilha.itens', x.length ? x : [{ obs: '', ent: '' }]);
  const ref = useFocoNovo(itens.length);
  const vazio = (i) => !tem(i.obs) && !tem(i.ent);
  return (
    <div className="lista-ed">
      <SeloLista p={p} c="pilha.itens" mudar={mudar} />
      <ol ref={ref}>{itens.map((it, i) => (
        <li key={i} className="par">
          <AreaTexto min={1} aria-label={`Obstáculo ${i + 1}`} placeholder="O que atrapalha o paciente" value={it.obs} onChange={(v) => m(itens.map((x, j) => (j === i ? { ...x, obs: v } : x)))} />
          <AreaTexto min={1} aria-label={`Item do plano que resolve o obstáculo ${i + 1}`} placeholder="O item do plano que resolve" value={it.ent} onChange={(v) => m(itens.map((x, j) => (j === i ? { ...x, ent: v } : x)))} />
          <button type="button" className="tira" aria-label={`Remover o obstáculo ${i + 1}`} onClick={() => m(itens.filter((_, j) => j !== i))}><X size={16} /></button>
        </li>))}
      </ol>
      <button type="button" className="bt" disabled={itens.length >= 30} onClick={() => m([...itens, { obs: '', ent: '' }])}><Plus size={16} />Obstáculo</button>
      <div className="sugs">{obstaculosSug(p).length > 0 && <p><Sparkles size={14} />Obstáculos comuns nesse público</p>}
        {obstaculosSug(p).map((s) => <button key={s.obs} type="button" className="sug" onClick={() => m([...itens.filter((x) => !vazio(x)), s])}><span><em>{s.obs}</em> {s.ent}</span><b>Somar</b></button>)}</div>
    </div>
  );
}

// Profissionais e procedimentos entram no bloco Plano, com evidência e resultado esperado (ListaCuidado),
// e ganham valor nos blocos Parceiros e Custos e na tela Números (ListaValores). É a mesma lista.
const LISTAS = {
  habitos: { quem: 'nome', um: 'Hábito', nome: 'O que ajuda', ph: 'Exercício físico, sono', como: 'O que você orienta', phComo: 'Treino de força 2 vezes por semana', phEspera: 'Menos dor, mais disposição', sug: habitosSug },
  parceiros: { quem: 'quem', qtd: 'sessoes', um: 'Profissional', nome: 'Profissional', rQtd: 'Sessões', rVal: 'Por sessão', ph: 'Fisioterapeuta, nutricionista', phCada: 'A cada 15 dias', phEspera: 'Força e confiança para se mexer', total: 'Equipe, por paciente', soma: 'vParceiros', somaC: 'vParceirosC', sug: parceirosSug },
  procs: { quem: 'nome', qtd: 'qtd', um: 'Procedimento', nome: 'Procedimento', rQtd: 'Quantos', rVal: 'Insumo de cada um', ph: 'Infiltração, bloqueio', phCada: 'A cada 6 meses', phEspera: 'Alívio para conseguir treinar', total: 'Procedimentos, por paciente', soma: 'vProcs', somaC: 'vProcsC', sug: procsSug },
};
function useLista({ p, mudar, c }) {
  const d = LISTAS[c];
  const l = p[c];
  const m = (x) => mudar(c, x.length ? x : [{ ...VAZIO[c] }]);
  const ref = useFocoNovo(l.length);
  const ed = (i, k) => (v) => m(l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const tira = (x, i) => <button type="button" className="tira" aria-label={`Remover ${x[d.quem].trim() || `${d.um.toLowerCase()} ${i + 1}`}`} onClick={() => m(l.filter((_, j) => j !== i))}><X size={16} /></button>;
  const mais = <button type="button" className="bt" disabled={l.length >= 30} onClick={() => m([...l, { ...VAZIO[c] }])}><Plus size={16} />{d.um}</button>;
  const sug = d.sug(p);
  const chips = sug.length > 0 && <div className="partes" role="group" aria-label="Toque para somar">{sug.map((s) => <button key={s[d.quem]} type="button" className="parte" onClick={() => m([...l.filter((x) => tem(x[d.quem]) || tem(x.valor)), s])}><Plus size={14} />{s[d.quem]}</button>)}</div>;
  return { d, l, ref, ed, tira, mais, chips };
}
// O tratamento: um cartão por item, com o que o médico sabe sobre ele.
export function ListaCuidado({ p, mudar, c }) {
  const { d, l, ref, ed, tira, mais, chips } = useLista({ p, mudar, c });
  const id = useId();
  return (
    <div className="lista-ed">
      {chips}
      <SeloLista p={p} c={c} mudar={mudar} />
      <ol ref={ref}>{l.map((x, i) => (
        <li key={i} className="cuidado">
          <label>{d.nome}<input value={x[d.quem]} maxLength={120} placeholder={d.ph} onChange={(e) => ed(i, d.quem)(e.target.value)} /></label>
          {tira(x, i)}
          {tem(x[d.quem]) && <div className="cuidado-d">
            <fieldset><legend>Nível de evidência</legend><div className="tres">{Object.entries(EVIDENCIA).map(([k, t]) => <label key={k} className={x.evid === k ? 'on v2' : ''}><input type="radio" name={`${id}-ev${i}`} checked={x.evid === k} onChange={() => ed(i, 'evid')(k)} />{t}</label>)}</div></fieldset>
            {d.qtd ? <>
              <fieldset><legend>Para quem</legend><div className="tres">{[['', 'Todo paciente'], ['complexo', 'Só no caso complexo']].map(([k, t]) => <label key={k} className={x.caso === k ? 'on v2' : ''}><input type="radio" name={`${id}-cs${i}`} checked={x.caso === k} onChange={() => ed(i, 'caso')(k)} />{t}</label>)}</div></fieldset>
              <label className="qtd">{d.rQtd}<Numero value={x[d.qtd]} onChange={ed(i, d.qtd)} ph="1" /></label>
              <label className="cada">De quanto em quanto tempo<input value={x.cada} maxLength={120} placeholder={d.phCada} onChange={(e) => ed(i, 'cada')(e.target.value)} /></label>
            </> : <label className="larga">{d.como}<input value={x.como} maxLength={300} placeholder={d.phComo} onChange={(e) => ed(i, 'como')(e.target.value)} /></label>}
            <label className="larga">O que você espera disso<input value={x.espera} maxLength={300} placeholder={d.phEspera} onChange={(e) => ed(i, 'espera')(e.target.value)} /></label>
          </div>}
        </li>))}
      </ol>
      {mais}
    </div>
  );
}
export function ListaValores({ p, mudar, c }) {
  const { d, l, ref, ed, tira, mais, chips } = useLista({ p, mudar, c });
  const conta = calcular(p);
  return (
    <div className="lista-ed">
      <SeloLista p={p} c={c} mudar={mudar} />
      <ol ref={ref}>{l.map((x, i) => (
        <li key={i} className="trio">
          <label>{d.nome}{x.caso === 'complexo' && <em className="so-c">só no complexo</em>}<input value={x[d.quem]} maxLength={120} placeholder={d.ph} onChange={(e) => ed(i, d.quem)(e.target.value)} /></label>
          <label>{d.rQtd}<Numero value={x[d.qtd]} onChange={ed(i, d.qtd)} ph="1" /></label>
          <label>{d.rVal}<Numero value={x.valor} onChange={ed(i, 'valor')} un="R$" ph="150" /></label>
          <output className="linha-total">{num(x[d.qtd]) * num(x.valor) ? brl(num(x[d.qtd]) * num(x.valor)) : '—'}</output>
          {tira(x, i)}
        </li>))}
      </ol>
      {conta[d.soma] > 0 && <p className="subtotal">{d.total} <b>{brl(conta[d.soma])}</b>{conta[d.somaC] > 0 && <small>e mais {brl(conta[d.somaC])} no caso complexo</small>}</p>}
      {mais}
      {chips}
    </div>
  );
}

// O retrato do paciente: tudo o que foi respondido, com o que falta à vista.
function Retrato({ p, definir }) {
  const s = documento(p).find((x) => x.id === 'paciente');
  const vai = (id) => definir?.((x) => ({ ...x, passo: { ...x.passo, paciente: indiceDoPasso('paciente', id) } }));
  const PASSO = { 'Faixa etária': 'idade', 'O problema, na voz dele': 'problema', 'Quanto incomoda': 'problema', 'Há quanto tempo': 'tempo', 'O que já tentou': 'tentou', 'Onde o convênio falha': 'convenio', 'Por que não resolveu': 'porque', 'O que deixou de fazer': 'vida', 'No dia a dia': 'vida', 'A dor por trás': 'dor', 'O sonho': 'desejo' };
  return (
    <div className="retrato-p">
      <p className="retrato-f">{perfilDe(p) ? `${perfilDe(p)}.` : 'Falta dizer quem é esse paciente e a idade dele.'}</p>
      <dl>{s.pares.map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v}</dd></div>)}</dl>
      {s.falta.length > 0 && <p className="fraco">Ainda falta: {s.falta.map((r, i) => <React.Fragment key={r}>{i > 0 && ', '}<button type="button" className="lk" onClick={() => vai(PASSO[r])}>{r.toLowerCase()}</button></React.Fragment>)}.</p>}
    </div>
  );
}

export function Dinheiro({ p }) {
  const c = calcular(p);
  if (!c.cons) return <p className="alerta">Falta o número de consultas, no bloco Plano. Sem ele não dá para calcular o valor.</p>;
  return (
    <div className="dinheiro">
      <div className="faixa"><span><small>Caso simples</small>{brl(c.X)}</span><strong><small>Valor-alvo</small>{brl(c.alvo)}</strong><span><small>Caso complexo</small>{brl(c.X2)}</span></div>
      <p className="faixa-fala">Na consulta você fala: <b>de {brl(c.alvo)} a {brl(c.X2)}</b></p>
      {!c.cobreC && <p className="alerta">Entregar o caso complexo custa cerca de {brl(c.pisoC)}. O topo da faixa não paga isso depois dos impostos: suba o caso complexo.</p>}
      <dl><div><dt>{c.n}x no cartão</dt><dd>{brl2(c.parcela)}</dd></div><div><dt>À vista</dt><dd>{brl(c.aVista)}</dd></div><div><dt>Sobra para você</dt><dd>{brl(c.sobra)}</dd></div></dl>
    </div>
  );
}

// Onde cortar custo. Aplicar corta e mantém o valor do plano: a margem sobe junto.
export function Economia({ p, definir, irAo }) {
  const c = calcular(p);
  const l = economias(p);
  if (!c.cons) return <Dinheiro p={p} />;
  const aplica = (e) => { const r = enxugar(p, e); definir(() => r.p); avisar(r.recado); };
  return (
    <div className="economia">
      <p className="subtotal">Custo de entregar, por paciente <b>{brl(c.piso)}</b></p>
      {l.length ? <ul>{l.map((e) => <li key={e.id}><p>{e.texto}</p><b>até {brl(e.economia)}</b>{e.aplicar && definir ? <button type="button" className="bt mini" onClick={() => aplica(e)}>Aplicar</button> : irAo && <button type="button" className="lk" onClick={() => irAo(e.bloco, e.passo)}>Rever</button>}</li>)}</ul>
        : <p>Não achei mais nada para cortar. O que ficou é o que ajuda o paciente a ficar bem.</p>}
    </div>
  );
}

// A balança: o que sustenta o valor de um lado, o custo do outro.
export function Balanca({ p }) {
  const v = valorPercebido(p);
  const c = calcular(p);
  const f = v.faltam[0];
  return (
    <div className="balanca">
      <div><p><b>Valor percebido</b><em>{v.pontos} de {v.total}</em></p><div className="pontos" aria-hidden="true">{v.itens.map((x) => <i key={x.t} className={x.ok ? 'on' : ''} />)}</div><small>{f ? `Falta: ${f.t.toLowerCase()}` : 'Tudo o que sustenta o valor está claro'}</small></div>
      <div><p><b>Custo por paciente</b><em>{c.cons ? brl(c.piso) : '—'}</em></p><div className="peso" aria-hidden="true"><i style={{ width: `${c.cons && c.alvo ? Math.min(100, (c.piso / c.alvo) * 100) : 0}%` }} /></div><small>{c.cons ? `${Math.round((c.piso / c.alvo) * 100)}% do valor-alvo` : 'Aparece quando você definir as consultas'}</small></div>
    </div>
  );
}

// Para onde vai o valor-alvo: uma barra, quatro partes.
export function Custos({ p }) {
  const c = calcular(p);
  if (!c.cons || !c.alvo) return <Dinheiro p={p} />;
  const partes = [['Seu tempo', c.tempo, 'a'], ['Equipe', c.vParceiros, 'b'], ['Procedimentos e materiais', c.vInsumos, 'e'], ['Impostos', c.impostos, 'c'], ['Lucro do plano', Math.max(0, c.margem), 'd']];
  return (
    <div className="rateio">
      <div className="barra" aria-hidden="true">{partes.map(([t, v, k]) => <i key={t} className={k} style={{ flexGrow: v }} />)}</div>
      <dl>{partes.map(([t, v, k]) => <div key={t}><dt><i className={k} />{t}</dt><dd>{brl(v)}</dd></div>)}<div className="total"><dt>Valor-alvo</dt><dd>{brl(c.alvo)}</dd></div></dl>
      {c.margem < 0 && <p className="alerta">O valor-alvo não paga o seu tempo. Suba a margem no bloco Receita.</p>}
      <p className="sobra">Sobra para você <b>{brl(c.sobra)}</b><small>seu tempo mais o lucro do plano, por paciente</small></p>
    </div>
  );
}
