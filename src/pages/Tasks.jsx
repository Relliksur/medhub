import React, { useState, useEffect } from "react";
import { Plus, Clock, CheckCircle2, Circle, ListTodo, Loader2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { crmStore } from "@/lib/crmStore";
import { useClinic } from "@/lib/ClinicContext";
import { useAuth } from "@/lib/AuthContext";
import { useTeamMembers } from "@/hooks/useTeamMembers";

const priorityConfig = {
  high: { label: "Alta", color: "text-rose-600", bg: "bg-rose-50" },
  medium: { label: "Média", color: "text-amber-600", bg: "bg-amber-50" },
  low: { label: "Baixa", color: "text-blue-600", bg: "bg-blue-50" },
};

const formatDue = (dateStr) => {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const taskDate = new Date(d);
    taskDate.setHours(0, 0, 0, 0);
    const diff = Math.round((taskDate - today) / 86400000);
    const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (diff === 0) return `Hoje, ${time}`;
    if (diff === 1) return `Amanhã, ${time}`;
    if (diff === -1) return `Ontem, ${time}`;
    return `${d.toLocaleDateString("pt-BR")} ${time}`;
  } catch { return ""; }
};

const isOverdue = (t) => t.status === "pending" && t.due_date && new Date(t.due_date) < new Date();

export default function Tasks() {
  const { selectedClinicId } = useClinic();
  const { user } = useAuth();
  const members = useTeamMembers(selectedClinicId);
  const membersByUserId = {};
  members.forEach(m => { if (m.user_id) membersByUserId[m.user_id] = m; });

  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTask, setNewTask] = useState({ title: "", description: "", date: "", time: "", priority: "medium", assignee_id: "" });

  useEffect(() => {
    if (selectedClinicId) loadTasks();
  }, [selectedClinicId]);

  const loadTasks = async () => {
    setLoading(true);
    try {
      const list = await base44.entities.Task.filter({ clinic_id: selectedClinicId }, "-due_date");
      setTasks(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const toggleTask = async (id, currentStatus) => {
    const newStatus = currentStatus === "completed" ? "pending" : "completed";
    const isCompleting = newStatus === "completed";
    const userName = user?.full_name || user?.email || "";
    setTasks(prev => prev.map(t => t.id === id ? { ...t, status: newStatus, completed_by_name: isCompleting ? userName : null } : t));
    crmStore.markTaskStatus(id, isCompleting, userName);
    try {
      await base44.entities.Task.update(id, {
        status: newStatus,
        completed_by_id: isCompleting ? user?.id : null,
        completed_by_name: isCompleting ? userName : null,
      });
    } catch (e) {
      console.error(e);
      loadTasks();
    }
  };

  const handleCreate = async () => {
    if (!newTask.title.trim() || !newTask.date) return;
    const dueDate = newTask.time
      ? new Date(`${newTask.date}T${newTask.time}`).toISOString()
      : new Date(newTask.date + "T23:59").toISOString();
    try {
      const created = await base44.entities.Task.create({
        clinic_id: selectedClinicId,
        title: newTask.title,
        description: newTask.description,
        due_date: dueDate,
        priority: newTask.priority,
        assignee_id: newTask.assignee_id || null,
        status: "pending",
      });
      setTasks(prev => [created, ...prev]);
      setNewTask({ title: "", description: "", date: "", time: "", priority: "medium", assignee_id: "" });
      setNewTaskOpen(false);
    } catch (e) {
      console.error(e);
    }
  };

  const filtered = filter === "all" ? tasks
    : filter === "pending" ? tasks.filter(t => t.status === "pending")
    : filter === "overdue" ? tasks.filter(isOverdue)
    : tasks.filter(t => t.status === "completed");

  const filterTabs = [
    { id: "all", label: "Todas" },
    { id: "pending", label: "Pendentes" },
    { id: "overdue", label: "Atrasadas" },
    { id: "completed", label: "Concluídas" },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4 max-w-[1200px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold">Minhas Tarefas</h1>
          <p className="text-muted-foreground text-sm">Tarefas da clínica</p>
        </div>
        <Button size="sm" onClick={() => setNewTaskOpen(true)}><Plus className="w-4 h-4 mr-1" />Nova Tarefa</Button>
      </div>

      <div className="flex gap-2">
        {filterTabs.map(f => (
          <button key={f.id} onClick={() => setFilter(f.id)} className={cn("px-4 py-1.5 rounded-lg text-sm font-medium border transition-colors", filter === f.id ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:bg-muted")}>
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <ListTodo className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Nenhuma tarefa {filter === "pending" ? "pendente" : filter === "completed" ? "concluída" : filter === "overdue" ? "atrasada" : ""}.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(t => {
            const pr = priorityConfig[t.priority] || priorityConfig.medium;
            const overdue = isOverdue(t);
            const assignee = t.assignee_id ? membersByUserId[t.assignee_id] : null;
            return (
              <div key={t.id} className="flex items-center gap-3 p-4 rounded-xl border border-border bg-card hover:shadow-sm transition-shadow">
                <button onClick={() => toggleTask(t.id, t.status)} className="shrink-0">
                  {t.status === "completed" ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <Circle className={cn("w-5 h-5 text-muted-foreground hover:text-primary transition-colors", overdue && "text-rose-500")} />}
                </button>
                <div className="flex-1 min-w-0">
                  <p className={cn("text-sm font-medium", t.status === "completed" && "line-through text-muted-foreground")}>{t.title}</p>
                  {t.description && <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>}
                  {assignee && <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1"><User className="w-3 h-3" />{assignee.display_name || assignee.email}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {t.status === "completed" && t.completed_by_name && (
                    <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-full bg-emerald-50 text-emerald-600 text-xs font-medium">
                      <CheckCircle2 className="w-3 h-3" />{t.completed_by_name}
                    </span>
                  )}
                  <span className={cn("text-xs flex items-center gap-1", overdue ? "text-rose-600 font-semibold" : "text-muted-foreground")}><Clock className="w-3 h-3" />{formatDue(t.due_date)}</span>
                  <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", pr.bg, pr.color)}>{pr.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={newTaskOpen} onOpenChange={setNewTaskOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Nova Tarefa</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Título *</label>
              <input type="text" value={newTask.title} onChange={e => setNewTask({ ...newTask, title: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="O que precisa ser feito?" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Descrição</label>
              <textarea value={newTask.description} onChange={e => setNewTask({ ...newTask, description: e.target.value })} rows={2} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none resize-none" placeholder="Detalhes da tarefa..." />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data *</label>
                <input type="date" value={newTask.date} onChange={e => setNewTask({ ...newTask, date: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Hora</label>
                <input type="time" value={newTask.time} onChange={e => setNewTask({ ...newTask, time: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Prioridade</label>
                <select value={newTask.priority} onChange={e => setNewTask({ ...newTask, priority: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="low">Baixa</option>
                  <option value="medium">Média</option>
                  <option value="high">Alta</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Responsável</label>
                <select value={newTask.assignee_id} onChange={e => setNewTask({ ...newTask, assignee_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="">Sem responsável</option>
                  {members.filter(m => m.user_id).map(m => (
                    <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewTaskOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={!newTask.title.trim() || !newTask.date}>Criar Tarefa</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}