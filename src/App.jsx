import React, { Suspense, lazy } from 'react'
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import Layout from "@/components/Layout";
import Home from "@/pages/Home";
import TrashPage from "@/pages/Trash";
import CRM from "@/pages/CRM";
import Team from "@/pages/Team";
import Settings from "@/pages/Settings";
import UserProfile from "@/pages/UserProfile";
import MedicalRecords from "@/pages/MedicalRecords";
import Schedule from "@/pages/Schedule";
import Inbox from "@/pages/Inbox";
import { PrivacyPolicy, Terms } from "@/pages/LegalPages";
import Automations from "@/pages/Automations";
import Financial from "@/pages/Financial";
import Tasks from "@/pages/Tasks";
import ProtectedRoute from "@/components/ProtectedRoute";
import { ClinicProvider } from "@/lib/ClinicContext";
import { FlowProvider } from "@/lib/FlowContext";
import Holdings from "@/pages/Holdings";
import Forms from "@/pages/Forms";
const Setup = lazy(() => import("@/pages/Setup"));
const Prospect = lazy(() => import("@/pages/Prospect")); // módulo novo: só baixa quando abrir a tela
const Analytics = lazy(() => import("@/pages/Analytics"));
const Calls = lazy(() => import("@/pages/Calls"));
const Library = lazy(() => import("@/pages/Library"));
const Diary = lazy(() => import("@/pages/Diary"));
const FilaPage = lazy(() => import("@/pages/Fila"));
const Faxina = lazy(() => import("@/pages/Faxina"));
const Flow = lazy(() => import("@/pages/Flow"));
const ConfigHub = lazy(() => import("@/pages/ConfigHub"));
const FlowSettings = lazy(() => import("@/pages/FlowSettings"));
import Integrations from "@/pages/Integrations";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import { Navigate, Outlet, useLocation } from "react-router-dom";

const Lazy = () => <Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Carregando…</div>}><Outlet /></Suspense>;

// Sem sessão: vai para o login e volta para a página pedida depois de entrar.
const ToLogin = () => {
  const { pathname, search } = useLocation();
  const back = pathname + search;
  return <Navigate to={back === "/" ? "/login" : `/login?returnTo=${encodeURIComponent(back)}`} replace />;
};

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-border border-t-border rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
    // auth_required: não redireciona aqui (o login é uma página do próprio app); as rotas
    // protegidas mandam para /login por conta própria.
  }

  // Render the main app
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/privacidade" element={<PrivacyPolicy />} />
      <Route path="/termos" element={<Terms />} />
      <Route element={<ProtectedRoute unauthenticatedElement={<ToLogin />} />}>
        <Route element={<ClinicProvider><FlowProvider><Layout /></FlowProvider></ClinicProvider>}>
          <Route path="/" element={<Home />} />
          <Route path="/holdings" element={<Holdings />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route element={<Lazy />}>
            <Route path="/social" element={<Flow module="social" />} />
            <Route path="/atendimento" element={<Flow module="atendimento" />} />
            <Route path="/vendas" element={<Flow module="vendas" />} />
            <Route path="/pos-vendas" element={<Flow module="pos" />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/ligacoes" element={<Calls />} />
            <Route path="/biblioteca" element={<Library />} />
            <Route path="/diario" element={<Diary />} />
            <Route path="/fila" element={<FilaPage />} />
            <Route path="/faxina" element={<Faxina />} />
          </Route>
          <Route path="/config" element={<Suspense fallback={null}><ConfigHub /></Suspense>} />
          <Route path="/config/fluxo" element={<Suspense fallback={null}><FlowSettings /></Suspense>} />
          <Route path="/crm" element={<CRM />} />
          <Route path="/forms" element={<Forms />} />
          <Route path="/prospect" element={<Suspense fallback={<div className="p-8 text-sm text-muted-foreground/70">Carregando…</div>}><Prospect /></Suspense>} />
          <Route path="/setup" element={<Suspense fallback={<div className="p-8 text-sm text-muted-foreground/70">Carregando…</div>}><Setup /></Suspense>} />
          <Route path="/integrations" element={<Integrations />} />
          <Route path="/records" element={<MedicalRecords />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/communication" element={<Navigate to="/inbox" replace />} />
          <Route path="/automations" element={<Automations />} />
          <Route path="/team" element={<Team />} />
          <Route path="/financial" element={<Financial />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/profile" element={<UserProfile />} />
        </Route>
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ScrollToTop />
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App