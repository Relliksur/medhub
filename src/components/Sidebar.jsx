import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Building2, ChevronDown, LayoutDashboard, Lock, PanelLeftClose, PanelLeftOpen, MessageSquarePlus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useClinic } from '@/lib/ClinicContext';
import Logo from '@/components/shell/Logo';
import UserMenu from '@/components/UserMenu';
import { usePermissions } from '@/lib/permissions';
import { isActive, navFor } from '@/components/shell/nav';

const KEY = 'rubro.sidebar', MAIS = 'rubro.sidebar.mais';
const le = (k) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const grava = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* navegação privada */ } return v; };

// Master sem empresa escolhida: administração do sistema inteiro.
const SYSTEM = [{ id: 'sistema', label: 'Sistema', items: [{ label: 'Visão geral', icon: LayoutDashboard, path: '/' }, { label: 'Empresas', icon: Building2, path: '/holdings' }] }];

export default function Sidebar({ onSearch, onTalk }) {
  const { pathname } = useLocation();
  const { can } = usePermissions(); // vale também para o papel que o master está simulando
  const { selectedClinic, isMaster, scopeName, isHoldingView, scopeClinics } = useClinic();
  const [collapsed, setCollapsed] = useState(() => le(KEY));
  const [mais, setMais] = useState(() => le(MAIS));
  const toggle = () => setCollapsed((c) => grava(KEY, !c));
  const sections = isMaster && !selectedClinic ? SYSTEM : navFor({ clinic: selectedClinic, can: (m) => can(m, 'view') });

  return (
    <aside className={cn('hidden h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 md:flex', collapsed ? 'w-[60px]' : 'w-[236px]')}>
      <div className={cn('flex h-14 items-center', collapsed ? 'justify-center' : 'justify-between pl-5 pr-3')}>
        {!collapsed && <Link to="/" aria-label="Início"><Logo /></Link>}
        <button type="button" onClick={toggle} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground">
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      <div className={cn('space-y-3 pb-1', collapsed ? 'px-2' : 'px-3')}>
        {!collapsed && selectedClinic && (
          <p className="truncate px-2 text-[13px] text-muted-foreground" title={scopeClinics.map((c) => c.name).join(', ')}>
            {scopeName}{isHoldingView && <span className="text-muted-foreground/70"> · {scopeClinics.length} empresas</span>}
          </p>
        )}
        {selectedClinic && (
          <button type="button" onClick={onSearch} aria-label="Buscar pessoa" title="Buscar pessoa (Ctrl K)"
            className={cn('flex h-9 w-full items-center gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent/60 text-sm text-muted-foreground transition-colors hover:text-sidebar-foreground', collapsed ? 'justify-center' : 'px-2.5')}>
            <Search className="h-4 w-4 shrink-0" />{!collapsed && <><span className="flex-1 text-left">Buscar</span><kbd className="font-body text-[11px]">Ctrl K</kbd></>}
          </button>
        )}
        {onTalk && (
          <button type="button" onClick={onTalk} aria-label="O que aconteceu?" title="Contar o que aconteceu (Ctrl J)"
            className={cn('flex h-9 w-full items-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90', collapsed ? 'justify-center' : 'px-2.5')}>
            <MessageSquarePlus className="h-4 w-4 shrink-0" />{!collapsed && <><span className="flex-1 text-left">O que aconteceu?</span><kbd className="font-body text-[11px] font-normal opacity-80">Ctrl J</kbd></>}
          </button>
        )}
      </div>

      <nav aria-label="Principal" className={cn('flex-1 space-y-5 overflow-y-auto py-4', collapsed ? 'px-2' : 'px-3')}>
        {sections.map((s) => {
          const aberto = !s.dobra || collapsed || mais || s.items.some((i) => isActive(pathname, i.path));
          return (
          <div key={s.id}>
            {!collapsed && (s.dobra
              ? <button type="button" aria-expanded={aberto} onClick={() => setMais(grava(MAIS, !aberto))} className="mb-1 flex w-full items-center justify-between rounded-md px-2 py-1 text-xs text-muted-foreground/80 hover:text-sidebar-foreground">{s.label}<ChevronDown className={cn('h-3.5 w-3.5 transition-transform', aberto && 'rotate-180')} /></button>
              : <p className="mb-1 px-2 text-xs text-muted-foreground/80">{s.label}</p>)}
            {aberto && <ul className="space-y-0.5">
              {s.items.map(({ label, icon: Icon, path, locked }) => {
                const active = isActive(pathname, path);
                return (
                  <li key={path}>
                    <Link to={path} title={collapsed ? label : undefined} aria-current={active ? 'page' : undefined}
                      className={cn('flex h-9 items-center gap-2.5 rounded-lg text-sm transition-colors', collapsed ? 'justify-center' : 'px-2',
                        active ? 'bg-sidebar-accent font-medium text-sidebar-foreground' : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground')}>
                      <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.75} />
                      {!collapsed && <span className="flex-1 truncate">{label}</span>}
                      {!collapsed && locked && <Lock className="h-3.5 w-3.5 text-muted-foreground/70" aria-label="Módulo desligado nesta empresa" />}
                    </Link>
                  </li>
                );
              })}
            </ul>}
          </div>
          );
        })}
      </nav>

      <div className={cn('border-t border-sidebar-border', collapsed ? 'p-2' : 'p-3')}><UserMenu variant={collapsed ? 'avatar' : 'full'} side="top" /></div>
    </aside>
  );
}
