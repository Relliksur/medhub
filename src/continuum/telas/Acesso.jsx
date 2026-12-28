// Entrar, criar a conta, recuperar a senha.
import React, { useState } from 'react';
import { api } from '../api';
import { Arcos, avisar, ir } from '../partes/base';

const TEXTO = {
  entrar: ['Entre na sua conta', 'Entrar'],
  'criar-conta': ['Crie a sua conta', 'Criar conta'],
  esqueci: ['Recuperar o acesso', 'Enviar link'],
  'nova-senha': ['Crie uma nova senha', 'Salvar nova senha'],
};

export default function Acesso({ modo, token, voltarPara = '', aoEntrar }) {
  const [f, setF] = useState({ name: '', specialty: '', email: '', password: '' });
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [titulo, acao] = TEXTO[modo];
  const campo = (k) => ({ id: k, name: k, value: f[k], onChange: (e) => { setF({ ...f, [k]: e.target.value }); setErro(''); } });
  const troca = () => { setErro(''); setEnviado(false); };

  const enviar = async (e) => {
    e.preventDefault();
    setErro(''); setEnviando(true);
    try {
      if (modo === 'esqueci') { await api('POST', '/esqueci', { email: f.email }); setEnviado(true); } else if (modo === 'nova-senha') {
        await api('POST', '/nova-senha', { token, password: f.password });
        setF({ ...f, password: '' }); avisar('Senha trocada. Entre com a nova.'); ir('entrar');
      } else {
        const c = await api('POST', modo === 'entrar' ? '/entrar' : '/cadastro', f);
        aoEntrar(c);
        ir(voltarPara);
      }
    } catch (x) { setErro(x.message); } finally { setEnviando(false); }
  };
  const nova = modo !== 'entrar';

  return (
    <main className="acesso">
      <section className="acesso-marca">
        <Arcos animar />
        <h1>Continuum<i /></h1>
        <p>O cuidado que continua depois da consulta.</p>
      </section>
      <section className="acesso-form">
        <h2>{titulo}</h2>
        {enviado ? (
          <p role="status">Se houver uma conta com <b>{f.email}</b>, o link chega em instantes e vale por 1 hora. Olhe também a caixa de spam.</p>
        ) : (
          <form onSubmit={enviar}>
            {modo === 'criar-conta' && (
              <>
                <div className="campo"><label htmlFor="name">Como você assina</label><input {...campo('name')} required minLength={2} maxLength={120} autoComplete="name" placeholder="Dra. Ana Souza" /></div>
                <div className="campo"><label htmlFor="specialty">Especialidade e cidade<small>opcional</small></label><input {...campo('specialty')} maxLength={120} placeholder="Ortopedia, Campinas" /></div>
              </>
            )}
            {modo !== 'nova-senha' && <div className="campo"><label htmlFor="email">E-mail</label><input {...campo('email')} type="email" required maxLength={254} autoComplete="email" inputMode="email" /></div>}
            {modo !== 'esqueci' && (
              <div className="campo"><label htmlFor="password">{modo === 'nova-senha' ? 'Nova senha' : 'Senha'}</label>
                <span className="senha"><input {...campo('password')} type={ver ? 'text' : 'password'} required minLength={nova ? 8 : 1} maxLength={128} autoComplete={nova ? 'new-password' : 'current-password'} aria-describedby={nova ? 'senha-j' : undefined} /><button type="button" onClick={() => setVer(!ver)} aria-pressed={ver}>{ver ? 'Esconder' : 'Mostrar'}</button></span>
                {nova && <p id="senha-j" className="ajuda">Pelo menos 8 caracteres.</p>}
              </div>
            )}
            {erro && <p className="alerta" role="alert">{erro}</p>}
            <button className="bt cheio largo" disabled={enviando}>{enviando ? 'Um instante…' : acao}</button>
          </form>
        )}
        <p className="acesso-links" onClick={troca}>
          {modo === 'entrar' ? <><a className="bt" href="#/criar-conta">Criar minha conta</a><a href="#/esqueci">Esqueci a senha</a></> : <a href="#/entrar">Já tenho conta</a>}
        </p>
        {modo === 'criar-conta' && <p className="fraco pequeno">Seus planos ficam só na sua conta. Não escreva nome nem dados que identifiquem um paciente.</p>}
      </section>
    </main>
  );
}
