// Campos da conversa: texto com sugestões do motor, números com unidade, controles e listas.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, Plus, Sparkles, X } from 'lucide-react';
import { avisoCFM, avisoNome, avisoTecnico, avisoTrato, brl, brl2, calcular, dec1, margemMax, margens, MAX_PATS, NICHO, num, pega, tem, VAZIO } from '../engine/plano';
import { documento } from '../engine/documento';
import { indiceDoPasso } from '../engine/passos';
import { economias, enxugar, valorPercebido } from '../engine/balanca';
import { exemplo, exemplosDePats } from '../engine/repertorio';
import { avisar } from './base';
import { ANALOGIAS, custosSug, frase, parceirosSug, procsSug, sugerir } from '../engine/motor';

const CFM = ['promessa.frase', 'promessa.nome', 'promessa.secretaria', 'entre.conte', 'crise.avisa', 'crise.ps'];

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

// Quem trava numa pergunta aberta abre um exemplo de boa resposta. É para ler e escrever do seu jeito.
function Exemplo({ p, f }) {
  const t = f.ex && exemplo(p, f.c);
  return t ? <details className="exemplo"><summary>Ver um exemplo de resposta</summary><p>{t}</p></details> : null;
}
// Rascunhos que o sistema escreve com o que já foi respondido.
function Sugestoes({ p, f, valor, usar }) {
  const [aberto, setAberto] = useState(false);
  if (f.banco) {
    return (
      <details className="banco"><summary>Ver {ANALOGIAS.length} comparações prontas</summary>
        <ul>{ANALOGIAS.map(([q, a]) => <li key={q}><button type="button" onClick={() => usar(tem(valor) && !valor.includes(a) ? `${valor.trim()}\n${a}` : a)}><small>{q}</small>{a}</button></li>)}</ul>
      </details>
    );
  }
  const opcoes = sugerir(p, f.c).filter((t) => frase(t) !== frase(valor));
  if (!opcoes.length) return null;
  if (tem(valor) && !aberto) return <button type="button" className="mais-sug" onClick={() => setAberto(true)}><Sparkles size={14} />Ver outra sugestão</button>;
  return (
    <div className="sugs">
      <p><Sparkles size={14} />{opcoes.length > 1 ? 'Escolha uma e ajuste do seu jeito' : 'Escrevi um rascunho. Ajuste do seu jeito'}</p>
      {opcoes.slice(0, 3).map((t) => <button key={t} type="button" className="sug" onClick={() => { usar(t); setAberto(false); }}><span>{t}</span><b>Usar</b></button>)}
    </div>
  );
}

