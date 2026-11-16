import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { base44 } from '@/api/base44Client';
import { useClinic } from '@/lib/ClinicContext';
import { DEFAULT_TEMPLATES, TEMPLATE_GROUPS } from '@/lib/prospect-defaults';
import { PHASES } from '@/lib/prospect';
import { bubbles, fillTemplate, lintMessage, missingDefaults, personalize, VARIABLES } from '@/lib/prospect-templates';

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const CHANNELS = { instagram: 'Instagram', whatsapp: 'WhatsApp', ligacao: 'Ligação' };
const BLANK = { code: '', kind: 'msg', group: 'ativacao', channel: 'instagram', name: '', body: '', sections: [], phase: '', notes: '', active: true };
const errMsg = (e) => e.response?.data?.message || e.message;

/** Cria as mensagens padrão que a empresa ainda não tem (pelo código). Devolve quantas criou. */
export async function seedTemplates(clinicId, existing, names = {}) {
  const miss = missingDefaults(DEFAULT_TEMPLATES, existing).map((t, i) => ({
    ...t, clinic_id: clinicId, body: personalize(t.body, names),
    sections: (t.sections || []).map((s) => ({ ...s, x: personalize(s.x, names) })), position: (existing?.length || 0) + i + 1,
  }));
  if (miss.length) await base44.entities.ProspectTemplate.bulkCreate(miss);
  return miss.length;
}

