// O documento do plano em PDF: páginas de 1920 x 1080, montadas com as respostas. É o que o botão
// "Baixar em PDF" imprime. Tudo por regra: o texto é o da pessoa, com maiúscula, ponto e acento no lugar.
// Cada página some se não houver resposta para ela, e encolhe sozinha se o texto for longo (useLayoutEffect).
import React, { useLayoutEffect, useRef } from 'react';
import { brl, calcular, daFamilia, dec1, num, patDe, tem } from '../engine/plano';
import { acentos, analogiaFalas, falaCompleta, frase, lerFases, maius, minus, objecoes, roteiro, semSemana } from '../engine/motor';
import { checklist } from '../engine/documento';
import { doisCaminhos, emFrase, equipe, escada, mecanismo, pontos, ponte, rotina } from '../engine/desenhos';
import { DoisCaminhos, Equipe, Escada, Mecanismo, Ponte, Rotina } from '../partes/Desenhos';
import './apresentacao.css';

const T = (s) => maius(acentos(falaCompleta(s)));
const R = (s) => maius(acentos(frase(s)));
const linhas = (s) => String(s ?? '').split('\n').map(frase).filter(Boolean);
const meses = (p) => { const m = num(p.jornada.meses); return `${dec1(m)} ${m > 1 ? 'meses' : 'mês'}`; };
// divide uma lista em páginas pelo tamanho do texto, sem deixar uma página com um item só
function paginas(l, peso, max) {
  const r = [[]]; let soma = 0;
  for (const x of l) { const k = peso(x); if (soma + k > max && r.at(-1).length) { r.push([]); soma = 0; } r.at(-1).push(x); soma += k; }
  // sobrou pouca coisa para a última página: ela cabe na anterior, que encolhe um pouco
  if (r.length > 1 && r.at(-1).length === 1) { const total = [...r.at(-2), ...r.at(-1)].reduce((s, x) => s + peso(x), 0); if (total < max * 1.3) r.push(r.splice(-2).flat()); else if (r.at(-2).length > 2) r.at(-1).unshift(r.at(-2).pop()); }
  return r;
}
const Arcos = ({ x, y, r, passo, n, larg }) => <svg className="fundo" viewBox="0 0 1920 1080" aria-hidden="true">{Array.from({ length: n }, (_, i) => r + i * passo).map((k) => <path key={k} d={`M${x - k} ${y}A${k} ${k} 0 0 1 ${x + k} ${y}`} strokeWidth={larg} />)}</svg>;

function Pagina({ classe = '', titulo, sub, nome, n, children }) {
  return (
    <section className={`apg ${classe}`}>
      {titulo && <header><h1>{titulo}</h1>{sub && <p>{sub}</p>}</header>}
      <div className="corpo"><div className="miolo">{children}</div></div>
      {!classe.includes('acapa') && <footer><span>{nome}</span><span>{n}</span></footer>}
    </section>
  );
}
const Fala = ({ children, classe = 'g' }) => <p className={`fala ${classe}`}>“{children}”</p>;
// resposta corrida vira lista curta quando dá para cortar sem mudar o sentido
const Itens = ({ v }) => { const l = pontos(v, 6, 90); return l?.length > 1 ? <ul>{l.map((x) => <li key={x}>{x}</li>)}</ul> : <p>{T(v)}</p>; };
const Bloco = ({ t, v, roxo }) => tem(v) && <div className={`lado ${roxo ? 'roxo' : ''}`}><h2>{t}</h2><Itens v={v} /></div>;

