// Treinar a explicação do plano: o roleplay do onboarding.
import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { analogiasDo, CHECKLIST, explicacaoFalada, explicacaoTexto, metodologia, MUNDOS, mundoSugerido, personagem, PERGUNTAS_ANALOGIA, PERGUNTAS_PACIENTE, quebras } from '../engine/explicacao';
import { bloco, tem } from '../engine/plano';
import { copiar, avisar } from '../partes/base';

const comMundo = CHECKLIST.filter(([k]) => !['destino', 'sentido', 'simples', 'diferente'].includes(k));

export default function Explicacao({ p, mudar, irAo, exemplo }) {
  const mundo = p.mundo || mundoSugerido(p);
  const m = MUNDOS.find((x) => x.id === mundo) ?? MUNDOS[0];
  const pac = personagem(p);
  const met = metodologia(p);
  const falta = CHECKLIST.filter(([k]) => !p.treino[k]);
  const [todas, setTodas] = useState(null); // item com as analogias de todos os mundos abertas
  const usar = (t) => { const a = p.conexao.analogias.trim(); if (!a.includes(t)) mudar('conexao.analogias', a ? `${a}\n${t}` : t); avisar('Analogia guardada no plano'); };
  const Falta = ({ x }) => (exemplo ? <span className="falta">[preencha: {x.falta}]</span> : <button className="falta" onClick={() => irAo(x.bloco, x.passo)}>[preencha: {x.falta}]</button>);
  return (
    <>
      <h1>A explicação do plano</h1>
      <p className="fraco">Um faz o paciente, o outro explica. Ninguém vende “um plano de acompanhamento”: vende uma metodologia, com nome, fases e uma analogia do mundo do paciente.</p>

      <section><h2>1. O paciente do treino</h2>
        {pac.falas.length ? <p className="diga">“{pac.falas.join(' ')}”</p> : <p className="fraco">Preencha o bloco Paciente e ele ganha voz aqui.</p>}
        {pac.falta.length > 0 && !exemplo && <p className="fraco">Ainda falta: {pac.falta.map(([r, passo], i) => <React.Fragment key={passo}>{i > 0 && ', '}<button className="lk" onClick={() => irAo('paciente', passo)}>{r}</button></React.Fragment>)}.</p>}
        <details className="banco"><summary>Perguntas que o paciente faz no meio da explicação</summary><ul className="perguntas">{PERGUNTAS_PACIENTE.map((q) => <li key={q}>“{q}”</li>)}</ul></details>
      </section>

      <section><h2>2. Enquanto o médico explica, marque o que apareceu</h2>
        <div className="caixas duas-col">{CHECKLIST.map(([k, t]) => <label key={k} className={p.treino[k] ? 'on' : ''}><input type="checkbox" checked={!!p.treino[k]} onChange={(e) => { const x = { ...p.treino }; if (e.target.checked) x[k] = true; else delete x[k]; mudar('treino', x); }} />{t}</label>)}</div>
        <p className="placar"><b>{CHECKLIST.length - falta.length} de {CHECKLIST.length}</b> {falta.length ? 'O que ficou sem marcar é o que trabalhar agora. As analogias abaixo já focam nisso.' : 'Explicação completa.'} {falta.length < CHECKLIST.length && <button className="lk" onClick={() => mudar('treino', {})}>Treinar de novo</button>}</p>
      </section>

      <section><h2>3. Analogias do mundo do paciente</h2>
        <details className="banco" open={!tem(p.conexao.analogias)}><summary>Perguntas para o médico achar a analogia dele</summary><ul className="perguntas">{PERGUNTAS_ANALOGIA.map((q) => <li key={q}>{q}</li>)}</ul></details>
        <p className="fraco">Ou parta de uma pronta. Do que esse paciente gosta, ou com o que ele trabalha? Se ele corre, use corrida.</p>
        <div className="partes" role="group" aria-label="Mundo do paciente">{MUNDOS.map((x) => <button key={x.id} type="button" className={`parte ${x.id === mundo ? 'on' : ''}`} aria-pressed={x.id === mundo} onClick={() => mudar('mundo', x.id)}>{x.id === mundo && <Check size={14} />}{x.t}</button>)}</div>
        <ul className="analogias">{comMundo.filter(([k]) => falta.length === CHECKLIST.length || !p.treino[k]).map(([k, t]) => (
          <li key={k}><h3>{t}</h3>
            {(todas === k ? analogiasDo(null, k) : [m[k]]).map((a) => <div key={a} className="analogia"><p>{a}</p>{p.conexao.analogias.includes(a) ? <span className="guardada"><Check size={14} />No plano</span> : <button type="button" className="bt mini" onClick={() => usar(a)}>Usar no plano</button>}</div>)}
            <button type="button" className="lk" onClick={() => setTodas(todas === k ? null : k)}>{todas === k ? 'Ver só as deste mundo' : 'Ver em outros mundos'}</button>
          </li>))}</ul>
        <p className="fraco pequeno">As analogias falam de caminho e de meta, nunca de garantia de chegada.</p>
      </section>

      <section><h2>4. De plano para metodologia</h2>
        <ul className="metodo">{met.map((x) => <li key={x.t} className={x.ok ? 'ok' : ''}><i>{x.ok && <Check size={14} />}</i><span>{x.t}</span>{!x.ok && !exemplo && <button className="lk" onClick={() => irAo(x.bloco, x.passo)}>Ajustar em {bloco(x.bloco).t}</button>}</li>)}</ul>
        {tem(p.promessa.nome) && <p>O teste do nome: “Eu estou fazendo {/^(o|a) /i.test(p.promessa.nome.trim()) ? '' : 'o '}{p.promessa.nome.trim()}.” O paciente diria isso para um amigo?</p>}
      </section>

      <section><h2>5. As objeções que a explicação responde antes</h2>
        <ul className="metodo">{quebras(p).map((x) => <li key={x.o} className={x.ok ? 'ok' : ''}><i>{x.ok && <Check size={14} />}</i><span><b>{x.o}</b> {x.r}</span>{!x.ok && !exemplo && <button className="lk" onClick={() => irAo(x.bloco, x.passo)}>Preencher</button>}</li>)}</ul>
      </section>

      <section><h2>6. A explicação pronta para falar</h2>
        <p className="fraco">Montada com o seu plano e o mundo de {m.t.toLowerCase()}. Leia em voz alta e troque o que não soa como você.</p>
        <div className="acoes"><button className="bt" onClick={() => copiar(explicacaoTexto(p, mundo), 'Explicação copiada')}>Copiar a explicação</button></div>
        <ol className="falada">{explicacaoFalada(p, mundo).map((x) => <li key={x.t}><h3>{x.t}</h3><p className="diga">{x.f.map((y, i) => (typeof y === 'string' ? <React.Fragment key={i}>{y}</React.Fragment> : <Falta key={i} x={y} />))}</p></li>)}</ol>
      </section>
    </>
  );
}
