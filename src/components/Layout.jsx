import React from "react";
import { Outlet, Link } from "react-router-dom";
import Sidebar from "@/components/Sidebar";
import OnboardingGate from "@/components/OnboardingGate";
import { Search, Bell } from "lucide-react";

export default function Layout() {
  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 border-b border-border flex items-center justify-between px-6 bg-card shrink-0">
          <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar pacientes, leads, prontuários..."
              className="w-full pl-9 pr-4 py-2 text-sm bg-muted rounded-lg border-0 focus:ring-2 focus:ring-ring outline-none"
            />
          </div>
          <div className="flex items-center gap-3">
            <button className="relative p-2 rounded-lg hover:bg-muted transition-colors">
              <Bell className="w-5 h-5 text-muted-foreground" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-destructive rounded-full" />
            </button>
            <Link to="/profile" className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm hover:bg-primary/20 transition-colors">
              AD
            </Link>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <OnboardingGate>
            <Outlet />
          </OnboardingGate>
        </main>
      </div>
    </div>
  );
}