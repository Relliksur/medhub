import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, Eye, Info, AlertTriangle, Zap, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { CHANNELS } from "@/lib/meta";
import {
  STEP_TYPES, TRIGGERS, WEEKDAYS, VARIABLES, TEMPLATE_STATUS, autoCall, blankRule, channelName, describeStep, describeTrigger,
  newStep, normalizeRule, stepOf, triggerOf,
} from "@/lib/automations";

const sel = "w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none";
const lbl = "text-xs font-semibold text-muted-foreground uppercase tracking-wider";
const SOURCES = ["WhatsApp", "Messenger", "Instagram", "Formulário", "Indicação", "Site"];

function Section({ n, title, hint, children }) {
  return (
    <section className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{n}</span>
        <div><h3 className="text-sm font-semibold">{title}</h3>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
      </div>
      <div className="pl-9 space-y-3">{children}</div>
    </section>
  );
}

function Toggle({ label, hint, checked, onChange }) {
  return (
    <div className="flex items-start justify-between gap-4 p-3 rounded-lg border border-border">
      <div><p className="text-sm font-medium">{label}</p>{hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}</div>
      <Switch checked={!!checked} onCheckedChange={onChange} />
    </div>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick} className={cn("text-xs px-2.5 py-1 rounded-full border transition-colors", active ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground hover:bg-muted")}>
      {children}
    </button>
  );
}

function DaysPicker({ value, onChange }) {
  const days = value?.length ? value : [];
  return (
    <div className="flex gap-1">
      {WEEKDAYS.map(([l, d]) => <Chip key={d} active={days.includes(d)} onClick={() => onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{l}</Chip>)}
    </div>
  );
}

export default function AutomationBuilder({
  open, onClose, clinicId, rule, initial, channels, templates, pipelines, stagesOf, taskTemplates, members, onSaved, onNewTemplate,
}) {
  const [form, setForm] = useState(blankRule());
  const [saving, setSaving] = useState("");
  const [leads, setLeads] = useState([]);
  const [leadId, setLeadId] = useState("");
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [keywordText, setKeywordText] = useState("");

  useEffect(() => {
    if (!open) return;
    const f = rule ? normalizeRule(rule) : { ...blankRule(), ...(initial || {}) };
    setForm({ ...f, filters: f.filters || {}, settings: { ...blankRule().settings, ...(f.settings || {}) }, trigger_config: f.trigger_config || {} });
    setKeywordText((f.trigger_config?.keywords || []).join(", "));
    setPreview(null); setLeadId("");
  }, [open, rule, initial]);

  useEffect(() => {
    if (!open || !clinicId) return;
    base44.entities.Contact.filter({ clinic_id: clinicId }, "-created_date", 60)
      .then((l) => setLeads(l.filter((c) => !c.deleted_at))).catch(() => setLeads([]));
  }, [open, clinicId]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setCfg = (patch) => setForm((f) => ({ ...f, trigger_config: { ...f.trigger_config, ...patch } }));
  const setFilter = (patch) => setForm((f) => ({ ...f, filters: { ...f.filters, ...patch } }));
  const setSettings = (patch) => setForm((f) => ({ ...f, settings: { ...f.settings, ...patch } }));
  const setStep = (i, patch) => setForm((f) => ({ ...f, steps: f.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const moveStep = (i, d) => setForm((f) => {
    const steps = [...f.steps]; const j = i + d; if (j < 0 || j >= steps.length) return f;
    [steps[i], steps[j]] = [steps[j], steps[i]]; return { ...f, steps };
  });

  const liveChannels = channels.filter((c) => c.status !== "disconnected");
  const tplById = useMemo(() => Object.fromEntries(templates.map((t) => [t.id, t])), [templates]);
  const waTemplates = templates.filter((t) => t.kind === "whatsapp");
  const allStages = pipelines.flatMap((p) => (stagesOf(p.id) || []).map((s) => ({ ...s, pipeline_name: p.name })));
  const ctx = {
    stageName: (id) => allStages.find((s) => s.id === id)?.name,
    taskTitle: (id) => taskTemplates.find((t) => t.id === id)?.title,
    templateName: (id) => tplById[id]?.name,
    memberName: (id) => { const m = members.find((x) => x.user_id === id); return m?.display_name || m?.email; },
  };
  const trigger = triggerOf(form.trigger_type);
  const channelScoped = ["message_received", "new_lead", "conversation_idle"].includes(form.trigger_type);
  const idle = Number(form.trigger_config.idle_minutes) || 0;

  const problems = useMemo(() => {
    const p = [];
    if (!form.name.trim()) p.push("Dê um nome à automação.");
    if (!form.steps.length) p.push("Adicione ao menos um passo.");
    const c = form.trigger_config;
    if (form.trigger_type === "stage_change" && !c.stage_id) p.push("Escolha a etapa do gatilho.");
    if (form.trigger_type === "task_completed" && !c.task_template_id) p.push("Escolha a tarefa padrão do gatilho.");
    if (form.trigger_type === "message_received" && c.scope === "keyword" && !keywordText.trim()) p.push("Informe as palavras-chave.");
    if (form.trigger_type === "conversation_idle" && !(idle > 0)) p.push("Informe depois de quanto tempo sem resposta.");
    form.steps.forEach((s, i) => {
      const n = i + 1;
      if (s.type === "send_message" && !s.template_id) p.push(`Passo ${n}: escolha a mensagem.`);
      if (s.type === "send_message" && s.channel_mode === "specific" && !s.channel_id) p.push(`Passo ${n}: escolha a conta.`);
      if (s.type === "wait" && !(Number(s.amount) > 0)) p.push(`Passo ${n}: informe o tempo de espera.`);
      if (s.type === "create_task" && !s.title.trim()) p.push(`Passo ${n}: informe o título da tarefa.`);
      if (s.type === "move_stage" && !s.stage_id) p.push(`Passo ${n}: escolha a etapa.`);
      if (s.type === "assign_owner" && !s.user_id) p.push(`Passo ${n}: escolha o responsável.`);
      if (s.type === "add_tag" && !s.tag.trim()) p.push(`Passo ${n}: informe a tag.`);
    });
    return p;
  }, [form, keywordText, idle]);

  const payload = (enabled) => {
    const trigger_config = { ...form.trigger_config };
    if (form.trigger_type === "message_received" && trigger_config.scope === "keyword") trigger_config.keywords = keywordText.split(",").map((k) => k.trim()).filter(Boolean);
    return { ...form, id: rule?.id, trigger_config, enabled };
  };

  const save = async (enabled) => {
    setSaving(enabled ? "on" : "off");
    try {
      const r = await autoCall("auto_save", clinicId, payload(enabled));
      if (!r?.ok) { toast({ title: "Não foi possível salvar", description: r?.message, variant: "destructive" }); return; }
      toast({
        title: enabled ? "Automação ativada" : "Rascunho salvo",
        description: r.warnings?.length ? r.warnings[0] : enabled ? "Ela passa a valer para os próximos eventos." : "Ela fica desligada até você ativar.",
      });
      onSaved?.(r.rule);
      onClose();
    } finally { setSaving(""); }
  };

  const runPreview = async () => {
    if (!leadId) return;
    setPreviewing(true);
    const r = await autoCall("auto_preview", clinicId, { ...payload(false), contact_id: leadId });
    setPreviewing(false);
    if (r?.ok) setPreview(r.steps);
    else toast({ title: "Não foi possível pré-visualizar", description: r?.message, variant: "destructive" });
  };

  const stageSelect = (value, onChange) => (
    <select value={value || ""} onChange={(e) => onChange(e.target.value)} className={sel}>
      <option value="">Selecione uma etapa…</option>
      {pipelines.map((p) => { const st = stagesOf(p.id) || []; return st.length ? <optgroup key={p.id} label={p.name}>{st.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup> : null; })}
    </select>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Zap className="w-5 h-5 text-primary" />{rule ? "Editar automação" : "Nova automação"}</DialogTitle></DialogHeader>

        <div className="space-y-7 py-2">
          <Section n={1} title="Quando isso acontecer…" hint="Escolha o gatilho. Cada vez que ele ocorre para um contato, o fluxo abaixo roda para aquele contato.">
            <div>
              <label className={lbl}>Nome da automação *</label>
              <Input value={form.name} onChange={(e) => set({ name: e.target.value })} className="mt-1" placeholder="Ex.: Boas-vindas ao primeiro contato" />
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {TRIGGERS.map((t) => (
                <button key={t.id} onClick={() => set({ trigger_type: t.id, trigger_config: t.id === "message_received" ? { scope: "first" } : t.id === "conversation_idle" ? { idle_mode: "awaiting_customer", idle_minutes: 180, max_idle_hours: 72 } : t.id === "appointment_approaching" ? { timing: "days", days_before: 1, at_time: "09:00" } : {} })}
                  className={cn("flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors", form.trigger_type === t.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted")}>
                  <t.icon className={cn("w-4 h-4 mt-0.5 shrink-0", form.trigger_type === t.id ? "text-primary" : "text-muted-foreground")} />
                  <span><span className="block text-sm font-medium">{t.label}</span><span className="block text-[11px] text-muted-foreground leading-snug">{t.desc}</span></span>
                </button>
              ))}
            </div>

            {form.trigger_type === "stage_change" && <div><label className={lbl}>Etapa do funil *</label>{stageSelect(form.trigger_config.stage_id, (v) => setCfg({ stage_id: v }))}</div>}
            {form.trigger_type === "task_completed" && (
              <div>
                <label className={lbl}>Tarefa padrão *</label>
                <select value={form.trigger_config.task_template_id || ""} onChange={(e) => setCfg({ task_template_id: e.target.value })} className={sel}>
                  <option value="">Selecione…</option>
                  {pipelines.map((p) => { const ts = taskTemplates.filter((t) => t.pipeline_id === p.id); return ts.length ? <optgroup key={p.id} label={p.name}>{ts.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup> : null; })}
                </select>
              </div>
            )}
            {form.trigger_type === "message_received" && (
              <div className="space-y-2">
                <label className={lbl}>Qual mensagem?</label>
                <div className="flex flex-wrap gap-1.5">
                  {[["first", "A primeira do cliente"], ["any", "Qualquer mensagem"], ["keyword", "Que tenha palavra-chave"]].map(([k, t]) => <Chip key={k} active={(form.trigger_config.scope || "first") === k} onClick={() => setCfg({ scope: k })}>{t}</Chip>)}
                </div>
                {form.trigger_config.scope === "keyword" && (
                  <div><Input value={keywordText} onChange={(e) => setKeywordText(e.target.value)} placeholder="preço, valor, agendar (separe por vírgula)" /><p className="text-[11px] text-muted-foreground mt-1">Ignora maiúsculas e acentos. Dispara se a mensagem contiver qualquer uma.</p></div>
                )}
              </div>
            )}
            {form.trigger_type === "conversation_idle" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[["awaiting_customer", "Cliente não respondeu (follow-up)"], ["awaiting_team", "Equipe não respondeu o cliente"]].map(([k, t]) => <Chip key={k} active={(form.trigger_config.idle_mode || "awaiting_customer") === k} onClick={() => setCfg({ idle_mode: k })}>{t}</Chip>)}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={lbl}>Depois de quanto tempo</label>
                    <div className="flex gap-2 mt-1">
                      <Input type="number" min="1" value={idle >= 60 && idle % 60 === 0 ? idle / 60 : idle} onChange={(e) => { const v = Number(e.target.value) || 0; setCfg({ idle_minutes: idle >= 60 && idle % 60 === 0 ? v * 60 : v }); }} />
                      <select value={idle >= 60 && idle % 60 === 0 ? "h" : "m"} onChange={(e) => setCfg({ idle_minutes: e.target.value === "h" ? Math.max(1, Math.round(idle / 60)) * 60 : Math.max(1, idle) })} className="px-2 text-sm rounded-lg border border-border bg-card"><option value="m">min</option><option value="h">horas</option></select>
                    </div>
                  </div>
                  <div><label className={lbl}>Ignorar conversas paradas há mais de (h)</label><Input type="number" min="1" className="mt-1" value={form.trigger_config.max_idle_hours ?? 72} onChange={(e) => setCfg({ max_idle_hours: Number(e.target.value) || 72 })} /></div>
                </div>
              </div>
            )}
            {form.trigger_type === "appointment_approaching" && (
              <div className="space-y-2">
                <div className="flex gap-1.5">{[["days", "Dias antes, em um horário fixo"], ["hours", "Horas antes da consulta"]].map(([k, t]) => <Chip key={k} active={(form.trigger_config.timing || "days") === k} onClick={() => setCfg({ timing: k })}>{t}</Chip>)}</div>
                {(form.trigger_config.timing || "days") === "days" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={lbl}>Dias antes</label><Input type="number" min="0" max="30" className="mt-1" value={form.trigger_config.days_before ?? 1} onChange={(e) => setCfg({ days_before: Number(e.target.value) })} /></div>
                    <div><label className={lbl}>Enviar às</label><Input type="time" className="mt-1" value={form.trigger_config.at_time || "09:00"} onChange={(e) => setCfg({ at_time: e.target.value })} /></div>
                  </div>
                ) : (
                  <div><label className={lbl}>Horas antes</label><Input type="number" min="1" className="mt-1 max-w-[160px]" value={form.trigger_config.hours_before ?? 2} onChange={(e) => setCfg({ hours_before: Number(e.target.value) })} /></div>
                )}
                <p className="text-[11px] text-muted-foreground">Vale para agendamentos “agendado” ou “confirmado”. Se a consulta for remarcada, o lembrete é refeito para o novo horário.</p>
              </div>
            )}
            {form.trigger_type === "new_lead" && <p className="text-xs text-muted-foreground flex gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />Vale para leads que entram depois que a automação for ativada (os que já estão no CRM não recebem nada). Leads de planilha/formulário são detectados em até 5 minutos.</p>}

            <details className="rounded-lg border border-border p-3 group">
              <summary className="text-sm font-medium cursor-pointer select-none">Só quando… <span className="text-xs font-normal text-muted-foreground">(filtros opcionais)</span></summary>
              <div className="space-y-4 mt-3">
                {channelScoped && (
                  <div>
                    <label className={lbl}>Contas (deixe vazio para todas)</label>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {liveChannels.length === 0 && <span className="text-xs text-muted-foreground">Nenhuma conta conectada em Integrações.</span>}
                      {liveChannels.map((c) => {
                        const on = (form.filters.channel_ids || []).includes(c.id); const I = CHANNELS[c.type].icon;
                        return <Chip key={c.id} active={on} onClick={() => setFilter({ channel_ids: on ? form.filters.channel_ids.filter((x) => x !== c.id) : [...(form.filters.channel_ids || []), c.id] })}><I className="w-3 h-3 inline mr-1 -mt-0.5" />{channelName(c)}</Chip>;
                      })}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">Útil quando a empresa tem mais de um Instagram ou WhatsApp e cada conta precisa de uma resposta diferente.</p>
                  </div>
                )}
                <div>
                  <label className={lbl}>Origem do lead</label>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {SOURCES.map((s) => { const on = (form.filters.sources || []).includes(s); return <Chip key={s} active={on} onClick={() => setFilter({ sources: on ? form.filters.sources.filter((x) => x !== s) : [...(form.filters.sources || []), s] })}>{s}</Chip>; })}
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={lbl}>Funil</label>
                    <select value={form.filters.pipeline_id || ""} onChange={(e) => setFilter({ pipeline_id: e.target.value || undefined })} className={sel}>
                      <option value="">Todos</option>{pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div><label className={lbl}>Tem a tag</label><Input className="mt-1" placeholder="ex.: vip" value={(form.filters.tags || []).join(", ")} onChange={(e) => setFilter({ tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })} /></div>
                </div>
                <div>
                  <label className={lbl}>Horário em que o evento acontece</label>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {[["any", "Qualquer horário"], ["inside", "Dentro do expediente"], ["outside", "Fora do expediente"]].map(([k, t]) => <Chip key={k} active={(form.filters.business_hours?.mode || "any") === k} onClick={() => setFilter({ business_hours: k === "any" ? undefined : { start: "08:00", end: "18:00", days: [1, 2, 3, 4, 5], ...form.filters.business_hours, mode: k } })}>{t}</Chip>)}
                  </div>
                  {form.filters.business_hours && (
                    <div className="flex flex-wrap items-center gap-3 mt-2">
                      <Input type="time" className="w-28" value={form.filters.business_hours.start} onChange={(e) => setFilter({ business_hours: { ...form.filters.business_hours, start: e.target.value } })} />
                      <span className="text-xs text-muted-foreground">até</span>
                      <Input type="time" className="w-28" value={form.filters.business_hours.end} onChange={(e) => setFilter({ business_hours: { ...form.filters.business_hours, end: e.target.value } })} />
                      <DaysPicker value={form.filters.business_hours.days} onChange={(d) => setFilter({ business_hours: { ...form.filters.business_hours, days: d } })} />
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground mt-1">Horário de Brasília. Ex.: “Fora do expediente” serve para a mensagem de ausência.</p>
                </div>
              </div>
            </details>
          </Section>

          <Section n={2} title="…faça isto, na ordem" hint="Monte o fluxo: mensagens, esperas, tarefas. Os passos rodam um após o outro para cada contato.">
            {form.steps.length === 0 && <p className="text-xs text-muted-foreground">Nenhum passo ainda. Adicione abaixo.</p>}
            {form.steps.map((s, i) => {
              const def = stepOf(s.type); const tpl = tplById[s.template_id];
              return (
                <div key={s.id} className="rounded-lg border border-border p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-md border", def.cls)}><def.icon className="w-3.5 h-3.5" />{i + 1}. {def.label}</span>
                    <div className="flex gap-0.5">
                      <button disabled={i === 0} onClick={() => moveStep(i, -1)} className="p-1.5 rounded hover:bg-muted disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button disabled={i === form.steps.length - 1} onClick={() => moveStep(i, 1)} className="p-1.5 rounded hover:bg-muted disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
                      <button onClick={() => set({ steps: form.steps.filter((_, j) => j !== i) })} className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>

                  {s.type === "send_message" && (
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between"><label className={lbl}>Mensagem *</label><button type="button" onClick={() => onNewTemplate((t) => setStep(i, { template_id: t.id }))} className="text-xs text-primary hover:underline">+ Criar mensagem</button></div>
                        <select value={s.template_id} onChange={(e) => setStep(i, { template_id: e.target.value })} className={sel}>
                          <option value="">Selecione…</option>
                          <optgroup label="Texto livre (dentro da janela de 24 h)">{templates.filter((t) => t.kind === "text").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
                          <optgroup label="Modelos oficiais do WhatsApp">{waTemplates.map((t) => <option key={t.id} value={t.id}>{t.name} — {TEMPLATE_STATUS[t.status]?.label}</option>)}</optgroup>
                        </select>
                        {tpl && <p className="text-xs text-muted-foreground mt-1.5 bg-muted/40 rounded-md p-2 whitespace-pre-wrap line-clamp-3">{tpl.body}</p>}
                        {tpl?.kind === "whatsapp" && tpl.status !== "approved" && <p className="text-xs text-warning mt-1 flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />Este modelo ainda não está aprovado ({TEMPLATE_STATUS[tpl.status]?.label.toLowerCase()}). O passo só envia depois da aprovação.</p>}
                      </div>
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className={lbl}>Enviar por</label>
                          <select value={s.channel_mode} onChange={(e) => setStep(i, { channel_mode: e.target.value })} className={sel}>
                            <option value="same">A mesma conta da conversa do cliente</option>
                            <option value="specific">Uma conta específica</option>
                          </select>
                        </div>
                        {s.channel_mode === "specific" && (
                          <div>
                            <label className={lbl}>Conta *</label>
                            <select value={s.channel_id || ""} onChange={(e) => setStep(i, { channel_id: e.target.value })} className={sel}>
                              <option value="">Selecione…</option>
                              {liveChannels.filter((c) => tpl?.kind !== "whatsapp" || c.type === "whatsapp").map((c) => <option key={c.id} value={c.id}>{CHANNELS[c.type].label} · {channelName(c)}</option>)}
                            </select>
                          </div>
                        )}
                      </div>
                      {tpl?.kind === "text" && (
                        <div>
                          <label className={lbl}>Se a janela de 24 h estiver fechada, enviar o modelo (opcional)</label>
                          <select value={s.fallback_template_id || ""} onChange={(e) => setStep(i, { fallback_template_id: e.target.value || undefined })} className={sel}>
                            <option value="">Não enviar nada (ignorar este passo)</option>
                            {waTemplates.map((t) => <option key={t.id} value={t.id}>{t.name} — {TEMPLATE_STATUS[t.status]?.label}</option>)}
                          </select>
                          <p className="text-[11px] text-muted-foreground mt-1">Só o WhatsApp permite escrever depois de 24 h, e apenas com modelo aprovado. No Instagram e Messenger a janela de 7 dias é só para atendimento humano e não vale para automações.</p>
                        </div>
                      )}
                    </div>
                  )}

                  {s.type === "wait" && (
                    <div className="flex items-center gap-2">
                      <Input type="number" min="1" className="w-24" value={s.amount} onChange={(e) => setStep(i, { amount: Number(e.target.value) })} />
                      <select value={s.unit} onChange={(e) => setStep(i, { unit: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-border bg-card"><option value="minutes">minutos</option><option value="hours">horas</option><option value="days">dias</option></select>
                      <span className="text-xs text-muted-foreground">e então segue para o próximo passo</span>
                    </div>
                  )}

                  {s.type === "create_task" && (
                    <div className="space-y-3">
                      <div><label className={lbl}>Título *</label><Input className="mt-1" value={s.title} onChange={(e) => setStep(i, { title: e.target.value })} placeholder="Ex.: Ligar para {{primeiro_nome}}" /></div>
                      <div><label className={lbl}>Descrição</label><Textarea rows={2} className="mt-1" value={s.description} onChange={(e) => setStep(i, { description: e.target.value })} /></div>
                      <div className="grid sm:grid-cols-3 gap-3">
                        <div>
                          <label className={lbl}>Responsável</label>
                          <select value={s.assignee_id || ""} onChange={(e) => setStep(i, { assignee_id: e.target.value })} className={sel}>
                            <option value="">Responsável do lead</option>{members.filter((m) => m.user_id).map((m) => <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>)}
                          </select>
                        </div>
                        <div><label className={lbl}>Vence em (dias)</label><Input type="number" min="0" className="mt-1" value={s.due_in_days} onChange={(e) => setStep(i, { due_in_days: Number(e.target.value) })} /></div>
                        <div>
                          <label className={lbl}>Prioridade</label>
                          <select value={s.priority} onChange={(e) => setStep(i, { priority: e.target.value })} className={sel}><option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option></select>
                        </div>
                      </div>
                      {form.trigger_type === "appointment_approaching" && <p className="text-[11px] text-muted-foreground">Em lembretes de agendamento, a tarefa vence no horário da consulta.</p>}
                    </div>
                  )}

                  {s.type === "move_stage" && <div><label className={lbl}>Etapa de destino *</label>{stageSelect(s.stage_id, (v) => setStep(i, { stage_id: v }))}</div>}
                  {s.type === "assign_owner" && (
                    <div><label className={lbl}>Responsável *</label>
                      <select value={s.user_id || ""} onChange={(e) => setStep(i, { user_id: e.target.value })} className={sel}><option value="">Selecione…</option>{members.filter((m) => m.user_id).map((m) => <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>)}</select>
                    </div>
                  )}
                  {s.type === "add_tag" && <div><label className={lbl}>Tag *</label><Input className="mt-1" value={s.tag} onChange={(e) => setStep(i, { tag: e.target.value })} placeholder="ex.: interessado" /></div>}
                </div>
              );
            })}
            <div className="flex flex-wrap gap-1.5">
              {STEP_TYPES.map((t) => <Button key={t.id} type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={() => set({ steps: [...form.steps, newStep(t.id)] })}><Plus className="w-3 h-3 mr-1" /><t.icon className="w-3.5 h-3.5 mr-1" />{t.label}</Button>)}
            </div>
          </Section>

          <Section n={3} title="Regras de segurança" hint="Evitam mensagens fora de hora, repetidas ou inconvenientes.">
            <Toggle label="Parar se o cliente responder" hint="Ideal para sequências de follow-up: se a pessoa respondeu, os próximos passos não são enviados." checked={form.settings.stop_on_reply} onChange={(v) => setSettings({ stop_on_reply: v })} />
            <Toggle label="Parar se a equipe assumir a conversa" hint="Se alguém da equipe enviar uma mensagem, a automação para de falar." checked={form.settings.stop_on_human} onChange={(v) => setSettings({ stop_on_human: v })} />
            <Toggle label="Uma única vez por contato" hint="A automação nunca roda duas vezes para a mesma pessoa." checked={form.settings.once_per_contact} onChange={(v) => setSettings({ once_per_contact: v })} />
            {!form.settings.once_per_contact && (
              <div className="flex items-center gap-3 p-3 rounded-lg border border-border">
                <div className="flex-1"><p className="text-sm font-medium">Intervalo mínimo entre execuções</p><p className="text-xs text-muted-foreground">Em horas, para o mesmo contato. 0 = sem limite.</p></div>
                <Input type="number" min="0" className="w-24" value={form.settings.cooldown_hours || 0} onChange={(e) => setSettings({ cooldown_hours: Number(e.target.value) })} />
              </div>
            )}
            <div className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex items-start justify-between gap-4">
                <div><p className="text-sm font-medium">Só enviar mensagens em horário comercial</p><p className="text-xs text-muted-foreground mt-0.5">Fora dele, o envio espera abrir (ex.: lembrete às 22h sai às 8h).</p></div>
                <Switch checked={!!form.settings.send_window?.enabled} onCheckedChange={(v) => setSettings({ send_window: v ? { enabled: true, start: "08:00", end: "20:00", days: [1, 2, 3, 4, 5, 6] } : { enabled: false } })} />
              </div>
              {form.settings.send_window?.enabled && (
                <div className="flex flex-wrap items-center gap-3">
                  <Input type="time" className="w-28" value={form.settings.send_window.start} onChange={(e) => setSettings({ send_window: { ...form.settings.send_window, start: e.target.value } })} />
                  <span className="text-xs text-muted-foreground">até</span>
                  <Input type="time" className="w-28" value={form.settings.send_window.end} onChange={(e) => setSettings({ send_window: { ...form.settings.send_window, end: e.target.value } })} />
                  <DaysPicker value={form.settings.send_window.days} onChange={(d) => setSettings({ send_window: { ...form.settings.send_window, days: d } })} />
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 p-3 rounded-lg border border-border">
              <div className="flex-1"><p className="text-sm font-medium">Se um passo falhar</p><p className="text-xs text-muted-foreground">Falhas temporárias da Meta são tentadas de novo (5, 15 e 60 min).</p></div>
              <select value={form.settings.on_error || "stop"} onChange={(e) => setSettings({ on_error: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-border bg-card"><option value="stop">Parar o fluxo</option><option value="continue">Seguir para o próximo passo</option></select>
            </div>
          </Section>

          <Section n={4} title="Revisão" hint="Confira em linguagem simples e veja como as mensagens ficam com os dados de um lead de verdade.">
            <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-1.5">
              <p><b>Quando:</b> {describeTrigger(form, ctx)}{(form.filters.channel_ids || []).length > 0 && <> · só nas contas {(form.filters.channel_ids).map((id) => channelName(liveChannels.find((c) => c.id === id))).filter(Boolean).join(", ")}</>}</p>
              {form.steps.map((s, i) => <p key={s.id}><b>{i + 1}.</b> {describeStep(s, ctx)}</p>)}
              {form.settings.stop_on_reply && <p className="text-xs text-muted-foreground">Para se o cliente responder.</p>}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[220px]">
                <label className={lbl}>Pré-visualizar com o lead</label>
                <select value={leadId} onChange={(e) => { setLeadId(e.target.value); setPreview(null); }} className={sel}>
                  <option value="">Selecione um lead…</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <Button type="button" variant="outline" onClick={runPreview} disabled={!leadId || previewing}>{previewing ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Eye className="w-4 h-4 mr-1" />}Ver mensagens</Button>
            </div>
            {preview && (
              <div className="space-y-2">
                {preview.filter((p) => p.type === "send_message" || p.type === "create_task").map((p, i) => (
                  <div key={i} className="rounded-lg bg-muted p-2.5">
                    {p.problem ? <p className="text-xs text-destructive">{p.problem}</p> : (
                      <>
                        <p className="text-[10px] uppercase font-semibold text-black/50 mb-1">{p.type === "create_task" ? "Título da tarefa" : p.name}</p>
                        <div className="bg-card rounded-lg rounded-tl-none px-2.5 py-2 text-[13px] whitespace-pre-wrap">{p.text}</div>
                        {p.missing?.length > 0 && <p className="text-[11px] text-destructive mt-1">Este lead não tem: {p.missing.map((m) => VARIABLES[m]?.label || m).join(", ")}. Nesses casos o passo falha.</p>}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
            {problems.length > 0 && <ul className="text-xs text-destructive space-y-1">{problems.map((p, i) => <li key={i} className="flex gap-1.5"><X className="w-3.5 h-3.5 shrink-0 mt-0.5" />{p}</li>)}</ul>}
          </Section>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="outline" onClick={() => save(false)} disabled={!!saving || !form.name.trim()}>{saving === "off" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}Salvar como rascunho</Button>
          <Button onClick={() => save(true)} disabled={!!saving || problems.length > 0}>{saving === "on" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}Salvar e ativar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
