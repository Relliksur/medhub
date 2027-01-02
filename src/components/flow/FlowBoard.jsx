import React, { useMemo, useState } from 'react';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { ArrowRight, Clock, Download, Instagram, MoreHorizontal, Pencil, Phone, Play, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { dueText, isLate, sortByNext, toCsv } from '@/lib/flow';
import { PHASE, fmtPhone } from '@/lib/prospect';

const LIMIT = 15;
const initials = (n) => String(n || '').replace(/^Dra?\.\s*/, '').trim().split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();

function nextColumn(M, colId) {
  const cols = M.columns.filter((c) => c.kind !== 'side');
  const i = cols.findIndex((c) => c.id === colId);
  return i >= 0 && i < cols.length - 1 ? cols[i + 1] : null;
}

/** Cartão no estilo do CRM: nome, contato, etiquetas e, embaixo, a próxima ação. */
export function FlowCard({ item, M, onOpen, onAdvance, dragging }) {
  const late = isLate(item);
  const raw = item.raw;
  const phone = raw.sdr_phone || (String(raw.whatsapp || '').replace(/\D/g, '') || '');
  const handle = raw.handle ? `@${raw.handle}` : raw.instagram ? `@${String(raw.instagram).replace(/^@/, '')}` : '';
  const contact = phone || handle || '';
  const ContactIcon = phone ? Phone : Instagram;
  const subPhase = item.module === 'social' && !['mapeados', 'icp', 'ganho', 'follow'].includes(item.col) && raw.phase && PHASE[raw.phase]?.nome !== M.byCol[item.col]?.nome ? PHASE[raw.phase]?.nome : '';
  const adv = onAdvance && M.byCol[item.col]?.kind !== 'side' ? nextColumn(M, item.col) : null;
  return (
    <div onClick={() => onOpen(item)} className={cn('group relative cursor-pointer rounded-lg border border-border bg-card p-3 transition-all hover:border-primary/30 hover:shadow-md', dragging && 'shadow-lg ring-2 ring-primary/30')}>
      <div className="mb-1.5 flex items-start justify-between gap-2 pr-6">
        <p className="text-sm font-medium leading-tight">{item.title}</p>
        {item.score && <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">{item.score}</span>}
      </div>
      {item.sub && <p className="mb-1.5 truncate text-[11px] text-muted-foreground">{item.sub}</p>}
      {contact && <div className="mb-2 flex items-center gap-1 text-xs text-muted-foreground"><ContactIcon className="h-3 w-3 shrink-0" /><span className="truncate tabular-nums">{phone ? fmtPhone(phone) : contact}</span></div>}
      <div className="mb-2 flex flex-wrap gap-1">
        <span className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{item.src}</span>
        {subPhase && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{subPhase}</span>}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
        <span className={cn('flex min-w-0 items-center gap-1 text-xs', late ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
          <Clock className="h-3 w-3 shrink-0" />
          <span className="truncate">{item.next ? `${item.next.action} · ${dueText(item.next)}` : <i>Sem próxima ação</i>}</span>
        </span>
        {item.owner && <span title={item.owner} className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-primary/10 text-[8px] font-semibold text-primary">{initials(item.owner)}</span>}
      </div>
      {adv && (
        <button
          type="button" title={`Avançar para ${adv.nome}`} aria-label={`Avançar para ${adv.nome}`}
          onClick={(e) => { e.stopPropagation(); onAdvance(item, adv.id); }}
          className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-md border border-border bg-background text-muted-foreground opacity-0 transition hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export default function FlowBoard({ module, M, items, lic, showSide, canManage, onOpen, onMove, onAdd, onStage }) {
  const [shown, setShown] = useState({});
  const nextOn = M.next && lic[M.next] !== false;
  const columns = M.columns.filter((c) => c.kind !== 'side' || showSide);
  const byCol = useMemo(() => {
    const m = {};
    for (const c of M.columns) m[c.id] = [];
    for (const it of items) (m[it.col] ||= []).push(it);
    for (const k of Object.keys(m)) m[k] = k === 'ganho' || module === 'pos' ? m[k].sort((a, b) => a.title.localeCompare(b.title)) : sortByNext(m[k]);
    return m;
  }, [items, M, module]);

  const onDragEnd = (r) => {
    if (!r.destination || r.destination.droppableId === r.source.droppableId) return;
    const item = items.find((i) => i.id === r.draggableId);
    if (item) onMove(item, r.destination.droppableId);
  };

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="flex min-h-0 flex-1 snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 md:scroll-px-8 md:px-8">
        {columns.map((c) => {
          const list = byCol[c.id] || [];
          const limit = shown[c.id] || LIMIT;
          const win = c.kind === 'win' && !!M.gate;
          const dropOnly = win && (module === 'atendimento' || module === 'vendas') && nextOn;
          const canAdd = c.kind === 'open';
          return (
            <section key={c.id} aria-label={c.nome} className="group/col flex max-h-full w-72 shrink-0 snap-start flex-col max-md:w-[84vw]">
              <header className="mb-2 flex items-center gap-2 px-1">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                <h3 className="min-w-0 truncate text-sm font-semibold">{c.nome}</h3>
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{list.length}</span>
                <div className="ml-auto flex items-center">
                  {win && !nextOn && list.length > 0 && (
                    <button type="button" title="Exportar CSV" aria-label="Exportar lista em CSV" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={() => { const url = URL.createObjectURL(new Blob(['﻿' + toCsv(list, { [module]: M })], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `${M.key}-${c.id}.csv`; a.click(); URL.revokeObjectURL(url); }}>
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {canManage && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" aria-label={`Opções da etapa ${c.nome}`} className="rounded p-1 text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/col:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"><MoreHorizontal className="h-4 w-4" /></button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => onStage('rename', c)}><Pencil className="mr-2 h-3.5 w-3.5" />Renomear etapa</DropdownMenuItem>
                        {c.kind !== 'side' && <DropdownMenuItem onSelect={() => onStage('add', c)}><Plus className="mr-2 h-3.5 w-3.5" />Nova etapa depois desta</DropdownMenuItem>}
                        {c.custom && (<><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onStage('delete', c)}><Trash2 className="mr-2 h-3.5 w-3.5" />Excluir etapa</DropdownMenuItem></>)}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </header>
              {c.kind === 'open' && list.length > 0 && module !== 'pos' && <Link to={`/fila?m=${module}&e=${c.id}`} className="mb-2 flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"><Play className="h-3 w-3" />Trabalhar esta etapa</Link>}
              <Droppable droppableId={c.id}>
                {(prov, snap) => (
                  <div ref={prov.innerRef} {...prov.droppableProps} className={cn('min-h-[100px] flex-1 space-y-2 overflow-y-auto rounded-lg p-1 transition-colors', snap.isDraggingOver && 'bg-primary/5', win && 'border border-dashed border-border')}>
                    {list.slice(0, limit).map((it, idx) => (
                      <Draggable key={it.id} draggableId={it.id} index={idx}>
                        {(p, s) => (
                          <div ref={p.innerRef} {...p.draggableProps} {...p.dragHandleProps} style={p.draggableProps.style} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onKeyDown={(e) => { p.dragHandleProps?.onKeyDown?.(e); if (e.key === 'Enter') onOpen(it); }}>
                            <FlowCard item={it} M={M} onOpen={onOpen} onAdvance={onMove} dragging={s.isDragging} />
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {prov.placeholder}
                    {list.length === 0 && !snap.isDraggingOver && <p className="px-2 py-4 text-center text-xs text-muted-foreground">{dropOnly ? 'Solte aqui quem compareceu à reunião.' : 'Nenhuma ficha'}</p>}
                    {list.length > limit && (
                      <button type="button" className="w-full rounded-md border border-dashed border-border py-1.5 text-xs text-muted-foreground hover:text-foreground" onClick={() => setShown((s) => ({ ...s, [c.id]: limit + LIMIT }))}>
                        Ver mais ({list.length - limit})
                      </button>
                    )}
                  </div>
                )}
              </Droppable>
              {canAdd && (
                <button type="button" onClick={() => onAdd(c)} className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-border py-2 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground">
                  <Plus className="h-3 w-3" />Adicionar {M.newLabel}
                </button>
              )}
            </section>
          );
        })}
        {canManage && (
          <div className="w-72 shrink-0 max-md:w-[84vw]">
            <button type="button" onClick={() => onStage('add', null)} className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-border py-3 text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground">
              <Plus className="h-4 w-4" />Nova etapa
            </button>
          </div>
        )}
      </div>
    </DragDropContext>
  );
}
