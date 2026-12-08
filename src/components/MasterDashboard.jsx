import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Building2, Stethoscope, Users, Activity, Plus, ChevronRight,
  Loader2, TrendingUp, UserCheck, Clock, ArrowRight, Sparkles
} from "lucide-react";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { useAuth } from "@/lib/AuthContext";

const statusConfig = {
  active: { label: "Ativa", color: "text-emerald-600", bg: "bg-emerald-50", dot: "bg-emerald-500", bar: "bg-emerald-500" },
  onboarding: { label: "Onboarding", color: "text-amber-600", bg: "bg-amber-50", dot: "bg-amber-500", bar: "bg-amber-500" },
  suspended: { label: "Suspensa", color: "text-rose-600", bg: "bg-rose-50", dot: "bg-rose-500", bar: "bg-rose-500" },
};

export default function MasterDashboard() {
  const { holdings, clinics } = useClinic();
  const { user } = useAuth();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadMembers();
  }, []);

  const loadMembers = async () => {
    try {
      const allMembers = await base44.entities.ClinicMember.list();
      setMembers(allMembers);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const activeClinics = clinics.filter(c => c.status === "active");
  const onboardingClinics = clinics.filter(c => c.status === "onboarding");
  const suspendedClinics = clinics.filter(c => c.status === "suspended");
  const activeMembers = members.filter(m => m.status === "active");
  const invitedMembers = members.filter(m => m.status === "invited");

  const clinicsByHolding = {};
  clinics.forEach(c => {
    if (!clinicsByHolding[c.holding_id]) clinicsByHolding[c.holding_id] = [];
    clinicsByHolding[c.holding_id].push(c);
  });

  const userName = user?.data?.display_name || user?.full_name || "Administrador";
  const firstName = userName.split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  const kpis = [
    { label: "Holdings", value: holdings.length, icon: Building2, color: "text-violet-600", bg: "bg-violet-50", border: "border-violet-100", link: "/holdings" },
    { label: "Clínicas", value: clinics.length, icon: Stethoscope, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100", link: "/holdings" },
    { label: "Clínicas Ativas", value: activeClinics.length, icon: Activity, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100", link: "/holdings" },
    { label: "Usuários", value: members.length, icon: Users, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100", link: "/holdings" },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const isEmpty = holdings.length === 0 && clinics.length === 0;

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wider">Visão Master</span>
          </div>
          <h1 className="text-2xl font-heading font-bold">{greeting}, {firstName} 👋</h1>
          <p className="text-muted-foreground text-sm">{new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
        <div className="flex gap-2">
          <Link to="/holdings" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors shadow-sm">
            <Plus className="w-4 h-4" /> Gerenciar Holdings
          </Link>
        </div>
      </div>

      {/* Empty state */}
      {isEmpty ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-8 h-8 text-primary" />
          </div>
          <h3 className="text-lg font-heading font-semibold mb-1">Bem-vindo ao RubroCRM</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mb-6">
            Você ainda não possui holdings cadastradas. Crie sua primeira holding para começar a gerenciar clínicas e equipes.
          </p>
          <Link to="/holdings" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors">
            <Plus className="w-4 h-4" /> Criar primeira holding
          </Link>
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {kpis.map((kpi, i) => {
              const Icon = kpi.icon;
              return (
                <Link key={i} to={kpi.link} className={cn("group p-4 sm:p-5 rounded-xl border bg-card hover:shadow-md transition-all", kpi.border)}>
                  <div className="flex items-center justify-between mb-3">
                    <div className={cn("p-2.5 rounded-lg", kpi.bg)}>
                      <Icon className={cn("w-5 h-5", kpi.color)} />
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground/30 group-hover:text-muted-foreground group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-heading font-bold">{kpi.value}</p>
                  <p className="text-xs sm:text-sm text-muted-foreground">{kpi.label}</p>
                </Link>
              );
            })}
          </div>

          {/* Middle Section */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Status das Clínicas */}
            <div className="p-5 rounded-xl border border-border bg-card">
              <h3 className="font-heading font-semibold mb-4 text-sm">Status das Clínicas</h3>
              <div className="space-y-4">
                {Object.entries(statusConfig).map(([key, cfg]) => {
                  const count = key === "active" ? activeClinics.length : key === "onboarding" ? onboardingClinics.length : suspendedClinics.length;
                  const pct = clinics.length > 0 ? (count / clinics.length) * 100 : 0;
                  return (
                    <div key={key}>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-sm flex items-center gap-2">
                          <span className={cn("w-2 h-2 rounded-full", cfg.dot)} />
                          {cfg.label}
                        </span>
                        <span className="text-sm font-semibold">{count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div className={cn("h-full rounded-full transition-all duration-500", cfg.bar)} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Membros */}
            <div className="p-5 rounded-xl border border-border bg-card">
              <h3 className="font-heading font-semibold mb-4 text-sm">Membros</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50">
                  <span className="text-sm font-medium text-emerald-700 flex items-center gap-2">
                    <UserCheck className="w-4 h-4" />
                    Ativos
                  </span>
                  <span className="text-lg font-bold text-emerald-600">{activeMembers.length}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-amber-50">
                  <span className="text-sm font-medium text-amber-700 flex items-center gap-2">
                    <Clock className="w-4 h-4" />
                    Convidados
                  </span>
                  <span className="text-lg font-bold text-amber-600">{invitedMembers.length}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                  <span className="text-sm text-muted-foreground">Total</span>
                  <span className="text-lg font-bold">{members.length}</span>
                </div>
              </div>
            </div>

            {/* Médias */}
            <div className="p-5 rounded-xl border border-border bg-card">
              <h3 className="font-heading font-semibold mb-4 text-sm flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                Médias
              </h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                  <span className="text-sm text-muted-foreground">Clínicas/Holding</span>
                  <span className="text-lg font-bold">{holdings.length > 0 ? (clinics.length / holdings.length).toFixed(1) : "0"}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                  <span className="text-sm text-muted-foreground">Membros/Clínica</span>
                  <span className="text-lg font-bold">{clinics.length > 0 ? (members.length / clinics.length).toFixed(1) : "0"}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                  <span className="text-sm text-muted-foreground">% Ativas</span>
                  <span className="text-lg font-bold text-emerald-600">{clinics.length > 0 ? Math.round((activeClinics.length / clinics.length) * 100) : 0}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Holdings & Clínicas */}
          <div className="p-5 rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-heading font-semibold text-sm">Holdings & Clínicas</h3>
              <Link to="/holdings" className="text-sm text-primary hover:underline flex items-center gap-1">
                Ver todas <ChevronRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="space-y-3">
              {holdings.map(h => {
                const hClinics = clinicsByHolding[h.id] || [];
                const hActive = hClinics.filter(c => c.status === "active").length;
                return (
                  <div key={h.id} className="p-4 rounded-lg border border-border hover:border-primary/30 transition-colors">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-lg bg-violet-50">
                          <Building2 className="w-5 h-5 text-violet-600" />
                        </div>
                        <div>
                          <p className="font-medium">{h.name}</p>
                          <p className="text-xs text-muted-foreground">{hClinics.length} clínica(s) · {hActive} ativa(s)</p>
                        </div>
                      </div>
                      <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full", h.status === "active" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600")}>
                        {h.status === "active" ? "Ativa" : "Suspensa"}
                      </span>
                    </div>
                    {hClinics.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2 pl-1">
                        {hClinics.map(c => {
                          const stCfg = statusConfig[c.status] || statusConfig.active;
                          return (
                            <Link key={c.id} to="/holdings" className={cn("text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 hover:shadow-sm transition-all", stCfg.bg, stCfg.color)}>
                              <span className={cn("w-1.5 h-1.5 rounded-full", stCfg.dot)} />
                              {c.name}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}