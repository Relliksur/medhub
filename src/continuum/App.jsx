// Canvas Continuum: sistema de planos de acompanhamento. Página separada do CRM.
// Endereços depois do #: funcionam com o site estático e não vão parar no registro do servidor.
import React, { useCallback, useEffect, useState } from 'react';
import { api, quandoPerderSessao } from './api';
import { Avisos } from './partes/base';
import Acesso from './telas/Acesso';
import Planos from './telas/Planos';
import Novo from './telas/Novo';
import Conversa from './telas/Conversa';
import Pronto, { Exemplo } from './telas/Pronto';
import Conta from './telas/Conta';
import Convite from './telas/Convite';
import ComoFunciona from './telas/ComoFunciona';

const lerRota = () => (window.location.hash.replace(/^#\/?/, '') || '').split('/').map(decodeURIComponent);

const ABERTAS = ['entrar', 'criar-conta', 'esqueci', 'nova-senha'];

export default function App() {
  const [rota, setRota] = useState(lerRota);
  const [conta, setConta] = useState(undefined); // undefined: ainda não sei; null: fora
  const [falha, setFalha] = useState(false);

  useEffect(() => {
    const f = () => { setRota(lerRota()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    quandoPerderSessao(() => setConta(null));
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const carregar = useCallback(() => {
    setFalha(false);
    api('GET', '/eu').then(setConta, (e) => (e.status === 401 ? setConta(null) : setFalha(true)));
  }, []);
  useEffect(carregar, [carregar]);

  const [tela, id, aba] = rota;
  let corpo;
  if (falha) corpo = <main className="centro"><h1>Sem conexão</h1><p className="fraco">Não consegui abrir a sua conta agora.</p><button className="bt cheio" onClick={carregar}>Tentar de novo</button></main>;
  else if (conta === undefined) corpo = <main className="centro" aria-busy="true"><p className="fraco">Abrindo…</p></main>;
  else if (tela === 'convite') corpo = <Convite token={id} conta={conta} aoEntrar={setConta} />;
  else if (tela === 'nova-senha') corpo = <Acesso modo="nova-senha" token={id} aoEntrar={setConta} />;
  else if (!conta) corpo = <Acesso modo={ABERTAS.includes(tela) ? tela : 'entrar'} voltarPara={ABERTAS.includes(tela) ? '' : rota.join('/')} aoEntrar={setConta} />;
  else if (tela === 'novo') corpo = <Novo conta={conta} />;
  else if (tela === 'plano' && id && aba === 'conversa') corpo = <Conversa key={id} id={id} conta={conta} />;
  else if (tela === 'plano' && id) corpo = <Pronto key={id} id={id} aba={aba} conta={conta} />;
  else if (tela === 'exemplo') corpo = <Exemplo aba={id} />;
  else if (tela === 'como-funciona') corpo = <ComoFunciona />;
  else if (tela === 'conta') corpo = <Conta conta={conta} aoMudar={setConta} />;
  else corpo = <Planos conta={conta} />;
  return <>{corpo}<Avisos /></>;
}
