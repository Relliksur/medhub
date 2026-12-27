import React, { useMemo, useState } from "react";
import { Users, TrendingUp, Activity, Trophy, XCircle, CalendarRange } from "lucide-react";
import { periodOptions, toDateStr, getDateRange } from "@/lib/periods";

const initials = (name) => (name || "?").trim().split(/\s+/).map(p => p[0]).join("").slice(0, 2).toUpperCase();

// Stages whose name signals a terminal outcome (won/lost) rather than a step you pass
// through on the way to the next one. They're pulled out of the sequential funnel — lumping
// "Ganho" and "Perdido" into an order-based funnel would make a lost lead look like it
// "advanced past" a won one just because its stage happened to be created later in the list.
const TERMINAL_PATTERN = /ganh|perdid|desqualific|\bwon\b|\blost\b/i;

export default function CrmDashboardView({ stages, contacts, members, pipelineName }) {
  const [ownerId, setOwnerId] = useState("all");
  const [period, setPeriod] = useState("30");
  const { startStr, endStr } = useMemo(() => getDateRange(period), [period]);
  const periodLabel = periodOptions.find(o => o.value === period)?.label || "";

  const memberName = (id) => {
    const m = members.find(mm => mm.user_id === id);
    return m ? (m.display_name || m.email) : "Sem responsável";
  };

  // "filtered" only narrows by responsible — used where the whole point is looking at one
  // person's activity in the period (movements). "scoped" also narrows to leads that
  // *entered the funnel* within the period — used for the funnel/outcome snapshots below,
  // so "Hoje"/"Ontem"/"7 dias" actually mean "leads captados nesse período", not everyone ever.
  const filtered = useMemo(
    () => (ownerId === "all" ? contacts : contacts.filter(c => c.owner_id === ownerId)),
    [contacts, ownerId]
  );
  const inPeriod = (c) => {
    if (startStr === null) return true;
    return c.entered_date && c.entered_date >= startStr && c.entered_date <= endStr;
  };
  const scoped = useMemo(() => filtered.filter(inPeriod), [filtered, startStr, endStr]);
  const periodOnly = useMemo(() => contacts.filter(inPeriod), [contacts, startStr, endStr]);

  const sequentialStages = useMemo(() => stages.filter(s => !TERMINAL_PATTERN.test(s.name)), [stages]);
  const terminalStages = useMemo(() => stages.filter(s => TERMINAL_PATTERN.test(s.name)), [stages]);
  const wonStages = useMemo(() => terminalStages.filter(s => /ganh|\bwon\b/i.test(s.name)), [terminalStages]);
  const lostStages = useMemo(() => terminalStages.filter(s => /perdid|desqualific|\blost\b/i.test(s.name)), [terminalStages]);

  const funnel = useMemo(
    () => stages.map(s => ({ stage: s, count: scoped.filter(c => c.stage_id === s.id).length })),
    [stages, scoped]
  );
  const maxCount = Math.max(1, ...funnel.map(f => f.count));

  const sequentialFunnel = useMemo(() => {
    let prevCount = null;
    return sequentialStages.map(s => {
      const count = scoped.filter(c => c.stage_id === s.id).length;
      const pct = prevCount !== null && prevCount > 0 ? Math.round((count / prevCount) * 100) : null;
      prevCount = count;
      return { stage: s, count, pct };
    });
  }, [sequentialStages, scoped]);

  const wonCount = useMemo(() => scoped.filter(c => wonStages.some(s => s.id === c.stage_id)).length, [scoped, wonStages]);
  const lostCount = useMemo(() => scoped.filter(c => lostStages.some(s => s.id === c.stage_id)).length, [scoped, lostStages]);
  const winRate = wonCount + lostCount > 0 ? Math.round((wonCount / (wonCount + lostCount)) * 100) : null;

  const byOwner = useMemo(() => {
    const groups = {};
    periodOnly.forEach(c => {
      const key = c.owner_id || "__none__";
      if (!groups[key]) groups[key] = { owner_id: c.owner_id || null, total: 0, byStage: {} };
      groups[key].total += 1;
      groups[key].byStage[c.stage_id] = (groups[key].byStage[c.stage_id] || 0) + 1;
    });
    return Object.values(groups).sort((a, b) => b.total - a.total);
  }, [periodOnly]);

  const movements = useMemo(() => {
    const byPerson = {};
    filtered.forEach(c => {
      (c.history || []).forEach(h => {
        if (!h.event || !h.event.startsWith("Movido")) return;
        if (startStr !== null) {
          const day = toDateStr(new Date(h.date));
          if (day < startStr || day > endStr) return;
        }
        const key = h.user_id || h.user_name || "__unknown__";
        if (!byPerson[key]) byPerson[key] = { user_name: h.user_name || "Desconhecido", count: 0 };
        byPerson[key].count += 1;
      });
    });
    return Object.values(byPerson).sort((a, b) => b.count - a.count);
  }, [filtered, startStr, endStr]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-heading font-semibold text-lg">Funil — {pipelineName}</h2>
          <p className="text-sm text-muted-foreground">
            {scoped.length} contato(s) {ownerId !== "all" ? `de ${memberName(ownerId)}` : "no total"}
            {period !== "all" ? ` · entraram: ${periodLabel.toLowerCase()}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-muted-foreground" />
            <select value={period} onChange={e => setPeriod(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
              {periodOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-muted-foreground" />
            <select value={ownerId} onChange={e => setOwnerId(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
              <option value="all">Todos os responsáveis</option>
              {members.map(m => (
                <option key={m.user_id} value={m.user_id}>{m.display_name || m.email}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {(wonStages.length > 0 || lostStages.length > 0) && (
        <div className="grid grid-cols-3 gap-3">
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="flex items-center gap-2 mb-1 text-success"><Trophy className="w-4 h-4" /><p className="text-xs font-semibold uppercase tracking-wider">Ganhos</p></div>
            <p className="text-2xl font-bold">{wonCount}</p>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="flex items-center gap-2 mb-1 text-destructive"><XCircle className="w-4 h-4" /><p className="text-xs font-semibold uppercase tracking-wider">Perdidos</p></div>
            <p className="text-2xl font-bold">{lostCount}</p>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Taxa de ganho</p>
            <p className="text-2xl font-bold">{winRate !== null ? `${winRate}%` : "—"}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {funnel.map(({ stage, count }) => (
          <div key={stage.id} className="p-4 rounded-xl border border-border bg-card">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">{stage.name}</p>
            </div>
            <p className="text-2xl font-bold mb-2">{count}</p>
            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${(count / maxCount) * 100}%`, backgroundColor: stage.color }} />
            </div>
          </div>
        ))}
        {funnel.length === 0 && (
          <p className="col-span-full text-sm text-muted-foreground">Este pipeline ainda não tem etapas.</p>
        )}
      </div>

      {sequentialFunnel.length > 1 && (
        <div className="space-y-3">
          <div>
            <h2 className="font-heading font-semibold text-lg">Proporção entre etapas</h2>
            <p className="text-xs text-muted-foreground">Quantos contatos (dos que entraram no período selecionado) há hoje em cada etapa, em relação à etapa anterior — uma leitura rápida de onde o funil afunila mais. Não conta quanto tempo cada lead levou para avançar (isso exigiria guardar quando cada lead entrou em cada etapa).</p>
          </div>
          <div className="flex items-stretch gap-2 overflow-x-auto pb-2">
            {sequentialFunnel.map(({ stage, count, pct }, i) => (
              <React.Fragment key={stage.id}>
                {i > 0 && (
                  <div className="flex flex-col items-center justify-center text-xs text-muted-foreground shrink-0 px-1 min-w-[44px]">
                    <span className={pct !== null && pct < 50 ? "text-destructive font-semibold" : "font-semibold"}>{pct !== null ? `${pct}%` : "—"}</span>
                    <span>→</span>
                  </div>
                )}
                <div className="p-3 rounded-xl border border-border bg-card text-center shrink-0 w-28">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate mb-1">{stage.name}</p>
                  <p className="text-xl font-bold">{count}</p>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-muted-foreground" />
          <h2 className="font-heading font-semibold text-lg">Movimentações por pessoa</h2>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">Quantas vezes cada pessoa moveu um lead de etapa (ou de funil) no período selecionado acima — registrado automaticamente toda vez que um lead é arrastado no quadro.</p>
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          {movements.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhuma movimentação registrada nesse período.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground uppercase tracking-wider">
                  <th className="px-4 py-2.5 font-semibold">Pessoa</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Movimentações</th>
                </tr>
              </thead>
              <tbody>
                {movements.map(m => (
                  <tr key={m.user_name} className="border-b border-border last:border-0">
                    <td className="px-4 py-2.5 font-medium flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-[10px] font-semibold flex items-center justify-center shrink-0">{initials(m.user_name)}</span>
                      {m.user_name}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">{m.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-muted-foreground" />
          <h2 className="font-heading font-semibold text-lg">Por responsável</h2>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">Leads que entraram no período selecionado, por quem é responsável por eles — independente do filtro de responsável acima. É a tabela certa para conferir na daily quem bateu a meta de ativações de ontem.</p>
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm min-w-[500px]">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground uppercase tracking-wider">
                <th className="px-4 py-2.5 font-semibold">Responsável</th>
                <th className="px-4 py-2.5 font-semibold text-right">Total</th>
                {stages.map(s => (
                  <th key={s.id} className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">{s.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {byOwner.map(row => (
                <tr key={row.owner_id || "none"} className="border-b border-border last:border-0">
                  <td className="px-4 py-2.5 font-medium flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-[10px] font-semibold flex items-center justify-center shrink-0">
                      {row.owner_id ? initials(memberName(row.owner_id)) : "—"}
                    </span>
                    {row.owner_id ? memberName(row.owner_id) : "Sem responsável"}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold">{row.total}</td>
                  {stages.map(s => (
                    <td key={s.id} className="px-4 py-2.5 text-right text-muted-foreground">{row.byStage[s.id] || 0}</td>
                  ))}
                </tr>
              ))}
              {byOwner.length === 0 && (
                <tr><td colSpan={2 + stages.length} className="px-4 py-8 text-center text-muted-foreground">Nenhum contato neste pipeline nesse período.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
