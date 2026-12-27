import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Check, ChevronsUpDown, Eye, LogOut, Moon, Plug, Settings as SettingsIcon, Sun, User, UserCog } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useClinic } from '@/lib/ClinicContext';
import { permissionsStore } from '@/lib/permissions';
import { THEMES, useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const initials = (s) => String(s || 'U').replace(/\(.*?\)/g, '').split(/[\s@.]+/).filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase();
const Row = ({ on, children, className, ...p }) => (
  <DropdownMenuItem {...p} className={cn('cursor-pointer justify-between', className)}><span className="truncate">{children}</span>{on && <Check className="text-primary" />}</DropdownMenuItem>
);

/**
 * Menu da conta. Além do perfil e da administração, guarda o que é só do master: escolher a empresa (ou a holding
 * inteira) e ver o sistema com o papel de outra pessoa.
 */
export default function UserMenu({ variant = 'avatar', side = 'bottom' }) {
  const { user, logout } = useAuth();
  const { selectedClinic, isMaster, clinicRole, clinics, holdings, scope, scopeName, selectClinic, selectHolding, clearClinicSelection, simulatedRole, setSimulatedRole } = useClinic();
  const { theme, dark, setTheme } = useTheme();
  const [roles, setRoles] = useState([]);
  const admin = !simulatedRole && (isMaster || clinicRole === 'admin');
  const name = user?.data?.display_name || user?.full_name || user?.display_name || 'Usuário';
  const role = simulatedRole ? `Vendo como ${simulatedRole.name}` : isMaster ? 'Master' : clinicRole === 'admin' ? 'Administrador' : 'Usuário';

  useEffect(() => {
    if (!isMaster || !selectedClinic?.id) { setRoles([]); return; }
    base44.entities.Role.filter({ clinic_id: selectedClinic.id }).then(setRoles).catch(() => setRoles([]));
  }, [isMaster, selectedClinic?.id]);

  const link = (to, Icon, label) => <DropdownMenuItem asChild><Link to={to} className="cursor-pointer"><Icon className="text-muted-foreground" />{label}</Link></DropdownMenuItem>;
  const avatar = <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{initials(name)}</span>;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === 'full' ? (
          <button type="button" aria-label="Menu da conta" className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent">
            {avatar}
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{name}</span><span className="block truncate text-xs text-muted-foreground">{role}</span></span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        ) : <button type="button" aria-label="Menu da conta" className="mx-auto grid place-items-center rounded-full">{avatar}</button>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={side === 'top' ? 'start' : 'end'} side={side} className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {isMaster && (
          <>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><Building2 className="text-muted-foreground" /><span className="truncate">{selectedClinic ? scopeName : 'Escolher empresa'}</span></DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-[70vh] w-60 overflow-y-auto">
                {holdings.map((h) => {
                  const list = clinics.filter((c) => c.holding_id === h.id);
                  if (!list.length) return null;
                  return (
                    <React.Fragment key={h.id}>
                      <Row on={scope?.type === 'holding' && scope.id === h.id} onSelect={() => selectHolding(h.id)} className="font-medium">{h.name} · tudo</Row>
                      {list.map((c) => <Row key={c.id} on={scope?.type === 'clinic' && scope.id === c.id} onSelect={() => selectClinic(c.id)} className="pl-6 text-muted-foreground">{c.name}</Row>)}
                    </React.Fragment>
                  );
                })}
                <DropdownMenuSeparator />
                <Row on={!scope} onSelect={clearClinicSelection}>Administração do sistema</Row>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {selectedClinic && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger><Eye className="text-muted-foreground" />Ver como outro papel</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  <Row on={!simulatedRole} onSelect={() => setSimulatedRole(null)}>Eu mesmo (Master)</Row>
                  {permissionsStore.getRoleNames().map((r) => <Row key={r} on={simulatedRole?.name === r} onSelect={() => setSimulatedRole({ name: r, permissions: permissionsStore.getRolePermissions(r) })}>{r}</Row>)}
                  {roles.map((r) => <Row key={r.id} on={simulatedRole?.id === r.id} onSelect={() => setSimulatedRole(r)}>{r.name}</Row>)}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuSeparator />
          </>
        )}
        {link('/profile', User, 'Meu perfil')}
        {admin && link('/config', SettingsIcon, 'Configurações')}
        {admin && link('/team', UserCog, 'Equipe e acessos')}
        {admin && link('/integrations', Plug, 'Integrações')}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{dark ? <Moon className="text-muted-foreground" /> : <Sun className="text-muted-foreground" />}Aparência</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{THEMES.map(([k, l]) => <Row key={k} on={theme === k} onSelect={() => setTheme(k)} className="gap-6">{l}</Row>)}</DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout()} className="cursor-pointer"><LogOut className="text-muted-foreground" />Sair</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
