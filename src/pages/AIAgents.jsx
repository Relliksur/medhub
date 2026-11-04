import React, { useState, useEffect } from "react";
import { Plus, Bot, MessageSquare, Activity, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";

const channelOptions = ["WhatsApp", "Instagram", "E-mail"];
const channelColors = {
  WhatsApp: "bg-emerald-50 text-emerald-600",
  Instagram: "bg-rose-50 text-rose-600",
  "E-mail": "bg-blue-50 text-blue-600",
};

export default function AIAgents() {
  const { selectedClinicId } = useClinic();
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [newAgent, setNewAgent] = useState({ name: "", description: "", channels: ["WhatsApp"], knowledge_base: "" });

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const list = await base44.entities.AIAgent.filter({ clinic_id: selectedClinicId });
      setAgents(list);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const toggleStatus = async (id, status) => {
    setAgents(prev => prev.map(a => a.id === id ? { ...a, status: status ? "active" : "inactive" } : a));
    try { await base44.entities.AIAgent.update(id, { status: status ? "active" : "inactive" }); }
    catch (e) { console.error(e); loadData(); }
  };

  const handleCreate = async () => {
    if (!newAgent.name.trim()) return;
    try {
      const created = await base44.entities.AIAgent.create({
        clinic_id: selectedClinicId,
        name: newAgent.name,
        description: newAgent.description,
        channels: newAgent.channels,
        status: "active",
        knowledge_base: newAgent.knowledge_base,
        conversations: 0,
        resolution: 0,
      });
      setAgents(prev => [...prev, created]);
      setNewAgent({ name: "", description: "", channels: ["WhatsApp"], knowledge_base: "" });
      setNewOpen(false);
    } catch (e) { console.error(e); }
  };

  const toggleChannel = (ch) => {
    setNewAgent(prev => ({
      ...prev,
      channels: prev.channels.includes(ch) ? prev.channels.filter(c => c !== ch) : [...prev.channels, ch],
    }));
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold">Agentes de IA</h1>
          <p className="text-muted-foreground text-sm">Assistentes virtuais para automatizar atendimentos</p>
        </div>
        <Button onClick={() => setNewOpen(true)}><Plus className="w-4 h-4 mr-1" />Novo Agente</Button>
      </div>

      {agents.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Bot className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Nenhum agente de IA criado.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map(a => (
            <div key={a.id} className="p-5 rounded-xl border border-border bg-card space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-primary/10"><Bot className="w-5 h-5 text-primary" /></div>
                  <div>
                    <p className="text-sm font-semibold">{a.name}</p>
                    <p className="text-xs text-muted-foreground">{a.description}</p>
                  </div>
                </div>
                <Switch checked={a.status === "active"} onCheckedChange={(v) => toggleStatus(a.id, v)} />
              </div>
              <div className="flex gap-1 flex-wrap">
                {(a.channels || []).map(ch => (
                  <span key={ch} className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", channelColors[ch] || "bg-muted text-muted-foreground")}>{ch}</span>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border">
                <div>
                  <p className="text-xs text-muted-foreground flex items-center gap-1"><MessageSquare className="w-3 h-3" />Conversas</p>
                  <p className="text-sm font-semibold">{(a.conversations || 0).toLocaleString("pt-BR")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground flex items-center gap-1"><Activity className="w-3 h-3" />Resolução</p>
                  <p className="text-sm font-semibold">{a.resolution || 0}%</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Novo Agente de IA</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome do Agente *</label>
              <input type="text" value={newAgent.name} onChange={e => setNewAgent({ ...newAgent, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Recepcionista IA" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Descrição / Objetivo</label>
              <input type="text" value={newAgent.description} onChange={e => setNewAgent({ ...newAgent, description: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Agendamento e triagem inicial" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">Canais</label>
              <div className="flex gap-2">
                {channelOptions.map(ch => (
                  <label key={ch} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer hover:bg-muted transition-colors", newAgent.channels.includes(ch) && "border-primary bg-primary/5")}>
                    <input type="checkbox" checked={newAgent.channels.includes(ch)} onChange={() => toggleChannel(ch)} className="accent-primary" />
                    <span className="text-sm">{ch}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Base de conhecimento</label>
              <textarea value={newAgent.knowledge_base} onChange={e => setNewAgent({ ...newAgent, knowledge_base: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[60px]" placeholder="Instruções e contexto para o agente..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={!newAgent.name.trim()}>Criar Agente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}