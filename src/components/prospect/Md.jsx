import React from 'react';

// Texto curto dos roteiros: **negrito**, *itálico* e linhas começando com "- " viram lista.
const inline = (s) => String(s).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, i) => {
  if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>;
  if (/^\*[^*]+\*$/.test(p)) return <em key={i}>{p.slice(1, -1)}</em>;
  return <React.Fragment key={i}>{p}</React.Fragment>;
});

const SIZE = { sm: 'space-y-1 text-sm text-foreground/80', lg: 'max-w-[68ch] space-y-3 text-[17px] leading-relaxed text-foreground' };

export default function Md({ text, className = '', size = 'sm' }) {
  const lines = String(text || '').split('\n');
  const out = [];
  let list = [];
  const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`} className={`ml-5 list-disc ${size === 'lg' ? 'space-y-2.5' : 'space-y-0.5'}`}>{list.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>); list = []; } };
  lines.forEach((ln, i) => {
    if (/^\s*-\s+/.test(ln)) list.push(ln.replace(/^\s*-\s+/, ''));
    else { flush(); if (ln.trim()) out.push(<p key={i}>{inline(ln)}</p>); }
  });
  flush();
  return <div className={`${SIZE[size]} ${className}`}>{out}</div>;
}
