import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { base44 } from '@/api/base44Client';
import { FINAL_PHASES, PHASES, PHASE, accountsMap, accountsOf, defaultAccountKey, fmtDate, nextStep, today } from '@/lib/prospect';

const TONE = { cold: 'bg-muted text-foreground/80', act: 'bg-info/10 text-info', warm: 'bg-warning/10 text-warning', ok: 'bg-success/10 text-success', bad: 'bg-destructive/10 text-destructive' };
const label = (l) => l.full_name || l.name || (l.handle ? `@${l.handle}` : l.dm_title || l.id);
const PAGE = 100;

export default function FunnelTab({ leads, clinicId, accountFilter, onOpen, onCreated, cfg }) {
  const [phase, setPhase] = useState('');
  const [q, setQ] = useState('');
  const [showFinal, setShowFinal] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(false);
  const [nl, setNl] = useState({ handle: '', name: '', specialty: '', city: '', account: defaultAccountKey(cfg) });
  const [err, setErr] = useState('');

  const base = useMemo(() => leads.filter((l) => !accountFilter || accountsOf(l, defaultAccountKey(cfg)).includes(accountFilter)), [leads, accountFilter]);
  const counts = useMemo(() => base.reduce((m, l) => ((m[l.phase] = (m[l.phase] || 0) + 1), m), {}), [base]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return base
      .filter((l) => (phase ? l.phase === phase : showFinal || !FINAL_PHASES.includes(l.phase)))
      .filter((l) => !s || [l.handle, l.name, l.full_name, l.specialty, l.city, l.dm_title].some((v) => String(v || '').toLowerCase().includes(s)))
      .sort((a, b) => (nextStep(a, today(), cfg)?.due || '9999').localeCompare(nextStep(b, today(), cfg)?.due || '9999'));
  }, [base, phase, q, showFinal]);

  const create = async () => {
    setErr('');
    const handle = nl.handle.trim().replace(/^@/, '').toLowerCase();
    if (!handle && !nl.name.trim()) { setErr('Informe o @ ou o nome.'); return; }
    if (handle && leads.some((l) => l.handle === handle)) { setErr('Este @ já está no funil.'); return; }
    try {
      await base44.entities.ProspectLead.create({
        id: undefined, clinic_id: clinicId, handle: handle || undefined, name: nl.name.trim() || undefined, specialty: nl.specialty.trim() || undefined,
        city: nl.city.trim() || undefined, phase: 'encontrado', source_type: 'manual', accounts: [nl.account],
      });
      setOpen(false); setNl({ handle: '', name: '', specialty: '', city: '', account: nl.account });
      onCreated?.();
    } catch (e) { setErr(e.response?.data?.message || e.message); }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setPhase('')} className={`rounded-full border px-3 py-1 text-xs ${phase === '' ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground/80'}`}>Todas ativas</button>
        {PHASES.filter((p) => counts[p.id]).map((p) => (
          <button key={p.id} type="button" onClick={() => { setPhase(p.id); setShown(PAGE); }} className={`rounded-full border px-3 py-1 text-xs ${phase === p.id ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground/80'}`}>
            {p.nome} <span className="font-mono opacity-70">{counts[p.id]}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" placeholder="Buscar @, nome, especialidade, cidade…" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} />
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={showFinal} onChange={(e) => setShowFinal(e.target.checked)} />Mostrar descartados, bloqueados e não leads</label>
        <span className="text-xs text-muted-foreground/70">{rows.length} leads</span>
        <Button size="sm" className="ml-auto" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />Novo lead</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr><th className="px-3 py-2">Perfil</th><th className="px-3 py-2">Especialidade</th><th className="px-3 py-2">Fase</th><th className="px-3 py-2">Último toque</th><th className="px-3 py-2">Próxima ação</th></tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((l) => {
              const s = nextStep(l, today(), cfg);
              const late = s && s.due < today();
              return (
                <tr key={l.id} onClick={() => onOpen(l)} className="cursor-pointer border-t border-border hover:bg-muted/60">
                  <td className="px-3 py-2"><div className="font-medium text-foreground">{label(l)}</div><div className="text-xs text-muted-foreground/70">{l.handle ? `@${l.handle}` : l.id.startsWith('wa-') ? 'só WhatsApp' : 'direct sem @'}</div></td>
                  <td className="px-3 py-2 text-foreground/80">{[l.specialty, l.city].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[PHASE[l.phase]?.tone] || TONE.cold}`}>{PHASE[l.phase]?.nome || l.phase || '—'}</span></td>
                  <td className="px-3 py-2 tabular-nums text-xs text-muted-foreground">{fmtDate(l.last_interaction || l.last_out_date)}</td>
                  <td className="px-3 py-2 text-xs">{s ? <span className={late ? 'text-destructive' : 'text-foreground/80'}>{s.action} · {fmtDate(s.due)}</span> : <span className="text-muted-foreground/70">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground/70">Nenhum lead com esses filtros.</p>}
        {rows.length > shown && <div className="border-t border-border p-2 text-center"><Button variant="ghost" size="sm" onClick={() => setShown(shown + PAGE)}>Mostrar mais ({rows.length - shown})</Button></div>}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo lead</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted-foreground">@ do Instagram<Input value={nl.handle} onChange={(e) => setNl({ ...nl, handle: e.target.value })} placeholder="dr.exemplo" /></label>
            <label className="text-xs text-muted-foreground">Primeiro nome<Input value={nl.name} onChange={(e) => setNl({ ...nl, name: e.target.value })} /></label>
            <label className="text-xs text-muted-foreground">Especialidade<Input value={nl.specialty} onChange={(e) => setNl({ ...nl, specialty: e.target.value })} /></label>
            <label className="text-xs text-muted-foreground">Cidade<Input value={nl.city} onChange={(e) => setNl({ ...nl, city: e.target.value })} /></label>
            <label className="col-span-2 text-xs text-muted-foreground">Conta que vai abordar
              <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={nl.account} onChange={(e) => setNl({ ...nl, account: e.target.value })}>
                {Object.entries(accountsMap(cfg)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
          </div>
          <p className="text-xs text-muted-foreground">Antes de abordar, valide o perfil (médico, ICP, não mentorado): a ficha bloqueia mensagens para mentorados.</p>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={create}>Criar lead</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
