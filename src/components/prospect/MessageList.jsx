import React, { useMemo, useState } from 'react';
import { Copy, Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { Empty } from '@/components/shell/Page';
import { TEMPLATE_GROUPS } from '@/lib/prospect-defaults';
import { bubbles } from '@/lib/prospect-templates';
import { cn } from '@/lib/utils';

/** Mensagens prontas de um canal, por momento da conversa, com o texto inteiro à vista. */
export default function MessageList({ templates, channel, onEdit, onNew }) {
  const { toast } = useToast();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const all = useMemo(() => templates.filter((t) => t.kind === 'msg' && (channel === 'whatsapp') === (t.channel === 'whatsapp')), [templates, channel]);
  const needle = q.trim().toLowerCase();
  const shown = all.filter((t) => (!group || t.group === group) && (!needle || `${t.name} ${t.body} ${t.notes || ''}`.toLowerCase().includes(needle)));
  const groups = TEMPLATE_GROUPS.filter((g) => all.some((t) => t.group === g.id));
  const copy = (t) => navigator.clipboard?.writeText(bubbles(t.body).join('\n')).then(() => toast({ title: 'Mensagem copiada' })).catch(() => {});
  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr]">
      <div className="min-w-0">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar mensagem" aria-label="Buscar mensagem" />
        <ul className="mt-3 flex gap-1 overflow-x-auto md:flex-col">
          {[{ id: '', nome: 'Todas' }, ...groups].map((g) => (
            <li key={g.id} className="shrink-0"><button type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={cn('flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm', group === g.id ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground')}>{g.nome}<span className="text-xs tabular-nums text-muted-foreground">{g.id ? all.filter((t) => t.group === g.id).length : all.length}</span></button></li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => onNew(group || groups[0]?.id)}><Plus className="mr-1 h-4 w-4" />Nova mensagem</Button>
      </div>
      <div className="min-w-0 space-y-8">
        {shown.length === 0 && <Empty title="Nenhuma mensagem com esse texto." />}
        {groups.filter((g) => shown.some((t) => t.group === g.id)).map((g) => (
          <section key={g.id}>
            <h2 className="text-base font-semibold">{g.nome}</h2>{g.hint && <p className="text-sm text-muted-foreground">{g.hint}</p>}
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {shown.filter((t) => t.group === g.id).map((t) => (
                <li key={t.id} className={cn('group flex gap-4 py-4', t.active === false && 'opacity-50')}>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-medium">{t.name}{t.active === false && ' (desligada)'}</h3>
                    <div className="mt-2 max-w-[62ch] space-y-1.5">{bubbles(t.body).map((b, i) => <p key={i} className="w-fit whitespace-pre-wrap rounded-2xl rounded-bl-md bg-muted px-3.5 py-2 text-[15px] leading-relaxed">{b}</p>)}</div>
                    {t.notes && <p className="mt-2 max-w-[62ch] text-[13px] text-muted-foreground">{t.notes}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                    <Button size="icon" variant="ghost" aria-label={`Copiar ${t.name}`} onClick={() => copy(t)}><Copy className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Editar ${t.name}`} onClick={() => onEdit(t)}><Pencil className="h-4 w-4" /></Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
