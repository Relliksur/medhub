// Quadro Kanban genérico de mensagens: colunas = etapas (fase ou estágio do SDR), cartões = mensagens
// do ProspectTemplate. Arrastar um cartão muda a etapa indicada da mensagem (campo "phase").
import React, { useMemo, useState } from 'react';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { Download, Instagram, MessageCircle, Phone, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import { cn } from '@/lib/utils';
import { DEFAULT_TEMPLATES } from '@/lib/prospect-defaults';
import TemplateEditorSheet from './TemplateEditorSheet';
import { BLANK, errMsg, pick, seedTemplates } from './shared';

const CHANNEL_ICON = { instagram: Instagram, whatsapp: MessageCircle, ligacao: Phone };

export default function MessageLibraryBoard({ clinicId, templates, names, groups, stages, channels, defaultKind = 'msg', emptyHint, onChanged }) {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');

  const pool = useMemo(() => templates.filter((t) => (defaultKind === 'roteiro' ? t.kind === 'roteiro' : t.kind !== 'roteiro') && (!q || `${t.code || ''} ${t.name} ${t.body || ''}`.toLowerCase().includes(q.toLowerCase()))), [templates, q, defaultKind]);
  const byStage = useMemo(() => {
    const m = {};
    for (const s of stages) m[s.id] = [];
    const rest = [];
    for (const t of pool) (t.phase && m[t.phase] ? m[t.phase] : rest).push(t);
    if (rest.length) m.__sem_etapa = rest;
    for (const k of Object.keys(m)) m[k].sort((a, b) => (a.position || 0) - (b.position || 0));
    return m;
  }, [pool, stages]);
  const defaultsLeft = useMemo(() => missingCount(templates), [templates]);

  const loadDefaults = async () => {
    setErr('');
    try { await seedTemplates(clinicId, templates, names); await onChanged?.(); } catch (e) { setErr(errMsg(e)); }
  };

  const onDragEnd = async (r) => {
    if (!r.destination || r.destination.droppableId === r.source.droppableId) return;
    const t = pool.find((x) => x.id === r.draggableId);
    if (!t || r.destination.droppableId === '__sem_etapa') return;
    try { await base44.entities.ProspectTemplate.update(t.id, { phase: r.destination.droppableId }); await onChanged?.(); } catch (e) { setErr(errMsg(e)); }
  };

  const remove = async (t) => { if (!window.confirm(`Excluir "${t.code ? t.code + ' · ' : ''}${t.name}"?`)) return; try { await base44.entities.ProspectTemplate.delete(t.id); setEdit(null); await onChanged?.(); } catch (e) { setErr(errMsg(e)); } };
  const duplicate = async (t) => { try { await base44.entities.ProspectTemplate.create({ ...pick(t), code: `${t.code || 'MSG'}-copia`, name: `${t.name} (cópia)`, builtin: false, position: templates.length + 1 }); setEdit(null); await onChanged?.(); } catch (e) { setErr(errMsg(e)); } };
  const restore = async (t) => {
    const d = DEFAULT_TEMPLATES.find((x) => x.code === t.code);
    if (!d || !window.confirm(`Voltar "${t.code}" ao texto padrão? O seu texto atual será perdido.`)) return;
    try { await base44.entities.ProspectTemplate.update(t.id, { body: d.body, name: d.name, notes: d.notes, sections: d.sections || [] }); setEdit(null); await onChanged?.(); } catch (e) { setErr(errMsg(e)); }
  };

  const allStages = useMemo(() => (byStage.__sem_etapa?.length ? [...stages, { id: '__sem_etapa', nome: 'Sem etapa' }] : stages), [stages, byStage]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 px-1">
        <Input className="h-9 w-56" placeholder="Buscar mensagem…" value={q} onChange={(e) => setQ(e.target.value)} />
        {defaultsLeft > 0 && <Button size="sm" variant="outline" onClick={loadDefaults}><Download className="mr-1 h-4 w-4" />Carregar biblioteca padrão ({defaultsLeft})</Button>}
      </div>
      {err && <p className="mx-1 rounded-md bg-rose-50 p-2 text-sm text-rose-700">{err}</p>}
      {pool.length === 0 && <p className="mx-1 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{emptyHint}</p>}

      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex min-h-0 flex-1 snap-x gap-4 overflow-x-auto px-1 pb-4">
          {allStages.map((s) => {
            const list = byStage[s.id] || [];
            return (
              <section key={s.id} aria-label={s.nome} className="flex max-h-full w-64 shrink-0 snap-start flex-col max-md:w-[84vw]">
                <header className="mb-2 flex items-center gap-2 px-1">
                  <h3 className="min-w-0 truncate text-sm font-semibold">{s.nome}</h3>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{list.length}</span>
                </header>
                <Droppable droppableId={s.id} isDropDisabled={s.id === '__sem_etapa'}>
                  {(prov, snap) => (
                    <div ref={prov.innerRef} {...prov.droppableProps} className={cn('min-h-[80px] flex-1 space-y-2 overflow-y-auto rounded-lg p-1 transition-colors', snap.isDraggingOver && 'bg-primary/5')}>
                      {list.map((t, idx) => {
                        const Icon = CHANNEL_ICON[t.channel] || MessageCircle;
                        return (
                          <Draggable key={t.id} draggableId={t.id} index={idx} isDragDisabled={s.id === '__sem_etapa'}>
                            {(p, dsnap) => (
                              <div ref={p.innerRef} {...p.draggableProps} {...p.dragHandleProps} style={p.draggableProps.style}
                                onClick={() => setEdit({ ...BLANK, ...t })}
                                className={cn('cursor-pointer rounded-lg border border-border bg-card p-2.5 transition-shadow hover:border-primary/30', t.active === false && 'opacity-50', dsnap.isDragging && 'shadow-lg ring-2 ring-primary/30')}>
                                <div className="flex items-center gap-1.5 text-sm font-medium">
                                  {t.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{t.code}</span>}
                                  <span className="truncate">{t.name}</span>
                                </div>
                                <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><Icon className="h-3 w-3" />{t.kind === 'roteiro' ? `${(t.sections || []).length} etapas do roteiro` : <span className="truncate">{t.body}</span>}</div>
                              </div>
                            )}
                          </Draggable>
                        );
                      })}
                      {prov.placeholder}
                      {list.length === 0 && !snap.isDraggingOver && <p className="px-2 py-4 text-center text-xs text-muted-foreground">Nenhuma mensagem</p>}
                    </div>
                  )}
                </Droppable>
                {s.id !== '__sem_etapa' && (
                  <button type="button" onClick={() => setEdit({ ...BLANK, kind: defaultKind, group: groups[0]?.id, channel: channels?.[0] || 'instagram', phase: s.id, position: templates.length + 1 })}
                    className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-border py-2 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground">
                    <Plus className="h-3 w-3" />Nova mensagem
                  </button>
                )}
              </section>
            );
          })}
        </div>
      </DragDropContext>

      {edit && (
        <TemplateEditorSheet value={edit} clinicId={clinicId} groups={groups} stages={stages} channels={channels}
          builtin={DEFAULT_TEMPLATES.some((d) => d.code === edit.code)}
          onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await onChanged?.(); }}
          onDuplicate={() => duplicate(edit)} onRemove={() => remove(edit)} onRestore={() => restore(edit)} />
      )}
    </div>
  );
}

function missingCount(existing) {
  const codes = new Set(existing.map((t) => t.code).filter(Boolean));
  return DEFAULT_TEMPLATES.filter((d) => !codes.has(d.code)).length;
}
