import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Search, Send, Paperclip, Loader2, MessageSquare, Check, CheckCheck, AlertCircle, UserRound,
  ExternalLink, FileText, MapPin, Clock, Archive, ArchiveRestore, Plus, LayoutTemplate, BookText, Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { usePermissions } from "@/lib/permissions";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import {
  CHANNELS, metaCall, serviceWindow, timeLeft, formatListTime, dayLabel,
  templateBodyText, templateVariableCount, templateVariables, renderTemplate, templateComponents, inboxConfig,
} from "@/lib/meta";
import { channelName } from "@/lib/automations";
import PeopleInbox from "@/components/inbox/PeopleInbox";

const initials = (name) => (name || "?").split(" ").filter(Boolean).map((n) => n[0]).join("").slice(0, 2).toUpperCase();
const byLastMessage = (a, b) => new Date(b.last_message_at || b.created_date || 0) - new Date(a.last_message_at || a.created_date || 0);

// Mídia recebida: baixada da Meta uma única vez pelo servidor, depois servida por link assinado.
const mediaCache = new Map();
function useMediaUrl(msg) {
  const direct = !msg.media?.id && !msg.media?.file_uri && msg.direction === "out" ? msg.media?.url : null;
  const [state, setState] = useState(() => ({ url: direct || mediaCache.get(msg.id)?.url || "", loading: false, error: "" }));
  useEffect(() => {
    if (direct) return;
    const cached = mediaCache.get(msg.id);
    if (cached && cached.at > Date.now() - 50 * 60 * 1000) { setState({ url: cached.url, loading: false, error: "" }); return; }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    metaCall("media", { message_id: msg.id }).then((res) => {
      if (!alive) return;
      if (res?.ok && res.url) { mediaCache.set(msg.id, { url: res.url, at: Date.now() }); setState({ url: res.url, loading: false, error: "" }); }
      else setState({ url: "", loading: false, error: res?.message || "Arquivo indisponível." });
    });
    return () => { alive = false; };
  }, [msg.id, direct]);
  return state;
}

function MediaBody({ msg }) {
  const { url, loading, error } = useMediaUrl(msg);
  const type = msg.msg_type;
  if (loading) return <div className="flex items-center gap-2 text-xs opacity-70 py-2"><Loader2 className="w-3.5 h-3.5 animate-spin" />Carregando arquivo…</div>;
  if (error || !url) return <p className="text-xs opacity-70 italic">{error || "Arquivo indisponível."}</p>;
  if (type === "image" || type === "sticker") {
    return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="" className={cn("rounded-lg max-h-72 object-cover", type === "sticker" && "max-h-32")} /></a>;
  }
  if (type === "audio") return <audio controls src={url} className="max-w-full h-10" />;
  if (type === "video") return <video controls src={url} className="rounded-lg max-h-72" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm underline underline-offset-2">
      <FileText className="w-4 h-4" />{msg.media?.filename || "Abrir arquivo"}
    </a>
  );
}

function StatusTick({ msg }) {
  if (msg.direction !== "out") return null;
  if (msg.status === "failed") return <AlertCircle className="w-3.5 h-3.5 text-destructive" title={msg.error || "Falha no envio"} />;
  if (msg.status === "read") return <CheckCheck className="w-3.5 h-3.5 text-info" title="Lida" />;
  if (msg.status === "delivered") return <CheckCheck className="w-3.5 h-3.5 opacity-70" title="Entregue" />;
  return <Check className="w-3.5 h-3.5 opacity-70" title="Enviada" />;
}

