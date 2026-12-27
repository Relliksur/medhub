// Formulário de criar/editar uma mensagem do ProspectTemplate — usado pela biblioteca Social e pela SDR,
// cada uma passando seu próprio conjunto de grupos/etapas/canais permitidos.
import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { base44 } from '@/api/base44Client';
import { bubbles, fillTemplate, lintMessage, VARIABLES } from '@/lib/prospect-templates';
import { CHANNELS, errMsg, pick } from './shared';

const sel = 'native-select';

export default function TemplateEditorSheet({ value, clinicId, groups, stages, channels, builtin, onClose, onSaved, onDuplicate, onRemove, onRestore }) {
  const [v, setV] = useState(value);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const isRoteiro = v.kind === 'roteiro';
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const issues = useMemo(() => (isRoteiro ? [] : lintMessage(v.body, { group: v.group, channel: v.channel })), [v.body, v.group, v.channel, isRoteiro]);
  const preview = useMemo(() => bubbles(fillTemplate(v.body, { nome: 'Ana', cidade: 'Recife', especialidade: 'ortopedia' }).text), [v.body]);
  const channelOptions = channels || Object.keys(CHANNELS);

  const setSection = (i, patch) => set('sections', v.sections.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const moveSection = (i, d) => { const a = [...v.sections]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set('sections', a); };

  const save = async () => {
    setErr('');
    if (!v.name.trim()) { setErr('Dê um nome.'); return; }
    if (!isRoteiro && !v.body.trim()) { setErr('Escreva o texto da mensagem.'); return; }
    if (isRoteiro && !v.sections.length) { setErr('Adicione ao menos uma etapa ao roteiro.'); return; }
    if (issues.some((i) => i.level === 'erro') && !window.confirm('Esta mensagem quebra uma regra (veja em vermelho). Salvar mesmo assim?')) return;
    setSaving(true);
    try {
      const data = { ...pick({ ...v, clinic_id: clinicId }), code: v.code.trim() || undefined, name: v.name.trim(), position: v.position, builtin: v.builtin };
      if (v.id) await base44.entities.ProspectTemplate.update(v.id, data); else await base44.entities.ProspectTemplate.create(data);
      await onSaved();
    } catch (e) { setErr(errMsg(e)); setSaving(false); }
  };

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader><SheetTitle>{v.id ? 'Editar mensagem' : 'Nova mensagem'}</SheetTitle></SheetHeader>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="text-xs text-muted-foreground">Código<Input value={v.code} onChange={(e) => set('code', e.target.value)} placeholder="AT1, M2…" /></label>
          <label className="text-xs text-muted-foreground">Nome<Input value={v.name} onChange={(e) => set('name', e.target.value)} /></label>
          <label className="text-xs text-muted-foreground">Tipo
            <select className={sel} value={v.kind} onChange={(e) => { set('kind', e.target.value); if (e.target.value === 'roteiro') { set('channel', 'ligacao'); } }}>
              <option value="msg">Mensagem</option><option value="roteiro">Roteiro de ligação</option></select></label>
          <label className="text-xs text-muted-foreground">Grupo
            <select className={sel} value={v.group} onChange={(e) => set('group', e.target.value)}>{groups.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Canal
            <select className={sel} value={v.channel} onChange={(e) => set('channel', e.target.value)}>{channelOptions.map((k) => <option key={k} value={k}>{CHANNELS[k] || k}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Etapa
            <select className={sel} value={v.phase || ''} onChange={(e) => set('phase', e.target.value)}><option value="">—</option>{stages.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
          <label className="col-span-2 text-xs text-muted-foreground">Quando usar<Input value={v.notes || ''} onChange={(e) => set('notes', e.target.value)} /></label>
        </div>

        {!isRoteiro ? (
          <div className="mt-3">
            <label className="text-xs text-muted-foreground">Texto — use <b>" / "</b> para separar as mensagens (balões)
              <Textarea rows={8} value={v.body} onChange={(e) => set('body', e.target.value)} /></label>
            <p className="mt-1 text-[11px] text-muted-foreground/70">Variáveis: {VARIABLES.map((x) => x.label).join(' · ')}. Outros colchetes, como [gancho], ficam para preencher na hora.</p>
            {issues.length > 0 && <ul className="mt-2 space-y-0.5 text-xs">{issues.map((i, n) => <li key={n} className={i.level === 'erro' ? 'text-destructive' : i.level === 'aviso' ? 'text-warning' : 'text-muted-foreground'}>• {i.msg}</li>)}</ul>}
            <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Como fica (exemplo: Ana, Recife)</h4>
            <div className="mt-1 flex flex-col items-start gap-1">{preview.map((b, i) => <div key={i} className="max-w-[90%] rounded-2xl rounded-tl-sm bg-success/10 px-3 py-1.5 text-sm text-foreground">{b}</div>)}</div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            {v.sections.map((s, i) => (
              <div key={i} className="rounded-lg border border-border p-2">
                <div className="flex items-center gap-1">
                  <Input value={s.t} onChange={(e) => setSection(i, { t: e.target.value })} placeholder="Etapa (ex.: Abertura)" />
                  <Button type="button" size="icon" variant="ghost" onClick={() => moveSection(i, -1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => moveSection(i, 1)} aria-label="Descer"><ArrowDown className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => set('sections', v.sections.filter((_, n) => n !== i))} aria-label="Remover"><Trash2 className="h-4 w-4" /></Button>
                </div>
                <Textarea className="mt-1" rows={4} value={s.x} onChange={(e) => setSection(i, { x: e.target.value })} placeholder="**negrito**, *itálico* e linhas começando com - viram lista" />
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => set('sections', [...v.sections, { t: '', x: '' }])}><Plus className="mr-1 h-4 w-4" />Etapa</Button>
          </div>
        )}

        <label className="mt-3 flex items-center gap-2 text-sm text-foreground/80"><Switch checked={v.active !== false} onCheckedChange={(x) => set('active', x)} />Ativa (aparece na hora de escolher)</label>
        {err && <p className="mt-2 text-sm text-destructive">{err}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}Salvar</Button>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          {v.id && <Button variant="outline" onClick={onDuplicate}><Copy className="mr-1 h-4 w-4" />Duplicar</Button>}
          {v.id && builtin && <Button variant="outline" onClick={onRestore}><RotateCcw className="mr-1 h-4 w-4" />Restaurar padrão</Button>}
          {v.id && <Button variant="ghost" className="text-destructive" onClick={onRemove}><Trash2 className="mr-1 h-4 w-4" />Excluir</Button>}
        </div>
      </SheetContent>
    </Sheet>
  );
}
