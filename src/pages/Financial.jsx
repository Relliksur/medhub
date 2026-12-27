import React, { useState, useEffect } from "react";
import { DollarSign, TrendingUp, TrendingDown, CreditCard, Plus, Loader2 } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";

const tabs = [
  { id: "overview", label: "Visão Geral" },
  { id: "transactions", label: "Transações" },
  { id: "invoices", label: "Faturas" },
];


const formatBRL = (v) => `R$ ${Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

const formatDate = (dateStr) => {
  if (!dateStr) return "—";
  try { return new Date(dateStr).toLocaleDateString("pt-BR"); } catch { return "—"; }
};

const paymentMethodLabels = {
  cash: "Dinheiro", credit_card: "Cartão de Crédito", debit_card: "Cartão de Débito", pix: "Pix", transfer: "Transferência", other: "Outro",
};

const invoiceStatusConfig = {
  draft: { label: "Rascunho", color: "bg-muted/60 text-foreground/80" },
  sent: { label: "Enviada", color: "bg-info/10 text-info" },
  paid: { label: "Paga", color: "bg-success/10 text-success" },
  overdue: { label: "Vencida", color: "bg-destructive/10 text-destructive" },
  cancelled: { label: "Cancelada", color: "bg-muted text-muted-foreground" },
};

export default function Financial() {
  const { selectedClinicId } = useClinic();
  const [tab, setTab] = useState("overview");
  const [transactions, setTransactions] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newTransOpen, setNewTransOpen] = useState(false);
  const [newTrans, setNewTrans] = useState({ type: "income", description: "", amount: "", date: new Date().toISOString().split("T")[0], payment_method: "pix", category: "" });

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [trans, invs] = await Promise.all([
        base44.entities.Transaction.filter({ clinic_id: selectedClinicId }, "-date"),
        base44.entities.Invoice.filter({ clinic_id: selectedClinicId }, "-due_date"),
      ]);
      setTransactions(trans);
      setInvoices(invs);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];

  const monthIncome = transactions.filter(t => t.type === "income" && t.date >= monthStart && t.status === "paid").reduce((s, t) => s + (t.amount || 0), 0);
  const monthExpense = transactions.filter(t => t.type === "expense" && t.date >= monthStart).reduce((s, t) => s + (t.amount || 0), 0);
  const profit = monthIncome - monthExpense;
  const receivable = invoices.filter(i => i.status === "sent" || i.status === "overdue").reduce((s, i) => s + (i.amount || 0), 0);

  const kpis = [
    { label: "Receita do Mês", value: formatBRL(monthIncome), icon: DollarSign, color: "text-success", bg: "bg-success/10" },
    { label: "Despesas", value: formatBRL(monthExpense), icon: TrendingDown, color: "text-destructive", bg: "bg-destructive/10" },
    { label: "Lucro Líquido", value: formatBRL(profit), icon: TrendingUp, color: profit >= 0 ? "text-info" : "text-destructive", bg: "bg-info/10" },
    { label: "A Receber", value: formatBRL(receivable), icon: CreditCard, color: "text-warning", bg: "bg-warning/10" },
  ];

  const chartData = Array.from({ length: 12 }, (_, i) => {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const mStart = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).toISOString().split("T")[0];
    const mEnd = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1).toISOString().split("T")[0];
    const income = transactions.filter(t => t.type === "income" && t.date >= mStart && t.date < mEnd && t.status === "paid").reduce((s, t) => s + (t.amount || 0), 0);
    const expense = transactions.filter(t => t.type === "expense" && t.date >= mStart && t.date < mEnd).reduce((s, t) => s + (t.amount || 0), 0);
    return { month: monthDate.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""), Receita: income, Despesas: expense };
  });

  const handleCreateTrans = async () => {
    if (!newTrans.description.trim() || !newTrans.amount) return;
    try {
      const created = await base44.entities.Transaction.create({
        clinic_id: selectedClinicId,
        type: newTrans.type,
        description: newTrans.description,
        amount: Number(newTrans.amount),
        date: newTrans.date,
        payment_method: newTrans.payment_method,
        category: newTrans.category,
        status: "paid",
      });
      setTransactions(prev => [created, ...prev]);
      setNewTrans({ type: "income", description: "", amount: "", date: new Date().toISOString().split("T")[0], payment_method: "pix", category: "" });
      setNewTransOpen(false);
    } catch (e) { console.error(e); }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="page space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Financeiro</h1>
          <p className="text-muted-foreground text-sm">Gestão financeira e faturamento</p>
        </div>
        <Button onClick={() => setNewTransOpen(true)}><Plus className="w-4 h-4 mr-1" />Nova Transação</Button>
      </div>

      <div className="flex gap-1 p-1 rounded-lg bg-muted w-fit">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className={cn("px-4 py-1.5 rounded-md text-sm font-medium transition-colors", tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>{t.label}</button>
        ))}
      </div>

      {tab === "overview" && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {kpis.map(k => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="p-5 rounded-xl border border-border bg-card">
                  <div className="flex items-start justify-between mb-3">
                    <div className={cn("p-2.5 rounded-lg", k.bg)}><Icon className={cn("w-5 h-5", k.color)} /></div>
                  </div>
                  <p className="text-2xl font-semibold">{k.value}</p>
                  <p className="text-sm text-muted-foreground">{k.label}</p>
                </div>
              );
            })}
          </div>

          <div className="p-5 rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-heading font-semibold">Receita e despesas em 12 meses</h3>
              <div className="flex items-center gap-4 text-xs">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: "var(--chart-2)" }} />Receita</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: "var(--chart-1)" }} />Despesas</span>
              </div>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.12} /><stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0} /></linearGradient>
                    <linearGradient id="colorExp" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.12} /><stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${v / 1000} mil` : v)} />
                  <Tooltip formatter={(v) => formatBRL(v)} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--popover-foreground)", fontSize: 12 }} />
                  <Area type="monotone" dataKey="Receita" stroke="var(--chart-2)" fill="url(#colorRev)" strokeWidth={2} />
                  <Area type="monotone" dataKey="Despesas" stroke="var(--chart-1)" fill="url(#colorExp)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {tab === "transactions" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden overflow-x-auto">
          {transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-12">Nenhuma transação registrada.</p>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Descrição</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Método</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Valor</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map(t => (
                  <tr key={t.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={cn("w-2 h-2 rounded-full", t.type === "income" ? "bg-success" : "bg-destructive")} />
                        <span className="text-sm font-medium">{t.description}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{formatDate(t.date)}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{paymentMethodLabels[t.payment_method] || t.payment_method || "—"}</td>
                    <td className={cn("px-4 py-3 text-sm font-semibold text-right", t.type === "income" ? "text-success" : "text-destructive")}>
                      {t.type === "income" ? "+" : "-"} {formatBRL(t.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "invoices" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden overflow-x-auto">
          {invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-12">Nenhuma fatura registrada.</p>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Número</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Paciente</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Vencimento</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Valor</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map(inv => {
                  const sc = invoiceStatusConfig[inv.status] || invoiceStatusConfig.draft;
                  return (
                    <tr key={inv.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3 text-sm font-medium">{inv.number || "—"}</td>
                      <td className="px-4 py-3 text-sm">{inv.patient_name || "—"}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{formatDate(inv.due_date)}</td>
                      <td className="px-4 py-3">
                        <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", sc.color)}>{sc.label}</span>
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-right">{formatBRL(inv.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Dialog open={newTransOpen} onOpenChange={setNewTransOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Nova Transação</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo</label>
              <select value={newTrans.type} onChange={e => setNewTrans({ ...newTrans, type: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                <option value="income">Receita</option>
                <option value="expense">Despesa</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Descrição *</label>
              <input type="text" value={newTrans.description} onChange={e => setNewTrans({ ...newTrans, description: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Consulta - Maria Silva" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Valor *</label>
                <input type="number" value={newTrans.amount} onChange={e => setNewTrans({ ...newTrans, amount: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="0,00" />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data</label>
                <input type="date" value={newTrans.date} onChange={e => setNewTrans({ ...newTrans, date: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pagamento</label>
                <select value={newTrans.payment_method} onChange={e => setNewTrans({ ...newTrans, payment_method: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  {Object.entries(paymentMethodLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Categoria</label>
                <input type="text" value={newTrans.category} onChange={e => setNewTrans({ ...newTrans, category: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Consulta, Aluguel..." />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewTransOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreateTrans} disabled={!newTrans.description.trim() || !newTrans.amount}>Criar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}