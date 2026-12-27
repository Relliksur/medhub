import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { MoreHorizontal, Plus, ListTodo, BarChart3, GripVertical, ClipboardList, Pencil, Trash2, Upload, KanbanSquare, Table2, PlayCircle, LayoutDashboard, Inbox, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import KanbanBoard from "@/components/crm/KanbanBoard";
import CrmListView from "@/components/crm/CrmListView";
import CrmDashboardView from "@/components/crm/CrmDashboardView";
import LeadModal from "@/components/LeadModal";
import TaskTemplateModal from "@/components/crm/TaskTemplateModal";
import ImportLeadsModal from "@/components/crm/ImportLeadsModal";
import PipelineEditModal from "@/components/crm/PipelineEditModal";
import PipelineDeleteModal from "@/components/crm/PipelineDeleteModal";
import { useCrmStore, useCrmSync, crmStore } from "@/lib/crmStore";
import { usePermissions } from "@/lib/permissions";
import { useClinic } from "@/lib/ClinicContext";
import { useAuth } from "@/lib/AuthContext";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

export default function CRM() {
  const navigate = useNavigate();
  const store = useCrmStore();
  const { selectedClinicId, holdingId } = useClinic();
  const { user } = useAuth();
  const members = useTeamMembers(selectedClinicId);
  useCrmSync(selectedClinicId, holdingId);
  useEffect(() => { crmStore.setActor(user); }, [user]);
  const { can } = usePermissions();
  const [activePipeline, setActivePipeline] = useState(null);
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState(null);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [newLeadStage, setNewLeadStage] = useState(null);
  const [newPipelineOpen, setNewPipelineOpen] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState("");
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editPipeline, setEditPipeline] = useState(null);
  const [deletePipeline, setDeletePipeline] = useState(null);
  const [dragType, setDragType] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawView = searchParams.get("view");
  const view = rawView === "list" || rawView === "dashboard" ? rawView : "board";
  const listDefaultType = searchParams.get("type") === "patient" ? "patient" : "all";
  const [applyTemplatesOpen, setApplyTemplatesOpen] = useState(false);
  const [applyScope, setApplyScope] = useState("all");
  const [applyStageId, setApplyStageId] = useState("");
  const [applying, setApplying] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState("all");

  const pipelines = store.getPipelines();
  const stages = activePipeline ? store.getStages(activePipeline) : [];
  const stagesByPipeline = {};
  pipelines.forEach(p => { stagesByPipeline[p.id] = store.getStages(p.id); });
  const activePipelineObj = pipelines.find(p => p.id === activePipeline);
  const pipelineType = activePipelineObj?.type;
  const contacts = store.getContacts().filter(c => {
    if (c.pipeline_id !== activePipeline) return false;
    if (pipelineType === "sales" && c.type !== "lead") return false;
    if (pipelineType === "post_sale" && c.type !== "patient") return false;
    return true;
  });
  // Owner filter only narrows what the Kanban board shows — the Dashboard view keeps its own
  // independent filter so its "by responsible" comparison table can still show everyone.
  const boardContacts = ownerFilter === "all"
    ? contacts
    : contacts.filter(c => (ownerFilter === "none" ? !c.owner_id : c.owner_id === ownerFilter));

  // Land on the first real funnel, not on Triagem (the inbox), unless a link asked for it.
  useEffect(() => {
    if (pipelines.length > 0 && !pipelines.find(p => p.id === activePipeline)) {
      const wantsTriage = searchParams.get("pipeline") === "triage";
      const first = (wantsTriage ? pipelines.find(p => p.is_triage) : null) || pipelines.find(p => !p.is_triage) || pipelines[0];
      setActivePipeline(first.id);
    }
  }, [pipelines, activePipeline]);

  // Deep link used by the form responses page: /crm?lead=<id> opens that lead's card.
  const leadParam = searchParams.get("lead");
  const crmLoading = store.isLoading();
  useEffect(() => {
    if (!leadParam || crmLoading) return;
    const lead = store.getContacts().find(c => c.id === leadParam);
    if (lead) {
      if (lead.pipeline_id) setActivePipeline(lead.pipeline_id);
      setSelectedLead(lead);
      setLeadModalOpen(true);
    }
    const next = new URLSearchParams(searchParams);
    next.delete("lead");
    setSearchParams(next, { replace: true });
  }, [leadParam, crmLoading]);

  const handleLeadClick = (lead) => {
    setSelectedLead(lead);
    setLeadModalOpen(true);
  };

  const handleAddLeadToStage = (stageId) => {
    setNewLeadStage(stageId);
    setNewLeadOpen(true);
  };

  const handleMoveContact = (contactId, toStageId) => {
    store.moveContact(contactId, toStageId);
  };

  const handleCreateLead = (leadData) => {
    const targetStage = leadData.stage_id || newLeadStage || stages[0]?.id;
    store.addContact({
      ...leadData,
      pipeline_id: activePipeline,
      stage_id: targetStage,
      tasks: 0,
    });
    setNewLeadOpen(false);
    setNewLeadStage(null);
  };

  const handleCreatePipeline = async () => {
    if (!newPipelineName.trim()) return;
    const id = await store.addPipeline(newPipelineName);
    if (id) setActivePipeline(id);
    setNewPipelineName("");
    setNewPipelineOpen(false);
  };

  const setView = (v) => {
    const next = new URLSearchParams(searchParams);
    if (v === "board") { next.delete("view"); next.delete("type"); } else { next.set("view", v); }
    setSearchParams(next);
  };

  const setDashboardView = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("type");
    next.set("view", "dashboard");
    setSearchParams(next);
  };

  const handleApplyTemplates = async () => {
    if (!activePipeline) return;
    setApplying(true);
    try {
      const res = await store.applyTaskTemplates(activePipeline, { stageId: applyScope === "stage" ? applyStageId : null });
      toast({ title: `${res.created} tarefa(s) criada(s)`, description: res.skipped > 0 ? `${res.skipped} já existiam e foram ignoradas.` : undefined });
      setApplyTemplatesOpen(false);
    } catch (e) {
      toast({ title: "Erro ao aplicar tarefas padrão", description: e.message, variant: "destructive" });
    } finally {
      setApplying(false);
    }
  };

  const handleDragEnd = (result) => {
    setDragType(null);
    if (!result.destination) return;
    const { source, destination, draggableId } = result;

    // Drop a lead card onto another pipeline's chip -> move it across pipelines.
    if (destination.droppableId.startsWith("plmove:")) {
      const toPipelineId = destination.droppableId.slice("plmove:".length);
      if (toPipelineId === activePipeline) return;
      const moved = store.moveContactToPipeline(draggableId, toPipelineId);
      const toName = pipelines.find(p => p.id === toPipelineId)?.name;
      if (moved) {
        toast({ title: "Lead movido", description: toName ? `Enviado para o funil “${toName}”.` : undefined });
      } else {
        toast({ title: "Não foi possível mover", description: "O funil de destino não tem etapas.", variant: "destructive" });
      }
      return;
    }

    if (source.droppableId === "pipelines") {
      if (source.index === destination.index) return;
      store.reorderPipelines(source.index, destination.index);
      return;
    }

    if (source.droppableId === "stages") {
      if (source.index === destination.index) return;
      store.reorderStages(activePipeline, source.index, destination.index);
      return;
    }

    if (source.droppableId === destination.droppableId && source.index === destination.index) return;
    store.moveContact(draggableId, destination.droppableId);
  };

  if (store.isLoading()) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-4 border-border border-t-border rounded-full animate-spin"></div>
      </div>
    );
  }

  const movePipelineTargets = pipelines.filter(p => p.id !== activePipeline && (stagesByPipeline[p.id]?.length > 0));

  return (
    <div className="p-6 space-y-4 max-w-[1600px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-semibold">CRM</h1>
          <p className="text-muted-foreground text-sm">Funis livres para contatos e pacientes</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <div className="flex gap-1 p-1 rounded-lg bg-muted">
            <button onClick={() => setView("board")} className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors", view === "board" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
              <KanbanSquare className="w-3.5 h-3.5" />Quadro
            </button>
            <button onClick={() => setView("list")} className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors", view === "list" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
              <Table2 className="w-3.5 h-3.5" />Lista
            </button>
            <button onClick={setDashboardView} className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors", view === "dashboard" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
              <LayoutDashboard className="w-3.5 h-3.5" />Dashboard
            </button>
          </div>
          {view === "board" && (
            <select value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="px-3 py-1.5 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
              <option value="all">Todos os responsáveis</option>
              <option value="none">Sem responsável</option>
              {members.filter(m => m.user_id).map(m => <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>)}
            </select>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Mais opções"><MoreHorizontal className="w-4 h-4" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => navigate("/tasks")}><ListTodo className="w-4 h-4 mr-2" />Tarefas</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate("/analytics")}><BarChart3 className="w-4 h-4 mr-2" />Análises</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate("/forms")}><ClipboardCheck className="w-4 h-4 mr-2" />Formulários</DropdownMenuItem>
              {can('CRM', 'create_pipeline') && activePipeline && !activePipelineObj?.is_triage && <DropdownMenuItem onSelect={() => setTemplateModalOpen(true)}><ClipboardList className="w-4 h-4 mr-2" />Tarefas padrão</DropdownMenuItem>}
              {can('CRM', 'create_pipeline') && activePipeline && !activePipelineObj?.is_triage && <DropdownMenuItem onSelect={() => { setApplyScope("all"); setApplyStageId(""); setApplyTemplatesOpen(true); }}><PlayCircle className="w-4 h-4 mr-2" />Aplicar tarefas padrão</DropdownMenuItem>}
              {can('CRM', 'add_lead') && <DropdownMenuItem onSelect={() => setImportOpen(true)}><Upload className="w-4 h-4 mr-2" />Importar planilha</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
          {can('CRM', 'add_lead') && <Button size="sm" onClick={() => { setNewLeadStage(null); setNewLeadOpen(true); }}><Plus className="w-4 h-4 mr-1" />Novo Lead</Button>}
        </div>
      </div>

      {view === "list" && <CrmListView onLeadClick={handleLeadClick} defaultTypeFilter={listDefaultType} />}

      {view === "dashboard" && (
        activePipeline
          ? <CrmDashboardView stages={stages} contacts={contacts} members={members} pipelineName={activePipelineObj?.name} />
          : <p className="text-sm text-muted-foreground">Crie um pipeline para ver o dashboard.</p>
      )}

      {view === "board" && (
      <DragDropContext onDragStart={(start) => setDragType(start.type)} onDragEnd={handleDragEnd}>
        <Droppable droppableId="pipelines" type="pipeline" direction="horizontal">
          {(provided) => (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted w-fit" ref={provided.innerRef} {...provided.droppableProps}>
              {pipelines.map((p, index) => (
                <Draggable key={p.id} draggableId={p.id} index={index} isDragDisabled={!!p.is_triage}>
                  {(prov) => (
                    <div ref={prov.innerRef} {...prov.draggableProps} style={prov.draggableProps.style} className="flex items-center group">
                      <button
                        {...prov.dragHandleProps}
                        onClick={() => setActivePipeline(p.id)}
                        className={cn("flex items-center gap-1.5 px-4 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap", activePipeline === p.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
                      >
                        {p.is_triage ? <Inbox className="w-3.5 h-3.5" /> : <GripVertical className="w-3 h-3 opacity-40" />}
                        {p.name}
                        {p.is_triage && (() => {
                          const waiting = store.getContacts().filter(c => c.pipeline_id === p.id).length;
                          return waiting > 0 ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground">{waiting}</span> : null;
                        })()}
                      </button>
                      {can('CRM', 'create_pipeline') && !p.is_triage && (
                        <div className="flex items-center gap-0.5 ml-0.5 opacity-0 group-hover:opacity-100 transition-opacity" onMouseDown={e => e.stopPropagation()}>
                          <button onClick={(e) => { e.stopPropagation(); setEditPipeline(p); }} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); setDeletePipeline(p); }} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
              {can('CRM', 'create_pipeline') && (
                <button onClick={() => setNewPipelineOpen(true)} className="px-2 py-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground transition-colors" title="Novo pipeline">
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </Droppable>

        {movePipelineTargets.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-muted-foreground shrink-0">
              {dragType === "lead" ? "Solte em um funil para mover o lead:" : "Ir para outro funil:"}
            </span>
            {movePipelineTargets.map(p => (
              <Droppable key={p.id} droppableId={`plmove:${p.id}`} type="lead">
                {(prov, snap) => (
                  <div
                    ref={prov.innerRef}
                    {...prov.droppableProps}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActivePipeline(p.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActivePipeline(p.id); }}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-xs border transition-colors cursor-pointer select-none",
                      snap.isDraggingOver
                        ? "border-primary bg-primary text-primary-foreground"
                        : dragType === "lead"
                          ? "border-primary/50 bg-primary/5 text-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {p.name}
                    <span className="hidden">{prov.placeholder}</span>
                  </div>
                )}
              </Droppable>
            ))}
          </div>
        )}

        <KanbanBoard stages={stages} contacts={boardContacts} members={members} onLeadClick={handleLeadClick} onAddLeadToStage={handleAddLeadToStage} onAddStage={(stage) => store.addStage(activePipeline, stage)} onUpdateStage={(pipelineId, stageId, data) => store.updateStage(pipelineId, stageId, data)} onDeleteStage={(pipelineId, stageId, destStageId) => store.deleteStage(pipelineId, stageId, destStageId)} />
      </DragDropContext>
      )}

      <ImportLeadsModal open={importOpen} onClose={() => setImportOpen(false)} />

      <LeadModal key={`view-${selectedLead?.id || 'none'}`} open={leadModalOpen} onClose={() => setLeadModalOpen(false)} lead={selectedLead} onCreate={handleCreateLead} />

      <TaskTemplateModal open={templateModalOpen} onClose={() => setTemplateModalOpen(false)} pipelineId={activePipeline} pipelineName={activePipelineObj?.name} stages={stages} />

      <PipelineEditModal open={!!editPipeline} onClose={() => setEditPipeline(null)} pipeline={editPipeline} onSave={(data) => { store.updatePipeline(editPipeline.id, data); setEditPipeline(null); }} />

      <PipelineDeleteModal
        open={!!deletePipeline}
        onClose={() => setDeletePipeline(null)}
        pipeline={deletePipeline}
        pipelines={pipelines}
        stagesByPipeline={stagesByPipeline}
        leadCount={deletePipeline ? store.getContacts().filter(c => c.pipeline_id === deletePipeline.id).length : 0}
        onDelete={(destPipelineId, destStageId) => {
          const wasActive = activePipeline === deletePipeline.id;
          store.deletePipeline(deletePipeline.id, destPipelineId, destStageId);
          if (wasActive) {
            const remaining = pipelines.filter(p => p.id !== deletePipeline.id);
            if (remaining.length > 0) setActivePipeline(remaining[0].id);
          }
          setDeletePipeline(null);
        }}
      />
      <LeadModal key={`new-${newLeadOpen ? 'open' : 'closed'}`} open={newLeadOpen} onClose={() => { setNewLeadOpen(false); setNewLeadStage(null); }} lead={null} isNew stageId={newLeadStage} pipelineId={activePipeline} onCreate={handleCreateLead} />

      <Dialog open={applyTemplatesOpen} onOpenChange={setApplyTemplatesOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Aplicar Tarefas Padrão</DialogTitle></DialogHeader>
          <div className="py-4 space-y-3">
            <p className="text-sm text-muted-foreground">Cria as tarefas padrão do funil "{activePipelineObj?.name}" para leads que ainda não têm essas tarefas. Leads que já têm a tarefa não são duplicados.</p>
            <div className="space-y-2">
              <label className={cn("flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer", applyScope === "all" ? "border-primary bg-primary/5" : "border-border")}>
                <input type="radio" checked={applyScope === "all"} onChange={() => setApplyScope("all")} />
                <span className="text-sm">Todos os leads do funil</span>
              </label>
              <label className={cn("flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer", applyScope === "stage" ? "border-primary bg-primary/5" : "border-border")}>
                <input type="radio" checked={applyScope === "stage"} onChange={() => setApplyScope("stage")} />
                <span className="text-sm">Somente leads de uma etapa</span>
              </label>
              {applyScope === "stage" && (
                <select value={applyStageId} onChange={(e) => setApplyStageId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-card">
                  <option value="">Selecione a etapa...</option>
                  {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApplyTemplatesOpen(false)}>Cancelar</Button>
            <Button onClick={handleApplyTemplates} disabled={applying || (applyScope === "stage" && !applyStageId)}>{applying ? "Aplicando..." : "Aplicar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={newPipelineOpen} onOpenChange={setNewPipelineOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo Pipeline</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome do funil *</label>
              <input type="text" value={newPipelineName} onChange={e => setNewPipelineName(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Implantes, Ortodontia..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewPipelineOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreatePipeline}>Criar Pipeline</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}