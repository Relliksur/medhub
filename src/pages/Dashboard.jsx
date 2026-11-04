import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Users, Calendar, DollarSign, MessageCircle, TrendingUp, Clock, ListTodo, Phone, MessageSquare, Instagram, KanbanSquare, UserCheck, Activity, Loader2 } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import MasterDashboard from "@/components/MasterDashboard";

const dashboardTypes = [
  { id: "general", label: "Geral" },
  { id: "atendimento", label: "Atendimento" },
  { id: "financeiro", label: "Financeiro" },
  { id: "pacientes", label: "Pacientes" },
  { id: "vendas", label: "Vendas" },
];

const periods = [
  { id: "today", label: "Hoje" },
  { id: "7d", label: "7 dias" },
  { id: "30d", label: "30 dias" },
  { id: "12m", label: "12 meses" },
];

const months = ["Set", "Out", "Nov", "Dez", "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago"];

const chartDataByPeriod = {
  today: [
    { label: "08h", Pacientes: 2, Consultas: 4, Receita: 1 },
    { label: "10h", Pacientes: 5, Consultas: 6, Receita: 3 },
    { label: "12h", Pacientes: 8, Consultas: 5, Receita: 5 },
    { label: "14h", Pacientes: 6, Consultas: 7, Receita: 4 },
    { label: "16h", Pacientes: 4, Consultas: 5, Receita: 6 },
    { label: "18h", Pacientes: 3, Consultas: 3, Receita: 2 },
  ],
  "7d": [
    { label: "Seg", Pacientes: 12, Consultas: 8, Receita: 10 },
    { label: "Ter", Pacientes: 15, Consultas: 10, Receita: 12 },
    { label: "Qua", Pacientes: 18, Consultas: 12, Receita: 15 },
    { label: "Qui", Pacientes: 14, Consultas: 9, Receita: 11 },
    { label: "Sex", Pacientes: 20, Consultas: 14, Receita: 18 },
    { label: "Sáb", Pacientes: 25, Consultas: 18, Receita: 22 },
    { label: "Dom", Pacientes: 8, Consultas: 4, Receita: 6 },
  ],
  "30d": [
    { label: "Sem 1", Pacientes: 45, Consultas: 28, Receita: 32 },
    { label: "Sem 2", Pacientes: 52, Consultas: 32, Receita: 38 },
    { label: "Sem 3", Pacientes: 48, Consultas: 35, Receita: 45 },
    { label: "Sem 4", Pacientes: 60, Consultas: 30, Receita: 52 },
  ],
  "12m": months.map((m, i) => ({
    label: m,
    Pacientes: [45, 52, 48, 60, 65, 70, 68, 75, 80, 85, 90, 95][i],
    Consultas: [28, 32, 35, 30, 38, 42, 45, 40, 48, 52, 55, 32][i],
    Receita: [32, 38, 45, 52, 48, 55, 61, 58, 67, 72, 78, 84][i],
  })),
};

const seriesColors = {
  Pacientes: "#8b5cf6",
  Consultas: "#3b82f6",
  Receita: "#10b981",
};

const priorityConfig = {
  high: { label: "Alta", color: "text-rose-600", bg: "bg-rose-50", dot: "bg-rose-500" },
  medium: { label: "Média", color: "text-amber-600", bg: "bg-amber-50", dot: "bg-amber-500" },
  low: { label: "Baixa", color: "text-blue-600", bg: "bg-blue-50", dot: "bg-blue-500" },
};

const channelIcons = {
  whatsapp: { icon: MessageSquare, color: "text-emerald-600", hoverBg: "hover:bg-emerald-50" },
  phone: { icon: Phone, color: "text-blue-600", hoverBg: "hover:bg-blue-50" },
  instagram: { icon: Instagram, color: "text-rose-600", hoverBg: "hover:bg-rose-50" },
};

const formatBRL = (v) => v >= 1000 ? `R$ ${(v / 1000).toFixed(1)}k` : `R$ ${v.toFixed(0)}`;