export default function TemplatesTab({ clinicId, templates, cfg, onChanged }) {
  const { clinics } = useClinic();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const names = useMemo(() => ({ sdr: (cfg.company.voice || '').split(',')[0].trim() || 'Rubens', doctor: (cfg.company.persona || '').replace(/^Dra?\.\s*/i, '') || 'Adriano Scaff' }), [cfg]);
  const shown = useMemo(() => templates.filter((t) => (!group || t.group === group) && (!q || `${t.code} ${t.name} ${t.body}`.toLowerCase().includes(q.toLowerCase()))), [templates, group, q]);
  const defaultsLeft = missingDefaults(DEFAULT_TEMPLATES, templates).length;

  const run = async (fn, ok) => {
    setBusy(true); setErr(''); setMsg('');
    try { await fn(); if (ok) setMsg(ok); await onChanged?.(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  const loadDefaults = () => run(async () => { const n = await seedTemplates(clinicId, templates, names); setMsg(`${n} mensagem(ns) padrão adicionada(s).`); });
  const toggle = (t) => run(() => base44.entities.ProspectTemplate.update(t.id, { active: !(t.active !== false) }));
  const remove = (t) => { if (window.confirm(`Excluir "${t.code ? t.code + ' · ' : ''}${t.name}"?`)) run(() => base44.entities.ProspectTemplate.delete(t.id)); };
  const duplicate = (t) => run(() => base44.entities.ProspectTemplate.create({ ...pick(t), code: `${t.code || 'MSG'}-copia`, name: `${t.name} (cópia)`, builtin: false, position: templates.length + 1 }), 'Cópia criada.');
  const restore = (t) => {
    const d = DEFAULT_TEMPLATES.find((x) => x.code === t.code);
    if (!d || !window.confirm(`Voltar "${t.code}" ao texto padrão? O seu texto atual será perdido.`)) return;
    run(() => base44.entities.ProspectTemplate.update(t.id, { body: personalize(d.body, names), name: d.name, notes: d.notes, sections: d.sections.map((s) => ({ ...s, x: personalize(s.x, names) })) }), 'Texto padrão restaurado.');
  };
  const copyTo = (t, target) => run(async () => {
    const exists = await base44.entities.ProspectTemplate.filter({ clinic_id: target, code: t.code }, undefined, 1);
    if (t.code && exists.length) throw new Error('Essa empresa já tem uma mensagem com esse código.');
    await base44.entities.ProspectTemplate.create({ ...pick(t), clinic_id: target, builtin: false, position: 999 });
  }, 'Copiada para a outra empresa.');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-56" placeholder="Buscar mensagem…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Todos os grupos</option>
          {TEMPLATE_GROUPS.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
        </select>
        <div className="ml-auto flex gap-2">
          {defaultsLeft > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={loadDefaults}><Download className="mr-1 h-4 w-4" />Carregar biblioteca padrão ({defaultsLeft})</Button>}
          <Button size="sm" onClick={() => setEdit({ ...BLANK, position: templates.length + 1 })}><Plus className="mr-1 h-4 w-4" />Nova mensagem</Button>
        </div>
      </div>
      {err && <p className="rounded-md bg-rose-50 p-2 text-sm text-rose-700">{err}</p>}
      {msg && <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-700">{msg}</p>}
      {templates.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhuma mensagem ainda. Use <b>Carregar biblioteca padrão</b> para começar com as mensagens das skills (ativação, mapeamento, follow-ups, objeções, SDR e roteiros) e edite do seu jeito.</p>}

      {TEMPLATE_GROUPS.map((g) => {
        const rows = shown.filter((t) => t.group === g.id);
        if (!rows.length) return null;
        return (
          <section key={g.id}>
            <h3 className="text-sm font-semibold text-slate-800">{g.nome} <span className="text-xs font-normal text-slate-400">· {g.hint}</span></h3>
            <ul className="mt-1 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {rows.map((t) => {
                const issues = t.kind === 'msg' ? lintMessage(t.body, { group: t.group, channel: t.channel }).filter((i) => i.level !== 'info') : [];
                return (
                  <li key={t.id} className={`flex items-start gap-3 p-3 ${t.active === false ? 'opacity-50' : ''}`}>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEdit({ ...BLANK, ...t })}>
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                        {t.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{t.code}</span>}
                        {t.name}
                        <span className="text-[11px] font-normal text-slate-400">{CHANNELS[t.channel] || t.channel}</span>
                        {issues.some((i) => i.level === 'erro') && <span className="text-[11px] text-rose-600">quebra regra</span>}
                        {issues.some((i) => i.level === 'aviso') && !issues.some((i) => i.level === 'erro') && <span className="text-[11px] text-amber-600">aviso</span>}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">{t.kind === 'roteiro' ? `${(t.sections || []).length} etapas do roteiro` : t.body}</div>
                    </button>
                    <Switch checked={t.active !== false} onCheckedChange={() => toggle(t)} aria-label="Ativa" />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <Sheet open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {edit && (
            <Editor key={edit.id || 'new'} value={edit} clinics={clinics.filter((c) => c.id !== clinicId)} clinicId={clinicId}
              builtin={DEFAULT_TEMPLATES.some((d) => d.code === edit.code)}
              onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await onChanged?.(); }}
              onDuplicate={() => { duplicate(edit); setEdit(null); }} onRemove={() => { remove(edit); setEdit(null); }}
              onRestore={() => { restore(edit); setEdit(null); }} onCopy={(target) => copyTo(edit, target)} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

const pick = (t) => ({ clinic_id: t.clinic_id, code: t.code, kind: t.kind, group: t.group, channel: t.channel, name: t.name, body: t.body, sections: t.sections || [], phase: t.phase, notes: t.notes, active: t.active !== false });

function Editor({ value, clinics, clinicId, builtin, onClose, onSaved, onDuplicate, onRemove, onRestore, onCopy }) {
  const [v, setV] = useState(value);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [target, setTarget] = useState('');
  const isRoteiro = v.kind === 'roteiro';
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const issues = useMemo(() => (isRoteiro ? [] : lintMessage(v.body, { group: v.group, channel: v.channel })), [v.body, v.group, v.channel, isRoteiro]);
  const preview = useMemo(() => bubbles(fillTemplate(v.body, { nome: 'Ana', cidade: 'Recife', especialidade: 'ortopedia' }).text), [v.body]);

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
    <>
      <SheetHeader><SheetTitle>{v.id ? 'Editar mensagem' : 'Nova mensagem'}</SheetTitle></SheetHeader>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="text-xs text-slate-500">Código<Input value={v.code} onChange={(e) => set('code', e.target.value)} placeholder="AT1, M2…" /></label>
        <label className="text-xs text-slate-500">Nome<Input value={v.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="text-xs text-slate-500">Tipo
          <select className={sel} value={v.kind} onChange={(e) => { set('kind', e.target.value); if (e.target.value === 'roteiro') { set('group', 'roteiro'); set('channel', 'ligacao'); } }}>
            <option value="msg">Mensagem</option><option value="roteiro">Roteiro de ligação</option></select></label>
        <label className="text-xs text-slate-500">Grupo
          <select className={sel} value={v.group} onChange={(e) => set('group', e.target.value)}>{TEMPLATE_GROUPS.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}</select></label>
        <label className="text-xs text-slate-500">Canal
          <select className={sel} value={v.channel} onChange={(e) => set('channel', e.target.value)}>{Object.entries(CHANNELS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label className="text-xs text-slate-500">Fase indicada
          <select className={sel} value={v.phase || ''} onChange={(e) => set('phase', e.target.value)}><option value="">—</option>{PHASES.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        <label className="col-span-2 text-xs text-slate-500">Quando usar<Input value={v.notes || ''} onChange={(e) => set('notes', e.target.value)} /></label>
      </div>

      {!isRoteiro ? (
        <div className="mt-3">
          <label className="text-xs text-slate-500">Texto — use <b>" / "</b> para separar as mensagens (balões)
            <Textarea rows={8} value={v.body} onChange={(e) => set('body', e.target.value)} /></label>
          <p className="mt-1 text-[11px] text-slate-400">Variáveis: {VARIABLES.map((x) => x.label).join(' · ')}. Outros colchetes, como [gancho], ficam para preencher na hora.</p>
          {issues.length > 0 && <ul className="mt-2 space-y-0.5 text-xs">{issues.map((i, n) => <li key={n} className={i.level === 'erro' ? 'text-rose-600' : i.level === 'aviso' ? 'text-amber-600' : 'text-slate-500'}>• {i.msg}</li>)}</ul>}
          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Como fica (exemplo: Ana, Recife)</h4>
          <div className="mt-1 flex flex-col items-start gap-1">{preview.map((b, i) => <div key={i} className="max-w-[90%] rounded-2xl rounded-tl-sm bg-emerald-50 px-3 py-1.5 text-sm text-slate-800">{b}</div>)}</div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          {v.sections.map((s, i) => (
            <div key={i} className="rounded-lg border border-slate-200 p-2">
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

      <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><Switch checked={v.active !== false} onCheckedChange={(x) => set('active', x)} />Ativa (aparece na hora de escolher)</label>
      {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}Salvar</Button>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
        {v.id && <Button variant="outline" onClick={onDuplicate}><Copy className="mr-1 h-4 w-4" />Duplicar</Button>}
        {v.id && builtin && <Button variant="outline" onClick={onRestore}><RotateCcw className="mr-1 h-4 w-4" />Restaurar padrão</Button>}
        {v.id && <Button variant="ghost" className="text-rose-600" onClick={onRemove}><Trash2 className="mr-1 h-4 w-4" />Excluir</Button>}
      </div>
      {v.id && clinics.length > 0 && (
        <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
          <select className={sel} value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Copiar para outra empresa…</option>{clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <Button variant="outline" disabled={!target} onClick={() => onCopy(target)}>Copiar</Button>
        </div>
      )}
    </>
  );
}
