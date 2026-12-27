import React, { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Eye, Search } from 'lucide-react';
import Sidebar from '@/components/Sidebar';
import MobileNav from '@/components/MobileNav';
import UserMenu from '@/components/UserMenu';
import OnboardingGate from '@/components/OnboardingGate';
import Logo from '@/components/shell/Logo';
import LeadHost from '@/components/shell/LeadHost';
import PersonSearch from '@/components/shell/PersonSearch';
import { useClinic } from '@/lib/ClinicContext';

export default function Layout() {
  const { selectedClinic, simulatedRole, setSimulatedRole } = useClinic();
  const [search, setSearch] = useState(false);
  const open = useCallback(() => setSearch(true), []);
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && selectedClinic) { e.preventDefault(); setSearch((s) => !s); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedClinic]);

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-background">
      <Sidebar onSearch={open} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4 md:hidden">
          <Logo />
          <div className="flex items-center gap-1">
            {selectedClinic && <button type="button" onClick={open} aria-label="Buscar pessoa" className="grid h-10 w-10 place-items-center rounded-full text-muted-foreground"><Search className="h-5 w-5" /></button>}
            <UserMenu />
          </div>
        </header>
        {simulatedRole && (
          <div className="flex shrink-0 items-center justify-center gap-3 bg-info/15 px-4 py-1.5 text-sm text-info">
            <Eye className="h-4 w-4" />Você está vendo como {simulatedRole.name}.
            <button type="button" className="font-medium underline underline-offset-4" onClick={() => setSimulatedRole(null)}>Voltar para a minha visão</button>
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-y-auto"><OnboardingGate><Outlet /></OnboardingGate></main>
        <MobileNav />
      </div>
      <LeadHost />
      {search && <PersonSearch onClose={() => setSearch(false)} />}
    </div>
  );
}
