// Um plano aberto na tela: carrega, muda na hora e grava sozinho.
// Garantias: a mudança vai primeiro para o navegador (se a aba fechar ou a internet cair, nada se
// perde) e o servidor só aceita a gravação se ninguém tiver mudado o plano em outro lugar.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { normalizar, troca } from './engine/plano';

const ESPERA = 800;
const chave = (id) => `ct.rascunho.${id}`;
const guarda = (id, v) => { try { if (v) localStorage.setItem(chave(id), JSON.stringify(v)); else localStorage.removeItem(chave(id)); } catch { /* sem armazenamento: segue só com o servidor */ } };
// gravações que continuam depois que a tela fechou: quem abrir o mesmo plano espera por elas
const pendentes = new Map();
const le = (id) => { try { return JSON.parse(localStorage.getItem(chave(id))); } catch { return null; } };
export function limparRascunhos() { try { Object.keys(localStorage).filter((k) => k.startsWith('ct.rascunho.')).forEach((k) => localStorage.removeItem(k)); } catch { /* nada a limpar */ } }

export function usePlano(id) {
  const [plano, setPlano] = useState(null);
  const [erro, setErro] = useState(null);
  const [estado, setEstado] = useState('salvo'); // salvo | salvando | offline | conflito
  const [conflito, setConflito] = useState(null);
  const [info, setInfo] = useState(null); // de quem é, quem ajuda, convite em aberto
  const r = useRef({ data: null, rev: 0, sujo: false, gravando: null, timer: 0, parado: false });

  const gravar = useCallback(async () => {
    const s = r.current;
    clearTimeout(s.timer); s.timer = 0;
    if (s.gravando) { await s.gravando; if (!r.current.sujo) return; }
    if (!s.sujo || s.parado || !s.data) return;
    s.sujo = false;
    setEstado('salvando');
    const enviado = s.data;
    s.gravando = api('PUT', `/planos/${id}`, { data: enviado, rev: s.rev }).then(
      (x) => { s.rev = x.rev; if (s.sujo) guarda(id, { data: s.data, rev: s.rev }); else { guarda(id, null); setEstado('salvo'); } },
      (e) => {
        s.sujo = true;
        if (e.status === 409 && e.corpo?.plano) { s.parado = true; setConflito(e.corpo.plano); setEstado('conflito'); return; }
        setEstado('offline');
        if (e.status === 0 || e.status >= 500 || e.status === 429) s.timer = setTimeout(gravar, 6000);
      },
    ).finally(() => { s.gravando = null; });
    await s.gravando;
    if (r.current.sujo && !s.parado && !s.timer) s.timer = setTimeout(gravar, ESPERA);
  }, [id]);

  const definir = useCallback((novo) => {
    const s = r.current;
    const data = typeof novo === 'function' ? novo(s.data) : novo;
    if (data === s.data) return;
    s.data = data;
    s.sujo = true;
    guarda(id, { data, rev: s.rev });
    setPlano(data);
    if (!s.parado) { setEstado('salvando'); clearTimeout(s.timer); s.timer = setTimeout(() => { s.timer = 0; gravar(); }, ESPERA); }
  }, [id, gravar]);

  // mudar('promessa.nome', 'Programa X'): também tira o selo "Confirmar" do campo
  const mudar = useCallback((caminho, valor) => definir((p) => {
    const n = troca(p, caminho, valor);
    return p.confirmar.includes(caminho) ? { ...n, confirmar: p.confirmar.filter((c) => c !== caminho) } : n;
  }), [definir]);

  useEffect(() => {
    let vivo = true;
    const s = { data: null, rev: 0, sujo: false, gravando: null, timer: 0, parado: false };
    r.current = s;
    setPlano(null); setErro(null); setConflito(null); setEstado('salvo');
    Promise.resolve(pendentes.get(id)).then(() => api('GET', `/planos/${id}`)).then((x) => {
      if (!vivo) return;
      x.data = normalizar(x.data); // durante uma publicação, o servidor pode responder no formato anterior
      s.data = x.data; s.rev = x.rev;
      setInfo({ mine: x.mine, dono: x.dono, mentor: x.mentor, convite: x.convite });
      const rasc = le(id);
      if (rasc?.data) {
        const data = normalizar(rasc.data);
        const igual = JSON.stringify(data) === JSON.stringify(x.data);
        if (igual) guarda(id, null);
        else if (rasc.rev === x.rev) { s.data = data; s.sujo = true; setTimeout(gravar); }
        else { s.data = data; s.sujo = true; s.parado = true; setConflito(x); setEstado('conflito'); }
      }
      setPlano(s.data);
    }, (e) => vivo && setErro(e));
    const volta = () => gravar();
    // fechando a aba: última tentativa, sem esperar resposta (o rascunho local cobre se falhar)
    const fecha = () => {
      if (!s.sujo || s.parado || s.gravando) return;
      const body = { data: s.data, rev: s.rev };
      if (JSON.stringify(body).length < 60000) api('PUT', `/planos/${id}`, body, { keepalive: true }).then((x) => { s.rev = x.rev; s.sujo = false; guarda(id, null); }, () => {});
    };
    window.addEventListener('online', volta);
    window.addEventListener('pagehide', fecha);
    return () => { vivo = false; window.removeEventListener('online', volta); window.removeEventListener('pagehide', fecha); clearTimeout(s.timer); s.timer = 0; if ((s.sujo && !s.parado) || s.gravando) { const g = gravarSolto(id, s).finally(() => { if (pendentes.get(id) === g) pendentes.delete(id); }); pendentes.set(id, g); } };
  }, [id, gravar]);

  const resolver = useCallback((manterMeu) => {
    const s = r.current;
    if (!conflito) return;
    s.rev = conflito.rev; s.parado = false;
    if (!manterMeu) { s.data = conflito.data; s.sujo = false; setPlano(conflito.data); guarda(id, null); setEstado('salvo'); }
    setConflito(null);
    if (manterMeu) gravar();
  }, [conflito, id, gravar]);

  return { info, setInfo, plano, erro, estado, conflito, mudar, definir, gravar, resolver };
}

// Saiu da tela com mudança pendente: grava em segundo plano.
async function gravarSolto(id, s) {
  if (s.gravando) await s.gravando;
  if (!s.sujo || s.parado) return;
  s.sujo = false;
  try { await api('PUT', `/planos/${id}`, { data: s.data, rev: s.rev }); guarda(id, null); } catch { /* o rascunho fica no navegador e entra na próxima abertura */ }
}
