import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../api';
import { brl } from '../engine/plano';
import { Arcos, avisar, baixar, BotaoConfirma, dia, MenuGeral, nomeArquivo, Topo, ir } from '../partes/base';

export default function Planos({ conta }) {
  const [l, setL] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => { setErro(''); api('GET', '/planos').then(setL, (e) => setErro(e.message)); }, []);
  useEffect(carregar, [carregar]);
  const faz = (f, recado) => async () => { try { await f(); if (recado) avisar(recado); carregar(); } catch (e) { avisar(e.message); } };
  const duplicar = (id) => faz(async () => { const x = await api('GET', `/planos/${id}`); x.data.promessa.nome = `${x.data.promessa.nome || 'Plano'} (cópia)`; await api('POST', '/planos', { data: x.data }); }, 'Plano duplicado');
  const arquivo = (id) => faz(async () => { const x = await api('GET', `/planos/${id}`); baixar(`${nomeArquivo(x.data)}.json`, JSON.stringify({ tipo: 'canvas-continuum', versao: 2, plano: x.data }, null, 1)); });

  return (
    <>
      <Topo><MenuGeral atual="" /></Topo>
      <main className="pagina">
        <div className="cabeca"><h1>Meus planos</h1>{l?.length > 0 && <a className="bt cheio" href="#/novo"><Plus size={18} />Novo plano</a>}</div>
        {erro && <p className="alerta">{erro} <button className="lk" onClick={carregar}>Tentar de novo</button></p>}
        {l === null && !erro && <p className="fraco" aria-busy="true">Abrindo seus planos…</p>}
        {l?.length === 0 && (
          <section className="vazio">
            <Arcos prontos={0} />
            <h2>Seu primeiro plano começa com uma pergunta</h2>
            <p>Você responde a uma pergunta por vez. O Continuum organiza as suas respostas, faz as contas e desenha o plano ao lado enquanto você avança. São 7 blocos, e dá para parar e voltar quando quiser.</p>
            <div className="acoes"><a className="bt cheio" href="#/novo">Começar meu plano</a><a className="bt" href="#/exemplo">Ver um plano pronto</a></div>
          </section>
        )}
        {l?.length > 0 && (
          <ul className="planos">
            {l.map((p) => (
              <li key={p.id}>
                <a className="plano-c" href={`#/plano/${p.id}${p.done < 7 ? '/conversa' : ''}`}>
                  <Arcos prontos={p.done} />
                  <span><b>{p.name || 'Plano sem nome'}</b><small>{p.done === 7 ? 'Plano completo' : `${p.done} de 7 blocos`}{p.price > 0 ? ` · ${brl(p.price)}` : ''}</small><small>{!p.mine ? `De ${p.dono}` : p.convite ? `Convite enviado para ${p.convite}` : `Mexido em ${dia(p.updated_at)}`}</small></span>
                </a>
                <div className="plano-a">
                  <button className="bt mini" onClick={() => ir(`plano/${p.id}${p.done < 7 ? '/conversa' : ''}`)}>{p.done < 7 ? 'Continuar' : 'Abrir'}</button>
                  {conta.role === 'facilitador' && p.mine && <button className="bt mini" onClick={() => ir(`plano/${p.id}/enviar`)}>{p.convite ? 'Reenviar convite' : 'Enviar para o médico'}</button>}
                  <button className="bt mini fino" onClick={duplicar(p.id)}>Duplicar</button>
                  <button className="bt mini fino" onClick={arquivo(p.id)}>Baixar</button>
                  <BotaoConfirma className="mini fino" rotulo={p.mine ? 'Excluir' : 'Sair do plano'} confirma={p.mine ? 'Excluir mesmo?' : 'Sair mesmo?'} aoConfirmar={faz(() => api('DELETE', `/planos/${p.id}`), p.mine ? 'Plano excluído' : 'Você saiu do plano')} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {l?.length > 0 && <p className="fraco pequeno">Conta de {conta.name}.</p>}
      </main>
    </>
  );
}
