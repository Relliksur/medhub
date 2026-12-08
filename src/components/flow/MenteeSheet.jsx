import React, { useEffect, useState } from 'react';
import { ExternalLink, Instagram } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { MODULES, menteeCol } from '@/lib/flow';
import { igUrl } from '@/lib/prospect';

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

/** Ficha do cliente em Pós-vendas (ProspectMentee). */
export default function MenteeSheet({ mentee, onClose, onChanged }) {
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (mentee) setForm({ status: menteeCol(mentee), product: mentee.product || '', specialty: mentee.specialty || '', instagram: mentee.instagram || '', notes: mentee.notes || '' });
    setError('');
  }, [mentee?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!mentee) return null;
  const ig = igUrl(String(mentee.instagram || '').replace(/^@/, ''));
  const save = async () => {
    setSaving(true); setError('');
    try {
      const patch = {};
      for (const k of Object.keys(form)) if ((form[k] || '') !== (mentee[k] || '') && !(k === 'status' && form[k] === menteeCol(mentee) && !mentee.status)) patch[k] = form[k] || null;
      if (Object.keys(patch).length) { await base44.entities.ProspectMentee.update(mentee.id, patch); await onChanged?.(); }
      onClose();
    } catch (e) { setError(e.response?.data?.message || e.message); } finally { setSaving(false); }
  };
  return (
    <Sheet open={!!mentee} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{mentee.name}</SheetTitle>
          <p className="text-sm text-muted-foreground">{mentee.specialty || 'Especialidade não informada'}</p>
          {ig && <a className="inline-flex items-center gap-1 text-sm text-primary hover:underline" href={ig} target="_blank" rel="noreferrer"><Instagram className="h-4 w-4" />{mentee.instagram}<ExternalLink className="h-3 w-3" /></a>}
        </SheetHeader>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="col-span-2 text-xs text-muted-foreground">Etapa
            <select className={sel} value={form.status || ''} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {MODULES.pos.columns.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select></label>
          <label className="text-xs text-muted-foreground">Produto<Input value={form.product || ''} onChange={(e) => setForm({ ...form, product: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Especialidade<Input value={form.specialty || ''} onChange={(e) => setForm({ ...form, specialty: e.target.value })} /></label>
          <label className="col-span-2 text-xs text-muted-foreground">Instagram<Input value={form.instagram || ''} onChange={(e) => setForm({ ...form, instagram: e.target.value })} /></label>
          <label className="col-span-2 text-xs text-muted-foreground">Notas<Textarea rows={5} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {mentee.source && <p className="mt-3 text-xs text-muted-foreground">Origem: {mentee.source}</p>}
        {error && <p className="mt-3 rounded-md bg-destructive/10 p-2 text-sm text-destructive">{error}</p>}
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Fechar</Button><Button onClick={save} disabled={saving}>Salvar</Button></div>
      </SheetContent>
    </Sheet>
  );
}
