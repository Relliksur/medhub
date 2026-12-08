import React from "react";
import { Link } from "react-router-dom";
import {
  Bot, Building2, CreditCard, FileText, KanbanSquare, LayoutGrid, Megaphone, MessageSquareText, Plug, Settings2, ShieldAlert, SlidersHorizontal,
  Trash2, User, UserCog, Users, Wallet, Zap, ClipboardList, BarChart3, CheckSquare, MessagesSquare,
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
    { label: "Setup da prospecção", hint: "Contas, metas, SDR, telefonia", to: "/setup", icon: Settings2 },
    { label: "Mensagens padrão", hint: "Biblioteca por módulo", to: "/prospect?tab=mensagens", icon: MessageSquareText },
    { label: "Formulários de captação", hint: "Entrada de leads", to: "/forms", icon: ClipboardList },
  ] },
  { title: "Canais e automação", items: [
    { label: "Integrações", hint: "WhatsApp, Instagram, telefonia", to: "/integrations", icon: Plug },
    { label: "Automações", hint: "Regras por etapa", to: "/automations", icon: Zap },
    { label: "Agentes de IA", hint: "Respostas e triagem", to: "/ai-agents", icon: Bot },
  ] },
  { title: "Plano e pagamentos", items: [
    { label: "Plano e créditos", hint: "Assinatura da plataforma", to: "/billing", icon: CreditCard },
    { label: "Financeiro", hint: "Receitas, custos e pagamentos", to: "/financial", icon: Wallet },
  ] },
  { title: "Clínica e outras áreas", items: [
    { label: "Prontuário", hint: "Registros clínicos", to: "/records", icon: FileText },
    { label: "Pacientes", hint: "Lista do CRM", to: "/crm?view=list&type=patient", icon: Users },
    { label: "CRM com funis personalizados", hint: "Funis livres por contato", to: "/crm", icon: KanbanSquare },
    { label: "Marketing", hint: "Campanhas e origem", to: "/marketing", icon: Megaphone },
    { label: "Tarefas", hint: "Lista de tarefas", to: "/tasks", icon: CheckSquare },
    { label: "Análises", hint: "Relatórios", to: "/analytics", icon: BarChart3 },
    { label: "Comunicação", hint: "Modelos e disparos", to: "/communication", icon: MessagesSquare },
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
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <header>
        <h1 className="font-heading text-xl font-bold">Configurações</h1>
        <p className="text-sm text-muted-foreground">Tudo o que se mexe de vez em quando fica aqui. O dia a dia está no menu lateral, na ordem em que o lead anda.</p>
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
