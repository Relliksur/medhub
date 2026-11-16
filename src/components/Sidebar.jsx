import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Users, KanbanSquare, UserCog, Settings as SettingsIcon,
  FileText, Calendar, MessageCircle, Megaphone, Bot, Zap, DollarSign, CreditCard,
  Stethoscope, ChevronDown, ChevronLeft, ChevronRight, Building2, Eye, Trash2, ClipboardList, Plug, Target, Settings2
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useClinic } from "@/lib/ClinicContext";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { permissionsStore } from "@/lib/permissions";

// Visão Master with no holding entered yet: pure system-wide administration — the global
// dashboard and full multi-holding management (create/delete holdings). Nothing here is
// scoped to one holding.
const systemNavSections = [
  {
    label: "Sistema",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, path: "/" },
      { label: "Holdings", icon: Building2, path: "/holdings" },
    ]
  },
];

const navSections = [
  {
    label: "Principal",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, path: "/" },
      { label: "Pacientes", icon: Users, path: "/crm?view=list&type=patient" },
      { label: "CRM & Vendas", icon: KanbanSquare, path: "/crm" },
      { label: "Formulários", icon: ClipboardList, path: "/forms" },
      { label: "Prospecção", icon: Target, path: "/prospect" },
    ]
  },
  {
    label: "Clínica",
    items: [
      { label: "Prontuário", icon: FileText, path: "/records" },
      { label: "Agenda", icon: Calendar, path: "/schedule" },
    ]
  },
  {
    label: "Comunicação",
    items: [
      { label: "Atendimento", icon: MessageCircle, path: "/inbox" },
      { label: "Marketing", icon: Megaphone, path: "/marketing" },
    ]
  },
  {
    label: "Automação",
    items: [
      { label: "Agentes de IA", icon: Bot, path: "/ai-agents" },
      { label: "Automações", icon: Zap, path: "/automations" },
      { label: "Integrações", icon: Plug, path: "/integrations", adminOnly: true },
      { label: "Setup da prospecção", icon: Settings2, path: "/setup", adminOnly: true },
    ]
  },
  {
    label: "Gestão",
    items: [
      { label: "Equipe", icon: UserCog, path: "/team" },
      { label: "Lixeira", icon: Trash2, path: "/trash" },
      { label: "Financeiro", icon: DollarSign, path: "/financial" },
      { label: "Billing & Créditos", icon: CreditCard, path: "/billing" },
      { label: "Configurações", icon: SettingsIcon, path: "/settings" },
    ]
  },
];

