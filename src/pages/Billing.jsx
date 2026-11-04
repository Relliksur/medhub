import React, { useState, useEffect } from "react";
import { CreditCard, Check, Users, Database, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";

const plans = [
  { name: "Starter", price: "R$ 199", features: ["1 clínica", "5 usuários", "1.000 contatos", "Prontuário básico", "Suporte e-mail"] },
  { name: "Professional", price: "R$ 499", features: ["3 clínicas", "15 usuários", "10.000 contatos", "Automações", "Agentes de IA", "Suporte prioritário"] },
  { name: "Enterprise", price: "R$ 1.499", features: ["Clínicas ilimitadas", "Usuários ilimitados", "Contatos ilimitados", "White label completo", "API access", "Gerente dedicado"] },
];

export default function Billing() {
  const { selectedClinicId, clinics } = useClinic();
  const [loading, setLoading] = useState(true);
  const [usage, setUsage] = useState({ contacts: 0, users: 0, clinics: 0 });

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const contacts = await base44.entities.Contact.filter({ clinic_id: selectedClinicId });
      const members = await base44.entities.ClinicMember.filter({ organization_id: selectedClinicId, status: "active" });
      setUsage({
        contacts: contacts.length,
        users: members.length,
        clinics: clinics.length,
      });
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  const usageItems = [
    { label: "Clínicas", used: usage.clinics, total: 3, icon: CreditCard, color: "text-primary", bg: "bg-primary/10" },
    { label: "Usuários", used: usage.users, total: 15, icon: Users, color: "text-blue-600", bg: "bg-blue-50" },
    { label: "Contatos", used: usage.contacts, total: 10000, icon: Database, color: "text-emerald-600", bg: "bg-emerald-50" },
  ];

  return (
    <div className="p-6 space-y-6 max-w-[1200px] mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold">Billing & Créditos</h1>
        <p className="text-muted-foreground text-sm">Gerencie seu plano e consumo</p>
      </div>

      <div className="p-6 rounded-xl border border-primary/20 bg-primary/5 flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-xl bg-primary/10"><CreditCard className="w-6 h-6 text-primary" /></div>
          <div>
            <p className="text-xs font-semibold text-primary uppercase tracking-wider">Plano Atual</p>
            <h2 className="text-xl font-heading font-bold">Professional</h2>
            <p className="text-sm text-muted-foreground">R$ 499/mês</p>
          </div>
        </div>
        <Button>Alterar Plano</Button>
      </div>

      <div>
        <h3 className="font-heading font-semibold mb-4">Consumo Atual</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {usageItems.map(u => {
            const Icon = u.icon;
            const pct = u.total > 0 ? Math.round((u.used / u.total) * 100) : 0;
            return (
              <div key={u.label} className="p-5 rounded-xl border border-border bg-card">
                <div className="flex items-center gap-3 mb-3">
                  <div className={cn("p-2 rounded-lg", u.bg)}><Icon className={cn("w-4 h-4", u.color)} /></div>
                  <p className="text-sm font-medium">{u.label}</p>
                </div>
                <p className="text-2xl font-heading font-bold">{u.used.toLocaleString("pt-BR")}</p>
                <p className="text-xs text-muted-foreground mb-2">de {u.total.toLocaleString("pt-BR")}</p>
                <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                  <div className={cn("h-full rounded-full", pct > 80 ? "bg-rose-500" : pct > 60 ? "bg-amber-500" : "bg-primary")} style={{ width: `${Math.min(pct, 100)}%` }} />
                </div>
                <p className="text-xs text-muted-foreground mt-1">{pct}% usado</p>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="font-heading font-semibold mb-4">Planos Disponíveis</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map(p => (
            <div key={p.name} className={cn("p-6 rounded-xl border bg-card space-y-4", p.name === "Professional" ? "border-primary ring-2 ring-primary/20" : "border-border")}>
              <div className="flex items-center justify-between">
                <h4 className="font-heading font-bold text-lg">{p.name}</h4>
                {p.name === "Professional" && <span className="text-xs font-semibold px-2 py-1 rounded-full bg-primary text-primary-foreground">Atual</span>}
              </div>
              <p className="text-2xl font-heading font-bold">{p.price}<span className="text-sm font-normal text-muted-foreground">/mês</span></p>
              <div className="space-y-2">
                {p.features.map(f => (
                  <div key={f} className="flex items-center gap-2 text-sm">
                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
              <Button variant={p.name === "Professional" ? "outline" : "default"} className="w-full" disabled={p.name === "Professional"}>
                {p.name === "Professional" ? "Plano Atual" : "Selecionar"}
              </Button>
            </div>
          ))}
        </div>
      </div>

      <div className="p-4 rounded-xl border border-border bg-muted/30 text-center">
        <p className="text-sm text-muted-foreground">O histórico de pagamentos é gerenciado pela plataforma Base44. Para detalhes de faturamento, entre em contato com o suporte.</p>
      </div>
    </div>
  );
}