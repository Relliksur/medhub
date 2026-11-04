import React, { useState, useEffect } from "react";
import { Users, Target, DollarSign, Award, Loader2 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line } from "recharts";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";

const sourceColors = ["#ec4899", "#3b82f6", "#10b981", "#6366f1", "#f59e0b", "#8b5cf6"];

const formatBRL = (v) => `R$ ${(v / 1000).toFixed(1)}k`;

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
  const conversionRate = leads.length > 0 ? Math.round((patients.length / leads.length) * 100) : 0;
  const ticketMedio = patients.length > 0 ? Math.round(totalRevenue / patients.length) : 0;

  const kpis = [
    { label: "Total de Leads", value: String(leads.length), icon: Users, color: "text-blue-600", bg: "bg-blue-50" },
    { label: "Taxa de Conversão", value: `${conversionRate}%`, icon: Target, color: "text-emerald-600", bg: "bg-emerald-50" },
    { label: "Receita Gerada", value: formatBRL(totalRevenue), icon: DollarSign, color: "text-amber-600", bg: "bg-amber-50" },
    { label: "Ticket Médio", value: formatBRL(ticketMedio), icon: Award, color: "text-rose-600", bg: "bg-rose-50" },
  ];

  const defaultPipeline = pipelines.find(p => p.is_default) || pipelines.find(p => !p.is_triage) || pipelines[0];
  const pipelineStages = defaultPipeline ? stages[defaultPipeline.id] || [] : [];

  const conversionData = pipelineStages.map(s => ({
    stage: s.name,
    count: contacts.filter(c => c.stage_id === s.id).length,
  }));

  const sourceMap = {};
  contacts.forEach(c => {
    const src = c.source || "Outros";
    sourceMap[src] = (sourceMap[src] || 0) + 1;
  });
  const sourceData = Object.entries(sourceMap).map(([name, value], i) => ({
    name, value, color: sourceColors[i % sourceColors.length],
  }));

  const monthlyTrend = (() => {
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split("T")[0];
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1).toISOString().split("T")[0];
      const monthLeads = contacts.filter(c => c.entered_date >= mStart && c.entered_date < mEnd && c.type === "lead").length;
      const monthSales = contacts.filter(c => c.entered_date >= mStart && c.entered_date < mEnd && c.type === "patient").length;
      months.push({ month: d.toLocaleDateString("pt-BR", { month: "short" }), leads: monthLeads, vendas: monthSales });
    }
    return months;
  })();

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold">Analytics</h1>
        <p className="text-muted-foreground text-sm">Métricas e desempenho do CRM</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(kpi => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className={`p-5 rounded-xl border border-border ${kpi.bg}`}>
              <div className="flex items-start justify-between mb-3">
                <div className={`p-2.5 rounded-lg bg-card ${kpi.color}`}><Icon className="w-5 h-5" /></div>
              </div>
              <p className="text-2xl font-heading font-bold">{kpi.value}</p>
              <p className="text-sm text-muted-foreground">{kpi.label}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl border border-border bg-card">
          <h3 className="font-heading font-semibold mb-4">Funil de Conversão</h3>
          {conversionData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-16">Nenhum dado de funil disponível.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={conversionData} layout="vertical" margin={{ left: 20, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis dataKey="stage" type="category" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={80} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#6366f1" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl border border-border bg-card">
          <h3 className="font-heading font-semibold mb-4">Origem dos Leads</h3>
          {sourceData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-16">Nenhum dado de origem disponível.</p>
          ) : (
            <>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={sourceData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                      {sourceData.map(s => <Cell key={s.name} fill={s.color} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-3 mt-2">
                {sourceData.map(s => (
                  <span key={s.name} className="flex items-center gap-1.5 text-xs">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.name}: {s.value}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="p-5 rounded-xl border border-border bg-card">
        <h3 className="font-heading font-semibold mb-4">Tendência Mensal — Leads vs Vendas</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthlyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip />
              <Line type="monotone" dataKey="leads" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="vendas" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}