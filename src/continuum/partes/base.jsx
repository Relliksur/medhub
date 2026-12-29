import React, { useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { BLOCOS } from '../engine/plano';

// A marca do Continuum: arcos que se completam. Cada bloco concluído desenha um dos 7.
export function Arcos({ prontos = 7, ativo = -1, className = '', animar = false }) {
  const feito = (i) => (Array.isArray(prontos) ? prontos[i] : i < prontos);
  return (
    <svg className={`arcos ${animar ? 'animar' : ''} ${className}`} viewBox="0 0 200 106" aria-hidden="true">
      {BLOCOS.map((b, i) => {
        const r = 94 - i * 12;
        return <path key={b.k} className={feito(i) ? 'feito' : i === ativo ? 'ativo' : ''} style={{ '--i': i, '--c': Math.PI * r }} d={`M${100 - r} 100A${r} ${r} 0 0 1 ${100 + r} 100`} />;
      })}
      <circle cx="100" cy="100" r="5" />
    </svg>
  );
}

export const ir = (caminho) => { window.location.hash = `#/${caminho}`; };
export const Marca = ({ para = '' }) => <a className="marca" href={`#/${para}`} aria-label="Continuum, ir para meus planos">Continuum<i /></a>;

// Claro ou escuro. Sem escolha, segue o aparelho.
export const temaAtual = () => document.documentElement.dataset.tema || 'auto';
export function mudaTema(t) {
  if (t === 'auto') delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = t;
  try { localStorage.setItem('ct.tema', t); } catch { /* vale só agora */ }
}
const escuroAgora = () => { const t = temaAtual(); return t === 'auto' ? window.matchMedia('(prefers-color-scheme: dark)').matches : t === 'escuro'; };
export function BotaoTema() {
  const [esc, setEsc] = useState(escuroAgora);
  const troca = () => { mudaTema(esc ? 'claro' : 'escuro'); setEsc(!esc); };
  return <button type="button" className="tema" onClick={troca} aria-label={esc ? 'Mudar para o modo claro' : 'Mudar para o modo escuro'} title={esc ? 'Modo claro' : 'Modo escuro'}>{esc ? <Sun size={19} /> : <Moon size={19} />}</button>;
}

export function Topo({ meio, children, marcaPara = '' }) {
  return <header className="topo"><Marca para={marcaPara} />{meio && <div className="topo-meio">{meio}</div>}<nav className="topo-acoes" aria-label="Menu">{children}<BotaoTema /></nav></header>;
}
export const MenuGeral = ({ atual }) => (
  <>
    {[['', 'Meus planos'], ['como-funciona', 'Como funciona'], ['conta', 'Minha conta']].map(([h, t]) => <a key={h} className="lk" href={`#/${h}`} aria-current={atual === h ? 'page' : undefined}>{t}</a>)}
  </>
);

// ---------- recados rápidos ----------
let empurra = () => {};
export const avisar = (texto) => empurra(texto);
export function Avisos() {
  const [t, setT] = useState('');
  useEffect(() => { let id; empurra = (x) => { setT(x); clearTimeout(id); id = setTimeout(() => setT(''), 2600); }; return () => clearTimeout(id); }, []);
  return <div className={`aviso ${t ? 'on' : ''}`} role="status">{t}</div>;
}

export function Janela({ titulo, aberta, aoFechar, children }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (aberta && !d.open) d.showModal(); if (!aberta && d.open) d.close(); }, [aberta]);
  return (
    <dialog ref={ref} className="janela" onCancel={(e) => { e.preventDefault(); aoFechar?.(); }} aria-label={titulo}>
      {aberta && <><h2>{titulo}</h2>{children}</>}
    </dialog>
  );
}

// Apagar pede confirmação no próprio botão.
export function BotaoConfirma({ rotulo, confirma = 'Confirmar', aoConfirmar, className = '' }) {
  const [arm, setArm] = useState(false);
  useEffect(() => { if (!arm) return undefined; const id = setTimeout(() => setArm(false), 4000); return () => clearTimeout(id); }, [arm]);
  return <button type="button" className={`bt ${arm ? 'perigo' : ''} ${className}`} onClick={() => (arm ? aoConfirmar() : setArm(true))}>{arm ? confirma : rotulo}</button>;
}

export async function copiar(texto, recado) {
  try { await navigator.clipboard.writeText(texto); } catch {
    const a = document.createElement('textarea'); a.value = texto; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.append(a); a.select();
    const ok = document.execCommand('copy'); a.remove();
    if (!ok) { avisar('Este navegador bloqueou a cópia'); return; }
  }
  avisar(recado || 'Copiado');
}
export function baixar(nome, dados) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([dados], { type: 'application/json' }));
  a.download = nome; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const nomeArquivo = (p) => (p.promessa.nome || 'plano').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'plano';
export const dia = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

export function Medidor({ v, rotulo }) {
  return <div className={`medidor ${v < 50 ? 'baixo' : ''}`} role="img" aria-label={`${rotulo ? `${rotulo}: ` : ''}${v} de 100`}><i style={{ width: `${Math.min(100, v)}%` }} /></div>;
}