export function Campo({ p, f, mudar, definir }) {
  const id = useId();
  if (f.se && !f.se(p)) return null;
  const esp = { pats: Pats, duracao: Duracao, nicho: Nicho, cuidado: ListaCuidado, parceiros: ListaValores, procs: ListaValores, custos: ListaValores, retrato: Retrato, preco: Preco, dinheiro: Dinheiro }[f.tipo];
  if (esp) { const E = esp; return <E p={p} mudar={mudar} definir={definir} c={f.c} />; }
  const v = pega(p, f.c) ?? '';
  const m = (x) => mudar(f.c, x);
  const aConfirmar = p.confirmar.includes(f.c);
  const aviso = (CFM.includes(f.c) ? avisoCFM(v) : null) ?? (f.c === 'promessa.frase' ? avisoTrato(v) : null) ?? (f.c === 'promessa.nome' ? avisoNome(v) : null) ?? (f.simples ? avisoTecnico(v) : null);
  const desc = aviso ? `${id}-a` : f.ajuda ? `${id}-j` : undefined;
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
      {f.tipo !== 'n' && <><Exemplo p={p} f={f} /><Sugestoes p={p} f={f} valor={v} usar={m} /></>}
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

// As patologias do plano: de uma a quatro, cada uma na sua linha.
function Pats({ p, mudar }) {
  const l = p.pats;
  const m = (x) => mudar('pats', x.length ? x : ['']);
  const ref = useFocoNovo(l.length);
  const ex = exemplosDePats(p);
  return (
    <div className="lista-ed">
      <SeloLista p={p} c="pats" mudar={mudar} />
      <ol ref={ref}>{l.map((x, i) => (
        <li key={i} className="solo">
          <input aria-label={`Patologia ${i + 1}`} value={x} maxLength={120} placeholder={`Ex.: ${ex[i % ex.length]}`} onChange={(e) => m(l.map((y, j) => (j === i ? e.target.value : y)))} onKeyDown={(e) => { if (e.key === 'Enter' && x.trim() && i === l.length - 1 && l.length < MAX_PATS) { e.preventDefault(); m([...l, '']); } }} />
          {l.length > 1 && <button type="button" className="tira" aria-label={`Remover ${x.trim() || `patologia ${i + 1}`}`} onClick={() => m(l.filter((_, j) => j !== i))}><X size={16} /></button>}
        </li>))}
      </ol>
      {l.length < MAX_PATS && <button type="button" className="bt" onClick={() => m([...l, ''])}><Plus size={16} />Outra patologia</button>}
    </div>
  );
}
// Quanto tempo dura este plano: os prazos comuns num toque, ou o número que a pessoa quiser.
function Duracao({ p, mudar }) {
  const v = p.jornada.meses;
  return (
    <div className="duracao">
      <div className="tres" role="radiogroup" aria-label="Duração do plano">{['3', '4', '6', '12'].map((k) => <label key={k} className={v === k ? 'on v2' : ''}><input type="radio" name="duracao" checked={v === k} onChange={() => mudar('jornada.meses', k)} />{k} meses</label>)}</div>
      <div className="campo curto"><label htmlFor="dur">Outro prazo</label><Numero id="dur" value={v} un="meses" onChange={(x) => mudar('jornada.meses', x)} /></div>
    </div>
  );
}

// Procedimentos e profissionais entram no Plano pelo nome e pelo resultado esperado (ListaCuidado) e
// ganham quantidade e valor nos blocos Parceiros e Custos e na tela Números (ListaValores).
const LISTAS = {
  parceiros: { quem: 'quem', qtd: 'sessoes', um: 'Profissional', rQtd: 'Sessões', rVal: 'Por sessão', ph: 'Fisioterapeuta', phEspera: 'Força e confiança para se mexer', soma: 'parc', total: 'Equipe', sug: parceirosSug },
  procs: { quem: 'nome', qtd: 'qtd', um: 'Procedimento', rQtd: 'Quantos', rVal: 'Material de cada', ph: 'Infiltração', phEspera: 'Alívio para conseguir treinar', soma: 'procs', total: 'Procedimentos', sug: procsSug },
  custos: { quem: 'nome', um: 'Custo', rVal: 'Valor', ph: 'Hospital', soma: 'outros', total: 'Outros custos', sug: custosSug },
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
  const chips = sug.length > 0 && <div className="partes" role="group" aria-label={`Somar ${d.um.toLowerCase()}`}>{sug.map((s) => <button key={s[d.quem]} type="button" className="parte" onClick={() => m([...l.filter((x) => tem(x[d.quem]) || tem(x.valor)), s])}><Plus size={14} />{s[d.quem]}</button>)}</div>;
  return { d, l, ref, ed, tira, mais, chips };
}
export function ListaCuidado({ p, mudar, c }) {
  const { d, l, ref, ed, tira, mais } = useLista({ p, mudar, c });
  return (
    <div className="lista-ed">
      <SeloLista p={p} c={c} mudar={mudar} />
      <ol ref={ref}>{l.map((x, i) => (
        <li key={i} className="cuidado">
          <label>{d.um}<input value={x[d.quem]} maxLength={120} placeholder={d.ph} onChange={(e) => ed(i, d.quem)(e.target.value)} /></label>
          <label>Resultado esperado<input value={x.espera} maxLength={300} placeholder={d.phEspera} onChange={(e) => ed(i, 'espera')(e.target.value)} /></label>
          {tira(x, i)}
        </li>))}
      </ol>
      {mais}
    </div>
  );
}
// Uma linha por item, com o caso simples e o complexo lado a lado. Complexo em branco vale o simples.
export function ListaValores({ p, mudar, c }) {
  const { d, l, ref, ed, tira, mais, chips } = useLista({ p, mudar, c });
  const k = calcular(p);
  const q = d.qtd ?? 'valor';
  const un = d.qtd ? undefined : 'R$';
  const conta = (x) => { const s = num(x[q]); const cx = tem(x[`${q}C`]) ? num(x[`${q}C`]) : s; const v = d.qtd ? num(x.valor) : 1; return [s * v, cx * v]; };
  return (
    <div className="lista-ed">
      <SeloLista p={p} c={c} mudar={mudar} />
      <ol ref={ref}>{l.map((x, i) => { const [a, b] = conta(x); return (
        <li key={i} className={`valores ${d.qtd ? '' : 'custo'}`}>
          <label className="nome">{d.um}<input value={x[d.quem]} maxLength={120} placeholder={d.ph} onChange={(e) => ed(i, d.quem)(e.target.value)} /></label>
          {tira(x, i)}
          <label>{d.qtd ? `${d.rQtd}, simples` : 'Caso simples'}<Numero value={x[q]} onChange={ed(i, q)} un={un} ph="0" /></label>
          <label>{d.qtd ? `${d.rQtd}, complexo` : 'Caso complexo'}<Numero value={x[`${q}C`]} onChange={ed(i, `${q}C`)} un={un} ph={x[q] || '0'} /></label>
          {d.qtd && <label>{d.rVal}<Numero value={x.valor} onChange={ed(i, 'valor')} un="R$" ph="0" /></label>}
          {d.qtd && <output>{a || b ? (b > a ? `${brl(a)} a ${brl(b)}` : brl(a)) : '—'}</output>}
        </li>); })}
      </ol>
      {k.complexo[d.soma] > 0 && <p className="subtotal">{d.total}, por paciente <b>{k.complexo[d.soma] > k.simples[d.soma] ? `${brl(k.simples[d.soma])} no simples, ${brl(k.complexo[d.soma])} no complexo` : brl(k.simples[d.soma])}</b></p>}
      {mais}
      {c === 'custos' && chips}
    </div>
  );
}

// O retrato do paciente: tudo o que foi respondido, com o que falta à vista.
function Retrato({ p, definir }) {
  const s = documento(p).find((x) => x.id === 'paciente');
  const vai = (id) => definir?.((x) => ({ ...x, passo: { ...x.passo, paciente: indiceDoPasso('paciente', id) } }));
  const PASSO = { 'O problema, na voz dele': 'problema', 'Há quanto tempo': 'problema', 'O que já tentou': 'tentou', 'Por que não resolveu': 'tentou', 'O que deixou de fazer': 'vida', 'O que mais dói': 'vida', 'O que quer de volta': 'desejo' };
  return (
    <div className="retrato-p">
      <p className="retrato-f">{s.intro || 'Falta dizer quem é esse paciente.'}</p>
      <dl>{s.pares.map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v}</dd></div>)}</dl>
      {s.falta.length > 0 && <p className="fraco">Ainda falta: {s.falta.map((r, i) => <React.Fragment key={r}>{i > 0 && ', '}<button type="button" className="lk" onClick={() => vai(PASSO[r])}>{r.toLowerCase()}</button></React.Fragment>)}.</p>}
    </div>
  );
}

