import React from 'react';
import { cn } from '@/lib/utils';

/** Título de tela: nome, uma linha de contexto e as ações à direita. */
export function PageHeader({ title, sub, children, className }) {
  return (
    <header className={cn('flex flex-wrap items-end justify-between gap-x-4 gap-y-3', className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

/** Escolha única em linha (visões, filtros rápidos). options: [valor, rótulo, número?] */
export function Segmented({ value, onChange, options, label, className }) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex min-w-0 max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1', className)}>
      {options.map(([id, text, n]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={cn('flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-colors', value === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {text}{n != null && <span className="text-xs tabular-nums text-muted-foreground">{n}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children, className }) {
  return (
    <div className={cn('px-6 py-10 text-center', className)}>
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export const Notice = ({ tone = 'destructive', children }) => (
  <p role="status" className={cn('rounded-lg px-3 py-2 text-sm', { destructive: 'bg-destructive/10 text-destructive', success: 'bg-success/10 text-success', warning: 'bg-warning/10 text-warning', info: 'bg-info/10 text-info' }[tone])}>{children}</p>
);
