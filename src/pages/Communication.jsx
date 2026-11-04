import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Send, MessageSquare, Instagram, Facebook, Paperclip, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";

const channels = [
  { id: "all", label: "Todas", icon: MessageSquare },
  { id: "whatsapp", label: "WhatsApp", icon: MessageSquare, color: "text-emerald-600" },
  { id: "instagram", label: "Instagram", icon: Instagram, color: "text-rose-600" },
  { id: "facebook", label: "Facebook", icon: Facebook, color: "text-blue-600" },
];

const channelIcon = {
  whatsapp: { icon: MessageSquare, color: "text-emerald-600", bg: "bg-emerald-50" },
  instagram: { icon: Instagram, color: "text-rose-600", bg: "bg-rose-50" },
  facebook: { icon: Facebook, color: "text-blue-600", bg: "bg-blue-50" },
};

const formatTime = (ts) => {
  if (!ts) return "";
  try { return new Date(ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
};

export default function Communication() {
  const { selectedClinicId } = useClinic();
  const [searchParams] = useSearchParams();
  const [activeChannel, setActiveChannel] = useState("all");
  const [messages, setMessages] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeConv, setActiveConv] = useState(null);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [msgs, contactList] = await Promise.all([
        base44.entities.Message.filter({ clinic_id: selectedClinicId }, "-timestamp"),
        base44.entities.Contact.filter({ clinic_id: selectedClinicId }),
      ]);
      setMessages(msgs);
      setContacts(contactList);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const conversations = useMemo(() => {
    const map = {};
    messages.forEach(m => {
      const cid = m.contact_id;
      if (!map[cid]) {
        const contact = contacts.find(c => c.id === cid);
        map[cid] = {
          id: cid,
          name: m.contact_name || contact?.name || "Desconhecido",
          channel: m.channel,
          lastMsg: m.body,
          time: formatTime(m.timestamp),
          timestamp: m.timestamp,
          unread: 0,
          phone: contact?.phone,
        };
      } else {
        if (!map[cid].timestamp || new Date(m.timestamp) > new Date(map[cid].timestamp)) {
          map[cid].lastMsg = m.body;
          map[cid].time = formatTime(m.timestamp);
          map[cid].timestamp = m.timestamp;
        }
      }
    });
    return Object.values(map).sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
  }, [messages, contacts]);

  const filteredConvs = useMemo(() => {
    return conversations.filter(c => {
      if (activeChannel !== "all" && c.channel !== activeChannel) return false;
      if (search && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [conversations, activeChannel, search]);

  const activeMessages = useMemo(() => {
    if (!activeConv) return [];
    return messages.filter(m => m.contact_id === activeConv.id).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  }, [messages, activeConv]);

  useEffect(() => {
    const patient = searchParams.get("patient");
    const phone = searchParams.get("phone");
    if (patient && contacts.length > 0) {
      const contact = contacts.find(c => c.name === patient);
      if (contact) {
        setActiveConv({ id: contact.id, name: contact.name, channel: "whatsapp", phone: contact.phone });
      } else {
        setActiveConv({ id: `new_${Date.now()}`, name: patient, channel: "whatsapp", phone, isNew: true });
      }
    } else if (filteredConvs.length > 0 && !activeConv) {
      setActiveConv(filteredConvs[0]);
    }
  }, [searchParams, contacts, filteredConvs]);

  const handleSend = async () => {
    if (!input.trim() || !activeConv) return;
    const text = input;
    setInput("");

    if (activeConv.isNew && activeConv.phone) {
      const phoneDigits = activeConv.phone.replace(/\D/g, "");
      window.open(`https://wa.me/55${phoneDigits}?text=${encodeURIComponent(text)}`, "_blank");
    }

    try {
      const created = await base44.entities.Message.create({
        clinic_id: selectedClinicId,
        contact_id: activeConv.id,
        contact_name: activeConv.name,
        channel: activeConv.channel || "whatsapp",
        direction: "out",
        body: text,
        timestamp: new Date().toISOString(),
        status: "sent",
      });
      setMessages(prev => [...prev, created]);
    } catch (e) { console.error(e); }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="p-6 space-y-4 max-w-[1400px] mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold">Comunicação</h1>
        <p className="text-muted-foreground text-sm">Caixa de entrada unificada — WhatsApp, Instagram, Facebook</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {channels.map(c => {
          const Icon = c.icon;
          return (
            <button key={c.id} onClick={() => setActiveChannel(c.id)} className={cn("flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors", activeChannel === c.id ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:bg-muted")}>
              <Icon className="w-4 h-4" />
              {c.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-[calc(100vh-280px)] min-h-[500px]">
        <div className="rounded-xl border border-border bg-card overflow-y-auto">
          <div className="p-3 border-b border-border">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input type="text" placeholder="Buscar conversa..." value={search} onChange={e => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-2 text-sm rounded-lg bg-muted border-0 focus:ring-2 focus:ring-ring outline-none" />
            </div>
          </div>
          {filteredConvs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-12">Nenhuma conversa.</p>
          ) : (
            <div className="divide-y divide-border">
              {filteredConvs.map(c => {
                const ci = channelIcon[c.channel] || channelIcon.whatsapp;
                const Icon = ci.icon;
                return (
                  <div key={c.id} onClick={() => setActiveConv(c)} className={cn("flex items-center gap-3 p-3 cursor-pointer transition-colors", activeConv?.id === c.id ? "bg-primary/5" : "hover:bg-muted/50")}>
                    <div className="relative">
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm">{c.name.split(" ").map(n => n[0]).join("").slice(0, 2)}</div>
                      <div className={cn("absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center border-2 border-card", ci.bg)}>
                        <Icon className={cn("w-2.5 h-2.5", ci.color)} />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between">
                        <p className="text-sm font-medium truncate">{c.name}</p>
                        <span className="text-xs text-muted-foreground shrink-0">{c.time}</span>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{c.lastMsg}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 rounded-xl border border-border bg-card flex flex-col">
          {activeConv ? (
            <>
              <div className="p-3 border-b border-border flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm">{activeConv.name.split(" ").map(n => n[0]).join("").slice(0, 2)}</div>
                <div>
                  <p className="text-sm font-medium">{activeConv.name}</p>
                  <p className="text-xs text-emerald-600">{activeConv.isNew ? (activeConv.phone || "Nova conversa") : "Conversa"}</p>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeConv.isNew ? (
                  <div className="flex-1 h-full flex items-center justify-center text-center">
                    <div>
                      <MessageSquare className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda</p>
                      <p className="text-xs text-muted-foreground mt-1">Digite abaixo para iniciar a conversa{activeConv.phone ? ` com ${activeConv.phone}` : ""}</p>
                    </div>
                  </div>
                ) : activeMessages.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-12">Nenhuma mensagem trocada ainda.</p>
                ) : (
                  activeMessages.map(m => (
                    <div key={m.id} className={cn("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
                      <div className={cn("max-w-[70%] px-3 py-2 rounded-lg text-sm", m.direction === "out" ? "bg-primary text-primary-foreground" : "bg-muted")}>
                        <p>{m.body}</p>
                        <p className={cn("text-[10px] mt-1", m.direction === "out" ? "text-primary-foreground/70" : "text-muted-foreground")}>{formatTime(m.timestamp)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="p-3 border-t border-border flex items-center gap-2">
                <button className="p-2 rounded-lg hover:bg-muted"><Paperclip className="w-4 h-4 text-muted-foreground" /></button>
                <input type="text" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === "Enter" && handleSend()} placeholder="Digite uma mensagem..." className="flex-1 px-3 py-2 text-sm rounded-lg bg-muted border-0 focus:ring-2 focus:ring-ring outline-none" />
                <Button size="sm" className="px-3" onClick={handleSend}><Send className="w-4 h-4" /></Button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Selecione uma conversa</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}