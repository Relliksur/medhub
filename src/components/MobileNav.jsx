import React from "react";
import { Link, useLocation } from "react-router-dom";
import { LayoutDashboard, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useClinic } from "@/lib/ClinicContext";
import { MODULES, MODULE_ORDER, licenseOf } from "@/lib/flow";
import { FLOW_ICONS } from "@/components/flow/icons";

/** Barra inferior no celular: Início, as quatro fases em ordem e Conversas. A administração fica no menu da bolinha do usuário. */
export default function MobileNav() {
  const { pathname } = useLocation();
  const { selectedClinic, isMaster } = useClinic();
  if (isMaster && !selectedClinic) return null;
  const lic = licenseOf(selectedClinic);
  const items = [
    { label: "Início", Icon: LayoutDashboard, path: "/" },
    ...MODULE_ORDER.filter((k) => lic[k]).map((k) => ({ label: MODULES[k].short, Icon: FLOW_ICONS[MODULES[k].icon], path: MODULES[k].path, color: MODULES[k].color })),
    { label: "Conversas", Icon: MessageCircle, path: "/inbox" },
  ];
  return (
    <nav aria-label="Navegação" className="flex shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map(({ label, Icon, path, color }) => {
        const active = path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(path + "/");
        return (
          <Link key={path} to={path} aria-current={active ? "page" : undefined}
            className={cn("relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] text-muted-foreground", active && "font-semibold text-foreground")}
            style={active && color ? { boxShadow: `inset 0 3px 0 ${color}` } : undefined}>
            <Icon className="h-5 w-5" style={color ? { color } : undefined} />
            <span className="max-w-full truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
