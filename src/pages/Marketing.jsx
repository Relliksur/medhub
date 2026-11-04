import React, { useState, useEffect } from "react";
import { Plus, Megaphone, Users, Mail, Send, Eye, MousePointerClick, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";

const tabs = [
  { id: "campaigns", label: "Campanhas" },
  { id: "templates", label: "Templates" },
  { id: "segments", label: "Segmentos" },
];

const channelConfig = {
  whatsapp: { label: "WhatsApp", color: "text-emerald-600 bg-emerald-50" },
  email: { label: "E-mail", color: "text-blue-600 bg-blue-50" },
  instagram: { label: "Instagram", color: "text-rose-600 bg-rose-50" },
  sms: { label: "SMS", color: "text-amber-600 bg-amber-50" },
};

const statusConfig = {
  draft: { label: "Rascunho", color: "bg-slate-50 text-slate-600" },
  scheduled: { label: "Agendada", color: "bg-amber-50 text-amber-600" },
  active: { label: "Ativa", color: "bg-emerald-50 text-emerald-600" },
  completed: { label: "Concluída", color: "bg-muted text-muted-foreground" },
  paused: { label: "Pausada", color: "bg-blue-50 text-blue-600" },
};

const formatDate = (dateStr) => {
  if (!dateStr) return "—";
  try { return new Date(dateStr).toLocaleDateString("pt-BR"); } catch { return "—"; }
};

export default function Marketing() {
  const { selectedClinicId } = useClinic();
  const [tab, setTab] = useState("campaigns");
  const [newOpen, setNewOpen] = useState(false);
  const [campaigns, setCampaigns] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [segments, setSegments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newCampaign, setNewCampaign] = useState({ name: "", channel: "whatsapp", segment_id: "", message: "" });

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [camps, tmpls, segs] = await Promise.all([
        base44.entities.Campaign.filter({ clinic_id: selectedClinicId }, "-created_date"),
        base44.entities.Template.filter({ clinic_id: selectedClinicId }),
        base44.entities.Segment.filter({ clinic_id: selectedClinicId }),
      ]);
      setCampaigns(camps);
      setTemplates(tmpls);
      setSegments(segs);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const handleCreate = async () => {
    if (!newCampaign.name.trim()) return;
    try {
      const created = await base44.entities.Campaign.create({
        clinic_id: selectedClinicId,
        name: newCampaign.name,
        channel: newCampaign.channel,
        status: "draft",
        segment_id: newCampaign.segment_id || null,
        message: newCampaign.message,
        sent_count: 0, open_count: 0, click_count: 0,
      });
      setCampaigns(prev => [created, ...prev]);
      setNewCampaign({ name: "", channel: "whatsapp", segment_id: "", message: "" });
      setNewOpen(false);
    } catch (e) { console.error(e); }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold">Marketing</h1>
          <p className="text-muted-foreground text-sm">Campanhas, templates e segmentação de audiência</p>
        </div>
        <Button onClick={() => setNewOpen(true)}><Plus className="w-4 h-4 mr-1" />Nova Campanha</Button>
      </div>

      <div className="flex gap-1 p-1 rounded-lg bg-muted w-fit">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className={cn("px-4 py-1.5 rounded-md text-sm font-medium transition-colors", tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>{t.label}</button>
        ))}
      </div>

      {tab === "campaigns" && (
        campaigns.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Megaphone className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>Nenhuma campanha criada.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {campaigns.map(c => {
              const cc = channelConfig[c.channel] || channelConfig.whatsapp;
              const sc = statusConfig[c.status] || statusConfig.draft;
              return (
                <div key={c.id} className="p-5 rounded-xl border border-border bg-card space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-lg bg-primary/10"><Megaphone className="w-5 h-5 text-primary" /></div>
                      <div>
                        <p className="text-sm font-semibold">{c.name}</p>
                        <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", cc)}>{cc.label}</span>
                      </div>
                    </div>
                    <span className={cn("text-[10px] font-semibold px-2 py-1 rounded-full", sc.color)}>{sc.label}</span>
                  </div>
                  {c.status !== "draft" && c.status !== "scheduled" && (
                    <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border">
                      <div><p className="text-xs text-muted-foreground flex items-center gap-1"><Send className="w-3 h-3" />Enviadas</p><p className="text-sm font-semibold">{c.sent_count || 0}</p></div>
                      <div><p className="text-xs text-muted-foreground flex items-center gap-1"><Eye className="w-3 h-3" />Abertas</p><p className="text-sm font-semibold">{c.open_count || 0}</p></div>
                      <div><p className="text-xs text-muted-foreground flex items-center gap-1"><MousePointerClick className="w-3 h-3" />Cliques</p><p className="text-sm font-semibold">{c.click_count || 0}</p></div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === "templates" && (
        templates.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Mail className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>Nenhum template criado.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {templates.map(t => {
              const cc = channelConfig[t.channel] || channelConfig.whatsapp;
              return (
                <div key={t.id} className="p-4 rounded-xl border border-border bg-card hover:shadow-md transition-shadow cursor-pointer">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="p-2 rounded-lg bg-primary/10"><Mail className="w-4 h-4 text-primary" /></div>
                    <div>
                      <p className="text-sm font-semibold">{t.name}</p>
                      <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", cc)}>{cc.label}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2">{t.body}</p>
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === "segments" && (
        segments.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>Nenhum segmento criado.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {segments.map(s => (
              <div key={s.id} className="p-4 rounded-xl border border-border bg-card">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 rounded-lg bg-primary/10"><Users className="w-4 h-4 text-primary" /></div>
                  <div>
                    <p className="text-sm font-semibold">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{s.description || "—"}</p>
                  </div>
                </div>
                <p className="text-sm font-medium">{s.contact_count || 0} contatos</p>
              </div>
            ))}
          </div>
        )
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nova Campanha</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome *</label>
              <input type="text" value={newCampaign.name} onChange={e => setNewCampaign({ ...newCampaign, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Promoção de Implantes" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Canal</label>
                <select value={newCampaign.channel} onChange={e => setNewCampaign({ ...newCampaign, channel: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  {Object.entries(channelConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Segmento</label>
                <select value={newCampaign.segment_id} onChange={e => setNewCampaign({ ...newCampaign, segment_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="">Todos os contatos</option>
                  {segments.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Mensagem</label>
              <textarea value={newCampaign.message} onChange={e => setNewCampaign({ ...newCampaign, message: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[80px]" placeholder="Conteúdo da campanha..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={!newCampaign.name.trim()}>Criar Campanha</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}