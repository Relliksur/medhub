import React from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "@/components/Sidebar";
import MobileNav from "@/components/MobileNav";
import UserMenu from "@/components/UserMenu";
import OnboardingGate from "@/components/OnboardingGate";
import { useClinic } from "@/lib/ClinicContext";
import { Stethoscope } from "lucide-react";

export default function Layout() {
  const { selectedClinic } = useClinic();
  return (
    <div className="flex h-[100dvh] bg-background overflow-hidden">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header className="h-12 border-b border-border flex items-center justify-between gap-3 px-4 md:px-6 bg-card shrink-0">
          <div className="flex items-center gap-2 md:hidden min-w-0">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Stethoscope className="h-4 w-4" /></span>
            <span className="truncate text-sm font-semibold">{selectedClinic?.name || "RubroCRM"}</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <UserMenu />
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <OnboardingGate>
            <Outlet />
          </OnboardingGate>
        </main>
        <MobileNav />
      </div>
    </div>
  );
}