// O preço sai do custo e da margem que a pessoa escolhe. O resto é conta.
function Controle({ id, r, v, un, min, max, passo, mudar, children }) {
  return <div className="campo controle"><label htmlFor={id}>{r}<b>{dec1(v)}{un}</b></label><input id={id} type="range" min={min} max={max} step={passo} value={v} onChange={(e) => mudar(e.target.value)} style={{ '--p': `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%` }} /><p className="ajuda">{children}</p></div>;
}
export function Preco({ p, mudar }) {
  const c = calcular(p);
  const m = num(p.calc.margem);
  if (!c.cons) return <p className="alerta">Falta o número de consultas, no bloco Custos. Sem ele não dá para calcular o valor.</p>;
  return (
    <div className="preco">
      <div className="margens" role="group" aria-label="Escolha a margem">{margens(p).map((o) => <button type="button" key={o.m} aria-pressed={o.m === m} onClick={() => mudar('calc.margem', String(o.m))}><b>{o.m}%</b><span><i>{brl(o.alvo)}</i> <i>a {brl(o.X2)}</i></span></button>)}</div>
      <Controle id="margem" r="Ajuste fino da margem" v={m} un="%" min={20} max={margemMax(p)} passo={1} mudar={(v) => mudar('calc.margem', v)}>De cada R$ 100 que o paciente paga, {brl(m)} são lucro. O resto paga os custos, o seu honorário e os impostos. O valor sobe até o próximo final 997.</Controle>
      <Dinheiro p={p} />
      {c.pisoC <= c.piso && <Controle id="folga" r="Caso complexo: quanto a mais" v={num(p.calc.folga)} un="%" min={0} max={100} passo={5} mudar={(v) => mudar('calc.folga', v)}>Você ainda não pôs sessão nem custo a mais no caso complexo. Quando puser, a mesma margem calcula o valor dele e este ajuste some.</Controle>}
      <Gordura p={p} />
    </div>
  );
}
// E se o caso simples complicar no caminho? O que foi cobrado ainda paga?
export function Gordura({ p }) {
  const c = calcular(p);
  if (!c.cons || c.pisoC <= c.piso) return null;
  return <p className={`gordura ${c.seComplicar < 0 ? 'ruim' : ''}`}><b>Se o caso simples complicar</b>{c.seComplicar < 0 ? `Ele passa a custar ${brl(c.pisoC)}, e faltam ${brl(-c.seComplicar)}. Suba a margem.` : `Ele passa a custar ${brl(c.pisoC)}, e ainda sobram ${brl(c.seComplicar)} de lucro.`}</p>;
}

