import React, { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { nomeDe } from '@/lib/acoes';
import { buscar, indiceBusca } from '@/lib/busca';
import { useFlow } from '@/lib/FlowContext';

/** Campo que procura uma pessoa e devolve a ficha escolhida. */
export default function AchaPessoa({ onEscolhe, onde }) {
  const { leads } = useFlow();
  const [q, setQ] = useState('');
  const idx = useMemo(() => indiceBusca(leads), [leads]);
  const achou = useMemo(() => buscar(idx, q).slice(0, 6), [idx, q]);
  return (
    <div className="mt-2">
      <Input autoFocus className="h-9" aria-label="Procurar a pessoa" placeholder="Nome, @ ou telefone" value={q} onChange={(e) => setQ(e.target.value)} />
      {q && <ul className="mt-1 divide-y divide-border rounded-lg border border-border">{achou.length ? achou.map((l) => <li key={l.id}><button type="button" onClick={() => onEscolhe(l)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent"><span className="min-w-0 truncate font-medium">{nomeDe(l)}</span><span className="shrink-0 text-xs text-muted-foreground">{[onde(l), l.city].filter(Boolean).join(' · ')}</span></button></li>) : <li className="px-3 py-2 text-sm text-muted-foreground">Ninguém com esse nome.</li>}</ul>}
    </div>
  );
}
