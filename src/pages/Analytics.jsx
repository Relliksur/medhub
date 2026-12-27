import React, { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from "recharts";
import { PageHeader } from "@/components/shell/Page";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";

const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export default function Analytics() {
  const { selectedClinicId } = useClinic();
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [stages, setStages] = useState({});
  const [transactions, setTransactions] = useState([]);

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [contactList, pipes, trans] = await Promise.all([
        base44.entities.Contact.filter({ clinic_id: selectedClinicId }),
        base44.entities.Pipeline.filter({ clinic_id: selectedClinicId }),
        base44.entities.Transaction.filter({ clinic_id: selectedClinicId }),
      ]);
      setContacts(contactList);
      setPipelines(pipes);
      setTransactions(trans);

      const stagesMap = {};
      for (const p of pipes) {
        const pStages = await base44.entities.PipelineStage.filter({ pipeline_id: p.id });
        stagesMap[p.id] = pStages.sort((a, b) => (a.order || 0) - (b.order || 0));
      }
      setStages(stagesMap);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const leads = contacts.filter(c => c.type === "lead");
  const patients = contacts.filter(c => c.type === "patient");
  const totalRevenue = transactions.filter(t => t.type === "income" && t.status === "paid").reduce((s, t) => s + (t.amount || 0), 0);
  const ticketMedio = patients.length > 0 ? Math.round(totalRevenue / patients.length) : 0;

  const kpis = [["Leads", leads.length], ["Pacientes", patients.length], ["Receita recebida", brl(totalRevenue)], ["Receita por paciente", brl(ticketMedio)]];

  const defaultPipeline = pipelines.find(p => p.is_default) || pipelines.find(p => !p.is_triage) || pipelines[0];
  const pipelineStages = defaultPipeline ? stages[defaultPipeline.id] || [] : [];

  const conversionData = pipelineStages.map((s) => [s.name, contacts.filter((c) => c.stage_id === s.id).length]);

  const sourceMap = {};
  contacts.forEach(c => {
    const src = c.source || "Outros";
    sourceMap[src] = (sourceMap[src] || 0) + 1;
  });
  const sourceData = Object.entries(sourceMap).sort((a, b) => b[1] - a[1]).slice(0, 10);

  const monthlyTrend = (() => {
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split("T")[0];
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1).toISOString().split("T")[0];
      const monthLeads = contacts.filter(c => c.entered_date >= mStart && c.entered_date < mEnd && c.type === "lead").length;
      const monthSales = contacts.filter(c => c.entered_date >= mStart && c.entered_date < mEnd && c.type === "patient").length;
      months.push({ month: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""), Leads: monthLeads, Pacientes: monthSales });
    }
    return months;
  })();

  if (loading) return <div className="grid h-full place-items-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const Bars = ({ rows, empty }) => {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    return rows.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p> : (
      <ul className="space-y-2.5">{rows.map(([n, v]) => <li key={n} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-3 text-sm"><span className="truncate" title={n}>{n}</span><span className="h-4"><span className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(v ? 1 : 0, (v / max) * 100)}%`, background: "var(--chart-2)" }} /></span><span className="text-right tabular-nums text-muted-foreground">{v}</span></li>)}</ul>
    );
  };
  const tip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--popover-foreground)", fontSize: 12 };
  const tick = { fontSize: 11, fill: "var(--muted-foreground)" };
  return (
    <div className="page space-y-6">
      <PageHeader title="Análises" sub="Contatos, funil e receita do CRM desta empresa." />
      <dl className="surface grid grid-cols-2 divide-border md:grid-cols-4 md:divide-x">{kpis.map(([k, v]) => <div key={k} className="p-5"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd></div>)}</dl>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="surface p-5"><h2 className="mb-4 text-[15px] font-semibold">Contatos por etapa{defaultPipeline ? `, ${defaultPipeline.name}` : ""}</h2><Bars rows={conversionData} empty="Nenhum funil com contatos ainda." /></section>
        <section className="surface p-5"><h2 className="mb-4 text-[15px] font-semibold">De onde vieram</h2><Bars rows={sourceData} empty="Nenhuma origem registrada." /></section>
      </div>
      <section className="surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-semibold">Entradas por mês</h2><span className="flex gap-4 text-xs text-muted-foreground">{[["Leads", "var(--chart-1)"], ["Pacientes", "var(--chart-2)"]].map(([n, c]) => <span key={n} className="flex items-center gap-1.5"><span className="h-0.5 w-3.5" style={{ background: c }} />{n}</span>)}</span></div>
        <div className="h-64"><ResponsiveContainer width="100%" height="100%">
          <LineChart data={monthlyTrend} margin={{ left: -20, right: 12, top: 6 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="month" tick={tick} axisLine={false} tickLine={false} /><YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip contentStyle={tip} />
            <Line type="monotone" dataKey="Leads" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 4, fill: "var(--chart-1)", stroke: "var(--card)", strokeWidth: 2 }} />
            <Line type="monotone" dataKey="Pacientes" stroke="var(--chart-2)" strokeWidth={2} dot={{ r: 4, fill: "var(--chart-2)", stroke: "var(--card)", strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer></div>
      </section>
    </div>
  );
}
