import React, { useState } from "react";
import { Trash2, Pencil, ClipboardList, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useCrmStore } from "@/lib/crmStore";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { useClinic } from "@/lib/ClinicContext";
import { cn } from "@/lib/utils";

const priorityConfig = {
  high: { label: "Alta", color: "text-destructive", bg: "bg-destructive/10" },
  medium: { label: "Média", color: "text-warning", bg: "bg-warning/10" },
  low: { label: "Baixa", color: "text-info", bg: "bg-info/10" },
};

export default function TaskTemplateModal({ open, onClose, pipelineId, pipelineName, stages = [] }) {
  const store = useCrmStore();
  const { selectedClinicId } = useClinic();
  const members = useTeamMembers(selectedClinicId);
  const templates = pipelineId ? store.getTaskTemplates(pipelineId) : [];
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title: "", description: "", priority: "medium", due_offset_days: 0, assignee_id: "", stage_id: "" });

  const resetForm = () => {
    setForm({ title: "", description: "", priority: "medium", due_offset_days: 0, assignee_id: "", stage_id: "" });
    setEditing(null);
  };

  const stageName = (stageId) => stages.find(s => s.id === stageId)?.name || "";

  const handleSave = () => {
    if (!form.title.trim() || !pipelineId) return;
    if (editing) {
      store.updateTaskTemplate(editing.id, {
        title: form.title,
        description: form.description,
        priority: form.priority,
        due_offset_days: Number(form.due_offset_days) || 0,
        assignee_id: form.assignee_id || null,
        stage_id: form.stage_id || null,
      });
    } else {
      store.addTaskTemplate(pipelineId, {
        title: form.title,
        description: form.description,
        priority: form.priority,
        due_offset_days: Number(form.due_offset_days) || 0,
        assignee_id: form.assignee_id || null,
        stage_id: form.stage_id || null,
      });
    }
    resetForm();
  };

  const handleEdit = (tpl) => {
    setEditing(tpl);
    setForm({
      title: tpl.title,
      description: tpl.description || "",
      priority: tpl.priority || "medium",
      due_offset_days: tpl.due_offset_days || 0,
      assignee_id: tpl.assignee_id || "",
      stage_id: tpl.stage_id || "",
    });
  };

  const handleDelete = (id) => {
    store.deleteTaskTemplate(id);
  };

  const getAssigneeName = (assigneeId) => {
    const m = members.find(m => m.user_id === assigneeId);
    return m?.display_name || m?.email || "";
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-primary" />
            Tarefas Padrão — {pipelineName || "Funil"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-xs text-muted-foreground">
            Um template com etapa é criado automaticamente para cada etapa nova do funil, e a tarefa
            de um lead nessa etapa é fechada sozinha quando ele muda de etapa. Um template sem
            etapa ("Todo o funil") é aplicado a todo lead que entra no funil, em qualquer etapa,
            e não fecha sozinho.
          </p>

          {templates.length > 0 && (
            <div className="space-y-2">
              {templates.map(tpl => {
                const pr = priorityConfig[tpl.priority] || priorityConfig.medium;
                return (
                  <div key={tpl.id} className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/30">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="text-sm font-medium">{tpl.title}</p>
                        <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", pr.bg, pr.color)}>{pr.label}</span>
                      </div>
                      {tpl.description && <p className="text-xs text-muted-foreground mb-1">{tpl.description}</p>}
                      <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                        <span className="font-medium text-foreground">{tpl.stage_id ? stageName(tpl.stage_id) || "Etapa removida" : "Todo o funil"}</span>
                        <span>Vence em {tpl.due_offset_days || 0} dia(s)</span>
                        {tpl.assignee_id && <span>• Resp: {getAssigneeName(tpl.assignee_id)}</span>}
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => handleEdit(tpl)} className="p-1.5 rounded-lg hover:bg-info/10 text-muted-foreground hover:text-info transition-colors">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDelete(tpl.id)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {templates.length === 0 && !editing && (
            <div className="text-center py-6 text-muted-foreground">
              <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">Nenhuma tarefa padrão configurada.</p>
            </div>
          )}

          <div className="pt-3 border-t border-border">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {editing ? "Editar template" : "Novo template"}
              </p>
              {editing && (
                <button onClick={resetForm} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
                  <X className="w-3 h-3" /> Cancelar edição
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Etapa</label>
                <select value={form.stage_id} onChange={e => setForm({ ...form, stage_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="">Todo o funil (qualquer etapa)</option>
                  {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Título *</label>
                <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Ligar para confirmar interesse" />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Descrição</label>
                <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none resize-none" placeholder="Detalhes da tarefa..." />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Prioridade</label>
                  <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                    <option value="low">Baixa</option>
                    <option value="medium">Média</option>
                    <option value="high">Alta</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Vence em (dias)</label>
                  <input type="number" min="0" value={form.due_offset_days} onChange={e => setForm({ ...form, due_offset_days: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="0" />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Responsável Padrão</label>
                <select value={form.assignee_id} onChange={e => setForm({ ...form, assignee_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="">Herdar do lead</option>
                  {members.filter(m => m.user_id).map(m => (
                    <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button onClick={handleSave} disabled={!form.title.trim()}>
            {editing ? "Salvar" : "Adicionar Template"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}