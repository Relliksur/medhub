import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { countBy, dueText, funnel, isLate, isOpen, sortByNext } from '@/lib/flow';

const Pill = ({ children }) => <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px]">{children}</span>;

/** Lista: uma linha por ficha, com ordenação por coluna. */
export function FlowList({ module, M, items, onOpen }) {
  const [sort, setSort] = useState({ k: 'due', d: 1 });
  const [limit, setLimit] = useState(60);
  const keys = {
    title: (i) => i.title.toLowerCase(), col: (i) => M.columns.findIndex((c) => c.id === i.col), owner: (i) => i.owner || '',
    due: (i) => (i.next ? i.next.days : 9999), src: (i) => i.src || '',
  };
  const rows = useMemo(() => [...items].sort((a, b) => { const x = keys[sort.k](a), y = keys[sort.k](b); return (x < y ? -1 : x > y ? 1 : 0) * sort.d; }), [items, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const heads = [['title', 'Pessoa'], ['col', 'Etapa'], ['owner', 'Responsável'], ['due', 'Próxima ação'], ['src', M.srcLabel]];
  return (
    <div className="mx-4 mb-4 min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-card md:mx-6">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
          <tr>
            {heads.map(([k, label]) => (
              <th key={k} className="cursor-pointer select-none px-3 py-2 font-medium" aria-sort={sort.k === k ? (sort.d > 0 ? 'ascending' : 'descending') : 'none'}
                onClick={() => setSort((s) => (s.k === k ? { k, d: -s.d } : { k, d: 1 }))}>
                {label}{sort.k === k ? (sort.d > 0 ? ' ↑' : ' ↓') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((it) => (
            <tr key={it.id} onClick={() => onOpen(it)} className="cursor-pointer border-t border-border hover:bg-muted/60">
              <td className="px-3 py-2"><div className="font-medium">{it.title}</div><div className="text-xs text-muted-foreground">{it.sub || '—'}</div></td>
              <td className="px-3 py-2"><Pill>{M.byCol[it.col].nome}</Pill></td>
              <td className="px-3 py-2 text-muted-foreground">{it.owner || '—'}</td>
              <td className={cn('px-3 py-2 text-xs', isLate(it) && 'font-semibold text-destructive')}>{it.next ? `${it.next.action} · ${dueText(it.next)}` : <span className="text-muted-foreground">—</span>}</td>
              <td className="px-3 py-2 text-muted-foreground">{it.src}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma ficha com esses filtros.</p>}
      {rows.length > limit && <div className="border-t border-border p-2 text-center"><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 60)}>Mostrar mais ({rows.length - limit})</Button></div>}
    </div>
  );
}

/** Hoje: o que precisa de ação, por urgência. */
export function FlowToday({ module, M, items, onOpen }) {
  const open = items.filter(isOpen);
  const groups = [
    ['Atrasadas', open.filter((i) => i.next && i.next.days < 0)],
    ['Hoje', open.filter((i) => i.next && i.next.days === 0)],
    ['Próximos 3 dias', open.filter((i) => i.next && i.next.days > 0 && i.next.days <= 3)],
    ['Sem próxima ação', open.filter((i) => !i.next)],
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-6 md:px-6">
      {groups.map(([label, list]) => (
        <section key={label}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">{label}<span className="rounded-full bg-muted px-2 text-xs font-normal text-muted-foreground">{list.length}</span></h3>
          {list.length === 0 ? <p className="text-sm text-muted-foreground">Nada aqui.</p> : (
            <div className="flex flex-col gap-1.5">
              {sortByNext(list).slice(0, 25).map((it) => (
                <button key={it.id} type="button" onClick={() => onOpen(it)} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-left hover:bg-muted/60">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: M.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{it.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{it.next ? it.next.action : 'Defina o próximo passo'} · {M.byCol[it.col].nome}{it.sub ? ` · ${it.sub}` : ''}</span>
                  </span>
                  <span className={cn('shrink-0 text-xs', isLate(it) ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{dueText(it.next)}</span>
                </button>
              ))}
              {list.length > 25 && <p className="text-xs text-muted-foreground">e mais {list.length - 25}. Use os filtros para refinar.</p>}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/** Métricas: funil por etapa e origem. Os números saem das mesmas fichas do quadro. */
export function FlowMetrics({ module, M, items }) {
  const fun = funnel(items, module, { [module]: M });
  const max = Math.max(1, ...fun.map((f) => f.n));
  const src = countBy(items, (i) => i.src);
  const srcMax = Math.max(1, ...src.map((s) => s[1]));
  const bar = (n, m) => <div className="h-4 flex-1 overflow-hidden rounded bg-muted"><div className="h-full rounded" style={{ width: `${Math.max(3, (n / m) * 100)}%`, backgroundColor: M.color }} /></div>;
  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-4 pb-6 md:px-6 lg:grid-cols-[3fr_2fr]">
      <section className="h-fit rounded-xl border border-border bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold">Funil por etapa</h3>
        <div className="flex flex-col gap-2">
          {fun.map((f) => (
            <div key={f.col.id} className="flex items-center gap-3 text-sm">
              <span className="w-36 shrink-0 truncate">{f.col.nome}</span>
              {bar(f.n, max)}
              <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{f.n}{f.conv != null ? ` · ${f.conv}%` : ''}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">O percentual compara cada etapa com a anterior, sobre as fichas visíveis com os filtros atuais.</p>
      </section>
      <div className="flex flex-col gap-4">
        <section className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-sm font-semibold">Por {M.srcLabel.toLowerCase()}</h3>
          <div className="flex flex-col gap-2">
            {src.slice(0, 8).map(([k, n]) => <div key={k} className="flex items-center gap-3 text-sm"><span className="w-36 shrink-0 truncate">{k}</span>{bar(n, srcMax)}<span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{n}</span></div>)}
          </div>
        </section>
        {(module === 'social' || module === 'atendimento') && (
          <section className="rounded-xl border border-border bg-muted/50 p-4">
            <h3 className="mb-1 text-sm font-semibold">Metas do dia e taxas completas</h3>
            <p className="mb-3 text-xs text-muted-foreground">Metas por conta, taxas ideais e o JP continuam na tela completa da prospecção.</p>
            <Button asChild size="sm" variant="outline"><Link to={module === 'social' ? '/prospect?tab=metas' : '/prospect?tab=sdr'}>Abrir</Link></Button>
          </section>
        )}
      </div>
    </div>
  );
}
