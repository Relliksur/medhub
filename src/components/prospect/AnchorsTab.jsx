import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { base44 } from '@/api/base44Client';
import { fmtDate, igUrl } from '@/lib/prospect';

const KINDS = { mentorado: 'Mentorado', 'medico-referencia': 'Médico referência', sociedade: 'Sociedade médica', congresso: 'Congresso/evento', curso: 'Curso/instituição', hashtag: 'Hashtag', termo: 'Termo de busca', local: 'Local' };

export default function AnchorsTab({ anchors, mentees, clinicId, onChanged }) {
  const [open, setOpen] = useState(false);
  const [a, setA] = useState({ source: '', kind: 'mentorado', notes: '' });
  const [err, setErr] = useState('');

  const create = async () => {
    setErr('');
    if (!a.source.trim()) { setErr('Informe a fonte (um @, hashtag ou termo).'); return; }
    try {
      await base44.entities.ProspectAnchor.create({ clinic_id: clinicId, source: a.source.trim(), kind: a.kind, notes: a.notes || undefined, last_dig: undefined });
      setOpen(false); setA({ source: '', kind: 'mentorado', notes: '' }); onChanged?.();
    } catch (e) { setErr(e.response?.data?.message || e.message); }
  };
  const progress = async (x, value) => {
    if ((x.progress || '') === value) return;
    await base44.entities.ProspectAnchor.update(x.id, { progress: value || null, last_dig: new Date().toLocaleDateString('sv-SE') });
    onChanged?.();
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Perfis-âncora e fontes de garimpo</h3>
            <p className="text-xs text-muted-foreground">Mentorados (quem os segue e quem eles seguem), sociedades, congressos, hashtags e termos. Evita garimpar a mesma fonte duas vezes.</p>
          </div>
          <Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />Nova fonte</Button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">Fonte</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2">Última garimpagem</th><th className="px-3 py-2">Até onde foi</th><th className="px-3 py-2">Notas</th></tr></thead>
            <tbody>
              {anchors.map((x) => (
                <tr key={x.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 font-medium text-foreground">{x.kind === 'termo' || x.kind === 'hashtag' ? x.source : <a className="text-info hover:underline" href={igUrl(x.source)} target="_blank" rel="noreferrer">{x.source}</a>}</td>
                  <td className="px-3 py-2 text-foreground/80">{KINDS[x.kind] || x.kind || '—'}</td>
                  <td className="px-3 py-2 tabular-nums text-xs text-muted-foreground">{fmtDate(x.last_dig)}</td>
                  <td className="px-3 py-2"><Input className="h-8 min-w-[10rem]" defaultValue={x.progress || ''} placeholder="ex.: seguidores até a linha 120" onBlur={(e) => progress(x, e.target.value.trim())} /></td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{x.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {anchors.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground/70">Nenhuma fonte registrada.</p>}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">Mentorados e ex-mentorados · não abordar <span className="tabular-nums text-xs font-normal text-muted-foreground/70">{mentees.length}</span></h3>
        <p className="text-xs text-muted-foreground">Quem tem @ aqui é bloqueado nas fichas do funil e serve de fonte para a busca por seguidores e seguidos.</p>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-muted/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">Nome</th><th className="px-3 py-2">Produto</th><th className="px-3 py-2">Instagram</th><th className="px-3 py-2">Especialidade</th></tr></thead>
            <tbody>
              {mentees.map((m) => (
                <tr key={m.id} className="border-t border-border">
                  <td className="px-3 py-2 text-foreground">{m.name}</td><td className="px-3 py-2 text-foreground/80">{m.product}</td>
                  <td className="px-3 py-2">{m.instagram ? <a className="text-info hover:underline" href={igUrl(m.instagram)} target="_blank" rel="noreferrer">{m.instagram}</a> : '—'}</td>
                  <td className="px-3 py-2 text-foreground/80">{m.specialty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nova fonte de garimpo</DialogTitle></DialogHeader>
          <div className="grid gap-2">
            <label className="text-xs text-muted-foreground">Fonte<Input value={a.source} onChange={(e) => setA({ ...a, source: e.target.value })} placeholder="@perfil, #hashtag ou termo de busca" /></label>
            <label className="text-xs text-muted-foreground">Tipo
              <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={a.kind} onChange={(e) => setA({ ...a, kind: e.target.value })}>
                {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
            <label className="text-xs text-muted-foreground">Notas<Input value={a.notes} onChange={(e) => setA({ ...a, notes: e.target.value })} /></label>
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={create}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
