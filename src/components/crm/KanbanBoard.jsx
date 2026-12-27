import React, { useState, useMemo } from "react";
import { Droppable, Draggable } from "@hello-pangea/dnd";
import { Plus, Pencil, Trash2, GripVertical } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import LeadCard from "@/components/crm/LeadCard";
import StageEditModal from "@/components/crm/StageEditModal";
import StageDeleteModal from "@/components/crm/StageDeleteModal";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/lib/permissions";

const colorOptions = ["#6366f1", "#3b82f6", "#0ea5e9", "#14b8a6", "#10b981", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#8b5cf6", "#6b7280"];

export default function KanbanBoard({ stages, contacts, members = [], onLeadClick, onAddLeadToStage, onAddStage, onUpdateStage, onDeleteStage }) {
  const { can } = usePermissions();
  const [newStageOpen, setNewStageOpen] = useState(false);
  const [editStage, setEditStage] = useState(null);
  const [deleteStage, setDeleteStage] = useState(null);
  const [newStageName, setNewStageName] = useState("");
  const [newStageColor, setNewStageColor] = useState("#6366f1");

  const grouped = useMemo(() => {
    const groups = {};
    stages.forEach(s => { groups[s.id] = []; });
    contacts.forEach(c => {
      if (groups[c.stage_id]) groups[c.stage_id].push(c);
    });
    return groups;
  }, [stages, contacts]);

  const handleAddStage = () => {
    if (!newStageName.trim()) return;
    onAddStage({ name: newStageName, color: newStageColor });
    setNewStageName("");
    setNewStageColor("#6366f1");
    setNewStageOpen(false);
  };

  return (
    <>
        <Droppable droppableId="stages" type="stage" direction="horizontal">
          {(provided) => (
            <div className="flex gap-4 overflow-x-auto pb-4" ref={provided.innerRef} {...provided.droppableProps}>
              {stages.map((stage, index) => {
                const stageLeads = grouped[stage.id] || [];
                return (
                  <Draggable key={stage.id} draggableId={`stage-${stage.id}`} index={index}>
                    {(dragProvided) => (
                      <div ref={dragProvided.innerRef} {...dragProvided.draggableProps} style={dragProvided.draggableProps.style} className="w-72 shrink-0 group">
                        <div className="flex items-center justify-between mb-3 px-1" {...dragProvided.dragHandleProps}>
                          <div className="flex items-center gap-2">
                            <GripVertical className="w-3 h-3 opacity-30 group-hover:opacity-100 transition-opacity" />
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: stage.color }} />
                            <span className="text-sm font-semibold">{stage.name}</span>
                            <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">{stageLeads.length}</span>
                          </div>
                          {can('CRM', 'create_stage') && (
                            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity" onMouseDown={e => e.stopPropagation()}>
                              <button onClick={() => setEditStage(stage)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button onClick={() => setDeleteStage(stage)} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        <Droppable droppableId={stage.id} type="lead">
                          {(dropProvided, snapshot) => (
                            <div
                              ref={dropProvided.innerRef}
                              {...dropProvided.droppableProps}
                              className={cn("space-y-2 min-h-[100px] rounded-lg p-1 transition-colors", snapshot.isDraggingOver && "bg-primary/5")}
                            >
                              {stageLeads.map((lead, lIndex) => (
                                <Draggable key={lead.id} draggableId={String(lead.id)} index={lIndex}>
                                  {(lProvided) => (
                                    <div
                                      ref={lProvided.innerRef}
                                      {...lProvided.draggableProps}
                                      {...lProvided.dragHandleProps}
                                      style={lProvided.draggableProps.style}
                                      onClick={() => onLeadClick(lead)}
                                    >
                                      <LeadCard lead={lead} members={members} />
                                    </div>
                                  )}
                                </Draggable>
                              ))}
                              {dropProvided.placeholder}
                            </div>
                          )}
                        </Droppable>
                        {can('CRM', 'add_lead') && (
                          <button onClick={() => onAddLeadToStage(stage.id)} className="w-full flex items-center justify-center gap-1 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-lg transition-colors border border-dashed border-border mt-2">
                            <Plus className="w-3 h-3" />
                            Adicionar lead
                          </button>
                        )}
                      </div>
                    )}
                  </Draggable>
                );
              })}
              {provided.placeholder}
              {can('CRM', 'create_stage') && (
                <div className="w-72 shrink-0">
                  <button onClick={() => setNewStageOpen(true)} className="w-full flex items-center justify-center gap-1 py-3 mt-1 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-lg transition-colors border border-dashed border-border">
                    <Plus className="w-4 h-4" />
                    Nova etapa
                  </button>
                </div>
              )}
            </div>
          )}
        </Droppable>

      <Dialog open={newStageOpen} onOpenChange={setNewStageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova Etapa</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da etapa *</label>
              <input type="text" value={newStageName} onChange={e => setNewStageName(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Agendamento, Triagem..." />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cor</label>
              <div className="flex gap-2 flex-wrap mt-2">
                {colorOptions.map(c => (
                  <button key={c} onClick={() => setNewStageColor(c)} className={cn("w-8 h-8 rounded-full transition-all", newStageColor === c ? "ring-2 ring-offset-2 ring-ring scale-110" : "hover:scale-105")} style={{ backgroundColor: c }} />
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewStageOpen(false)}>Cancelar</Button>
            <Button onClick={handleAddStage}>Criar Etapa</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <StageEditModal open={!!editStage} onClose={() => setEditStage(null)} stage={editStage} onSave={(data) => onUpdateStage(editStage?.pipeline_id, editStage?.id, data)} />

      <StageDeleteModal open={!!deleteStage} onClose={() => setDeleteStage(null)} stage={deleteStage} stages={stages} leadCount={deleteStage ? (grouped[deleteStage.id] || []).length : 0} onDelete={(destStageId) => onDeleteStage(deleteStage?.pipeline_id, deleteStage?.id, destStageId)} />
    </>
  );
}