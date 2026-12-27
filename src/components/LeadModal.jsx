import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Phone, MessageSquare, ListTodo, Zap, Clock, Calendar, Trash2, CheckCircle2, Circle, Plus, Pencil, User, Instagram } from "lucide-react";
import { useCrmStore } from "@/lib/crmStore";
import { useClinic } from "@/lib/ClinicContext";
import { base44 } from "@/api/base44Client";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { formatPhone, isValidPhone } from "@/lib/phoneUtils";
import { cleanHeader } from "@/lib/sheetIntegration";
import CustomFieldEditor from "@/components/CustomFieldEditor";
import CustomFieldInput from "@/components/CustomFieldInput";
import QuickActionsTab from "@/components/crm/QuickActionsTab";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { CHANNELS } from "@/lib/meta";
import { RUN_STATUS, channelName } from "@/lib/automations";

const qualityConfig = {
  gold: { label: "Ouro", color: "text-warning", bg: "bg-warning/10" },
  silver: { label: "Prata", color: "text-muted-foreground", bg: "bg-muted" },
  bronze: { label: "Bronze", color: "text-warning", bg: "bg-warning/10" },
};

const priorityConfig = {
  high: { label: "Alta", color: "text-destructive", bg: "bg-destructive/10" },
  medium: { label: "Média", color: "text-warning", bg: "bg-warning/10" },
  low: { label: "Baixa", color: "text-info", bg: "bg-info/10" },
};

const triggerLabels = {
  stage_change: "Mudança de etapa",
  appointment_approaching: "Agendamento próximo",
  task_completed: "Tarefa concluída",
  new_lead: "Lead novo",
  message_received: "Mensagem recebida",
  conversation_idle: "Conversa parada",
};

const fieldTypes = [
  { value: "text", label: "Texto" },
  { value: "number", label: "Número" },
  { value: "date", label: "Data" },
  { value: "dropdown", label: "Lista suspensa" },
  { value: "radio", label: "Múltipla escolha" },
  { value: "checkbox", label: "Caixas de seleção" },
  { value: "linear_scale", label: "Escala linear" },
  { value: "rating", label: "Classificação" },
  { value: "radio_grid", label: "Grade de escolha" },
  { value: "checkbox_grid", label: "Grade de seleção" },
];