export default function Sidebar() {
  const location = useLocation();
  const { user } = useAuth();
  const { clinics, selectedClinic, selectClinic, clearClinicSelection, isMaster, holdings, clinicRole, simulatedRole, setSimulatedRole } = useClinic();
  const [collapsed, setCollapsed] = useState(false);
  const [clinicOpen, setClinicOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [roles, setRoles] = useState([]);
  const builtinRoleNames = permissionsStore.getRoleNames();

  useEffect(() => {
    if (isMaster && selectedClinic?.id) {
      base44.entities.Role.filter({ clinic_id: selectedClinic.id }).then(setRoles).catch(() => setRoles([]));
    } else {
      setRoles([]);
    }
  }, [isMaster, selectedClinic?.id]);

  const moduleSettings = selectedClinic?.settings?.modules || {};
  // "Atendimento" substitui o antigo módulo "Comunicação": respeita a chave que as empresas já usam em Configurações.
  const isModuleEnabled = (label) => moduleSettings[label] !== false && (label !== "Atendimento" || moduleSettings["Comunicação"] !== false);
  const navLabelToPermKey = {
    "CRM & Vendas": "CRM",
    "Agentes de IA": "Agentes IA",
    "Atendimento": "Comunicação",
  };
  const currentHolding = holdings.find(h => h.id === (selectedClinic?.holding_id || user?.holding_id || user?.data?.holding_id));
  const customization = currentHolding?.customization || {};
  const tabNames = customization.tab_names || {};
  const labelMap = {
    "Pacientes": customization.patient_label || "Pacientes",
    "CRM & Vendas": tabNames.crm || "CRM & Vendas",
    "Holdings": tabNames.holding || "Empresas",
  };
  const insideClinic = !isMaster || !!selectedClinic;
  const hasRolePermission = (label) => {
    if (!simulatedRole) return true;
    const permKey = navLabelToPermKey[label] || label;
    const perm = simulatedRole.permissions?.[permKey];
    if (perm === undefined) return true;
    return perm.view;
  };
  const sections = insideClinic
    ? navSections
        .map(section => ({ ...section, items: section.items.filter(item => isModuleEnabled(item.label) && hasRolePermission(item.label) && (!item.adminOnly || isMaster || clinicRole === "admin")).map(item => ({ ...item, label: labelMap[item.label] || item.label })) }))
        .filter(section => section.items.length > 0)
    : systemNavSections
        .map(section => ({ ...section, items: section.items.map(item => ({ ...item, label: labelMap[item.label] || item.label })) }));

  return (
    <aside className={cn("bg-sidebar h-screen flex flex-col border-r border-sidebar-border shrink-0 transition-all duration-300 relative z-20", collapsed ? "w-16" : "w-64")}>
      <div className="h-16 flex items-center border-b border-sidebar-border">
        {!collapsed ? (
          <div className="flex items-center gap-2 px-4 flex-1">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <span className="font-heading font-bold text-sidebar-foreground text-lg block leading-tight">Med Hub</span>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center w-full">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center">
              <Stethoscope className="w-5 h-5 text-primary-foreground" />
            </div>
          </div>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="absolute -right-3 top-7 w-6 h-6 rounded-full bg-sidebar-accent border border-sidebar-border flex items-center justify-center text-sidebar-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors z-30"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
      </div>

      {!collapsed && (insideClinic || isMaster) && clinics.length > 0 && (
        <div className="px-4 py-3 border-b border-sidebar-border relative">
          <button
            onClick={() => setClinicOpen(!clinicOpen)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-sidebar-accent text-sidebar-accent-foreground text-sm hover:bg-sidebar-primary hover:text-sidebar-primary-foreground transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {selectedClinic ? selectedClinic.name : "Master"}
              </span>
            </span>
            <ChevronDown className={cn("w-4 h-4 shrink-0 transition-transform", clinicOpen && "rotate-180")} />
          </button>
          {clinicOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setClinicOpen(false)} />
              <div className="absolute left-4 right-4 top-full mt-1 rounded-lg bg-card border border-border shadow-xl py-1 z-50 max-h-80 overflow-y-auto">
                {isMaster && (
                  <button
                    onClick={() => { clearClinicSelection(); setClinicOpen(false); }}
                    className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors flex items-center justify-between", !selectedClinic && "text-primary font-medium")}
                  >
                    <span className="flex items-center gap-2">
                      <Building2 className="w-3.5 h-3.5" />
                      Master
                    </span>
                    {!selectedClinic && <ChevronRight className="w-3 h-3" />}
                  </button>
                )}
                {isMaster && holdings.map(h => {
                  const hClinics = clinics.filter(c => c.holding_id === h.id);
                  return (
                    <div key={h.id}>
                      <p className="w-full text-left px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1.5 text-muted-foreground">
                        <Building2 className="w-3 h-3" />
                        {h.name}
                      </p>
                      {hClinics.map(c => (
                        <button
                          key={c.id}
                          onClick={() => { selectClinic(c.id); setClinicOpen(false); }}
                          className={cn("w-full text-left pl-6 pr-3 py-2 text-sm hover:bg-muted transition-colors flex items-center justify-between", selectedClinic && c.id === selectedClinic.id && "text-primary font-medium")}
                        >
                          {c.name}
                          {selectedClinic && c.id === selectedClinic.id && <ChevronRight className="w-3 h-3" />}
                        </button>
                      ))}
                    </div>
                  );
                })}
                {!isMaster && clinics.map(c => (
                  <button
                    key={c.id}
                    onClick={() => { selectClinic(c.id); setClinicOpen(false); }}
                    className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors flex items-center justify-between", selectedClinic && c.id === selectedClinic.id && "text-primary font-medium")}
                  >
                    {c.name}
                    {selectedClinic && c.id === selectedClinic.id && <ChevronRight className="w-3 h-3" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {!collapsed && isMaster && selectedClinic && (
        <div className="px-4 py-2 border-b border-sidebar-border relative">
          <button
            onClick={() => setRoleOpen(!roleOpen)}
            className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-sidebar-accent/50 text-sidebar-accent-foreground text-xs hover:bg-sidebar-primary hover:text-sidebar-primary-foreground transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{simulatedRole ? simulatedRole.name : "Simular papel"}</span>
            </span>
            <ChevronDown className={cn("w-3.5 h-3.5 shrink-0 transition-transform", roleOpen && "rotate-180")} />
          </button>
          {roleOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setRoleOpen(false)} />
              <div className="absolute left-4 right-4 top-full mt-1 rounded-lg bg-card border border-border shadow-xl py-1 z-50 max-h-80 overflow-y-auto">
                <p className="px-3 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Papéis do sistema</p>
                {builtinRoleNames.map(r => (
                  <button
                    key={r}
                    onClick={() => { setSimulatedRole({ name: r, permissions: permissionsStore.getRolePermissions(r) }); setRoleOpen(false); }}
                    className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors", simulatedRole?.name === r && "text-primary font-medium")}
                  >
                    {r}
                  </button>
                ))}
                {roles.length > 0 && (
                  <>
                    <p className="px-3 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider border-t border-border mt-1">Papéis personalizados</p>
                    {roles.map(r => (
                      <button
                        key={r.id}
                        onClick={() => { setSimulatedRole(r); setRoleOpen(false); }}
                        className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors", simulatedRole?.id === r.id && "text-primary font-medium")}
                      >
                        {r.name}
                      </button>
                    ))}
                  </>
                )}
                <div className="border-t border-border mt-1 pt-1">
                  <button
                    onClick={() => { setSimulatedRole(null); setRoleOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors"
                  >
                    Restaurar papel real
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <nav className="flex-1 overflow-y-auto sidebar-scroll px-3 py-4 space-y-6">
        {sections.map((section) => (
          <div key={section.label} className="space-y-0.5">
            {!collapsed && (
              <p className="px-3 mb-2 text-[11px] font-semibold text-sidebar-foreground/40 uppercase tracking-wider">{section.label}</p>
            )}
            {section.items.map((item) => {
              const Icon = item.icon;
              const [itemPath, itemQuery] = item.path.split("?");
              const active = itemQuery
                ? location.pathname === itemPath && location.search === `?${itemQuery}`
                : location.pathname === item.path;

              return (
                <Link
                  key={item.label}
                  to={item.path}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
                    collapsed && "justify-center px-0",
                    active
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-sidebar-border">
        <Link to="/profile" className="flex items-center gap-3 hover:bg-sidebar-accent rounded-lg p-2 transition-colors" title={collapsed ? "Meu Perfil" : undefined}>
          <div className="w-9 h-9 rounded-full bg-sidebar-accent flex items-center justify-center text-sidebar-accent-foreground font-semibold text-sm shrink-0">
            {(user?.data?.display_name || user?.full_name || user?.email || "U").split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-sidebar-foreground truncate">{user?.data?.display_name || user?.full_name || "Usuário"}</p>
              <p className="text-xs text-sidebar-foreground/50 truncate">{user?.email || ""}</p>
            </div>
          )}
        </Link>
      </div>
    </aside>
  );
}