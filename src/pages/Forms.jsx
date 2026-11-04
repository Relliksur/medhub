import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ClipboardList, CalendarRange, Search, Lightbulb, Plug, Loader2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { usePermissions } from "@/lib/permissions";
import { periodOptions, toDateStr, getDateRange } from "@/lib/periods";
import { analyzeColumns, cleanHeader } from "@/lib/sheetIntegration";
import { cn } from "@/lib/utils";

const PER_PAGE = 15;
const DAYS_BY_PERIOD = { today: 7, yesterday: 7, "7": 7, "30": 30, "90": 30, all: 30 };

const whenOf = (r) => r.submitted_at || r.created_date;
const dayOf = (r) => { const w = whenOf(r); return w ? toDateStr(new Date(w)) : null; };
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const pct = (n, total) => (total > 0 ? Math.round((n / total) * 100) : 0);

function Stat({ label, value, hint, tone }) {
  return (
    <div className="p-4 rounded-xl border border-border bg-card">
      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">{label}</p>
      <p className={cn("text-2xl font-bold", tone)}>{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  );
}

function ChoiceCard({ col }) {
  const top = col.items.slice(0, 6);
  const rest = col.items.slice(6).reduce((a, i) => a + i.count, 0);
  const max = Math.max(...col.items.map((i) => i.count), 1);
  return (
    <div className="p-4 rounded-xl border border-border bg-card space-y-3">
      <div>
        <p className="text-sm font-semibold leading-snug line-clamp-2" title={col.header}>{col.label}</p>
        <p className="text-[11px] text-muted-foreground">{col.n} resposta(s)</p>
      </div>
      <ul className="space-y-2">
        {top.map((i) => (
          <li key={i.value}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate" title={i.value}>{i.value}</span>
              <span className="font-semibold tabular-nums shrink-0">{i.count} <span className="text-muted-foreground font-normal">· {pct(i.count, col.n)}%</span></span>
            </div>
            <div className="h-1.5 rounded-full bg-muted mt-1 overflow-hidden" title={`${i.value}: ${i.count}`}>
              <div className="h-full rounded-full bg-primary" style={{ width: `${(i.count / max) * 100}%` }} />
            </div>
          </li>
        ))}
        {rest > 0 && <li className="text-[11px] text-muted-foreground">+ outras respostas ({rest})</li>}
      </ul>
    </div>
  );
}

export default function Forms() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { selectedClinicId, isMaster, clinicRole } = useClinic();
  const { can } = usePermissions();
  const isAdmin = isMaster || clinicRole === "admin";

  const [integrations, setIntegrations] = useState([]);
  const [selectedId, setSelectedId] = useState(searchParams.get("integration") || "");
  const [records, setRecords] = useState([]);
  const [contactsById, setContactsById] = useState({});
  const [pipelinesById, setPipelinesById] = useState({});
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("30");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [openRecord, setOpenRecord] = useState(null);

  useEffect(() => {
    if (!selectedClinicId) return;
    let active = true;
    (async () => {
      try {
        const list = await base44.entities.SheetIntegration.filter({ clinic_id: selectedClinicId }, "-created_date");
        if (!active) return;
        setIntegrations(list);
        setSelectedId((prev) => (prev && list.some((i) => i.id === prev) ? prev : list[0]?.id || ""));
      } catch (e) {
        console.error("Failed to load integrations:", e);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedClinicId]);

  useEffect(() => {
    if (!selectedId || !selectedClinicId) { setRecords([]); return; }
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const [recs, pipes, contacts] = await Promise.all([
          base44.entities.SheetRecord.filter({ integration_id: selectedId }, "-created_date", 5000),
          base44.entities.Pipeline.filter({ clinic_id: selectedClinicId }),
          base44.entities.Contact.filter({ clinic_id: selectedClinicId }, "-created_date", 5000, 0, ["id", "pipeline_id", "deleted_at"]),
        ]);
        if (!active) return;
        recs.sort((a, b) => new Date(whenOf(b) || 0) - new Date(whenOf(a) || 0));
        setRecords(recs);
        setPipelinesById(Object.fromEntries(pipes.map((p) => [p.id, p])));
        setContactsById(Object.fromEntries(contacts.map((c) => [c.id, c])));
      } catch (e) {
        console.error("Failed to load responses:", e);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedId, selectedClinicId]);

  const integ = integrations.find((i) => i.id === selectedId);
  const headers = useMemo(() => {
    if (integ?.headers?.length) return integ.headers;
    const set = new Set();
    records.forEach((r) => Object.keys(r.data || {}).forEach((k) => set.add(k)));
    return [...set];
  }, [integ, records]);

  const headerFor = (target) => Object.keys(integ?.mapping || {}).find((h) => integ.mapping[h] === target);
  const nameH = headerFor("name");
  const phoneH = headerFor("phone");
  const igH = headerFor("instagram");
  const emailH = headerFor("email");

  const { startStr, endStr } = useMemo(() => getDateRange(period), [period]);
  const inPeriod = useMemo(() => records.filter((r) => {
    if (startStr === null) return true;
    const d = dayOf(r);
    return !!d && d >= startStr && d <= endStr;
  }), [records, startStr, endStr]);

  // Where each created lead is now: still waiting in Triagem, sent to a funnel, or discarded.
  const place = (r) => {
    if (r.sync_status === "duplicate") return { key: "existing", label: "Já estava no CRM" };
    if (r.sync_status === "error") return { key: "error", label: "Erro" };
    const c = contactsById[r.contact_id];
    if (!c) return { key: "gone", label: "Excluído" };
    if (c.deleted_at) return { key: "discarded", label: "Descartado" };
    const p = pipelinesById[c.pipeline_id];
    if (p?.is_triage) return { key: "waiting", label: "Aguardando triagem" };
    return { key: "triaged", label: p?.name ? `No funil ${p.name}` : "Triado" };
  };

  const counts = useMemo(() => {
    const c = { waiting: 0, triaged: 0, discarded: 0, existing: 0 };
    inPeriod.forEach((r) => { const k = place(r).key; if (k in c) c[k]++; });
    return c;
  }, [inPeriod, contactsById, pipelinesById]);

  const columns = useMemo(() => {
    const excluded = new Set([nameH, phoneH, igH, emailH, headerFor("submitted_at"), integ?.unique_key_column].filter(Boolean));
    return analyzeColumns(inPeriod, headers, excluded);
  }, [inPeriod, headers, integ]);
  const choiceCols = columns.filter((c) => c.kind === "choice");
  const numberCol = columns.find((c) => c.kind === "number");

  const perDay = useMemo(() => {
    const n = DAYS_BY_PERIOD[period] || 30;
    const byDay = {};
    records.forEach((r) => { const d = dayOf(r); if (d) byDay[d] = (byDay[d] || 0) + 1; });
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const s = toDateStr(d);
      out.push({ day: s, count: byDay[s] || 0, label: `${s.slice(8, 10)}/${s.slice(5, 7)}` });
    }
    return out;
  }, [records, period]);
  const maxDay = Math.max(...perDay.map((d) => d.count), 1);

  const insights = useMemo(() => {
    const out = [];
    if (inPeriod.length === 0) return out;
    const periodLabel = (periodOptions.find((o) => o.value === period)?.label || "").toLowerCase();
    out.push(`${inPeriod.length} resposta(s) ${period === "all" ? "no total" : `— ${periodLabel}`}; ${pct(counts.existing, inPeriod.length)}% já estavam no CRM.`);
    const created = inPeriod.length - counts.existing;
    if (created > 0 && counts.waiting > 0) out.push(`${counts.waiting} de ${created} lead(s) novo(s) ainda aguardam triagem.`);
    choiceCols.slice(0, 3).forEach((c) => {
      const top = c.items[0];
      out.push(`${pct(top.count, c.n)}% responderam "${top.value}" em "${c.label}".`);
    });
    if (numberCol) out.push(`${numberCol.label} médio: ${numberCol.avg.toFixed(1)} (de ${numberCol.min} a ${numberCol.max}).`);
    const best = [...perDay].sort((a, b) => b.count - a.count)[0];
    if (best && best.count > 0) out.push(`Dia com mais respostas nos últimos ${perDay.length} dias: ${best.label} (${best.count}).`);
    return out;
  }, [inPeriod, counts, choiceCols, numberCol, perDay, period]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return inPeriod.filter((r) => {
      if (statusFilter !== "all" && place(r).key !== statusFilter) return false;
      if (!term) return true;
      return Object.values(r.data || {}).some((v) => String(v).toLowerCase().includes(term));
    });
  }, [inPeriod, search, statusFilter, contactsById, pipelinesById]);
  const totalPages = Math.ceil(filtered.length / PER_PAGE) || 1;
  const pageRows = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  useEffect(() => { setPage(1); }, [search, statusFilter, period, selectedId]);

  if (!can("CRM", "view")) {
    return <div className="p-6 max-w-[1200px] mx-auto"><p className="text-muted-foreground text-sm">Você não tem permissão para acessar esta página.</p></div>;
  }
  if (!selectedClinicId) {
    return <div className="p-6 max-w-[1200px] mx-auto"><p className="text-muted-foreground text-sm">Selecione uma empresa para ver as respostas dos formulários.</p></div>;
  }

  if (!loading && integrations.length === 0) {
    return (
      <div className="p-6 max-w-[900px] mx-auto text-center py-20 space-y-3">
        <ClipboardList className="w-10 h-10 text-muted-foreground mx-auto" />
        <h1 className="text-xl font-heading font-bold">Nenhuma planilha conectada</h1>
        <p className="text-sm text-muted-foreground">Conecte uma planilha do Google em Integrações para ver aqui as respostas, os gráficos e os insights.</p>
        {isAdmin && <Button onClick={() => navigate("/integrations")}><Plug className="w-4 h-4 mr-1" />Ir para Integrações</Button>}
      </div>
    );
  }

  const detailRows = openRecord ? headers.filter((h) => String(openRecord.data?.[h] ?? "").trim() !== "") : [];

  return (
    <div className="p-6 space-y-6 max-w-[1200px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-heading font-bold flex items-center gap-2"><ClipboardList className="w-6 h-6 text-primary" />Formulários</h1>
          <p className="text-muted-foreground text-sm">Respostas que chegam das planilhas conectadas — e o que aconteceu com cada lead depois.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {integrations.length > 1 && (
            <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-border bg-card">
              {integrations.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          )}
          <div className="flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-muted-foreground" />
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-border bg-card">
              {periodOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/crm?pipeline=triage")}>Abrir Triagem</Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Stat label="Respostas" value={inPeriod.length} />
            <Stat label="Aguardando triagem" value={counts.waiting} tone={counts.waiting > 0 ? "text-amber-600" : undefined} />
            <Stat label="Já triados" value={counts.triaged} tone="text-emerald-600" />
            <Stat label="Descartados" value={counts.discarded} />
            <Stat label="Já estavam no CRM" value={counts.existing} />
            {numberCol
              ? <Stat label={`${numberCol.label} médio`} value={numberCol.avg.toFixed(1)} hint={`de ${numberCol.min} a ${numberCol.max}`} />
              : <Stat label="Última resposta" value={records[0] ? fmtDateTime(whenOf(records[0])) : "—"} />}
          </div>

          {insights.length > 0 && (
            <div className="p-4 rounded-xl border border-primary/20 bg-primary/5">
              <p className="text-sm font-semibold flex items-center gap-2 mb-2"><Lightbulb className="w-4 h-4 text-primary" />Insights do período</p>
              <ul className="space-y-1 text-sm text-muted-foreground list-disc pl-5">
                {insights.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </div>
          )}

          <div className="p-4 rounded-xl border border-border bg-card space-y-3">
            <p className="text-sm font-semibold">Respostas por dia <span className="text-muted-foreground font-normal">(últimos {perDay.length} dias)</span></p>
            <div className="flex items-end gap-1 h-28" role="img" aria-label={`Respostas por dia nos últimos ${perDay.length} dias`}>
              {perDay.map((d) => (
                <div key={d.day} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={`${d.label}: ${d.count} resposta(s)`}>
                  {d.count > 0 && <span className="text-[10px] tabular-nums text-muted-foreground">{d.count}</span>}
                  <div className="w-full max-w-[28px] rounded-t-[4px] bg-primary" style={{ height: `${Math.max((d.count / maxDay) * 80, d.count > 0 ? 4 : 1)}%`, opacity: d.count > 0 ? 1 : 0.25 }} />
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground"><span>{perDay[0]?.label}</span><span>{perDay[Math.floor(perDay.length / 2)]?.label}</span><span>{perDay[perDay.length - 1]?.label}</span></div>
          </div>

          {choiceCols.length > 0 && (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
              {choiceCols.slice(0, 9).map((c) => <ChoiceCard key={c.header} col={c} />)}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar em qualquer resposta…" className="w-full pl-9 pr-4 py-2 text-sm bg-card rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-border bg-card">
                <option value="all">Todas as situações</option>
                <option value="waiting">Aguardando triagem</option>
                <option value="triaged">Já triados</option>
                <option value="discarded">Descartados</option>
                <option value="existing">Já estavam no CRM</option>
                <option value="error">Com erro</option>
              </select>
              <span className="text-xs text-muted-foreground ml-auto">{filtered.length} resposta(s)</span>
            </div>
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead className="bg-muted/50 text-xs text-muted-foreground uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold">Recebido</th>
                    <th className="text-left px-3 py-2 font-semibold">Nome</th>
                    <th className="text-left px-3 py-2 font-semibold">Contato</th>
                    {choiceCols.slice(0, 2).map((c) => <th key={c.header} className="text-left px-3 py-2 font-semibold max-w-[160px] truncate" title={c.header}>{c.label}</th>)}
                    <th className="text-left px-3 py-2 font-semibold">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r) => {
                    const pl = place(r);
                    return (
                      <tr key={r.id} onClick={() => setOpenRecord(r)} className="border-t border-border hover:bg-muted/30 cursor-pointer">
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{fmtDateTime(whenOf(r))}</td>
                        <td className="px-3 py-2 font-medium">{(nameH && r.data?.[nameH]) || "—"}</td>
                        <td className="px-3 py-2 text-muted-foreground">{(phoneH && r.data?.[phoneH]) || (igH && r.data?.[igH] ? `@${String(r.data[igH]).replace(/^@+/, "")}` : "") || (emailH && r.data?.[emailH]) || "—"}</td>
                        {choiceCols.slice(0, 2).map((c) => <td key={c.header} className="px-3 py-2 text-muted-foreground max-w-[160px] truncate" title={r.data?.[c.header]}>{r.data?.[c.header] || "—"}</td>)}
                        <td className="px-3 py-2">
                          <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap",
                            pl.key === "waiting" && "bg-amber-50 text-amber-700",
                            pl.key === "triaged" && "bg-emerald-50 text-emerald-700",
                            pl.key === "existing" && "bg-blue-50 text-blue-700",
                            ["discarded", "gone", "error"].includes(pl.key) && "bg-muted text-muted-foreground")}>{pl.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                  {pageRows.length === 0 && <tr><td colSpan={5 + Math.min(choiceCols.length, 2)} className="px-3 py-10 text-center text-muted-foreground">Nenhuma resposta nesse período.</td></tr>}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
                <span className="text-xs text-muted-foreground">Página {page} de {totalPages}</span>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Próxima</Button>
              </div>
            )}
          </div>
        </>
      )}

      <Dialog open={!!openRecord} onOpenChange={(o) => !o && setOpenRecord(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{(openRecord && nameH && openRecord.data?.[nameH]) || "Resposta do formulário"}</DialogTitle>
          </DialogHeader>
          {openRecord && (
            <div className="space-y-3 py-2">
              <p className="text-xs text-muted-foreground">Recebido em {fmtDateTime(whenOf(openRecord))} · {place(openRecord).label}</p>
              <dl className="space-y-3">
                {detailRows.map((h) => (
                  <div key={h}>
                    <dt className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{cleanHeader(h)}</dt>
                    <dd className="text-sm whitespace-pre-wrap break-words">{openRecord.data[h]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenRecord(null)}>Fechar</Button>
            {openRecord?.contact_id && contactsById[openRecord.contact_id] && !contactsById[openRecord.contact_id].deleted_at && (
              <Button onClick={() => navigate(`/crm?lead=${openRecord.contact_id}`)}><ExternalLink className="w-4 h-4 mr-1" />Abrir lead no CRM</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