export default function LeadModal({ open, onClose, lead, isNew, stageId, pipelineId, onCreate }) {
  const store = useCrmStore();
  const customFields = store.getCustomFields();
  const { selectedClinicId } = useClinic();
  const members = useTeamMembers(selectedClinicId);
  const [activeTab, setActiveTab] = useState("info");
  const liveLead = lead ? store.getContacts().find(c => c.id === lead.id) : null;
  const tasks = liveLead?.tasksList || [];
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTask, setNewTask] = useState({ title: "", description: "", date: "", time: "", priority: "medium", assignee_id: "" });
  const [phoneError, setPhoneError] = useState("");
  const [editingField, setEditingField] = useState(null);
  const [automations, setAutomations] = useState(null);
  // Por onde conversamos com este lead (cada conta do WhatsApp/Messenger/Instagram) e o que as automações fizeram nele.
  const [convs, setConvs] = useState([]);
  const [channels, setChannels] = useState([]);
  const [runs, setRuns] = useState([]);
  // Answers this lead gave in a connected spreadsheet/form (see Integrações). Empty for most leads.
  const [formRecords, setFormRecords] = useState([]);
  const pipelines = store.getPipelines();
  const history = [...((liveLead || lead)?.history || [])].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const [form, setForm] = useState({
    name: "",
    phone: "",
    instagram: "",
    email: "",
    type: "lead",
    quality: "bronze",
    source: "",
    tags: "",
    owner_id: "",
    pipeline_id: "",
    stage_id: "",
    custom_fields: {},
  });
  const stages = form.pipeline_id ? store.getStages(form.pipeline_id) : [];

  useEffect(() => {
    if (lead && !isNew) {
      setForm({
        name: lead.name || "",
        phone: lead.phone || "",
        instagram: lead.instagram || "",
        email: lead.email || "",
        type: lead.type || "lead",
        quality: lead.quality || "bronze",
        source: lead.source || "",
        tags: lead.tags?.join(", ") || "",
        owner_id: lead.owner_id || "",
        pipeline_id: lead.pipeline_id || "",
        stage_id: lead.stage_id || "",
        custom_fields: lead.custom_fields || {},
      });
    } else {
      setForm({
        name: "",
        phone: "",
        instagram: "",
        email: "",
        type: "lead",
        quality: "bronze",
        source: "",
        tags: "",
        owner_id: "",
        pipeline_id: pipelineId || "",
        stage_id: stageId || "",
        custom_fields: {},
      });
    }
    setActiveTab("info");
    setPhoneError("");
  }, [lead, isNew, open, stageId, pipelineId]);

  useEffect(() => {
    if (!open || !selectedClinicId) return;
    let active = true;
    base44.entities.Automation.filter({ clinic_id: selectedClinicId })
      .then(list => { if (active) setAutomations(list); })
      .catch(() => { if (active) setAutomations([]); });
    return () => { active = false; };
  }, [open, selectedClinicId]);

  useEffect(() => {
    setConvs([]); setRuns([]);
    if (!open || !lead?.id || isNew || !selectedClinicId) return;
    let active = true;
    Promise.all([
      base44.entities.Conversation.filter({ contact_id: lead.id }, "-last_message_at", 20),
      base44.entities.MessagingChannel.filter({ clinic_id: selectedClinicId }),
      base44.entities.AutomationRun.filter({ contact_id: lead.id }, "-created_date", 20),
    ]).then(([c, ch, r]) => { if (active) { setConvs(c); setChannels(ch); setRuns(r); } }).catch(() => {});
    return () => { active = false; };
  }, [open, lead?.id, isNew, selectedClinicId]);

  useEffect(() => {
    setFormRecords([]);
    if (!open || !lead?.id || isNew) return;
    let active = true;
    base44.entities.SheetRecord.filter({ contact_id: lead.id })
      .then(list => { if (active) setFormRecords(list); })
      .catch(() => {});
    return () => { active = false; };
  }, [open, lead?.id, isNew]);

  const isExisting = !!lead && !isNew;

  const tabs = [
    { id: "info", label: "Informações" },
    ...(formRecords.length > 0 ? [{ id: "form", label: "Formulário" }] : []),
    { id: "tasks", label: "Tarefas" },
    { id: "quick", label: "Ações Rápidas" },
    { id: "automations", label: "Automações" },
    { id: "history", label: "Histórico" },
    { id: "fields", label: "Campos" },
  ];

  const handleSave = () => {
    const hasInstagram = form.instagram.trim().length > 0;
    if (form.phone && !isValidPhone(form.phone)) {
      setPhoneError("Telefone inválido. Use o formato (00) 00000-0000");
      return;
    }
    if (!form.phone && !hasInstagram) {
      setPhoneError("Informe o telefone ou o Instagram.");
      return;
    }
    setPhoneError("");
    const tagsArray = form.tags.split(",").map(t => t.trim()).filter(Boolean);

    if (isNew) {
      onCreate?.({
        name: form.name,
        phone: form.phone,
        instagram: form.instagram,
        email: form.email,
        type: form.type,
        quality: form.quality,
        source: form.source,
        tags: tagsArray,
        owner_id: form.owner_id || null,
        stage_id: form.stage_id || stageId,
        customFields: form.custom_fields,
        enteredDate: new Date().toLocaleDateString("pt-BR"),
        daysInStage: 0,
      });
    } else {
      const pipelineChanged = (form.pipeline_id || null) !== (lead.pipeline_id || null);
      const baseFields = {
        name: form.name,
        phone: form.phone,
        instagram: form.instagram,
        email: form.email,
        quality: form.quality,
        source: form.source,
        tags: tagsArray,
        owner_id: form.owner_id || null,
        custom_fields: form.custom_fields,
      };
      if (pipelineChanged && form.pipeline_id) {
        // moveContactToPipeline stamps history, resets the stage timer and
        // converts lead<->patient to keep the card visible in the target funnel.
        store.moveContactToPipeline(lead.id, form.pipeline_id);
        if (form.stage_id) store.moveContact(lead.id, form.stage_id);
        store.updateContact(lead.id, baseFields);
      } else {
        store.updateContact(lead.id, {
          ...baseFields,
          type: form.type,
          pipeline_id: form.pipeline_id || null,
          stage_id: form.stage_id || stages[0]?.id || null,
        });
      }
    }
    onClose();
  };

  const toggleTask = (id) => {
    store.toggleTask(lead.id, id);
  };

  const handleAddTask = () => {
    if (!newTask.title.trim()) return;
    const datePart = newTask.date ? newTask.date.split("-").reverse().join("/") : "Sem data";
    const due = newTask.time ? `${datePart} ${newTask.time}` : datePart;
    store.addTask(lead.id, { title: newTask.title, description: newTask.description, due, priority: newTask.priority, assignee_id: newTask.assignee_id || null });
    setNewTask({ title: "", description: "", date: "", time: "", priority: "medium", assignee_id: "" });
    setNewTaskOpen(false);
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "Novo Lead" : lead?.name || "Lead"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {isExisting && (
            <>
              <div className="flex items-center gap-2 p-3 rounded-lg bg-muted flex-wrap">
                <Phone className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm">{form.phone || (form.instagram ? `@${form.instagram}` : "Sem telefone/Instagram")}</span>
                <div className="flex-1" />
                {form.phone && (
                  <>
                    {channels.some(c => c.status === "connected") ? (
                      <Button size="sm" variant="outline" asChild><Link to={`/inbox?contact=${lead.id}`} onClick={onClose}><MessageSquare className="w-3.5 h-3.5 mr-1" />Atendimento</Link></Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => window.open(`https://wa.me/55${form.phone.replace(/\D/g, "")}`, "_blank", "noreferrer")}><MessageSquare className="w-3.5 h-3.5 mr-1" />WhatsApp</Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => window.location.href = `tel:${form.phone.replace(/\D/g, "")}`}><Phone className="w-3.5 h-3.5 mr-1" />Ligar</Button>
                  </>
                )}
                {form.instagram && (
                  <Button size="sm" variant="outline" onClick={() => window.open(`https://instagram.com/${form.instagram}`, "_blank", "noreferrer")}><Instagram className="w-3.5 h-3.5 mr-1" />Instagram</Button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Qualidade</label>
                  <div className="mt-1">
                    <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", qualityConfig[lead.quality]?.bg, qualityConfig[lead.quality]?.color)}>
                      {qualityConfig[lead.quality]?.label}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tarefas</label>
                  <p className="text-sm mt-1 flex items-center gap-1"><ListTodo className="w-3.5 h-3.5" />{tasks.length} tarefa(s)</p>
                </div>
              </div>

              {(convs.length > 0 || lead.source_channel_label || lead.opted_out) && (
                <div className="space-y-2 p-3 rounded-lg border border-border">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Canais de contato</label>
                    {lead.source_channel_label && <span className="text-xs text-muted-foreground">Chegou por <b className="text-foreground">{lead.source_channel_label}</b></span>}
                  </div>
                  {convs.length === 0 && <p className="text-xs text-muted-foreground">Ainda não houve conversa por nenhuma conta conectada.</p>}
                  {convs.map(c => {
                    const ch = channels.find(x => x.id === c.channel_id);
                    const meta = CHANNELS[c.channel_type] || CHANNELS.whatsapp;
                    const Icon = meta.icon;
                    return (
                      <div key={c.id} className="flex items-center gap-3 p-2 rounded-lg bg-muted/40">
                        <span className={cn("w-8 h-8 rounded-full flex items-center justify-center shrink-0", meta.bg)}><Icon className={cn("w-4 h-4", meta.color)} /></span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{meta.label} · {channelName(ch) || "conta removida"}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            Cliente: {c.channel_type === "instagram" ? (c.username ? `@${c.username}` : c.display_name) : c.channel_type === "whatsapp" ? (form.phone || c.display_name) : c.display_name || "—"}
                            {c.last_message_at ? ` · última mensagem ${new Date(c.last_message_at).toLocaleDateString("pt-BR")}` : ""}
                            {c.unread_count > 0 ? ` · ${c.unread_count} não lida(s)` : ""}
                          </p>
                        </div>
                        <Link to={`/inbox?conversation=${c.id}`} onClick={onClose} className="text-xs font-medium text-primary hover:underline shrink-0">Abrir conversa</Link>
                      </div>
                    );
                  })}
                  {lead.opted_out && (
                    <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-warning/10 text-warning text-xs">
                      <span>Este contato pediu para não receber mensagens automáticas{lead.opted_out_at ? ` (${new Date(lead.opted_out_at).toLocaleDateString("pt-BR")})` : ""}.</span>
                      <button className="font-semibold underline shrink-0" onClick={() => { base44.entities.Contact.update(lead.id, { opted_out: false }).then(() => store.refreshContacts()); }}>Voltou a aceitar</button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 p-3 rounded-lg bg-muted/50">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Entrou no funil</label>
                  <p className="text-sm mt-1 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-muted-foreground" />{lead.enteredDate || "—"}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tempo na etapa</label>
                  <p className="text-sm mt-1 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-muted-foreground" />{lead.daysInStage != null ? (lead.daysInStage === 0 ? "hoje" : `há ${lead.daysInStage} dias`) : "—"}</p>
                </div>
              </div>
            </>
          )}

          <div className="border-b border-border">
            <div className="flex gap-1 overflow-x-auto">
              {tabs.map(t => (
                <button key={t.id} onClick={() => setActiveTab(t.id)} className={cn("px-3 pb-2 pt-1 text-sm font-medium border-b-2 whitespace-nowrap transition-colors", activeTab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {activeTab === "info" && (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome *</label>
                <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Nome do lead" />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Telefone</label>
                <input type="text" value={form.phone} onChange={e => { setForm({ ...form, phone: formatPhone(e.target.value) }); setPhoneError(""); }} className={cn("w-full mt-1 px-3 py-2 text-sm rounded-lg border focus:ring-2 focus:ring-ring outline-none", phoneError ? "border-destructive" : "border-border")} placeholder="(00) 00000-0000" />
                {phoneError && <p className="text-xs text-destructive mt-1">{phoneError}</p>}
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Instagram</label>
                <input type="text" value={form.instagram} onChange={e => { setForm({ ...form, instagram: e.target.value.trim().replace(/^@+/, "") }); setPhoneError(""); }} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="usuario.instagram" />
              </div>
              {!form.phone && !form.instagram && <p className="text-xs text-muted-foreground -mt-1">Informe pelo menos um: Telefone ou Instagram.</p>}
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">E-mail</label>
                <input type="text" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="email@exemplo.com" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo</label>
                  <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                    <option value="lead">Lead</option>
                    <option value="patient">Paciente</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Qualidade</label>
                  <select value={form.quality} onChange={e => setForm({ ...form, quality: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                    <option value="bronze">Bronze</option>
                    <option value="silver">Prata</option>
                    <option value="gold">Ouro</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Origem</label>
                  <input type="text" value={form.source} onChange={e => setForm({ ...form, source: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Instagram, Google..." />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tags</label>
                  <input type="text" value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="VIP, Urgente..." />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Responsável</label>
                <select value={form.owner_id} onChange={e => setForm({ ...form, owner_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="">Sem responsável</option>
                  {members.filter(m => m.user_id).map(m => (
                    <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>
                  ))}
                </select>
              </div>
              {isExisting && pipelines.length > 0 && (
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Funil</label>
                  <select
                    value={form.pipeline_id}
                    onChange={e => {
                      const pid = e.target.value;
                      const st = store.getStages(pid);
                      setForm(prev => ({ ...prev, pipeline_id: pid, stage_id: st[0]?.id || "" }));
                    }}
                    className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none"
                  >
                    {pipelines.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  {form.pipeline_id !== lead.pipeline_id && (
                    <p className="text-xs text-warning mt-1">Ao salvar, o lead entra na 1ª etapa deste funil e a contagem de tempo reinicia.</p>
                  )}
                </div>
              )}
              {stages.length > 0 && (
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Etapa do funil</label>
                  <select value={form.stage_id} onChange={e => setForm({ ...form, stage_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                    {stages.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {customFields.length > 0 && (
                <div className="border-t border-border pt-3 space-y-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Campos personalizados</p>
                  {customFields.map(cf => (
                    <div key={cf.id}>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{cf.label}</label>
                      <CustomFieldInput field={cf} value={form.custom_fields[cf.name]} onChange={val => setForm(prev => ({ ...prev, custom_fields: { ...prev.custom_fields, [cf.name]: val } }))} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "form" && (
            <div className="space-y-4">
              {formRecords.map(rec => (
                <div key={rec.id} className="rounded-lg border border-border p-3 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {rec.sync_status === "duplicate" ? "Novo preenchimento (o lead já existia)" : "Preenchimento que originou este lead"}
                    {rec.submitted_at ? ` • ${new Date(rec.submitted_at).toLocaleString("pt-BR")}` : ""}
                  </p>
                  <dl className="space-y-2.5">
                    {Object.entries(rec.data || {}).filter(([, v]) => String(v ?? "").trim() !== "").map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{cleanHeader(k)}</dt>
                        <dd className="text-sm whitespace-pre-wrap break-words">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          )}

          {activeTab === "tasks" && (
            <div className="space-y-2">
              {isExisting ? (
                <button onClick={() => setNewTaskOpen(true)} className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg border-2 border-dashed border-border text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors">
                  <Plus className="w-4 h-4" /> Nova Tarefa
                </button>
              ) : (
                <div className="text-center py-3 text-sm text-muted-foreground bg-muted/30 rounded-lg">
                  Salve o lead para adicionar e gerenciar tarefas.
                </div>
              )}
              {tasks.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <ListTodo className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Nenhuma tarefa para este lead.</p>
                </div>
              ) : (
                tasks.map(t => {
                  const pr = priorityConfig[t.priority];
                  const assignee = t.assignee_id ? members.find(m => m.user_id === t.assignee_id) : null;
                  return (
                    <div key={t.id} className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                      <button onClick={() => toggleTask(t.id)}>
                        {t.done ? <CheckCircle2 className="w-5 h-5 text-success" /> : <Circle className="w-5 h-5 text-muted-foreground" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className={cn("text-sm font-medium", t.done && "line-through text-muted-foreground")}>{t.title}</p>
                        {t.description && <p className="text-xs text-muted-foreground">{t.description}</p>}
                        <p className="text-xs text-muted-foreground flex items-center gap-2">
                          {t.due}
                          {assignee && <span className="flex items-center gap-0.5"><User className="w-3 h-3" />{assignee.display_name || assignee.email}</span>}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {t.done && t.completed_by_name && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-success/10 text-success text-[10px] font-medium">
                            <CheckCircle2 className="w-2.5 h-2.5" />{t.completed_by_name}
                          </span>
                        )}
                        <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", pr.bg, pr.color)}>{pr.label}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === "quick" && (
            <QuickActionsTab lead={liveLead || lead} />
          )}

          {activeTab === "automations" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">O que as automações fizeram neste lead</p>
                {runs.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic p-3 rounded-lg bg-muted/50 text-center">Nenhuma automação rodou para este lead ainda.</p>
                ) : runs.map(r => {
                  const st = RUN_STATUS[r.status] || RUN_STATUS.completed;
                  const last = (r.log || []).filter(l => l.type !== "fim").slice(-1)[0];
                  return (
                    <div key={r.id} className="p-3 rounded-lg bg-muted/50 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium truncate">{r.automation_name}</p>
                        <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0", st.cls)}>{st.label}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{new Date(r.started_at || r.created_date).toLocaleString("pt-BR")}{last ? ` · ${last.message}` : ""}</p>
                    </div>
                  );
                })}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Automações da empresa</p>
                {automations === null ? (
                  <p className="text-sm text-muted-foreground text-center py-4">Carregando…</p>
                ) : automations.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic p-3 rounded-lg bg-muted/50 text-center">Nenhuma automação configurada. Crie automações na página Automações.</p>
                ) : automations.map(a => (
                  <div key={a.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={cn("p-2 rounded-lg", a.enabled ? "bg-success/10" : "bg-muted")}>
                        <Zap className={cn("w-3.5 h-3.5", a.enabled ? "text-success" : "text-muted-foreground")} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{a.name}</p>
                        <p className="text-xs text-muted-foreground">{triggerLabels[a.trigger_type] || a.trigger_type}</p>
                      </div>
                    </div>
                    <span className={cn("text-[10px] font-semibold px-2 py-1 rounded-full", a.enabled ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
                      {a.enabled ? "Ativa" : "Inativa"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "history" && (
            <div className="space-y-1">
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground italic p-3 rounded-lg bg-muted/50 text-center">Nenhum evento registrado ainda.</p>
              ) : history.map((h, i) => (
                <div key={i} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <div className="w-2.5 h-2.5 rounded-full bg-primary" />
                    </div>
                    {i < history.length - 1 && <div className="w-px flex-1 bg-border my-1" />}
                  </div>
                  <div className="pb-4">
                    <p className="text-sm font-medium">{h.event}</p>
                    <p className="text-xs text-muted-foreground">
                      {h.date ? new Date(h.date).toLocaleString("pt-BR") : ""}{h.user_name ? ` • ${h.user_name}` : ""}
                    </p>
                    {h.details && <p className="text-xs text-muted-foreground mt-0.5">{h.details}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "fields" && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Campos personalizados associados a todos os contatos (leads e pacientes).</p>
              {customFields.length === 0 && (
                <p className="text-sm text-muted-foreground italic p-3 rounded-lg bg-muted/50 text-center">Nenhum campo personalizado. Crie um abaixo.</p>
              )}
              {customFields.map(cf => (
                <div key={cf.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                  <div>
                    <p className="text-sm font-medium">{cf.label}</p>
                    <p className="text-xs text-muted-foreground">Tipo: {fieldTypes.find(ft => ft.value === cf.type)?.label || cf.type}</p>
                    {cf.options?.length > 0 && <p className="text-xs text-muted-foreground mt-0.5">{cf.options.length} opções</p>}
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => setEditingField(cf)} className="p-1.5 rounded-lg hover:bg-info/10 text-muted-foreground hover:text-info transition-colors">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => store.deleteCustomField(cf.id)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="pt-2 border-t border-border">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{editingField ? "Editar campo" : "Criar novo campo"}</p>
                <CustomFieldEditor
                  key={editingField?.id || 'new'}
                  editingField={editingField}
                  onCancelEdit={() => setEditingField(null)}
                  onSave={(field) => {
                    if (field.id) { store.updateCustomField(field.id, field); setEditingField(null); }
                    else { store.addCustomField(field); }
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave}>{isNew ? "Criar Lead" : "Salvar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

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
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data</label>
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
          <Button onClick={handleAddTask} disabled={!newTask.title.trim()}>Criar Tarefa</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}