const SERIES = [['tempo', 'Seu honorário', 's1'], ['fora', 'Equipe, material e outros', 's2'], ['impostos', 'Impostos', 's3'], ['margem', 'Margem', 's4'], ['desconto', 'Desconto, se pagar à vista', 's5']];
function Barras({ c }) {
  const l = [['Caso simples', { tempo: c.tempo, fora: c.terceiros, impostos: c.impostos, margem: c.margem, desconto: c.desconto }, c.alvo]];
  if (c.X2 > c.alvo) { const tempo = Math.max(c.tempo, c.complexo.tempo); l.push(['Caso complexo', { tempo, fora: c.pisoC - tempo, impostos: c.impostosC, margem: c.margemC, desconto: c.X2 * (c.desconto / c.alvo) }, c.X2]); }
  const max = l.at(-1)[2];
  const usa = SERIES.filter(([k]) => l.some(([, v]) => v[k] > 0));
  return (
    <>
      <div className="leg">{usa.map(([k, t, cor]) => <span key={k}><i className={cor} />{t}</span>)}</div>
      <div className="barras">{l.map(([t, v, total]) => (
        <div key={t}><b>{t}</b><div className="pista">{usa.map(([k, , cor]) => v[k] > 0 && <span key={k} className={cor} style={{ width: `${(v[k] / max) * 82}%` }}>{v[k] / max > 0.075 ? Math.round(v[k]).toLocaleString('pt-BR') : ''}</span>)}<strong>{brl(total)}</strong></div></div>))}</div>
    </>
  );
}

