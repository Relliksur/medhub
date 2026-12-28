// Os dois lados do convite: quem conduz o onboarding passa o plano, e o médico recebe.
import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { Arcos, avisar, copiar, ir, Janela } from '../partes/base';

export function Passar({ id, p, mudar, gravar, info, aberta, aoFechar, aoEnviar }) {
  const [email, setEmail] = useState(info?.convite || '');
  const [r, setR] = useState(null);
  const [erro, setErro] = useState('');
  const [indo, setIndo] = useState(false);
  useEffect(() => { if (aberta) { setR(null); setErro(''); } }, [aberta]);
  const enviar = async (e) => {
    e.preventDefault(); setErro(''); setIndo(true);
    try { await gravar(); const x = await api('POST', `/planos/${id}/convite`, { email }); setR(x); aoEnviar?.(x.email); } catch (x) { setErro(x.message); } finally { setIndo(false); }
  };
  const nome = p.meta.medico.trim();
  const texto = r && `${nome ? `${nome}, ` : ''}aqui está o plano que montamos juntos${p.promessa.nome ? `: ${p.promessa.nome.trim()}` : ''}. Abra o link, crie a sua senha e ele já estará na sua conta: ${r.link}`;
  return (
    <Janela titulo={r ? 'Convite pronto' : 'Passar o plano para o médico'} aberta={aberta} aoFechar={aoFechar}>
      {r ? (
        <>
          <p>{r.enviado ? <>Mandei o e-mail para <b>{r.email}</b>. Se não chegar em instantes, peça para olhar o spam ou mande o link por aqui.</> : <>O e-mail não saiu agora, mas o convite vale. Mande o link pelo WhatsApp.</>}</p>
          <div className="acoes"><a className="bt cheio" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">Mandar no WhatsApp</a><button className="bt" onClick={() => copiar(r.link, 'Link copiado')}>Copiar o link</button><button className="bt fino" onClick={aoFechar}>Fechar</button></div>
          <p className="fraco pequeno">O link vale por 14 dias e só funciona uma vez, para esse e-mail.</p>
        </>
      ) : (
        <form onSubmit={enviar}>
          <p className="fraco">O médico cria a senha dele e o plano passa para a conta dele. Você continua vendo e podendo ajudar.</p>
          <div className="campo"><label htmlFor="cv-n">Nome do médico</label><input id="cv-n" maxLength={120} value={p.meta.medico} onChange={(e) => mudar('meta.medico', e.target.value)} placeholder="Dr. João Lima" /></div>
          <div className="campo"><label htmlFor="cv-e">E-mail do médico</label><input id="cv-e" type="email" required maxLength={254} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          {erro && <p className="alerta" role="alert">{erro}</p>}
          <div className="acoes"><button className="bt cheio" disabled={indo}>{indo ? 'Enviando…' : 'Enviar convite'}</button><button type="button" className="bt" onClick={aoFechar}>Cancelar</button></div>
        </form>
      )}
    </Janela>
  );
}

export default function Convite({ token, conta, aoEntrar }) {
  const [c, setC] = useState(null);
  const [erro, setErro] = useState('');
  const [f, setF] = useState({ name: '', specialty: '', password: '' });
  const [indo, setIndo] = useState(false);
  const [falha, setFalha] = useState(false);
  useEffect(() => { api('GET', `/convites/${encodeURIComponent(token || '')}`).then((x) => { setC(x); setF({ name: x.medico, specialty: x.esp, password: '' }); }, (e) => { setErro(e.message); setFalha(true); }); }, [token]);
  const logado = !!conta && conta.email === c?.email;
  const aceitar = async (e) => {
    e.preventDefault(); setErro(''); setIndo(true);
    try { const r = await api('POST', `/convites/${encodeURIComponent(token)}`, logado ? {} : f); aoEntrar(r.conta); ir(`plano/${r.plano}`); avisar('O plano já está na sua conta'); } catch (x) { setErro(x.message); setIndo(false); }
  };
  const campo = (k) => ({ id: `ac-${k}`, value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  if (falha) return <main className="centro"><h1>Convite não encontrado</h1><p className="fraco">{erro}</p><a className="bt cheio" href="#/">Ir para o Continuum</a></main>;
  if (!c) return <main className="centro" aria-busy="true"><p className="fraco">Abrindo o convite…</p></main>;
  return (
    <main className="acesso">
      <section className="acesso-marca"><Arcos animar /><h1>Continuum<i /></h1><p>O cuidado que continua depois da consulta.</p></section>
      <section className="acesso-form">
        <h2>{c.plano || 'Seu plano de acompanhamento'}</h2>
        <p>{c.de} montou este plano com você e está passando ele para a sua conta. {c.de} continua com acesso, para ajudar.</p>
        <form onSubmit={aceitar}>
          <div className="campo"><label htmlFor="ac-email">E-mail</label><input id="ac-email" type="email" autoComplete="username" value={c.email} readOnly /></div>
          {!logado && !c.temConta && <div className="campo"><label htmlFor="ac-name">Como você assina</label><input {...campo('name')} required minLength={2} maxLength={120} autoComplete="name" placeholder="Dr. João Lima" /></div>}
          {!logado && !c.temConta && <div className="campo"><label htmlFor="ac-specialty">Especialidade e cidade<small>opcional</small></label><input {...campo('specialty')} maxLength={120} /></div>}
          {!logado && <div className="campo"><label htmlFor="ac-password">{c.temConta ? 'Sua senha' : 'Crie uma senha'}</label><input {...campo('password')} type="password" required minLength={c.temConta ? 1 : 8} maxLength={128} autoComplete={c.temConta ? 'current-password' : 'new-password'} />{!c.temConta && <p className="ajuda">Pelo menos 8 caracteres.</p>}</div>}
          {erro && <p className="alerta" role="alert">{erro}</p>}
          <button className="bt cheio largo" disabled={indo}>{indo ? 'Um instante…' : logado || c.temConta ? 'Receber o plano' : 'Criar conta e receber o plano'}</button>
        </form>
        {c.temConta && !logado && <p className="acesso-links"><a href="#/esqueci">Esqueci a senha</a></p>}
      </section>
    </main>
  );
}