export function Dinheiro({ p }) {
  const c = calcular(p);
  if (!c.cons) return <p className="alerta">Falta o número de consultas, no bloco Custos. Sem ele não dá para calcular o valor.</p>;
  return (
    <div className="dinheiro">
      <div className="faixa"><strong><small>Caso simples</small>{brl(c.alvo)}</strong><strong><small>Caso complexo</small>{brl(c.X2)}</strong></div>
      <p className="faixa-fala">Na consulta você fala: <b>de {brl(c.alvo)} a {brl(c.X2)}</b></p>
      <table className="conta"><thead><tr><th /><th>Simples</th><th>Complexo</th></tr></thead><tbody>
        <tr><th>Custo, com o seu honorário</th><td>{brl(c.piso)}</td><td>{brl(c.pisoC)}</td></tr>
        <tr><th>Impostos</th><td>{brl(c.impostos)}</td><td>{brl(c.X2 - c.margemC - c.pisoC)}</td></tr>
        <tr className="forte"><th>Lucro</th><td>{brl(c.margem)}</td><td>{brl(c.margemC)}</td></tr></tbody></table>
      <dl><div><dt>{c.n}x no cartão, no simples</dt><dd>{brl2(c.parcela)}</dd></div><div><dt>À vista, no simples</dt><dd>{brl(c.aVista)}</dd></div></dl>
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
      <div><p><b>Custo por paciente</b><em>{c.cons ? brl(c.piso) : '—'}</em></p><div className="peso" aria-hidden="true"><i style={{ width: `${c.cons && c.alvo ? Math.min(100, (c.piso / c.alvo) * 100) : 0}%` }} /></div><small>{c.cons ? `${Math.round((c.piso / c.alvo) * 100)}% do valor` : 'Aparece quando você definir as consultas'}</small></div>
    </div>
  );
}

// Para onde vai o valor-alvo: uma barra, quatro partes.
export function Custos({ p }) {
  const c = calcular(p);
  if (!c.cons || !c.alvo) return <Dinheiro p={p} />;
  const partes = [['Seu tempo', c.tempo, 'a'], ['Equipe', c.vParceiros, 'b'], ['Procedimentos e outros custos', c.vProcs + c.vOutros, 'e'], ['Impostos', c.impostos, 'c'], ['Lucro', Math.max(0, c.margem), 'd']];
  return (
    <div className="rateio">
      <div className="barra" aria-hidden="true">{partes.map(([t, v, k]) => <i key={t} className={k} style={{ flexGrow: v }} />)}</div>
      <dl>{partes.map(([t, v, k]) => <div key={t}><dt><i className={k} />{t}</dt><dd>{brl(v)}</dd></div>)}<div className="total"><dt>Valor no caso simples</dt><dd>{brl(c.alvo)}</dd></div></dl>
      {c.margem < 0 && <p className="alerta">O valor não paga o seu tempo. Suba a margem no bloco Receita.</p>}
      <p className="sobra">Sobra para você <b>{brl(c.sobra)}</b><small>o seu honorário mais o lucro, por paciente</small></p>
    </div>
  );
}
