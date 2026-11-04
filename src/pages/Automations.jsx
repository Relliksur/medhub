import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Zap, ArrowRight, Loader2, Trash2, Copy, Pencil, Sparkles, RefreshCw, AlertTriangle, Plug, MessageSquare, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { usePermissions } from "@/lib/permissions";
import { useCrmStore } from "@/lib/crmStore";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { CHANNELS } from "@/lib/meta";
import {
  RECIPES, TEMPLATE_PRESETS, TEMPLATE_STATUS, autoCall, channelName, describeStep, describeTrigger, normalizeRule, stepOf, triggerOf,
} from "@/lib/automations";
import AutomationBuilder from "@/components/automations/AutomationBuilder";
import TemplateEditor from "@/components/automations/TemplateEditor";
import RunsPanel from "@/components/automations/RunsPanel";

const ago = (iso) => {
  if (!iso) return "nunca";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "agora"; if (m < 60) return `há ${m} min`; if (m < 1440) return `há ${Math.round(m / 60)} h`; return `há ${Math.round(m / 1440)} d`;
};

export default function Automations() {
  const { selectedClinicId } = useClinic();
  const { can } = usePermissions();
  const store = useCrmStore();
  const members = useTeamMembers(selectedClinicId);
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "automations";

  const [automations, setAutomations] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [channels, setChannels] = useState([]);
  const [builder, setBuilder] = useState({ open: false, rule: null, initial: null });
  const [editor, setEditor] = useState({ open: false, template: null, initial: null, after: null });
  const [recipesOpen, setRecipesOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [syncing, setSyncing] = useState(false);

  const canCreate = can("Automações", "create"); const canEdit = can("Automações", "edit"); const canDelete = can("Automações", "delete");
  const pipelines = store.getPipelines();
  const stagesOf = (id) => store.getStages(id);
  const taskTemplates = pipelines.flatMap((p) => (store.getTaskTemplates(p.id) || []).map((t) => ({ ...t, pipeline_id: p.id })));
  const allStages = pipelines.flatMap((p) => stagesOf(p.id) || []);
  const waChannels = channels.filter((c) => c.type === "whatsapp" && c.status !== "disconnected");
  const liveChannels = channels.filter((c) => c.status !== "disconnected");
  const tplById = useMemo(() => Object.fromEntries(templates.map((t) => [t.id, t])), [templates]);

  const ctx = {
    stageName: (id) => allStages.find((s) => s.id === id)?.name,
    taskTitle: (id) => taskTemplates.find((t) => t.id === id)?.title,
    templateName: (id) => tplById[id]?.name,
    memberName: (id) => { const m = members.find((x) => x.user_id === id); return m?.display_name || m?.email; },
  };

  const load = useCallback(async () => {
    if (!selectedClinicId) return;
    try {
      const [a, t, c] = await Promise.all([
        base44.entities.Automation.filter({ clinic_id: selectedClinicId }, "-created_date", 200),
        base44.entities.MessageTemplate.filter({ clinic_id: selectedClinicId }, "-created_date", 300),
        base44.entities.MessagingChannel.filter({ clinic_id: selectedClinicId }),
      ]);
      setAutomations(a); setTemplates(t); setChannels(c);
    } catch (e) { console.error(e); setAutomations((cur) => cur || []); }
  }, [selectedClinicId]);
  useEffect(() => { setAutomations(null); load(); }, [load]);

  const setTab = (t) => setParams(t === "automations" ? {} : { tab: t }, { replace: true });

  const toggle = async (a, enabled) => {
    setBusy(a.id);
    const r = await autoCall("auto_toggle", selectedClinicId, { id: a.id, enabled });
    setBusy("");
    if (!r?.ok) { toast({ title: "Não foi possível alterar", description: r?.message, variant: "destructive" }); return; }
    if (enabled && r.warnings?.length) toast({ title: "Automação ativada", description: r.warnings[0] });
    setAutomations((cur) => cur.map((x) => (x.id === a.id ? r.rule : x)));
  };
  const remove = async (a) => {
    if (!window.confirm(`Excluir a automação “${a.name}”? Execuções em andamento serão interrompidas.`)) return;
    const r = await autoCall("auto_delete", selectedClinicId, { id: a.id });
    if (r?.ok) setAutomations((cur) => cur.filter((x) => x.id !== a.id)); else toast({ title: "Não foi possível excluir", description: r?.message, variant: "destructive" });
  };
  const duplicate = async (a) => {
    const n = normalizeRule(a);
    const r = await autoCall("auto_save", selectedClinicId, { ...n, id: undefined, name: `${a.name} (cópia)`, enabled: false });
    if (r?.ok) { toast({ title: "Cópia criada (desligada)" }); load(); } else toast({ title: "Não foi possível duplicar", description: r?.message, variant: "destructive" });
  };
  const removeTemplate = async (t) => {
    if (!window.confirm(`Excluir a mensagem “${t.name}”?${t.kind === "whatsapp" && t.wa_name ? " Ela também será removida da Meta." : ""}`)) return;
    const r = await autoCall("tpl_delete", selectedClinicId, { id: t.id });
    if (r?.ok) setTemplates((cur) => cur.filter((x) => x.id !== t.id)); else toast({ title: "Não foi possível excluir", description: r?.message, variant: "destructive" });
  };
  const syncTemplates = async () => {
    setSyncing(true);
    const r = await autoCall("tpl_sync", selectedClinicId);
    setSyncing(false);
    if (r?.ok) { toast({ title: r.updated ? `${r.updated} modelo(s) com status novo` : "Nenhuma novidade da Meta" }); load(); }
    else toast({ title: "Não foi possível consultar a Meta", description: r?.message, variant: "destructive" });
  };

  const openEditor = (template = null, initial = null, after = null) => setEditor({ open: true, template, initial, after });

  // Receita: cria as mensagens que faltam (por nome) e abre o editor já preenchido para revisar e ativar.
  const applyRecipe = async (recipe) => {
    setBusy(recipe.id);
    try {
      const ids = {};
      for (const key of recipe.templates) {
        const preset = TEMPLATE_PRESETS[key];
        let row = templates.find((t) => t.name === preset.name && t.kind === preset.kind);
        if (!row) {
          const r = await autoCall("tpl_save", selectedClinicId, preset);
          if (!r?.ok) { toast({ title: "Não foi possível criar a mensagem", description: r?.message, variant: "destructive" }); return; }
          row = r.template;
        }
        ids[key] = row.id;
      }
      await load();
      setRecipesOpen(false);
      setBuilder({ open: true, rule: null, initial: recipe.rule(ids) });
    } finally { setBusy(""); }
  };

  if (!automations) return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  if (!can("Automações", "view")) return <div className="p-10 text-center text-sm text-muted-foreground">Você não tem permissão para ver as automações.</div>;

  const usedBy = (id) => automations.filter((a) => (a.steps || []).some((s) => s.template_id === id || s.fallback_template_id === id)).length;
  const pendingWa = templates.filter((t) => t.kind === "whatsapp" && t.status === "pending").length;

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold">Automações</h1>
          <p className="text-muted-foreground text-sm">Respostas, lembretes e follow-ups automáticos no WhatsApp, Messenger e Instagram, mais tarefas e movimentações no CRM.</p>
        </div>
        <div className="flex gap-2">
          {canCreate && <Button variant="outline" onClick={() => setRecipesOpen(true)}><Sparkles className="w-4 h-4 mr-1" />Receitas prontas</Button>}
          {canCreate && tab !== "messages" && <Button onClick={() => setBuilder({ open: true, rule: null, initial: null })}><Plus className="w-4 h-4 mr-1" />Nova automação</Button>}
          {canCreate && tab === "messages" && <Button onClick={() => openEditor()}><Plus className="w-4 h-4 mr-1" />Nova mensagem</Button>}
        </div>
      </div>

      {liveChannels.length === 0 && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-900">
          <Plug className="w-5 h-5 shrink-0 mt-0.5" />
          <div>Nenhuma conta do WhatsApp, Messenger ou Instagram está conectada. As automações de CRM (tarefas, etapas) funcionam, mas o envio de mensagens só começa depois de conectar em <Link to="/integrations" className="underline font-medium">Integrações</Link>.</div>
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="automations">Automações <span className="ml-1.5 text-[10px] text-muted-foreground">{automations.length}</span></TabsTrigger>
          <TabsTrigger value="messages">Mensagens <span className="ml-1.5 text-[10px] text-muted-foreground">{templates.length}</span>{pendingWa > 0 && <span className="ml-1.5 text-[10px] px-1.5 rounded-full bg-amber-100 text-amber-700">{pendingWa} em análise</span>}</TabsTrigger>
          <TabsTrigger value="runs">Execuções</TabsTrigger>
        </TabsList>

        <TabsContent value="automations" className="mt-5">
          {automations.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Zap className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>Nenhuma automação criada.</p>
              <p className="text-xs mt-1 max-w-md mx-auto">Comece por uma receita pronta (boas-vindas, lembrete de consulta, follow-up) ou monte a sua do zero.</p>
              {canCreate && <Button className="mt-4" onClick={() => setRecipesOpen(true)}><Sparkles className="w-4 h-4 mr-1" />Ver receitas prontas</Button>}
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {automations.map((a) => {
                const r = normalizeRule(a); const T = triggerOf(a.trigger_type);
                const legacy = !(Array.isArray(a.steps) && a.steps.length);
                const unapproved = (r.steps || []).filter((s) => s.type === "send_message" && tplById[s.template_id]?.kind === "whatsapp" && tplById[s.template_id]?.status !== "approved");
                const scoped = (a.filters?.channel_ids || []).map((id) => channels.find((c) => c.id === id)).filter(Boolean);
                return (
                  <div key={a.id} className="p-5 rounded-xl border border-border bg-card space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={cn("p-2.5 rounded-lg shrink-0", a.enabled ? "bg-primary/10" : "bg-muted")}><T.icon className={cn("w-5 h-5", a.enabled ? "text-primary" : "text-muted-foreground")} /></div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{a.name}</p>
                          <p className="text-xs text-muted-foreground">{a.runs || 0} execuções · última {ago(a.last_run_at)}{legacy && " · formato antigo"}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canEdit && <button title="Editar" onClick={() => setBuilder({ open: true, rule: a, initial: null })} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><Pencil className="w-4 h-4" /></button>}
                        {canCreate && <button title="Duplicar" onClick={() => duplicate(a)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><Copy className="w-4 h-4" /></button>}
                        {canDelete && <button title="Excluir" onClick={() => remove(a)} className="p-1.5 rounded-lg hover:bg-rose-50 text-muted-foreground hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>}
                        <Switch disabled={!canEdit || busy === a.id} checked={!!a.enabled} onCheckedChange={(v) => toggle(a, v)} />
                      </div>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-3 space-y-2">
                      <div><p className="text-[10px] font-semibold text-muted-foreground uppercase">Quando</p><p className="text-xs font-medium">{describeTrigger(a, ctx)}</p></div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {r.steps.map((s, i) => { const d = stepOf(s.type); return (
                          <React.Fragment key={s.id || i}>
                            {i > 0 && <ArrowRight className="w-3 h-3 text-muted-foreground" />}
                            <span title={describeStep(s, ctx)} className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border max-w-[220px]", d.cls)}>
                              <d.icon className="w-3 h-3 shrink-0" /><span className="truncate">{describeStep(s, ctx).replace(/^Enviar /, "")}</span>
                            </span>
                          </React.Fragment>
                        ); })}
                      </div>
                    </div>
                    {scoped.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">{scoped.map((c) => { const I = CHANNELS[c.type].icon; return <span key={c.id} className={cn("inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full", CHANNELS[c.type].bg, CHANNELS[c.type].color)}><I className="w-3 h-3" />{channelName(c)}</span>; })}</div>
                    )}
                    {a.enabled && unapproved.length > 0 && (
                      <p className="text-xs text-amber-700 flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />Aguardando a Meta aprovar “{tplById[unapproved[0].template_id].name}” para enviar.</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="messages" className="mt-5 space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-muted/50 text-xs text-muted-foreground">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">
              <b className="text-foreground">Texto livre</b> sai na hora, mas só dentro de 24 h depois da última mensagem do cliente. <b className="text-foreground">Modelos oficiais do WhatsApp</b> passam por aprovação da Meta (até 24 h) e são os únicos que podem iniciar conversa ou responder depois das 24 h. Depois de enviado à Meta, o texto do modelo não pode mais ser editado.
            </div>
            <Button variant="outline" size="sm" className="shrink-0" onClick={syncTemplates} disabled={syncing}>{syncing ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}Atualizar status</Button>
          </div>
          {templates.length === 0 ? (
            <div className="text-center py-14 text-muted-foreground"><MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-30" /><p>Nenhuma mensagem criada.</p><p className="text-xs mt-1">Crie uma mensagem ou use uma receita pronta, que já traz os textos.</p></div>
          ) : (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {templates.map((t) => {
                const st = TEMPLATE_STATUS[t.status] || TEMPLATE_STATUS.draft; const n = usedBy(t.id);
                return (
                  <div key={t.id} className="p-4 rounded-xl border border-border bg-card flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><p className="text-sm font-semibold truncate">{t.name}</p>
                        <p className="text-[11px] text-muted-foreground">{t.kind === "whatsapp" ? `Modelo do WhatsApp · ${t.category === "marketing" ? "Marketing" : "Utilidade"}` : "Texto livre"}</p></div>
                      {t.kind === "whatsapp" ? <span className={cn("text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0", st.cls)}>{st.label}</span> : <span className="text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 bg-emerald-50 text-emerald-700">Pronta</span>}
                    </div>
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-4 flex-1">{t.body}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-border">
                      <span className="text-[11px] text-muted-foreground">{n ? `Em ${n} automação(ões)` : "Sem uso"}</span>
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openEditor(t)}>{canEdit ? (t.kind === "whatsapp" && t.status === "draft" ? "Editar e enviar" : "Abrir") : "Ver"}</Button>
                        {canDelete && <button onClick={() => removeTemplate(t)} className="p-1.5 rounded-lg hover:bg-rose-50 text-muted-foreground hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="runs" className="mt-5"><RunsPanel clinicId={selectedClinicId} automations={automations} canEdit={canEdit} /></TabsContent>
      </Tabs>

      <AutomationBuilder
        open={builder.open} onClose={() => setBuilder({ open: false, rule: null, initial: null })} clinicId={selectedClinicId}
        rule={builder.rule} initial={builder.initial} channels={channels} templates={templates} pipelines={pipelines} stagesOf={stagesOf}
        taskTemplates={taskTemplates} members={members} onSaved={load}
        onNewTemplate={(after) => openEditor(null, null, after)}
      />
      <TemplateEditor
        open={editor.open} onClose={() => setEditor({ open: false, template: null, initial: null, after: null })} clinicId={selectedClinicId}
        template={editor.template} initial={editor.initial} waChannels={waChannels}
        onSaved={async (row) => { await load(); if (row && editor.after) editor.after(row); }}
      />

      <Dialog open={recipesOpen} onOpenChange={setRecipesOpen}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Sparkles className="w-5 h-5 text-primary" />Receitas prontas</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Cada receita cria as mensagens necessárias e abre a automação já montada para você revisar. Nada é ativado sem a sua confirmação.</p>
          <div className="space-y-3 mt-2">
            {RECIPES.map((r) => (
              <div key={r.id} className="flex items-start gap-3 p-4 rounded-xl border border-border">
                <div className="p-2 rounded-lg bg-primary/10 shrink-0"><r.icon className="w-5 h-5 text-primary" /></div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">{r.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{r.desc}</p>
                  {r.templates.some((k) => TEMPLATE_PRESETS[k].kind === "whatsapp") && <p className="text-[11px] text-amber-700 mt-1">Inclui um modelo do WhatsApp que precisa da aprovação da Meta antes de enviar.</p>}
                </div>
                <Button size="sm" onClick={() => applyRecipe(r)} disabled={busy === r.id}>{busy === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Usar"}</Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