export function Apresentacao({ p }) {
  const ref = useRef(null);
  // página com texto demais encolhe o miolo até caber. Quem imprime vê sempre a página inteira.
  useLayoutEffect(() => {
    ref.current?.querySelectorAll('.apg .corpo').forEach((e) => {
      const m = e.firstElementChild; m.style.zoom = 1;
      for (let z = 0.97; z > 0.5 && m.getBoundingClientRect().height > e.getBoundingClientRect().height + 1; z -= 0.03) m.style.zoom = z;
    });
  });
  const c = calcular(p);
  const fam = daFamilia(p);
  const nome = R(p.promessa.nome) || 'Plano de acompanhamento';
  const pat = R(patDe(p));
  const causas = p.causas.filter((x) => tem(x.causa));
  const temFaz = causas.some((x) => tem(x.faz));
  const fases = lerFases(p);
  const inclui = linhas(p.entregas.inclui).map((x) => { const [a, ...b] = x.split(':'); return [R(a), T(b.join(':'))]; });
  const eq = p.parceiros.filter((x) => tem(x.quem));
  const pr = p.procs.filter((x) => tem(x.nome));
  const analogia = analogiaFalas(p).map(T);
  const taxa = c.alvo ? c.aVista / c.alvo : 1;
  const qtd = (x, k) => { const a = num(x[k]); const b = tem(x[`${k}C`]) ? num(x[`${k}C`]) : a; return !a && !b ? 'incluído' : a === b ? dec1(a) : a ? `${dec1(a)} a ${dec1(b)}` : `até ${dec1(b)}`; };
  const [dPonte, dEscada, dEquipe, dRotina, dDois, mec] = [ponte(p), escada(p), equipe(p), rotina(p), doisCaminhos(p), mecanismo(p)];
  const valor = c.cons > 0 && `De ${brl(c.alvo)} a ${brl(c.X2)}, em até ${c.n} vezes.`;
  const resumo = [['O que trata', pat], ['Para quem', T(p.paciente.quem.split(/(?<=[a-zà-ú\d])\.\s|\n/)[0])], ['O que faltava', T(emFrase(p.problema.porque) || p.problema.porque)], ['Como funciona', fases.length ? T(fases.map((f, i) => (i ? f.nome[0].toLowerCase() + f.nome.slice(1) : f.nome)).join(', ')) : ''], ['O trato', tem(p.promessa.frase) ? `“${T(p.promessa.frase)}”` : ''], ['O valor', valor || '']].filter(([, v]) => tem(v));
  const crise = [['Mandar mensagem', p.crise.msg, 'n1'], ['Ligar', [p.crise.avisa, p.crise.responde].filter(tem).map(T).join(' '), 'n2'], ['Emergência', p.crise.ps, 'n3']].filter(([, v]) => tem(v));
  const passos = roteiro(p).map((m, i) => ({ ...m, i: i + 1 }));
  const falaTexto = (f) => maius(acentos(f.map((x) => (typeof x === 'string' ? x : `(${x.falta})`)).join('').replace(/([.?!”"])\.(?=\s|$)/g, '$1')));
  // altura aproximada de cada passo, em px: serve para encher a página sem estourar
  const alturaPasso = (m) => 90 + m.falas.reduce((s, f) => s + (f.acao ? 10 + 35 * Math.ceil(f.acao.length / 54) : 37 + 38 * Math.ceil(falaTexto(f).length / 50)), 0);
  const tarefas = checklist(p).grupos;
  const vezes = (v) => `${c.n}x de ${brl(v / (1 - Math.min(num(p.calc.taxa), 60) / 100) / c.n)}`;

  const P = [
    { classe: 'escuro acapa', filhos: <>
      <Arcos x={1470} y={1080} r={170} passo={88} n={7} larg={9} />
      <div className="capa-t"><p className="marca">Continuum<i /></p><h1 className={nome.length > 26 ? 'menor' : ''}>{nome}</h1>{pat && nome !== pat && <p className="capa-s">{pat}</p>}</div>
      <div className="capa-p"><p>{[p.meta.medico, p.meta.esp].filter(tem).map((x, i) => (i ? `, ${x}` : <b key={x}>{x}</b>))}</p><p>Plano de acompanhamento de {meses(p)}</p></div></> },
    resumo.length > 2 && { titulo: 'O plano em uma página', filhos: <dl className="resumo">{resumo.map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl> },
    tem(p.paciente.patologias) && { classe: 'escuro acentro', filhos: <><Arcos x={1920} y={1080} r={205} passo={65} n={4} larg={7} /><p className="rot">O que só você faz</p><p className={`frase ${p.paciente.patologias.length > 230 ? 'm3' : p.paciente.patologias.length > 110 ? 'm2' : ''}`}>{T(p.paciente.patologias)}</p></> },
    tem(p.paciente.quem) && { titulo: fam ? 'Quem precisa e quem decide' : 'O paciente', filhos: <><div className="duas"><Bloco t="Quem é" v={p.paciente.quem} />{tem(p.problema.dor) || tem(p.paciente.desejo) ? <div className="lado roxo">{tem(p.problema.dor) && <><h2>{fam ? 'Do que a família tem medo' : 'Do que tem medo'}</h2><Itens v={p.problema.dor} /></>}{tem(p.paciente.desejo) && <><h2>{fam ? 'O que a família mais quer' : 'O que quer voltar a viver'}</h2><Itens v={p.paciente.desejo} /></>}</div> : <Bloco t="Há quanto tempo" v={p.problema.tempo} roxo />}</div>{tem(p.problema.queixa) && <Fala>{T(p.problema.queixa.replace(/^["“]|["”]$/g, ''))}</Fala>}</> },
    dPonte && { titulo: fam ? 'O que falta entre hoje e o que a família quer' : 'O que falta entre hoje e a vida que ele quer', sub: 'É nesse espaço que o plano entra.', filhos: <Ponte d={dPonte} /> },
    (tem(p.problema.tentou) || (!dPonte && tem(p.problema.deixou))) && tem(p.problema.porque) && { titulo: 'Por que ainda não tinha resolvido', filhos: <div className="tres-c"><Bloco t="O que já tentou" v={p.problema.tentou} />{!dPonte && <Bloco t="O que faltou" v={p.problema.porque} roxo />}<Bloco t={fam ? 'O que a família deixou de viver' : 'O que deixou de viver'} v={p.problema.deixou} /></div> },
    { titulo: mec.titulo, sub: fam ? 'Para mostrar à família enquanto você explica.' : 'Para mostrar ao paciente enquanto você explica.', filhos: <><div className="menor-d"><Mecanismo m={mec} /></div><p className="fala mec">“{acentos(mec.fala)}”</p></> },
    causas.length > 0 && (temFaz || mec.tipo !== 'iceberg' || causas.length > 6) && { titulo: 'A metodologia', sub: temFaz ? 'O que está por trás do problema, e o que o plano faz com cada coisa.' : 'O que está por trás do problema, e que o plano cuida ao mesmo tempo.', filhos: temFaz ? <table className="tb"><thead><tr><th>O que está por trás</th><th>O que o plano faz</th></tr></thead><tbody>{causas.map((x, i) => <tr key={i}><th>{R(x.causa)}</th><td>{R(x.faz) || '—'}</td></tr>)}</tbody></table> : <div className="seis">{causas.map((x, i) => <div key={i}><h2>{R(x.causa)}</h2></div>)}</div> },
    fases.length > 0 && { titulo: 'O caminho', sub: 'Sem semana marcada: cada paciente tem o seu tempo.', filhos: <>{dEscada ? <div className={tem(p.jornada.micro) || tem(p.ciclo.renovacao) ? 'medio-d' : ''}><Escada d={dEscada} /></div> : <ol className="fases" style={{ '--n': Math.min(fases.length, 5) }}>{fases.map((f, i) => <li key={i} className={i === Math.floor((fases.length - 1) / 2) && fases.length > 2 ? 'roxo' : ''}><i>{i + 1}</i><h2>{R(f.nome)}</h2>{f.objetivo && <p>{T(f.objetivo)}</p>}</li>)}</ol>}{(tem(p.jornada.micro) || tem(p.ciclo.renovacao)) && <div className="duas curto">{tem(p.jornada.micro) && <p><b>O que melhora primeiro:</b> {T(semSemana(p.jornada.micro))}</p>}{tem(p.ciclo.renovacao) && <p><b>Quando o plano acaba:</b> {T(p.ciclo.renovacao)}</p>}</div>}</> },
    (tem(p.promessa.como) || (analogia.length > 0 && !dDois)) && { titulo: fam ? 'Como explicar para a família' : 'Como explicar para o paciente', filhos: <div className={analogia.length && !dDois && tem(p.promessa.como) ? 'duas v' : ''}>{tem(p.promessa.como) && <div><h2>Em palavras simples</h2><Fala classe={(analogia.length > 0 && !dDois) || p.promessa.como.length > 260 ? 'g' : 'xg'}>{T(p.promessa.como)}</Fala></div>}{analogia.length > 0 && !dDois && <div><h2>A comparação</h2><Fala>{analogia.map((x, i) => <React.Fragment key={i}>{i > 0 && <><br /><br /></>}{x}</React.Fragment>)}</Fala></div>}</div> },
    dDois && { titulo: 'A comparação, em dois caminhos', sub: 'Conte os dois lados e termine com uma pergunta: “faz sentido para você?”', filhos: <DoisCaminhos d={dDois} /> },
    tem(p.promessa.frase) && { classe: 'escuro acentro', filhos: <><Arcos x={1920} y={1080} r={205} passo={65} n={4} larg={7} /><p className="rot">{fam ? 'O trato com a família' : 'O trato'}</p><p className={`frase ${p.promessa.frase.length > 130 ? 'm2' : ''}`}>“{T(p.promessa.frase)}”</p></> },
    (inclui.length > 0 || tem(p.entre.quando)) && { titulo: 'O que está incluído', filhos: <>{inclui.length > 0 && <div className="seis">{inclui.map(([a, b], i) => <div key={i}><h2>{a}</h2>{b && <p>{b}</p>}</div>)}</div>}<div className="duas curto">{tem(p.entre.quando) && <p><b>Check-in da semana:</b> {[p.entre.quando, p.entre.canal].filter(tem).map((x, i) => (i ? ` pelo ${acentos(frase(x))}` : R(x))).join(',')}. {T(p.entre.regra)}</p>}{tem(p.trat.casa) && <p><b>O que o paciente faz em casa:</b> {T(p.trat.casa)}</p>}</div></> },
    dEquipe && { titulo: 'Uma equipe, uma só conversa', sub: 'Cada um cuida de uma parte, e todos falam do mesmo caso.', filhos: <Equipe d={dEquipe} /> },
    dRotina && { titulo: 'Entre uma consulta e outra', sub: fam ? 'A família não fica sozinha até a próxima visita.' : 'A pessoa não fica sozinha até a próxima consulta.', filhos: <Rotina d={dRotina} /> },
    crise.length > 0 && { titulo: 'Dúvida, urgência e emergência', sub: 'O combinado para deixar com a pessoa desde o primeiro dia.', filhos: <><div className="niv" style={{ '--n': crise.length }}>{crise.map(([t, v, k]) => <div key={t} className={k}><h2>{t}</h2><p>{T(v)}</p></div>)}</div>{tem(p.entre.horario) && <p className="obs">Horário de resposta: {acentos(frase(p.entre.horario))}. Mensagem não é atendimento de emergência.</p>}</> },
    c.cons > 0 && { titulo: `O valor do plano de ${meses(p)}`, filhos: <><table className="tb avalor"><thead><tr><th /><th className="on">Caso simples</th><th>Caso complexo</th></tr></thead><tbody>
      {(tem(p.trat.simples) || tem(p.trat.complexo)) && <tr><th>Como reconhecer</th><td className="on">{T(p.trat.simples) || '—'}</td><td>{T(p.trat.complexo) || '—'}</td></tr>}
      <tr><th>Investimento</th><td className="on"><strong>{brl(c.alvo)}</strong>{vezes(c.alvo)}{c.desconto > 0 && `, ou ${brl(c.aVista)} à vista`}</td><td><strong>{brl(c.X2)}</strong>{vezes(c.X2)}{c.desconto > 0 && `, ou ${brl(c.X2 * taxa)} à vista`}</td></tr></tbody></table>
      <div className="duas curto">{(eq.length > 0 || pr.length > 0) && <p><b>Quem e o que entra:</b> {T([`consultas (${qtd(p.jornada, 'consultas')})`, ...eq.map((x) => `${minus(x.quem).replace(/\s*\([^)]*\)$/, '')} (${qtd(x, 'sessoes')})`), ...pr.map((x) => `${minus(x.nome)} (${qtd(x, 'qtd')})`)].join(', '))}</p>}{tem(p.trat.muda) && <p><b>Se um caso simples complicar:</b> {T(p.trat.muda)}</p>}</div></> },
    c.cons > 0 && { titulo: 'Para onde vai cada real', sub: 'O seu honorário já está incluído nos dois casos. Página de uso interno.', filhos: <><Barras c={c} /><div className="duas curto"><p><b>Honorário:</b> consulta a {brl(num(p.calc.consulta))} e {dec1(num(p.calc.minCheck))} minutos por semana de acompanhamento{c.vDesloc > 0 ? ', com o deslocamento das visitas' : ''}.</p><p><b>Margem de {dec1(num(p.calc.margem))}%:</b> o que sobra além do honorário{c.desconto > 0 ? ', já contando o desconto à vista' : ''}. No cartão, sobram {brl(c.margemCartao)} no caso simples.</p></div></> },
    ...paginas(passos, alturaPasso, 1330).map((l, k, t) => ({ titulo: `O roteiro da consulta${t.length > 1 ? `, parte ${k + 1}` : ''}`, sub: k ? '' : 'Doze passos, com as suas palavras. O que está entre parênteses você troca na hora.', filhos: <div className="rot4">{l.map((m) => <div key={m.i} className={alturaPasso(m) > 640 ? 'longo' : ''}><i>{m.i}</i><h2>{m.t}</h2>{m.falas.map((f, j) => (f.acao ? <p key={j} className="sil">{acentos(f.acao)}</p> : <p key={j} className="fl">“{falaTexto(f)}”</p>))}</div>)}</div> })),
    { titulo: fam ? 'Respostas para as dúvidas da família' : 'Respostas para as dúvidas do paciente', sub: 'Dúvida é sinal de interesse. Responda com calma e volte para o cuidado.', filhos: <dl className="obj">{objecoes(p).map(([o, r]) => <div key={o}><dt>“{o}”</dt><dd>“{T(r)}”</dd></div>)}</dl> },
    { titulo: 'Checklist para começar a oferecer o plano', filhos: <div className="chk">{tarefas.map((g) => <div key={g.t}><h2>{g.t}</h2><ul>{g.itens.map((x) => <li key={x.id} className={x.ok ? 'ok' : ''}>{acentos(x.t)}</li>)}</ul></div>)}</div> },
  ].filter(Boolean);
  return <div className="folha apr" ref={ref}><style>{'@page{size:1920px 1080px;margin:0}'}</style>{P.map((x, i) => <Pagina key={i} {...x} nome={nome} n={i + 1}>{x.filhos}</Pagina>)}</div>;
}
