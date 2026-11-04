import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plug, Plus, RefreshCw, Pause, Play, Pencil, Trash2, FileSpreadsheet, Inbox, BarChart3, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { cn } from "@/lib/utils";
import IntegrationWizard from "@/components/integrations/IntegrationWizard";
import MetaPanel from "@/components/integrations/MetaPanel";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const methodLabel = {
  push_pull: "Tempo real + conferência a cada 15 min",
  pull: "Conferência a cada 15 min",
  push: "Somente tempo real",
};

function StatusBadge({ integ }) {
  let label = "Ativa";
  let cls = "bg-emerald-50 text-emerald-700";
  if (integ.status === "paused") { label = "Pausada"; cls = "bg-muted text-muted-foreground"; }
  else if (integ.last_sync_status === "error") { label = "Com erro"; cls = "bg-rose-50 text-rose-700"; }
  else if (integ.last_sync_status === "private" && integ.method !== "push") { label = "Planilha fechada"; cls = "bg-amber-50 text-amber-700"; }
  return <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", cls)}>{label}</span>;
}

export default function Integrations() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "sheets" ? "sheets" : "meta";
  const { selectedClinic, selectedClinicId, isMaster, clinicRole } = useClinic();
  const canAccess = isMaster || clinicRole === "admin";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    if (!selectedClinicId || !canAccess) { setLoading(false); return; }
    setLoading(true);
    try {
      setItems(await base44.entities.SheetIntegration.filter({ clinic_id: selectedClinicId }, "-created_date"));
    } catch (e) {
      console.error("Failed to load integrations:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedClinicId, canAccess]);

  useEffect(() => { load(); }, [load]);

  const syncNow = async (integ) => {
    setBusyId(integ.id);
    try {
      const res = await base44.functions.invoke("sheetSync", { action: "pull", integration_id: integ.id });
      const d = res?.data || res;
      if (d?.ok) {
        toast({
          title: `${d.created} lead(s) novo(s) na Triagem`,
          description: [d.duplicates ? `${d.duplicates} já existiam no CRM` : "", d.errors ? `${d.errors} com erro` : "", d.remaining ? `faltam ${d.remaining} — sincronize de novo` : ""].filter(Boolean).join(" · ") || undefined,
        });
      } else {
        toast({ title: "Não foi possível sincronizar", description: d?.message || "Tente de novo em instantes.", variant: "destructive" });
      }
    } catch (e) {
      toast({ title: "Não foi possível sincronizar", description: e?.message, variant: "destructive" });
    } finally {
      setBusyId(null);
      load();
    }
  };

  const togglePause = async (integ) => {
    await base44.entities.SheetIntegration.update(integ.id, { status: integ.status === "active" ? "paused" : "active" });
    load();
  };

  const remove = async (integ) => {
    if (!window.confirm(`Excluir a integração "${integ.name}"?\n\nOs leads que já estão no CRM continuam lá. O histórico de respostas dessa integração na página Formulários será apagado e o script da planilha deixa de funcionar.`)) return;
    setBusyId(integ.id);
    try {
      try { await base44.entities.SheetRecord.deleteMany({ integration_id: integ.id }); } catch (e) { console.error(e); }
      await base44.entities.SheetIntegration.delete(integ.id);
    } finally {
      setBusyId(null);
      load();
    }
  };

  if (!canAccess) {
    return <div className="p-6 max-w-[1000px] mx-auto"><p className="text-muted-foreground text-sm">Você não tem permissão para acessar esta página.</p></div>;
  }
  if (!selectedClinicId) {
    return <div className="p-6 max-w-[1000px] mx-auto"><p className="text-muted-foreground text-sm">Selecione uma empresa para gerenciar as integrações dela.</p></div>;
  }

  return (
    <div className="p-6 space-y-6 max-w-[1000px] mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold flex items-center gap-2"><Plug className="w-6 h-6 text-primary" />Integrações</h1>
        <p className="text-muted-foreground text-sm">Conecte os canais de atendimento e as planilhas que alimentam o CRM de {selectedClinic?.name}.</p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setSearchParams(v === "meta" ? {} : { tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="meta">WhatsApp, Messenger e Instagram</TabsTrigger>
          <TabsTrigger value="sheets">Planilhas do Google</TabsTrigger>
        </TabsList>

        <TabsContent value="meta" className="mt-5">
          <MetaPanel clinicId={selectedClinicId} clinicName={selectedClinic?.name} />
        </TabsContent>

        <TabsContent value="sheets" className="mt-5 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <p className="text-muted-foreground text-sm">Traga leads automaticamente de planilhas do Google para a Triagem do CRM.</p>
        <Button onClick={() => { setEditing(null); setWizardOpen(true); }}><Plus className="w-4 h-4 mr-1" />Conectar planilha</Button>
      </div>

      <div className="grid sm:grid-cols-3 gap-3 text-sm">
        {[
          ["1. Conecte", "Compartilhe a planilha, cole o link e mapeie as colunas uma única vez."],
          ["2. Chega na Triagem", "Cada linha nova vira um lead na aba Triagem do CRM, sem responsável. Quem já existe não duplica."],
          ["3. O operador decide", "Mova o lead para o funil certo ou descarte. As respostas completas ficam na página Formulários."],
        ].map(([t, d]) => (
          <div key={t} className="p-3 rounded-xl border border-border bg-card">
            <p className="font-semibold mb-1">{t}</p>
            <p className="text-muted-foreground text-xs">{d}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 rounded-xl border border-dashed border-border">
          <FileSpreadsheet className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm mb-4">Nenhuma planilha conectada ainda.</p>
          <Button onClick={() => { setEditing(null); setWizardOpen(true); }}><Plus className="w-4 h-4 mr-1" />Conectar a primeira planilha</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((integ) => (
            <div key={integ.id} className="p-4 rounded-xl border border-border bg-card space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <p className="font-semibold">{integ.name}</p>
                    <StatusBadge integ={integ} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{methodLabel[integ.method] || methodLabel.push_pull}</p>
                  <a href={integ.sheet_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">Abrir planilha</a>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {integ.method !== "push" && (
                    <Button size="sm" variant="outline" disabled={busyId === integ.id || integ.status !== "active"} onClick={() => syncNow(integ)}>
                      {busyId === integ.id ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}Sincronizar agora
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => navigate(`/forms?integration=${integ.id}`)}><BarChart3 className="w-3.5 h-3.5 mr-1" />Ver respostas</Button>
                  <Button size="sm" variant="ghost" title="Editar mapeamento e método" onClick={() => { setEditing(integ); setWizardOpen(true); }}><Pencil className="w-3.5 h-3.5" /></Button>
                  <Button size="sm" variant="ghost" title={integ.status === "active" ? "Pausar" : "Reativar"} onClick={() => togglePause(integ)}>
                    {integ.status === "active" ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </Button>
                  <Button size="sm" variant="ghost" title="Excluir" onClick={() => remove(integ)}><Trash2 className="w-3.5 h-3.5 text-rose-600" /></Button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                {[
                  ["Leads criados", integ.created_count || 0],
                  ["Já existiam", integ.duplicate_count || 0],
                  ["Erros (última rodada)", integ.error_count || 0],
                ].map(([l, v]) => (
                  <div key={l} className="p-2 rounded-lg bg-muted/40">
                    <p className="text-lg font-bold">{v}</p>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{l}</p>
                  </div>
                ))}
                <button onClick={() => navigate("/crm?pipeline=triage")} className="p-2 rounded-lg bg-primary/5 hover:bg-primary/10 text-primary transition-colors">
                  <Inbox className="w-5 h-5 mx-auto" />
                  <p className="text-[10px] uppercase tracking-wider font-semibold">Abrir Triagem</p>
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Última sincronização: {integ.last_sync_at ? new Date(integ.last_sync_at).toLocaleString("pt-BR") : "ainda não sincronizou"}
                {integ.last_error ? <span className="text-rose-600"> · {integ.last_error}</span> : null}
              </p>
            </div>
          ))}
        </div>
      )}

        </TabsContent>
      </Tabs>

      <IntegrationWizard
        open={wizardOpen}
        onClose={() => { setWizardOpen(false); load(); }}
        clinicId={selectedClinicId}
        clinicName={selectedClinic?.name}
        integration={editing}
        onSaved={load}
      />
    </div>
  );
}
