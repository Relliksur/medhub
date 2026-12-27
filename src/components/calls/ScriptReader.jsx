import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Md from '@/components/prospect/Md';
import { cn } from '@/lib/utils';

export const sectionsOf = (s) => (Array.isArray(s) ? s : s?.secoes || s?.sections || []).filter((x) => x?.t || x?.x);
const plain = (t) => String(t || '').replace(/^\d+[.)]\s*/, '');

/** Roteiro para ler durante a ligação: uma etapa por vez em letra grande, ou tudo de uma vez. Setas do teclado mudam a etapa. */
export default function ScriptReader({ sections, id, keys = false }) {
  const [i, setI] = useState(0);
  const [all, setAll] = useState(false);
  useEffect(() => { setI(0); }, [id]);
  const n = sections.length;
  useEffect(() => {
    if (!keys || all) return undefined;
    const on = (e) => {
      if (e.target.closest?.('input, textarea, select, [role=dialog]')) return;
      if (e.key === 'ArrowRight') setI((x) => Math.min(n - 1, x + 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [keys, all, n]);
  if (!n) return null;
  const at = Math.min(i, n - 1);
  const s = sections[at];
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <ol className="flex flex-wrap gap-1.5">
          {sections.map((x, k) => (
            <li key={k}><button type="button" aria-current={!all && k === at ? 'step' : undefined} onClick={() => { setAll(false); setI(k); }}
              className={cn('rounded-full border px-3 py-1 text-[13px] transition-colors', !all && k === at ? 'border-primary/40 bg-primary/10 font-medium text-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>{plain(x.t) || `Etapa ${k + 1}`}</button></li>
          ))}
        </ol>
        {n > 1 && <button type="button" className="shrink-0 py-1 text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setAll(!all)}>{all ? 'Uma etapa por vez' : 'Ver tudo'}</button>}
      </div>
      {all ? (
        <div className="mt-5 space-y-7">{sections.map((x, k) => <section key={k}><h3 className="text-sm font-semibold text-muted-foreground">{plain(x.t)}</h3><Md text={x.x} size="lg" className="mt-2" /></section>)}</div>
      ) : (
        <>
          <div className="mt-5 min-h-[11rem]" aria-live="polite"><Md text={s.x} size="lg" /></div>
          {n > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
              <Button variant="ghost" size="sm" disabled={at === 0} onClick={() => setI(at - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Anterior</Button>
              <span className="text-xs tabular-nums text-muted-foreground">{at + 1} de {n}</span>
              <Button variant="ghost" size="sm" disabled={at === n - 1} onClick={() => setI(at + 1)}>Próxima<ChevronRight className="ml-1 h-4 w-4" /></Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
