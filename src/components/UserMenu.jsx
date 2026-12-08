import React from "react";
import { Link } from "react-router-dom";
import { Building2, Check, CreditCard, LogOut, Plug, Settings as SettingsIcon, Trash2, User, UserCog, Wallet } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/AuthContext";
import { useClinic } from "@/lib/ClinicContext";

const initials = (s) => String(s || "U").split(/[\s@.]+/).filter(Boolean).map((n) => n[0]).join("").slice(0, 2).toUpperCase();

/**
 * Menu da bolinha do usuário: dados da conta e tudo o que é administração (configurações, equipe,
 * integrações, plano, pagamentos, lixeira). Fica fora do menu lateral para ele ficar só com o fluxo de trabalho.
 */
export default function UserMenu() {
  const { user, logout } = useAuth();
  const { selectedClinic, isMaster, clinicRole, clinics, selectClinic, clearClinicSelection } = useClinic();
  const admin = isMaster || clinicRole === "admin";
  const name = user?.data?.display_name || user?.full_name || user?.display_name || "Usuário";
  const role = isMaster ? "Master" : clinicRole === "admin" ? "Administrador" : "Usuário";
  const item = (to, Icon, label) => (
    <DropdownMenuItem asChild><Link to={to} className="flex cursor-pointer items-center gap-2"><Icon className="h-4 w-4 text-muted-foreground" />{label}</Link></DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Menu da conta" className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary outline-none transition-colors hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring">
          {initials(name)}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Building2 className="h-3 w-3" />{selectedClinic?.name || "Visão geral"} · {role}</p>
        </DropdownMenuLabel>
        {/* no celular o menu lateral some: a troca de empresa vem para cá */}
        {(isMaster || clinics.length > 1) && (
          <div className="md:hidden">
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Trocar de empresa</DropdownMenuLabel>
            {isMaster && <DropdownMenuItem onSelect={() => clearClinicSelection()} className="flex items-center justify-between">Visão master{!selectedClinic && <Check className="h-4 w-4" />}</DropdownMenuItem>}
            {clinics.map((c) => <DropdownMenuItem key={c.id} onSelect={() => selectClinic(c.id)} className="flex items-center justify-between">{c.name}{selectedClinic?.id === c.id && <Check className="h-4 w-4" />}</DropdownMenuItem>)}
          </div>
        )}
        <DropdownMenuSeparator />
        {item("/profile", User, "Meu perfil")}
        {admin && (<>
          {item("/config", SettingsIcon, "Configurações")}
          {item("/team", UserCog, "Equipe e papéis")}
          {item("/integrations", Plug, "Integrações")}
          {item("/billing", CreditCard, "Plano e pagamentos")}
          {item("/financial", Wallet, "Financeiro")}
          {item("/trash", Trash2, "Lixeira")}
        </>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout()} className="flex cursor-pointer items-center gap-2"><LogOut className="h-4 w-4 text-muted-foreground" />Sair</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
