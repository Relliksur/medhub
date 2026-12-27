import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { RUN_STATUS, autoCall } from "@/lib/automations";

const OUTCOME = { ok: "text-success", skip: "text-muted-foreground", retry: "text-warning", fail: "text-destructive" };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function RunsPanel({ clinicId, automations, canEdit }) {
  const [runs, setRuns] = useState(null);
  const [filter, setFilter] = useState({ status: "", automation: "" });
  const [open, setOpen] = useState({});
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try { setRuns(await base44.entities.AutomationRun.filter({ clinic_id: clinicId }, "-created_date", 150)); }
    catch { setRuns([]); }
  }, [clinicId]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const stats = useMemo(() => {
    const today = new Date().toDateString();
    const todayRuns = (runs || []).filter((r) => new Date(r.created_date).toDateString() === today);
    const sentToday = (runs || []).flatMap((r) => r.log || []).filter((l) => l.type === "send_message" && l.outcome === "ok" && new Date(l.at).toDateString() === today).length;
    return {
      today: todayRuns.length, sent: sentToday,
      waiting: (runs || []).filter((r) => r.status === "waiting").length,
      failed: todayRuns.filter((r) => r.status === "failed").length,
    };
  }, [runs]);

  const shown = (runs || []).filter((r) => (!filter.status || r.status === filter.status) && (!filter.automation || r.automation_id === filter.automation));

  const cancel = async (r) => {
    setBusy(r.id);
    const res = await autoCall("run_cancel", clinicId, { run_id: r.id });
    setBusy("");
    if (res?.ok) { toast({ title: "Execução cancelada" }); load(); } else toast({ title: "Não foi possível cancelar", description: res?.message, variant: "destructive" });
  };

  if (runs === null) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[["Execuções hoje", stats.today], ["Mensagens enviadas hoje", stats.sent], ["Aguardando a vez", stats.waiting], ["Falhas hoje", stats.failed, stats.failed > 0]].map(([l, v, bad]) => (
          <div key={l} className="p-4 rounded-xl border border-border bg-card"><p className="text-xs text-muted-foreground">{l}</p><p className={cn("text-2xl font-bold mt-1", bad && "text-destructive")}>{v}</p></div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })} className="px-3 py-1.5 text-sm rounded-lg border border-border bg-card">
          <option value="">Todos os status</option>{Object.entries(RUN_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select value={filter.automation} onChange={(e) => setFilter({ ...filter, automation: e.target.value })} className="px-3 py-1.5 text-sm rounded-lg border border-border bg-card max-w-[240px]">
          <option value="">Todas as automações</option>{automations.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <Button variant="outline" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5 mr-1" />Atualizar</Button>
        <span className="text-xs text-muted-foreground ml-auto">As {runs.length} execuções mais recentes</span>
      </div>

      {shown.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground py-12">Nenhuma execução ainda. Quando uma automação disparar, ela aparece aqui com cada passo.</p>
      ) : (
        <div className="rounded-xl border border-border divide-y divide-border bg-card">
          {shown.map((r) => {
            const st = RUN_STATUS[r.status] || RUN_STATUS.completed; const isOpen = open[r.id];
            return (
              <div key={r.id}>
                <button onClick={() => setOpen({ ...open, [r.id]: !isOpen })} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/40">
                  {isOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{r.automation_name}</p>
                    <p className="text-xs text-muted-foreground truncate">{r.contact_name || "Contato"} · {fmt(r.started_at || r.created_date)}{r.status === "waiting" && r.next_run_at ? ` · próxima etapa ${fmt(r.next_run_at)}` : ""}</p>
                  </div>
                  <span className={cn("text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0", st.cls)}>{st.label}</span>
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 pl-11 space-y-1.5">
                    {(r.log || []).map((l, i) => <p key={i} className={cn("text-xs", OUTCOME[l.outcome])}><span className="text-muted-foreground">{fmt(l.at)} · passo {l.step}</span> — {l.message}</p>)}
                    {r.error && <p className="text-xs text-destructive">Erro: {r.error}</p>}
                    <div className="flex gap-2 pt-1">
                      {r.contact_id && <Link to={`/crm?lead=${r.contact_id}`} className="text-xs text-primary hover:underline">Abrir lead</Link>}
                      {canEdit && ["waiting", "running"].includes(r.status) && (
                        <button onClick={() => cancel(r)} disabled={busy === r.id} className="text-xs text-destructive hover:underline inline-flex items-center gap-1"><XCircle className="w-3 h-3" />Cancelar execução</button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
