// A conversa: uma pergunta por vez à esquerda, o plano se desenhando à direita.
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Pencil } from 'lucide-react';
import { usePlano } from '../usePlano';
import { bloco, BLOCOS, blocoComecou, blocosProntos, troca } from '../engine/plano';
import { comentar } from '../engine/motor';
import { indiceDoPasso, PASSOS, pendencias, texto, vazioNoPasso } from '../engine/passos';
import { Arcos, Janela, Topo, ir } from '../partes/base';
import { Balanca, Campo } from '../partes/Campos';
import { Canvas, Jornada } from '../partes/Canvas';

const ESTADO = { salvo: 'Tudo salvo', salvando: 'Salvando…', offline: 'Sem conexão: guardado neste aparelho', conflito: 'Plano alterado em outro lugar' };
export const Estado = ({ estado }) => <span className={`estado ${estado}`} role="status">{ESTADO[estado]}</span>;

export function Conflito({ conflito, resolver }) {
  return (
    <Janela titulo="Este plano foi alterado em outro lugar" aberta={!!conflito}>
      <p>Há uma versão mais nova, gravada em outra aba ou aparelho. Qual das duas você quer manter?</p>
      <div className="acoes"><button className="bt cheio" onClick={() => resolver(false)}>Usar a mais nova</button><button className="bt" onClick={() => resolver(true)}>Manter a desta tela</button></div>
    </Janela>
  );
}
export function Falhou({ erro }) {
  return <><Topo /><main className="centro"><h1>{erro.status === 404 ? 'Plano não encontrado' : 'Não consegui abrir o plano'}</h1><p className="fraco">{erro.status === 404 ? 'Ele pode ter sido excluído, ou é de outra conta.' : erro.message}</p><a className="bt cheio" href="#/">Meus planos</a></main></>;
}

// primeiro passo com campo em branco; se não houver, o começo do bloco
// (bloco que nunca foi aberto começa sempre do primeiro: há passos sem campo de texto, como a lista de parceiros)
export const passoPendente = (p, k) => (p.passo[k] || p.done[k] ? Math.max(0, PASSOS[k].findIndex((s) => vazioNoPasso(p, s))) : 0);

