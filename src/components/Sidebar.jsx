import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Calendar, MessageCircle, Stethoscope, ChevronDown, ChevronLeft, ChevronRight, Building2, Eye, Lock
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useClinic } from "@/lib/ClinicContext";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { permissionsStore } from "@/lib/permissions";
import { MODULES, MODULE_ORDER, licenseOf } from "@/lib/flow";
import { FLOW_ICONS } from "@/components/flow/icons";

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

// Menu enxuto: o dia a dia na ordem em que o lead anda. Tudo o que se mexe de vez em quando
// (equipe, integrações, plano, pagamentos, lixeira…) fica em Configurações, no menu da bolinha do usuário.
const navSections = [
  {
    label: "Geral",
    items: [
      { label: "Início", icon: LayoutDashboard, path: "/", modKey: "Dashboard", perm: "Dashboard" },
      { label: "Conversas", icon: MessageCircle, path: "/inbox", modKey: "Atendimento", perm: "Comunicação" },
      { label: "Agenda", icon: Calendar, path: "/schedule", modKey: "Agenda", perm: "Agenda" },
    ]
  },
  {
    label: "Fluxo comercial",
    flow: true,
    items: MODULE_ORDER.map((k) => ({ label: MODULES[k].name, icon: FLOW_ICONS[MODULES[k].icon], path: MODULES[k].path, flow: k, color: MODULES[k].color, perm: MODULES[k].permKey })),
  },
];

