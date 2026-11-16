import React from 'react';

// Texto curto dos roteiros: **negrito**, *itálico* e linhas começando com "- " viram lista.
const inline = (s) => String(s).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, i) => {
  if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>;
  if (/^\*[^*]+\*$/.test(p)) return <em key={i}>{p.slice(1, -1)}</em>;
  return <React.Fragment key={i}>{p}</React.Fragment>;
});

export default function Md({ text, className = '' }) {
  const lines = String(text || '').split('\n');
  const out = [];
  let list = [];
  const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`} className="ml-4 list-disc space-y-0.5">{list.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>); list = []; } };
  lines.forEach((ln, i) => {
    if (/^\s*-\s+/.test(ln)) list.push(ln.replace(/^\s*-\s+/, ''));
    else { flush(); if (ln.trim()) out.push(<p key={i}>{inline(ln)}</p>); }
  });
  flush();
  return <div className={`space-y-1 text-sm text-slate-700 ${className}`}>{out}</div>;
}