function Bubble({ msg }) {
  const out = msg.direction === "out";
  const hasMedia = ["image", "sticker", "audio", "video", "document"].includes(msg.msg_type);
  return (
    <div className={cn("flex", out ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[78%] rounded-2xl px-3 py-2 text-sm shadow-sm", out ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-card border border-border rounded-bl-sm")}>
        {out && msg.automation_name
          ? <p className="text-[10px] opacity-80 mb-0.5 flex items-center gap-1"><Zap className="w-3 h-3" />Automação · {msg.automation_name}</p>
          : out && msg.sender_name && <p className="text-[10px] opacity-70 mb-0.5">{msg.sender_name}</p>}
        {hasMedia && <MediaBody msg={msg} />}
        {msg.msg_type === "location" && (
          <a href={`https://www.google.com/maps?q=${msg.media?.latitude},${msg.media?.longitude}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline underline-offset-2">
            <MapPin className="w-4 h-4" />Ver localização
          </a>
        )}
        {msg.msg_type === "unsupported" && <p className="italic opacity-70 text-xs">Mensagem de um tipo não suportado aqui. Veja no aplicativo.</p>}
        {msg.msg_type === "template" && <p className="text-[10px] uppercase tracking-wider opacity-70 mb-0.5 flex items-center gap-1"><LayoutTemplate className="w-3 h-3" />Modelo</p>}
        {msg.body && msg.msg_type !== "unsupported" && <p className={cn("whitespace-pre-wrap break-words", hasMedia && "mt-1")}>{msg.body}</p>}
        <div className={cn("flex items-center justify-end gap-1 mt-1 text-[10px]", out ? "opacity-80" : "text-muted-foreground")}>
          {new Date(msg.timestamp || msg.created_date).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          <StatusTick msg={msg} />
        </div>
        {msg.status === "failed" && msg.error && <p className="text-[10px] text-destructive mt-0.5">{msg.error}</p>}
      </div>
    </div>
  );
}

function TemplateDialog({ open, onClose, channelId, title = "Enviar modelo (WhatsApp)", onSend }) {
  const [templates, setTemplates] = useState(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState(null);
  const [values, setValues] = useState([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTemplates(null); setError(""); setPicked(null); setValues([]);
    metaCall("templates", { channel_id: channelId }).then((res) => {
      if (res?.ok) setTemplates(res.templates); else { setTemplates([]); setError(res?.message || "Não foi possível carregar os modelos."); }
    });
  }, [open, channelId]);

  const pick = (t) => { setPicked(t); setValues(Array(templateVariableCount(t)).fill("")); };
  const ready = picked && values.every((v) => v.trim());

  const send = async () => {
    setSending(true);
    const ok = await onSend({
      name: picked.name, language: picked.language, components: templateComponents(values.map((v) => v.trim()), picked),
      preview: renderTemplate(picked, values.map((v) => v.trim())) || `Modelo: ${picked.name}`,
    });
    setSending(false);
    if (ok) onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        {templates === null ? (
          <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
        ) : templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{error || "Nenhum modelo aprovado encontrado. Crie e envie modelos para aprovação em WhatsApp Manager → Modelos de mensagem."}</p>
        ) : !picked ? (
          <div className="space-y-2">
            {templates.map((t) => (
              <button key={`${t.name}-${t.language}`} onClick={() => pick(t)} className="w-full text-left rounded-lg border border-border p-3 hover:bg-muted/50 transition-colors">
                <p className="text-sm font-semibold">{t.name} <span className="text-[11px] font-normal text-muted-foreground">· {t.language} · {t.category}</span></p>
                <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-wrap">{templateBodyText(t) || "(sem texto)"}</p>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <button className="text-xs text-primary hover:underline" onClick={() => setPicked(null)}>← Escolher outro modelo</button>
            {values.map((v, i) => (
              <div key={i} className="space-y-1">
                <label className="text-xs font-medium">{/^\d+$/.test(templateVariables(picked)[i]) ? `Variável ${i + 1}` : templateVariables(picked)[i].replace(/_/g, " ")}</label>
                <Input value={v} onChange={(e) => setValues((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))} />
              </div>
            ))}
            <div className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">{renderTemplate(picked, values) || picked.name}</div>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={!ready || sending} onClick={send}>{sending && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}Enviar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewConversationDialog({ open, onClose, clinicId, channels, onStarted }) {
  const waChannels = channels.filter((c) => c.type === "whatsapp" && c.status === "connected");
  const [channelId, setChannelId] = useState("");
  const [contacts, setContacts] = useState([]);
  const [q, setQ] = useState("");
  const [contact, setContact] = useState(null);
  const [tplOpen, setTplOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQ(""); setContact(null); setChannelId(waChannels[0]?.id || "");
    base44.entities.Contact.filter({ clinic_id: clinicId }, "-created_date", 2000).then((list) => setContacts(list.filter((c) => !c.deleted_at && c.phone))).catch(() => setContacts([]));
  }, [open, clinicId]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return contacts.filter((c) => !term || (c.name || "").toLowerCase().includes(term) || (digits && (c.phone || "").replace(/\D/g, "").includes(digits))).slice(0, 30);
  }, [contacts, q]);

  const start = async (template) => {
    const res = await metaCall("start_conversation", { channel_id: channelId, contact_id: contact.id, template });
    if (res?.ok) { onStarted(res.conversation_id); onClose(); return true; }
    toast({ title: "Não foi possível iniciar a conversa", description: res?.message, variant: "destructive" });
    return false;
  };

  return (
    <>
      <Dialog open={open && !tplOpen} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Nova conversa no WhatsApp</DialogTitle></DialogHeader>
          {waChannels.length === 0 ? (
            <p className="text-sm text-muted-foreground">Conecte um número de WhatsApp em Integrações para iniciar conversas.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">Para falar primeiro com um cliente, o WhatsApp exige um <b>modelo de mensagem aprovado</b>. Depois que ele responder, a conversa fica livre por 24 horas.</p>
              {waChannels.length > 1 && (
                <select value={channelId} onChange={(e) => setChannelId(e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                  {waChannels.map((c) => <option key={c.id} value={c.id}>{c.display_phone || c.name}</option>)}
                </select>
              )}
              <Input placeholder="Buscar contato do CRM por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="max-h-56 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {shown.length === 0 && <p className="text-xs text-muted-foreground p-3">Nenhum contato com telefone encontrado.</p>}
                {shown.map((c) => (
                  <button key={c.id} onClick={() => setContact(c)} className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted/50", contact?.id === c.id && "bg-primary/10")}>
                    <span className="font-medium">{c.name}</span> <span className="text-muted-foreground text-xs">{c.phone}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button disabled={!contact || !channelId} onClick={() => setTplOpen(true)}>Escolher modelo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <TemplateDialog open={open && tplOpen} onClose={() => setTplOpen(false)} channelId={channelId} title={`Primeira mensagem para ${contact?.name || ""}`} onSend={start} />
    </>
  );
}

export default function Inbox() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { selectedClinicId, isMaster, clinicRole } = useClinic();
  const { can } = usePermissions();
  const members = useTeamMembers(selectedClinicId);
  const canAdmin = isMaster || clinicRole === "admin";

  const [channels, setChannels] = useState([]);
  const [convs, setConvs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [filterChannel, setFilterChannel] = useState("all");
  const [filterAccount, setFilterAccount] = useState("all");
  const [saved, setSaved] = useState([]);
  const [savedOpen, setSavedOpen] = useState(false);
  const [scope, setScope] = useState("open");
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [metaCfg, setMetaCfg] = useState({ human_agent: false, media_storage: true });
  const [mode, setMode] = useState("canais"); // "canais" = API da Meta · "fichas" = conversas pelo celular, registradas na ficha
  const fileRef = useRef(null);
  const endRef = useRef(null);
  const selectedRef = useRef(null);
  selectedRef.current = selectedId;

  const memberName = useCallback((userId) => {
    const m = members.find((x) => x.user_id === userId);
    return m ? (m.display_name || m.email) : "";
  }, [members]);

  const loadList = useCallback(async () => {
    if (!selectedClinicId) return;
    try {
      const [chs, cvs, tpls] = await Promise.all([
        base44.entities.MessagingChannel.filter({ clinic_id: selectedClinicId }),
        base44.entities.Conversation.filter({ clinic_id: selectedClinicId }, "-last_message_at", 400),
        base44.entities.MessageTemplate.filter({ clinic_id: selectedClinicId, kind: "text" }, "name", 100).catch(() => []),
      ]);
      setChannels(chs);
      setConvs(cvs);
      setSaved(tpls);
    } catch (e) {
      console.error("Failed to load inbox:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedClinicId]);

  const canSee = can("Comunicação", "view");
  const liveIds = channels.some((c) => c.status !== "disconnected");
  useEffect(() => { if (selectedClinicId && liveIds && canSee) inboxConfig(selectedClinicId).then(setMetaCfg); }, [selectedClinicId, liveIds, canSee]);

  const loadMessages = useCallback(async (id, quiet) => {
    if (!id) return;
    if (!quiet) setLoadingMsgs(true);
    try {
      const list = await base44.entities.Message.filter({ conversation_id: id }, "timestamp", 500);
      if (selectedRef.current === id) setMessages(list);
    } catch (e) {
      console.error("Failed to load messages:", e);
    } finally {
      if (!quiet) setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => { setLoading(true); setSelectedId(null); setMessages([]); loadList(); }, [loadList]);

  // abre uma conversa pedida na URL (/inbox?conversation=… ou ?contact=…)
  useEffect(() => {
    const cid = searchParams.get("conversation");
    const contactId = searchParams.get("contact");
    if (cid) setSelectedId(cid);
    else if (contactId && convs.length) {
      const hit = convs.find((c) => c.contact_id === contactId);
      if (hit) setSelectedId(hit.id);
    }
  }, [searchParams, convs.length]);

  useEffect(() => { loadMessages(selectedId); }, [selectedId, loadMessages]);

  // tempo real + conferência periódica (caso a conexão em tempo real caia)
  useEffect(() => {
    if (!selectedClinicId) return undefined;
    const unsubConv = base44.entities.Conversation.subscribe((ev) => {
      if (ev.data?.clinic_id && ev.data.clinic_id !== selectedClinicId) return;
      setConvs((cur) => {
        if (ev.type === "delete") return cur.filter((c) => c.id !== ev.id);
        const row = { ...(cur.find((c) => c.id === ev.id) || {}), ...ev.data, id: ev.id };
        return [row, ...cur.filter((c) => c.id !== ev.id)];
      });
    });
    const unsubMsg = base44.entities.Message.subscribe((ev) => {
      if (!ev.data || ev.data.conversation_id !== selectedRef.current) return;
      setMessages((cur) => {
        if (ev.type === "delete") return cur.filter((m) => m.id !== ev.id);
        const row = { ...(cur.find((m) => m.id === ev.id) || {}), ...ev.data, id: ev.id };
        const next = cur.some((m) => m.id === ev.id) ? cur.map((m) => (m.id === ev.id ? row : m)) : [...cur, row];
        return next.sort((a, b) => new Date(a.timestamp || a.created_date) - new Date(b.timestamp || b.created_date));
      });
    });
    const poll = setInterval(() => { loadList(); if (selectedRef.current) loadMessages(selectedRef.current, true); }, 30000);
    const tick = setInterval(() => setNow(Date.now()), 60000);
    return () => { unsubConv?.(); unsubMsg?.(); clearInterval(poll); clearInterval(tick); };
  }, [selectedClinicId, loadList, loadMessages]);

  const selected = useMemo(() => convs.find((c) => c.id === selectedId) || null, [convs, selectedId]);

  // marca como lida ao abrir (e quando chega mensagem nova na conversa aberta)
  const unread = selected?.unread_count || 0;
  useEffect(() => {
    if (!selected || !unread) return;
    setConvs((cur) => cur.map((c) => (c.id === selected.id ? { ...c, unread_count: 0 } : c)));
    metaCall("mark_read", { conversation_id: selected.id });
  }, [selected?.id, unread]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages.length, selectedId]);

  const channelById = useMemo(() => Object.fromEntries(channels.map((c) => [c.id, c])), [channels]);
  const liveChannels = channels.filter((c) => c.status !== "disconnected");

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return convs
      .filter((c) => {
        if (filterChannel !== "all" && c.channel_type !== filterChannel) return false;
        if (filterAccount !== "all" && c.channel_id !== filterAccount) return false;
        if (scope === "closed") { if (c.status !== "closed") return false; }
        else if (c.status === "closed") return false;
        if (scope === "unread" && !(c.unread_count > 0)) return false;
        if (scope === "unassigned" && c.assigned_to) return false;
        if (term && !`${c.display_name || ""} ${c.username || ""} ${c.last_message_preview || ""}`.toLowerCase().includes(term)) return false;
        return true;
      })
      .sort(byLastMessage);
  }, [convs, filterChannel, filterAccount, scope, search]);

  const totalUnread = useMemo(() => convs.reduce((n, c) => n + (c.status !== "closed" ? c.unread_count || 0 : 0), 0), [convs]);
  useEffect(() => {
    const base = "RubroCRM";
    document.title = totalUnread ? `(${totalUnread}) Conversas · ${base}` : `Conversas · ${base}`;
    return () => { document.title = base; };
  }, [totalUnread]);

  const channel = selected ? channelById[selected.channel_id] : null;
  const accountOptions = liveChannels.filter((c) => filterChannel === "all" || c.type === filterChannel);
  const multiAccount = liveChannels.length > 1;

  // Preenche o que a conversa já sabe; o resto fica como {{variável}} para a pessoa completar antes de enviar.
  const insertSaved = (t) => {
    const name = (selected?.display_name || "").trim();
    const known = {
      nome: name, primeiro_nome: name.split(/\s+/)[0], instagram: selected?.username ? `@${selected.username}` : "",
      canal: CHANNELS[selected?.channel_type]?.label || "", conta: channelName(channel),
    };
    setText((cur) => (cur ? `${cur}\n` : "") + t.body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => known[k] || m));
    setSavedOpen(false);
  };
  const win = selected ? serviceWindow(selected.channel_type, selected.last_inbound_at, now, metaCfg.human_agent) : null;
  const canSend = can("Comunicação", "create");

  const doSend = async (payload) => {
    const res = await metaCall("send", { conversation_id: selected.id, ...payload });
    if (res?.ok) {
      setMessages((cur) => (cur.some((m) => m.id === res.message.id) ? cur : [...cur, res.message]));
      setConvs((cur) => cur.map((c) => (c.id === selected.id ? { ...c, last_message_at: res.message.timestamp, last_message_preview: res.message.body, unread_count: 0 } : c)));
      return true;
    }
    toast({ title: "Mensagem não enviada", description: res?.message, variant: "destructive" });
    return false;
  };

  const sendText = async () => {
    const body = text.trim();
    if (!body || sending || !selected) return;
    setSending(true);
    const ok = await doSend({ text: body });
    if (ok) setText("");
    setSending(false);
  };

  const sendFile = async (file) => {
    if (!file || !selected) return;
    if (file.size > 16 * 1024 * 1024) { toast({ title: "Arquivo muito grande", description: "O limite é 16 MB.", variant: "destructive" }); return; }
    const type = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : "document";
    setSending(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      const ok = await doSend({ text: text.trim() || undefined, attachment: { type, url: file_url, filename: file.name } });
      if (ok) setText("");
    } catch (e) {
      toast({ title: "Não foi possível enviar o arquivo", description: e?.message, variant: "destructive" });
    } finally {
      setSending(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const patchConv = async (patch) => {
    setConvs((cur) => cur.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)));
    try { await base44.entities.Conversation.update(selected.id, patch); } catch (e) {
      toast({ title: "Não foi possível salvar", description: e?.message, variant: "destructive" });
      loadList();
    }
  };

  const grouped = useMemo(() => {
    const out = [];
    let last = "";
    messages.forEach((m) => {
      const label = dayLabel(m.timestamp || m.created_date);
      if (label !== last) { out.push({ divider: label, key: `d-${label}-${m.id}` }); last = label; }
      out.push({ msg: m, key: m.id });
    });
    return out;
  }, [messages]);

  if (!selectedClinicId) {
    return <div className="p-6"><p className="text-muted-foreground text-sm">Selecione uma empresa para abrir o atendimento.</p></div>;
  }
  if (!can("Comunicação", "view") && can("Prospecção", "view")) return <PeopleInbox />;
  if (!can("Comunicação", "view")) {
    return <div className="p-6"><p className="text-muted-foreground text-sm">As conversas não estão liberadas para a sua função.</p></div>;
  }

  const noChannels = !loading && liveChannels.length === 0 && convs.length === 0;
  if (loading) return <div className="grid h-full place-items-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (noChannels || mode === "fichas" || searchParams.get("pessoa")) return <PeopleInbox canConnect={noChannels && canAdmin} onChannels={noChannels ? null : () => { setMode("canais"); navigate("/inbox", { replace: true }); }} />;

  const scopes = [["open", "Abertas"], ["unread", "Não lidas"], ["unassigned", "Sem responsável"], ["closed", "Encerradas"]];

  return (
    <div className="flex h-full overflow-hidden">
      {/* lista */}
      <aside className={cn("w-full md:w-[360px] shrink-0 border-r border-border bg-card flex flex-col", selected && "hidden md:flex")}>
        <div className="p-3 space-y-2 border-b border-border">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-heading font-semibold flex items-center gap-2">Conversas{totalUnread > 0 && <span className="text-[11px] font-bold bg-primary text-primary-foreground rounded-full px-2 py-0.5">{totalUnread}</span>}</h1>
            <span className="flex gap-1.5"><Button size="sm" variant="ghost" onClick={() => setMode("fichas")}>Pelo celular</Button>{canSend && <Button size="sm" variant="outline" onClick={() => setNewOpen(true)}><Plus className="w-3.5 h-3.5 mr-1" />Nova</Button>}</span>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8 h-9" placeholder="Buscar conversa" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="flex gap-1">
            {[["all", "Todos"], ...Object.entries(CHANNELS).map(([k, c]) => [k, c.label])].map(([k, label]) => (
              <button key={k} onClick={() => { setFilterChannel(k); setFilterAccount("all"); }} className={cn("flex-1 text-[11px] font-medium py-1 rounded-md border transition-colors", filterChannel === k ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground hover:bg-muted")}>{label}</button>
            ))}
          </div>
          {accountOptions.length > 1 && (
            <select value={filterAccount} onChange={(e) => setFilterAccount(e.target.value)} className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs" title="Filtrar por conta">
              <option value="all">Todas as contas</option>
              {accountOptions.map((c) => <option key={c.id} value={c.id}>{CHANNELS[c.type].label} · {channelName(c)}</option>)}
            </select>
          )}
          <div className="flex gap-1 flex-wrap">
            {scopes.map(([k, label]) => (
              <button key={k} onClick={() => setScope(k)} className={cn("text-[11px] px-2 py-0.5 rounded-full transition-colors", scope === k ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:bg-muted/70")}>{label}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-12 px-4">Nenhuma conversa {scope === "closed" ? "encerrada" : "aqui"}.</p>
          ) : filtered.map((c) => {
            const meta = CHANNELS[c.channel_type];
            const Icon = meta?.icon || MessageSquare;
            return (
              <button key={c.id} onClick={() => setSelectedId(c.id)} className={cn("w-full text-left flex items-center gap-3 p-3 transition-colors", selectedId === c.id ? "bg-primary/5" : "hover:bg-muted/50")}>
                <div className="relative shrink-0">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm">{initials(c.display_name || c.username)}</div>
                  <div className={cn("absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center border-2 border-card", meta?.bg)}><Icon className={cn("w-2.5 h-2.5", meta?.color)} /></div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className={cn("text-sm truncate", c.unread_count > 0 ? "font-bold" : "font-medium")}>{c.display_name || (c.username ? `@${c.username}` : "Sem nome")}</p>
                    <span className="text-[10px] text-muted-foreground shrink-0">{formatListTime(c.last_message_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className={cn("text-xs truncate", c.unread_count > 0 ? "text-foreground" : "text-muted-foreground")}>
                      {c.last_direction === "out" && "Você: "}{c.last_message_preview || "—"}
                    </p>
                    {c.unread_count > 0 && <span className="text-[10px] font-bold bg-primary text-primary-foreground rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center shrink-0">{c.unread_count}</span>}
                  </div>
                  {(multiAccount || c.assigned_to) && (
                    <p className="text-[10px] text-muted-foreground flex items-center gap-2 mt-0.5 min-w-0">
                      {multiAccount && <span className="truncate">via {channelName(channelById[c.channel_id]) || meta?.label}</span>}
                      {c.assigned_to && <span className="flex items-center gap-1 shrink-0"><UserRound className="w-3 h-3" />{memberName(c.assigned_to) || "Atribuída"}</span>}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* conversa */}
      <section className={cn("flex-1 min-w-0 flex flex-col bg-muted/30", !selected && "hidden md:flex")}>
        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-2">
            <MessageSquare className="w-10 h-10" />
            <p className="text-sm">Selecione uma conversa para começar.</p>
          </div>
        ) : (
          <>
            <header className="bg-card border-b border-border px-4 py-2.5 flex items-center gap-3 flex-wrap">
              <button className="md:hidden text-sm text-primary" onClick={() => setSelectedId(null)}>← Voltar</button>
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate">{selected.display_name || (selected.username ? `@${selected.username}` : "Sem nome")}</p>
                <p className="text-[11px] text-muted-foreground flex items-center gap-x-1.5 flex-wrap">
                  <span>Atendido por <b className="text-foreground font-medium">{CHANNELS[selected.channel_type]?.label}{channel ? ` · ${channelName(channel)}` : ""}</b></span>
                  <span>· Cliente: <b className="text-foreground font-medium">{selected.channel_type === "instagram" ? (selected.username ? `@${selected.username}` : selected.display_name) : selected.channel_type === "whatsapp" ? (/^\d+$/.test(selected.external_user_id || "") ? `+${selected.external_user_id}` : "número oculto") : selected.display_name || "Messenger"}</b></span>
                </p>
              </div>
              <select
                value={selected.assigned_to || ""} disabled={!can("Comunicação", "edit")}
                onChange={(e) => patchConv({ assigned_to: e.target.value || null })}
                className="h-8 rounded-md border border-input bg-background px-2 text-xs max-w-[160px]" title="Responsável pela conversa"
              >
                <option value="">Sem responsável</option>
                {members.filter((m) => m.user_id).map((m) => <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>)}
              </select>
              {selected.contact_id && <Button size="sm" variant="outline" onClick={() => navigate(`/crm?lead=${selected.contact_id}`)}><ExternalLink className="w-3.5 h-3.5 mr-1" />Abrir no CRM</Button>}
              {can("Comunicação", "edit") && (
                <Button size="sm" variant="ghost" title={selected.status === "closed" ? "Reabrir" : "Encerrar conversa"} onClick={() => patchConv({ status: selected.status === "closed" ? "open" : "closed" })}>
                  {selected.status === "closed" ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                </Button>
              )}
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {loadingMsgs ? (
                <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
              ) : grouped.length === 0 ? (
                <p className="text-center text-sm text-muted-foreground py-12">Sem mensagens ainda.</p>
              ) : grouped.map((g) => g.divider ? (
                <div key={g.key} className="flex justify-center"><span className="text-[11px] text-muted-foreground bg-card border border-border rounded-full px-3 py-0.5">{g.divider}</span></div>
              ) : <Bubble key={g.key} msg={g.msg} />)}
              <div ref={endRef} />
            </div>

            <footer className="bg-card border-t border-border p-3 space-y-2">
              {channel?.status === "error" && (
                <div className="flex gap-2 text-xs rounded-lg bg-destructive/10 text-destructive border border-destructive/25 p-2"><AlertCircle className="w-4 h-4 shrink-0" />Este canal está com erro de conexão{channel.last_error ? `: ${channel.last_error}` : ""}. {canAdmin ? "Reconecte em Integrações." : "Avise um administrador."}</div>
              )}
              {win?.mode === "human_agent" && (
                <div className="flex gap-2 text-xs rounded-lg bg-warning/10 text-warning border border-warning/25 p-2"><Clock className="w-4 h-4 shrink-0" />Passaram 24 h da última mensagem do cliente. Você ainda pode responder como atendimento humano por mais {timeLeft(win.expiresAt, now)}.</div>
              )}
              {win?.mode === "free" && win.expiresAt - now < 3 * 3600 * 1000 && (
                <div className="flex gap-2 text-xs rounded-lg bg-warning/10 text-warning border border-warning/25 p-2"><Clock className="w-4 h-4 shrink-0" />A janela de resposta fecha em {timeLeft(win.expiresAt, now)}.</div>
              )}
              {!canSend ? (
                <p className="text-xs text-muted-foreground text-center py-2">Você pode ler as conversas, mas não tem permissão para responder.</p>
              ) : win?.open ? (
                <div className="flex items-end gap-2">
                  <input ref={fileRef} type="file" className="hidden" onChange={(e) => sendFile(e.target.files?.[0])} />
                  <Button type="button" size="icon" variant="ghost" disabled={sending} onClick={() => fileRef.current?.click()} title="Anexar arquivo"><Paperclip className="w-4 h-4" /></Button>
                  {selected.channel_type === "whatsapp" && (
                    <Button type="button" size="icon" variant="ghost" disabled={sending} onClick={() => setTemplateOpen(true)} title="Enviar modelo"><LayoutTemplate className="w-4 h-4" /></Button>
                  )}
                  {saved.length > 0 && (
                    <div className="relative">
                      <Button type="button" size="icon" variant="ghost" disabled={sending} onClick={() => setSavedOpen((o) => !o)} title="Mensagens salvas"><BookText className="w-4 h-4" /></Button>
                      {savedOpen && (
                        <div className="absolute bottom-11 left-0 z-20 w-72 max-h-64 overflow-y-auto rounded-lg border border-border bg-card shadow-lg">
                          {saved.map((t) => (
                            <button key={t.id} onClick={() => insertSaved(t)} className="w-full text-left px-3 py-2 hover:bg-muted/60 border-b border-border last:border-0">
                              <p className="text-xs font-semibold">{t.name}</p>
                              <p className="text-[11px] text-muted-foreground line-clamp-2">{t.body}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <Textarea
                    value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Escreva uma mensagem… (Enter envia, Shift+Enter quebra linha)"
                    className="min-h-[40px] max-h-32 resize-none"
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); } }}
                  />
                  <Button onClick={sendText} disabled={sending || !text.trim()}>{sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}</Button>
                </div>
              ) : selected.channel_type === "whatsapp" ? (
                <div className="flex items-center justify-between gap-3 flex-wrap rounded-lg bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground flex-1 min-w-[220px]">A janela de 24 horas se encerrou. No WhatsApp, para retomar a conversa é preciso enviar um <b>modelo de mensagem aprovado</b>.</p>
                  <Button size="sm" onClick={() => setTemplateOpen(true)}><LayoutTemplate className="w-4 h-4 mr-1" />Enviar modelo</Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-2">A janela de resposta se encerrou. Quando o cliente escrever de novo, você poderá responder.</p>
              )}
            </footer>
          </>
        )}
      </section>

      {selected && selected.channel_type === "whatsapp" && (
        <TemplateDialog open={templateOpen} onClose={() => setTemplateOpen(false)} channelId={selected.channel_id} onSend={(template) => doSend({ template })} />
      )}
      <NewConversationDialog
        open={newOpen} onClose={() => setNewOpen(false)} clinicId={selectedClinicId} channels={channels}
        onStarted={async (id) => { await loadList(); setSelectedId(id); }}
      />
    </div>
  );
}