export default function Sidebar() {
  const location = useLocation();
  const { user } = useAuth();
  const { clinics, selectedClinic, selectClinic, clearClinicSelection, isMaster, holdings, clinicRole, simulatedRole, setSimulatedRole } = useClinic();
  const [collapsed, setCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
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
  const currentHolding = holdings.find(h => h.id === (selectedClinic?.holding_id || user?.holding_id || user?.data?.holding_id));
  const customization = currentHolding?.customization || {};
  const tabNames = customization.tab_names || {};
  const labelMap = {
    "Holdings": tabNames.holding || "Empresas",
  };
  const lic = licenseOf(selectedClinic);
  const insideClinic = !isMaster || !!selectedClinic;
  const hasRolePermission = (permKey) => {
    if (!simulatedRole || !permKey) return true;
    const perm = simulatedRole.permissions?.[permKey];
    if (perm === undefined) return true;
    return perm.view;
  };
  const sections = insideClinic
    ? navSections
        .map(section => ({ ...section, items: section.items.filter(item => (item.flow || isModuleEnabled(item.modKey)) && hasRolePermission(item.perm)) }))
        .filter(section => section.items.length > 0)
    : systemNavSections
        .map(section => ({ ...section, items: section.items.map(item => ({ ...item, label: labelMap[item.label] || item.label })) }));

  return (
    <aside className={cn("bg-sidebar h-screen hidden md:flex flex-col border-r border-sidebar-border shrink-0 transition-all duration-300 relative z-20", collapsed ? "w-16" : "w-64")}>
      <div className="h-16 flex items-center border-b border-sidebar-border">
        {!collapsed ? (
          <div className="flex items-center gap-2 px-4 flex-1">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <span className="font-heading font-bold text-sidebar-foreground text-lg block leading-tight">RubroCRM</span>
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

      {!collapsed && !isMaster && selectedClinic && (
        <div className="px-4 py-3 border-b border-sidebar-border">
          <div className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-sidebar-accent text-sidebar-accent-foreground text-sm">
            <Building2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{selectedClinic.name}</span>
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto sidebar-scroll px-3 py-4 space-y-6">
        {sections.map((section) => (
          <div key={section.label} className="space-y-0.5">
            {!collapsed && (
              <p className="px-3 mb-2 text-[11px] font-semibold text-sidebar-foreground/40 uppercase tracking-wider">{section.label}</p>
            )}
            <div className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = item.path === "/" ? location.pathname === "/" : location.pathname === item.path || location.pathname.startsWith(item.path + "/");
              const locked = item.flow && !lic[item.flow];

              return (
                <Link
                  key={item.label}
                  to={item.path}
                  title={collapsed ? item.label : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
                    collapsed && "justify-center px-0",
                    active
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" style={!active && item.color ? { color: item.color } : undefined} />
                  {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                  {!collapsed && locked && <Lock className="w-3.5 h-3.5 shrink-0 opacity-60" aria-label="Módulo não contratado" />}
                </Link>
              );
            })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-sidebar-border relative">
        <button
          onClick={() => (isMaster ? setUserMenuOpen(!userMenuOpen) : null)}
          className="w-full flex items-center gap-3 hover:bg-sidebar-accent rounded-lg p-2 transition-colors"
          title={collapsed ? "Meu Perfil" : undefined}
        >
          <div className="w-9 h-9 rounded-full bg-sidebar-accent flex items-center justify-center text-sidebar-accent-foreground font-semibold text-sm shrink-0">
            {(user?.data?.display_name || user?.full_name || user?.email || "U").split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0 text-left">
              <p className="text-sm font-medium text-sidebar-foreground truncate">{user?.data?.display_name || user?.full_name || "Usuário"}</p>
              <p className="text-xs text-sidebar-foreground/50 truncate">
                {isMaster ? (selectedClinic ? selectedClinic.name : "Master") : (user?.email || "")}
              </p>
            </div>
          )}
          {!collapsed && isMaster && (
            <ChevronDown className={cn("w-3.5 h-3.5 shrink-0 text-sidebar-foreground/50 transition-transform", userMenuOpen && "rotate-180")} />
          )}
        </button>

        {!collapsed && !isMaster && (
          <Link
            to="/profile"
            className="mt-1 block px-2 py-1.5 text-xs text-center rounded-lg text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors"
          >
            Meu perfil
          </Link>
        )}

        {userMenuOpen && isMaster && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
            <div className="absolute left-3 right-3 bottom-full mb-1 rounded-lg bg-card border border-border shadow-xl py-1 z-50 max-h-[70vh] overflow-y-auto">
              <p className="px-3 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Visualizar como empresa</p>
              <button
                onClick={() => { clearClinicSelection(); setUserMenuOpen(false); }}
                className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors flex items-center justify-between", !selectedClinic && "text-primary font-medium")}
              >
                <span className="flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5" />
                  Master
                </span>
                {!selectedClinic && <ChevronRight className="w-3 h-3" />}
              </button>
              {holdings.map(h => {
                const hClinics = clinics.filter(c => c.holding_id === h.id);
                if (hClinics.length === 0) return null;
                return (
                  <div key={h.id}>
                    <p className="w-full text-left px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1.5 text-muted-foreground">
                      <Building2 className="w-3 h-3" />
                      {h.name}
                    </p>
                    {hClinics.map(c => (
                      <button
                        key={c.id}
                        onClick={() => { selectClinic(c.id); setUserMenuOpen(false); }}
                        className={cn("w-full text-left pl-6 pr-3 py-2 text-sm hover:bg-muted transition-colors flex items-center justify-between", selectedClinic && c.id === selectedClinic.id && "text-primary font-medium")}
                      >
                        {c.name}
                        {selectedClinic && c.id === selectedClinic.id && <ChevronRight className="w-3 h-3" />}
                      </button>
                    ))}
                  </div>
                );
              })}

              {selectedClinic && (
                <>
                  <p className="px-3 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider border-t border-border mt-1 flex items-center gap-1.5">
                    <Eye className="w-3 h-3" />
                    Simular papel
                  </p>
                  {builtinRoleNames.map(r => (
                    <button
                      key={r}
                      onClick={() => setSimulatedRole({ name: r, permissions: permissionsStore.getRolePermissions(r) })}
                      className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors", simulatedRole?.name === r && "text-primary font-medium")}
                    >
                      {r}
                    </button>
                  ))}
                  {roles.map(r => (
                    <button
                      key={r.id}
                      onClick={() => setSimulatedRole(r)}
                      className={cn("w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors", simulatedRole?.id === r.id && "text-primary font-medium")}
                    >
                      {r.name}
                    </button>
                  ))}
                  <button
                    onClick={() => setSimulatedRole(null)}
                    className="w-full text-left px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors"
                  >
                    Restaurar papel real
                  </button>
                </>
              )}

              <div className="border-t border-border mt-1 pt-1">
                <Link to="/profile" onClick={() => setUserMenuOpen(false)} className="block px-3 py-2 text-sm hover:bg-muted transition-colors">
                  Meu perfil
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}