export default function Conversa({ id, conta }) {
  const { plano: p, erro, estado, conflito, mudar, definir, resolver, info } = usePlano(id);
  const [festa, setFesta] = useState(null); // bloco que acabou de ser concluído
  const [verCanvas, setVerCanvas] = useState(false);
  const [fala, setFala] = useState(null); // comentário sobre a resposta anterior
  const titulo = useRef(null);
  const k = p?.atual;
  const i = p ? Math.min(p.passo[k] ?? 0, PASSOS[k].length - 1) : 0;
  const passo = p ? PASSOS[k][i] : null;

  // ao trocar de pergunta: sobe a tela e põe o foco no lugar certo
  const primeira = useRef(true);
  useEffect(() => {
    if (!passo) return;
    if (primeira.current) { primeira.current = false; return; }
    document.querySelector('.fala')?.scrollTo?.(0, 0); window.scrollTo(0, 0);
    const c = window.matchMedia('(pointer: coarse)').matches ? null : document.querySelector('.campos input:not([type=range]):not([type=checkbox]):not([type=radio]), .campos textarea');
    (c ?? titulo.current)?.focus({ preventScroll: true });
  }, [k, i]);

  if (erro) return <Falhou erro={erro} />;
  if (!p) return <><Topo /><main className="centro" aria-busy="true"><p className="fraco">Abrindo o plano…</p></main></>;

  const vai = (bk, n, extra = {}) => definir((x) => ({ ...x, atual: bk, passo: { ...x.passo, [bk]: n }, ...extra }));
  const abrir = (bk) => { setFala(null); setVerCanvas(false); vai(bk, passoPendente(p, bk)); };
  const b = bloco(k);
  const seguinte = () => {
    const comentario = comentar(p, passo.id);
    if (i < PASSOS[k].length - 1) { setFala(comentario); vai(k, i + 1); return; }
    // fim do bloco: só conta como concluído se foi de fato começado
    // parceiro é opcional: há plano que é só do médico
    const contou = k === 'parceiros' || blocoComecou(p, k);
    // “concluído” é ter passado por tudo; o que ficou em branco aparece no fim e na tela do plano
    const novo = contou && !p.done[k];
    const done = contou ? { ...p.done, [k]: true } : p.done;
    const prox = BLOCOS.find((x) => x.n > b.n && !done[x.k]) ?? BLOCOS.find((x) => !done[x.k]);
    if (novo) { definir((x) => ({ ...troca(x, 'done', done), passo: { ...x.passo, [k]: 0 } })); setFesta({ b, prox, comentario }); return; }
    setFala(comentario);
    if (prox && prox.k !== k) vai(prox.k, passoPendente(p, prox.k)); else ir(`plano/${id}`);
  };
  const volta = () => {
    setFala(null);
    if (i > 0) vai(k, i - 1);
    else { const ant = BLOCOS[b.n - 2]; if (ant) vai(ant.k, PASSOS[ant.k].length - 1); }
  };
  const depoisDaFesta = () => {
    const { prox, comentario } = festa;
    setFesta(null);
    if (prox) { setFala(comentario); vai(prox.k, passoPendente(p, prox.k)); } else ir(`plano/${id}`);
  };
  const nome = `${p.promessa.nome.trim() || 'Plano novo'}, ${p.jornada.meses || '6'} ${p.jornada.meses === '1' ? 'mês' : 'meses'}`;
  const prontos = blocosProntos(p);
  const brancos = pendencias(p).length;
  const curtos = passo.f.filter((f) => f.tipo === 'n');
  const outros = passo.f.filter((f) => f.tipo !== 'n');
  // mantém a ordem da especificação, mas números vizinhos dividem a linha
  const numerosPrimeiro = passo.f.findIndex((f) => f.tipo === 'n') === 0;
  const campos = (l) => l.map((f) => <Campo key={f.c} p={p} f={f} mudar={mudar} definir={definir} />);
  const grade = curtos.length > 0 && <div className="numeros">{campos(curtos)}</div>;

  return (
    <div className="conversa">
      <Topo meio={<><button type="button" className="nome-topo" title="Mudar o nome do plano" onClick={() => { setFala(null); setVerCanvas(false); vai('plano', indiceDoPasso('plano', 'promessa')); }}><b>{nome}</b><Pencil size={13} aria-label="Mudar o nome" /></button><Estado estado={estado} /></>}>
        <a className="lk" href="#/">Meus planos</a>
        {conta?.role === 'facilitador' && info?.mine && <a className="lk enviar" href={`#/plano/${id}/enviar`}>Enviar para o médico</a>}
        <a className="bt mini" href={`#/plano/${id}`}>Ver o plano</a>
      </Topo>
      <nav aria-label="Blocos do plano">
        <ol className="trilha">
          {BLOCOS.map((x) => {
            const est = p.done[x.k] ? 'pronto' : blocoComecou(p, x.k) ? 'meio' : '';
            return <li key={x.k} className={est}><button type="button" aria-current={x.k === k ? 'step' : undefined} onClick={() => abrir(x.k)}><i>{x.n}</i><span>{x.t}</span><span className="so-leitor">{est === 'pronto' ? ', concluído' : est === 'meio' ? ', em andamento' : ', em branco'}</span></button></li>;
          })}
        </ol>
      </nav>
      <div className="palco">
        <main className="fala">
          <div className="fala-in" key={`${k}-${i}`}>
            <div aria-live="polite">{fala && <p className={`balao ${fala.tom}`}>{fala.texto}</p>}</div>
            <p className="onde">Bloco {b.n} de 7, {b.t}<span>Pergunta {i + 1} de {PASSOS[k].length}</span></p>
            <h1 ref={titulo} tabIndex={-1}>{texto(passo.t, p)}</h1>
            <p className="diz">{texto(passo.diz, p)}</p>
            <div className="andamento" aria-hidden="true"><i style={{ width: `${((i + 1) / PASSOS[k].length) * 100}%` }} /></div>
            <form className="campos" onSubmit={(e) => { e.preventDefault(); seguinte(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); seguinte(); } }}>
              {numerosPrimeiro ? <>{grade}{campos(outros)}</> : <>{campos(outros)}{grade}</>}
              {passo.nota && <p className="nota">{passo.nota}</p>}
              <div className="pe">
                <button type="button" className="bt" onClick={volta} disabled={b.n === 1 && i === 0} aria-label="Voltar"><ArrowLeft size={18} /><span>Voltar</span></button>
                <button type="button" className="bt so-celular" onClick={() => setVerCanvas(true)}>Ver o desenho</button>
                <button className="bt cheio">{i < PASSOS[k].length - 1 ? (vazioNoPasso(p, passo) ? 'Seguir e completar depois' : 'Continuar') : 'Fechar bloco'}<ArrowRight size={18} /></button>
              </div>
            </form>
          </div>
        </main>
        <aside className={`vivo-c ${verCanvas ? 'aberto' : ''}`} aria-label="O plano até agora">
          <div className="vivo-t"><Arcos prontos={BLOCOS.map((x) => !!p.done[x.k])} ativo={b.n - 1} /><p><b>{prontos < 7 ? `${prontos} de 7 blocos` : brancos ? `Falta${brancos > 1 ? 'm' : ''} ${brancos} resposta${brancos > 1 ? 's' : ''}` : 'Plano completo'}</b><span>Toque num bloco para ir até ele</span></p><button type="button" className="bt mini so-celular" onClick={() => setVerCanvas(false)}>Fechar</button></div>
          <Balanca p={p} />
          <Canvas p={p} vivo ativo={k} aoClicar={abrir} />
          <Jornada p={p} mini />
        </aside>
      </div>
      <Janela titulo={festa?.prox ? `${festa.b.t} concluído` : 'Seu plano está desenhado'} aberta={!!festa} aoFechar={depoisDaFesta}>
        {festa && (
          <div className="festa">
            <Arcos prontos={BLOCOS.map((x) => !!p.done[x.k])} animar />
            <p>{festa.prox ? `${prontos} de 7. Agora: ${festa.prox.t}. ${festa.prox.q}` : brancos ? `Você passou pelos 7 blocos. ${brancos > 1 ? `Ficaram ${brancos} respostas em branco` : 'Ficou uma resposta em branco'}: eu mostro quais são na próxima tela, com o documento, o roteiro e o checklist.` : 'Os 7 blocos estão completos. Agora você tem o documento do plano, o roteiro da consulta e o checklist do que falta resolver para começar.'}</p>
            <button className="bt cheio" autoFocus onClick={depoisDaFesta}>{festa.prox ? `Ir para ${festa.prox.t}` : 'Ver meu plano'}</button>
          </div>
        )}
      </Janela>
      <Conflito conflito={conflito} resolver={resolver} />
    </div>
  );
}
