import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Wand2, MessageSquare, Unplug, CheckCircle2, Circle, AlertTriangle, Pencil, Plus, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { CHANNELS, metaCall } from "@/lib/meta";
import MetaWizard from "@/components/integrations/MetaWizard";

function ChannelStatus({ ch }) {
  if (ch.status === "error") return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-destructive/10 text-destructive">Com erro</span>;
  if (ch.status === "disconnected") return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">Desconectado</span>;
  return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-success/10 text-success">Conectado</span>;
}

export default function MetaPanel({ clinicId, clinicName }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [wizard, setWizard] = useState({ open: false, step: 0 });
  const [busyId, setBusyId] = useState("");
  const [editing, setEditing] = useState({ id: "", value: "" });

  const load = useCallback(async () => {
    setLoading(true);
    const res = await metaCall("status", { clinic_id: clinicId });
    if (res?.ok) setStatus(res);
    else toast({ title: "Não foi possível carregar as conexões da Meta", description: res?.message, variant: "destructive" });
    setLoading(false);
  }, [clinicId]);

  useEffect(() => { load(); }, [load]);

  const disconnect = async (ch) => {
    if (!window.confirm(`Desconectar ${CHANNELS[ch.type]?.label} (${ch.display_phone || ch.username || ch.name})?\n\nAs conversas e mensagens já recebidas continuam no sistema, mas novas mensagens deixam de chegar por este canal.`)) return;
    setBusyId(ch.id);
    const res = await metaCall("disconnect", { clinic_id: clinicId, channel_id: ch.id });
    if (!res?.ok) toast({ title: "Não foi possível desconectar", description: res?.message, variant: "destructive" });
    setBusyId("");
    load();
  };

  const saveLabel = async (ch) => {
    setBusyId(ch.id);
    const res = await metaCall("set_channel_label", { clinic_id: clinicId, channel_id: ch.id, label: editing.value });
    setBusyId("");
    if (res?.ok) { setEditing({ id: "", value: "" }); load(); }
    else toast({ title: "Não foi possível salvar o apelido", description: res?.message, variant: "destructive" });
  };

  const app = status?.app;
  const channels = (status?.channels || []).filter((c) => c.status !== "disconnected");
  const checklist = [
    ["App da Meta conectado", !!app?.has_secret, 2],
    ["Token do usuário do sistema", !!app?.has_token, 3],
    ["Webhook configurado", !!app?.webhook_subscribed, 4],
    ["Ao menos um canal conectado", channels.length > 0, 5],
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <p className="text-sm text-muted-foreground max-w-2xl">
          Conecte o WhatsApp, o Messenger e o Instagram de {clinicName} para atender tudo na aba <b>Atendimento</b>. Cada mensagem nova cria (ou reaproveita) o contato na Triagem do CRM.
        </p>
        <Button onClick={() => setWizard({ open: true, step: 0 })}><Wand2 className="w-4 h-4 mr-1" />{app ? "Abrir assistente" : "Conectar com a Meta"}</Button>
      </div>

      {loading && !status ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {checklist.map(([label, done, stepIdx]) => (
              <button key={label} type="button" onClick={() => setWizard({ open: true, step: stepIdx })}
                className={cn("flex items-center gap-2 text-left text-xs rounded-lg border p-3 transition-colors", done ? "border-success/25 bg-success/10" : "border-border bg-card hover:bg-muted/40")}>
                {done ? <CheckCircle2 className="w-4 h-4 text-success shrink-0" /> : <Circle className="w-4 h-4 text-muted-foreground shrink-0" />}
                <span className="font-medium">{label}</span>
              </button>
            ))}
          </div>

          {app?.last_webhook_at && (
            <p className="text-xs text-muted-foreground">Último aviso recebido da Meta: {new Date(app.last_webhook_at).toLocaleString("pt-BR")}</p>
          )}

          {app?.last_error && (
            <div className="flex gap-2 text-xs rounded-lg border border-warning/25 bg-warning/10 text-warning p-3">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /><span>{app.last_error}</span>
            </div>
          )}

          {channels.length === 0 ? (
            <div className="text-center py-12 rounded-xl border border-dashed border-border">
              <MessageSquare className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground text-sm mb-4">Nenhum canal conectado ainda.</p>
              <Button onClick={() => setWizard({ open: true, step: 0 })}><Wand2 className="w-4 h-4 mr-1" />Começar a conexão</Button>
            </div>
          ) : (
            <div className="space-y-3">
              {channels.map((ch) => {
                const meta = CHANNELS[ch.type];
                const Icon = meta.icon;
                const expires = ch.type === "instagram" && ch.token_expires_at ? new Date(ch.token_expires_at) : null;
                return (
                  <div key={ch.id} className="p-4 rounded-xl border border-border bg-card flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center shrink-0", meta.bg)}><Icon className={cn("w-5 h-5", meta.color)} /></div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold">{meta.label}</p>
                          <ChannelStatus ch={ch} />
                        </div>
                        {editing.id === ch.id ? (
                          <div className="flex items-center gap-1 mt-1">
                            <Input autoFocus className="h-8 w-56" maxLength={60} value={editing.value} placeholder="Ex.: Instagram do projeto A" onChange={(e) => setEditing({ id: ch.id, value: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") saveLabel(ch); if (e.key === "Escape") setEditing({ id: "", value: "" }); }} />
                            <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busyId === ch.id} onClick={() => saveLabel(ch)}><Check className="w-4 h-4 text-success" /></Button>
                            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditing({ id: "", value: "" })}><X className="w-4 h-4" /></Button>
                          </div>
                        ) : (
                          <p className="text-sm truncate flex items-center gap-1.5">
                            {ch.label ? <b>{ch.label}</b> : null}
                            <span className="text-muted-foreground">
                              {ch.label ? "· " : ""}{ch.display_phone || (ch.username ? `@${ch.username}` : ch.name)}
                              {ch.type !== "instagram" && ch.name && ch.display_phone ? ` · ${ch.name}` : ""}
                            </span>
                            <button title="Dar um apelido a esta conta" onClick={() => setEditing({ id: ch.id, value: ch.label || "" })} className="p-1 rounded hover:bg-muted text-muted-foreground"><Pencil className="w-3 h-3" /></button>
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Última mensagem recebida: {ch.last_inbound_at ? new Date(ch.last_inbound_at).toLocaleString("pt-BR") : "nenhuma ainda"}
                          {expires ? ` · token renova automaticamente (vence em ${expires.toLocaleDateString("pt-BR")})` : ""}
                        </p>
                        {ch.last_error && <p className="text-xs text-destructive mt-0.5">{ch.last_error}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {ch.status === "error" && <Button size="sm" variant="outline" onClick={() => setWizard({ open: true, step: ch.type === "instagram" ? 5 : 3 })}>Reconectar</Button>}
                      <Button size="sm" variant="outline" onClick={() => navigate("/inbox")}><MessageSquare className="w-3.5 h-3.5 mr-1" />Atendimento</Button>
                      <Button size="sm" variant="ghost" title="Desconectar" disabled={busyId === ch.id} onClick={() => disconnect(ch)}>
                        {busyId === ch.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unplug className="w-3.5 h-3.5 text-destructive" />}
                      </Button>
                    </div>
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-muted-foreground">Adicionar outra conta:</span>
                {Object.entries(CHANNELS).map(([k, c]) => {
                  const n = channels.filter((x) => x.type === k).length; const I = c.icon;
                  return <Button key={k} size="sm" variant="outline" onClick={() => setWizard({ open: true, step: 5 })}><I className={cn("w-3.5 h-3.5 mr-1", c.color)} />{c.label}{n > 0 && <span className="ml-1 text-muted-foreground">({n})</span>}<Plus className="w-3 h-3 ml-1" /></Button>;
                })}
              </div>
            </div>
          )}
        </>
      )}

      <MetaWizard
        open={wizard.open}
        initialStep={wizard.step}
        onClose={() => { setWizard({ open: false, step: 0 }); load(); }}
        clinicId={clinicId}
        clinicName={clinicName}
      />
    </div>
  );
}