const formatDue = (dateStr) => {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const taskDate = new Date(d);
    taskDate.setHours(0, 0, 0, 0);
    const diff = Math.round((taskDate - today) / 86400000);
    const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (diff === 0) return `Hoje, ${time}`;
    if (diff === 1) return `Amanhã, ${time}`;
    return `${d.toLocaleDateString("pt-BR")} ${time}`;
  } catch { return ""; }
};

export default function Dashboard() {
  const { selectedClinicId, isMaster } = useClinic();
  const [dashType, setDashType] = useState("general");
  const [period, setPeriod] = useState("30d");
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    patientCount: 0,
    leadCount: 0,
    pendingTasks: [],
    todayAppointments: 0,
    todayIncome: 0,
    monthIncome: 0,
    pendingInvoices: 0,
    pendingInvoicesAmount: 0,
    overdueContacts: [],
  });

  useEffect(() => {
    if (selectedClinicId) loadStats();
  }, [selectedClinicId]);

  const loadStats = async () => {
    setLoading(true);
    try {
      const [contacts, tasks, appointments, transactions, invoices] = await Promise.all([
        base44.entities.Contact.filter({ clinic_id: selectedClinicId }),
        base44.entities.Task.filter({ clinic_id: selectedClinicId, status: "pending" }, "due_date"),
        base44.entities.Appointment.filter({ clinic_id: selectedClinicId }),
        base44.entities.Transaction.filter({ clinic_id: selectedClinicId }),
        base44.entities.Invoice.filter({ clinic_id: selectedClinicId }),
      ]);

      const today = new Date().toISOString().split("T")[0];
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];

      const patientCount = contacts.filter(c => c.type === "patient").length;
      const leadCount = contacts.filter(c => c.type === "lead").length;
      const todayAppointments = appointments.filter(a => a.date === today && a.status !== "cancelled").length;
      const todayIncome = transactions
        .filter(t => t.type === "income" && t.date === today && t.status === "paid")
        .reduce((sum, t) => sum + (t.amount || 0), 0);
      const monthIncome = transactions
        .filter(t => t.type === "income" && t.date >= monthStart && t.status === "paid")
        .reduce((sum, t) => sum + (t.amount || 0), 0);

      const pendingInv = invoices.filter(i => i.status === "sent" || i.status === "overdue");
      const pendingInvoicesAmount = pendingInv.reduce((sum, i) => sum + (i.amount || 0), 0);

      const overdueContacts = contacts
        .filter(c => c.last_contact)
        .map(c => {
          const days = Math.floor((Date.now() - new Date(c.last_contact)) / 86400000);
          return { ...c, daysOverdue: days };
        })
        .filter(c => c.daysOverdue > 7)
        .sort((a, b) => b.daysOverdue - a.daysOverdue)
        .slice(0, 5);

      setStats({
        patientCount,
        leadCount,
        pendingTasks: tasks.slice(0, 5),
        todayAppointments,
        todayIncome,
        monthIncome,
        pendingInvoices: pendingInv.length,
        pendingInvoicesAmount,
        overdueContacts,
      });
    } catch (e) {
      console.error("Dashboard load error:", e);
    } finally {
      setLoading(false);
    }
  };

  const config = {
    general: {
      kpiVisuals: [
        { icon: Users, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100", link: "/crm?view=list&type=patient" },
        { icon: Calendar, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100", link: "/schedule" },
        { icon: DollarSign, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100", link: "/financial" },
        { icon: KanbanSquare, color: "text-violet-600", bg: "bg-violet-50", border: "border-violet-100", link: "/crm" },
      ],
      chartSeries: ["Pacientes", "Consultas", "Receita"],
      chartTitle: "Evolução mensal",
      showReturns: true,
      showTasks: true,
    },
    atendimento: {
      kpiVisuals: [
        { icon: Calendar, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100", link: "/schedule" },
        { icon: Clock, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100", link: "/crm?view=list&type=patient" },
        { icon: MessageCircle, color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100", link: "/inbox" },
        { icon: ListTodo, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100", link: "/tasks" },
      ],
      chartSeries: ["Consultas"],
      chartTitle: "Consultas no período",
      showReturns: true,
      showTasks: true,
    },
    financeiro: {
      kpiVisuals: [
        { icon: DollarSign, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100", link: "/financial" },
        { icon: TrendingUp, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100", link: "/financial" },
        { icon: Calendar, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100", link: "/financial" },
        { icon: Activity, color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100", link: "/financial" },
      ],
      chartSeries: ["Receita"],
      chartTitle: "Receita no período",
      showReturns: false,
      showTasks: false,
    },
    pacientes: {
      kpiVisuals: [
        { icon: Users, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100", link: "/crm?view=list&type=patient" },
        { icon: UserCheck, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100", link: "/crm?view=list&type=patient" },
        { icon: KanbanSquare, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100", link: "/crm" },
        { icon: Clock, color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100", link: "/crm?view=list&type=patient" },
      ],
      chartSeries: ["Pacientes"],
      chartTitle: "Pacientes no período",
      showReturns: true,
      showTasks: false,
    },
    vendas: {
      kpiVisuals: [
        { icon: KanbanSquare, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100", link: "/crm" },
        { icon: TrendingUp, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100", link: "/crm" },
        { icon: DollarSign, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100", link: "/financial" },
        { icon: Activity, color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100", link: "/crm" },
      ],
      chartSeries: ["Receita"],
      chartTitle: "Vendas no período",
      showReturns: false,
      showTasks: true,
    },
  };

  const getKpis = () => {
    const s = stats;
    switch (dashType) {
      case "general":
        return [
          { label: "Pacientes Ativos", value: String(s.patientCount), trend: "", trendUp: true },
          { label: "Consultas Hoje", value: String(s.todayAppointments), trend: "", trendUp: true },
          { label: "Receita do Mês", value: formatBRL(s.monthIncome), trend: "", trendUp: true },
          { label: "Leads em Aberto", value: String(s.leadCount), trend: "", trendUp: true },
        ];
      case "atendimento":
        return [
          { label: "Consultas Hoje", value: String(s.todayAppointments), trend: "", trendUp: true },
          { label: "Retornos Pendentes", value: String(s.overdueContacts.length), trend: "", trendUp: true },
          { label: "Tarefas Pendentes", value: String(s.pendingTasks.length), trend: "", trendUp: true },
          { label: "Pacientes Ativos", value: String(s.patientCount), trend: "", trendUp: true },
        ];
      case "financeiro":
        return [
          { label: "Receita do Mês", value: formatBRL(s.monthIncome), trend: "", trendUp: true },
          { label: "Receita Hoje", value: formatBRL(s.todayIncome), trend: "", trendUp: true },
          { label: "A Receber", value: formatBRL(s.pendingInvoicesAmount), trend: `${s.pendingInvoices} contas`, trendUp: true },
          { label: "Faturas Pendentes", value: String(s.pendingInvoices), trend: "", trendUp: true },
        ];
      case "pacientes":
        return [
          { label: "Pacientes Ativos", value: String(s.patientCount), trend: "", trendUp: true },
          { label: "Leads em Aberto", value: String(s.leadCount), trend: "", trendUp: true },
          { label: "Retornos Pendentes", value: String(s.overdueContacts.length), trend: "", trendUp: true },
          { label: "Tarefas Pendentes", value: String(s.pendingTasks.length), trend: "", trendUp: true },
        ];
      case "vendas":
        return [
          { label: "Leads em Aberto", value: String(s.leadCount), trend: "", trendUp: true },
          { label: "Pacientes Ativos", value: String(s.patientCount), trend: "", trendUp: true },
          { label: "Receita do Mês", value: formatBRL(s.monthIncome), trend: "", trendUp: true },
          { label: "Tarefas Pendentes", value: String(s.pendingTasks.length), trend: "", trendUp: true },
        ];
      default:
        return [];
    }
  };

  const cfg = config[dashType];
  const chartData = chartDataByPeriod[period];
  const kpis = getKpis();

  if (isMaster && !selectedClinicId) {
    return <MasterDashboard />;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold">Dashboard</h1>
          <p className="text-muted-foreground text-sm">{new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
        <div className="flex gap-1 p-1 rounded-lg bg-muted">
          {periods.map(p => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={cn("px-3 py-1.5 rounded-md text-xs font-medium transition-colors", period === p.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        {dashboardTypes.map(t => (
          <button
            key={t.id}
            onClick={() => setDashType(t.id)}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-medium border transition-colors",
              dashType === t.id ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:bg-muted"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi, i) => {
          const visual = cfg.kpiVisuals[i];
          const Icon = visual.icon;
          return (
            <Link key={i} to={visual.link} className={`p-5 rounded-xl border ${visual.border} ${visual.bg} hover:shadow-md transition-shadow`}>
              <div className="flex items-start justify-between mb-3">
                <div className={`p-2.5 rounded-lg bg-card ${visual.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                {kpi.trend && (
                  <span className={`text-xs font-semibold flex items-center gap-1 ${visual.color}`}>
                    <TrendingUp className={cn("w-3 h-3", !kpi.trendUp && "rotate-180")} />
                    {kpi.trend}
                  </span>
                )}
              </div>
              <p className="text-2xl font-heading font-bold">{kpi.value}</p>
              <p className="text-sm text-muted-foreground">{kpi.label}</p>
            </Link>
          );
        })}
      </div>

      <div className="p-5 rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading font-semibold">{cfg.chartTitle}</h3>
          <div className="flex items-center gap-4 text-xs">
            {cfg.chartSeries.map(s => (
              <span key={s} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: seriesColors[s] }} />
                {s}
              </span>
            ))}
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <defs>
                {cfg.chartSeries.map(s => (
                  <linearGradient key={s} id={`color-${s}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={seriesColors[s]} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={seriesColors[s]} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip />
              {cfg.chartSeries.map(s => (
                <Area key={s} type="monotone" dataKey={s} stroke={seriesColors[s]} fill={`url(#color-${s})`} strokeWidth={2} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {(cfg.showReturns || cfg.showTasks) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {cfg.showReturns && (
            <div className="p-5 rounded-xl border border-border bg-card">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-heading font-semibold flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-500" />
                  Retornos Pendentes
                </h3>
                <span className="text-xs font-semibold px-2 py-1 rounded-full bg-amber-50 text-amber-600">{stats.overdueContacts.length} pendentes</span>
              </div>
              {stats.overdueContacts.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">Nenhum retorno pendente.</p>
              ) : (
                <div className="space-y-2">
                  {stats.overdueContacts.map((p) => (
                    <div key={p.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{p.name}</p>
                        <p className="text-xs text-muted-foreground">Sem contato há {p.daysOverdue} dias</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a href={`https://wa.me/${(p.phone || "").replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg bg-card hover:bg-emerald-50 transition-colors" title="WhatsApp">
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                        </a>
                        <a href={`tel:${(p.phone || "").replace(/\D/g, "")}`} className="p-1.5 rounded-lg bg-card hover:bg-blue-50 transition-colors" title="Ligar">
                          <Phone className="w-3.5 h-3.5 text-blue-600" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {cfg.showTasks && (
            <div className="p-5 rounded-xl border border-border bg-card">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-heading font-semibold flex items-center gap-2">
                  <ListTodo className="w-4 h-4 text-primary" />
                  Tarefas Pendentes
                </h3>
                <Link to="/tasks" className="text-xs font-semibold px-2 py-1 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors">{stats.pendingTasks.length} tarefas</Link>
              </div>
              {stats.pendingTasks.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">Nenhuma tarefa pendente.</p>
              ) : (
                <div className="space-y-2">
                  {stats.pendingTasks.map((t) => {
                    const pr = priorityConfig[t.priority] || priorityConfig.medium;
                    return (
                      <div key={t.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={cn("w-2 h-2 rounded-full shrink-0", pr.dot)} />
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{t.title}</p>
                            <p className="text-xs text-muted-foreground">{formatDue(t.due_date)}</p>
                          </div>
                        </div>
                        <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0", pr.bg, pr.color)}>{pr.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}