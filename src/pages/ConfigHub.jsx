import React from "react";
import { Link } from "react-router-dom";
import {
  Building2, FileText, KanbanSquare, LayoutGrid, MessageSquareText, Plug, Settings2, ShieldAlert, SlidersHorizontal,
  Trash2, User, UserCog, Users, Wallet, Zap, ClipboardList, BarChart3, CheckSquare,
} from "lucide-react";
import { useClinic } from "@/lib/ClinicContext";

const GROUPS = [
  { title: "Empresa e equipe", items: [
    { label: "Configurações da empresa", hint: "Dados, campos personalizados", to: "/settings", icon: SlidersHorizontal },
    { label: "Equipe e papéis", hint: "Convites, permissões", to: "/team", icon: UserCog },
    { label: "Empresas e holdings", hint: "Só para o master", to: "/holdings", icon: Building2, master: true },
    { label: "Meu perfil", hint: "Nome, senha, segurança", to: "/profile", icon: User },
  ] },
  { title: "Fluxo comercial", items: [
    { label: "Módulos e etapas", hint: "Ligar módulos, renomear etapas", to: "/config/fluxo", icon: LayoutGrid },
    { label: "Configurar a prospecção", hint: "Contas, metas, SDR, telefonia", to: "/setup", icon: Settings2 },
    { label: "Roteiros e mensagens", hint: "Biblioteca da empresa", to: "/biblioteca", icon: MessageSquareText },
    { label: "Formulários de captação", hint: "Entrada de leads", to: "/forms", icon: ClipboardList },
  ] },
  { title: "Canais e automação", items: [
    { label: "Integrações", hint: "WhatsApp, Instagram, telefonia", to: "/integrations", icon: Plug },
    { label: "Automações", hint: "Regras por etapa", to: "/automations", icon: Zap },
  ] },
  { title: "Clínica e outras áreas", items: [
    { label: "Financeiro", hint: "Receitas, custos e pagamentos", to: "/financial", icon: Wallet },
    { label: "Prontuário", hint: "Registros clínicos", to: "/records", icon: FileText },
    { label: "Pacientes", hint: "Lista do CRM", to: "/crm?view=list&type=patient", icon: Users },
    { label: "CRM com funis personalizados", hint: "Funis livres por contato", to: "/crm", icon: KanbanSquare },
    { label: "Tarefas", hint: "Lista de tarefas", to: "/tasks", icon: CheckSquare },
    { label: "Análises", hint: "Relatórios", to: "/analytics", icon: BarChart3 },
  ] },
  { title: "Sistema", items: [
    { label: "Lixeira", hint: "Recuperar o que foi apagado", to: "/trash", icon: Trash2 },
  ] },
];

export default function ConfigHub() {
  const { isMaster, clinicRole } = useClinic();
  if (!isMaster && clinicRole !== "admin") {
    return <div className="mx-auto max-w-md p-10 text-center text-muted-foreground"><ShieldAlert className="mx-auto mb-2 h-8 w-8" />Só quem administra a empresa acessa as configurações.</div>;
  }
  return (
    <div className="page space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Configurações</h1>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title} className="rounded-xl border border-border bg-card p-4">
            <h2 className="mb-2 text-sm font-semibold">{g.title}</h2>
            <ul className="divide-y divide-border">
              {g.items.filter((i) => !i.master || isMaster).map(({ label, hint, to, icon: Icon }) => (
                <li key={to}>
                  <Link to={to} className="flex items-center gap-3 py-2.5 text-sm hover:text-primary">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0"><span className="block font-medium">{label}</span><span className="block truncate text-xs text-muted-foreground">{hint}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
