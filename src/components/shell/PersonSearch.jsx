import React, { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Command as Cmdk } from 'cmdk';
import { CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useFlow } from '@/lib/FlowContext';
import { placement } from '@/lib/flow';
import { PHASE } from '@/lib/prospect';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const MAX = 12;

/** Acha qualquer pessoa pelo nome, @, telefone ou cidade e abre a ficha dela. */
export default function PersonSearch({ onClose }) {
  const { leads, lic, mods, openLead } = useFlow();
  const [q, setQ] = useState('');
  const index = useMemo(() => (leads || []).map((l) => ({ l, text: norm([l.full_name, l.name, l.handle, l.city, l.specialty].join(' ')), tel: `${l.sdr_phone || ''} ${l.whatsapp || ''}`.replace(/[^\d ]/g, '') })), [leads]);
  const hits = useMemo(() => {
    const words = norm(q).replace(/^@/, '').split(/\s+/).filter(Boolean);
    const digits = q.replace(/\D/g, '');
    if (!words.length) return [];
    return index.filter((x) => words.every((w) => x.text.includes(w)) || (digits.length >= 4 && x.tel.includes(digits)));
  }, [q, index]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="top-[12%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0 [&>button]:hidden">
        <DialogTitle className="sr-only">Buscar pessoa</DialogTitle>
        <Cmdk shouldFilter={false} label="Buscar pessoa" className="[&_[cmdk-input]]:h-14 [&_[cmdk-input]]:text-base">
          <CommandInput placeholder="Nome, @, telefone ou cidade" value={q} onValueChange={setQ} autoFocus />
          <CommandList className="max-h-[60vh] p-2">
            {!leads && <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando as fichas…</p>}
            {leads && !q && <p className="p-4 text-sm text-muted-foreground">Digite para procurar entre {leads.length.toLocaleString('pt-BR')} pessoas.</p>}
            {leads && q && !hits.length && <p className="p-4 text-sm text-muted-foreground">Ninguém encontrado com “{q}”.</p>}
            {hits.slice(0, MAX).map(({ l }) => {
              const at = placement(l, lic, undefined, mods);
              return (
                <CommandItem key={l.id} value={l.id} onSelect={() => { openLead(l); onClose(); }} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5">
                  <span className="min-w-0"><span className="block truncate text-sm font-medium">{l.full_name || l.name || `@${l.handle}`}</span><span className="block truncate text-xs text-muted-foreground">{[l.handle && `@${l.handle}`, l.specialty, l.city].filter(Boolean).join(' · ') || l.sdr_phone}</span></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{at ? `${mods[at.module].name} · ${mods[at.module].byCol[at.col]?.nome}` : PHASE[l.phase]?.nome || ''}</span>
                </CommandItem>
              );
            })}
            {hits.length > MAX && <p className="px-3 py-2 text-xs text-muted-foreground">Mais {hits.length - MAX} pessoas. Digite mais para refinar.</p>}
          </CommandList>
        </Cmdk>
      </DialogContent>
    </Dialog>
  );
}
