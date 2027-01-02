import { BookOpenText, CalendarDays, ListChecks, ListTodo, MessagesSquare, NotebookPen, PhoneCall } from 'lucide-react';
import { MODULES, MODULE_ORDER, licenseOf } from '@/lib/flow';
import { FLOW_ICONS } from '@/components/flow/icons';

const WORK = [
  { label: 'Hoje', icon: ListTodo, path: '/', modKey: 'Dashboard', perm: 'Dashboard' },
  { label: 'Conversas', icon: MessagesSquare, path: '/inbox', modKey: 'Atendimento', perm: 'Comunicação', alt: 'Prospecção' },
  { label: 'Agenda', icon: CalendarDays, path: '/schedule', modKey: 'Agenda', perm: 'Agenda' },
];
const KNOW = [
  { label: 'Faxina', icon: ListChecks, path: '/faxina', perm: 'Prospecção' },
  { label: 'Ligações', icon: PhoneCall, path: '/ligacoes', perm: 'Prospecção' },
  { label: 'Roteiros e mensagens', icon: BookOpenText, path: '/biblioteca', perm: 'Prospecção' },
  { label: 'Diário', icon: NotebookPen, path: '/diario', perm: 'Prospecção' },
];

/** Menu de trabalho, já sem o que a empresa desligou ou o papel não pode ver. */
export function navFor({ clinic, can }) {
  const mods = clinic?.settings?.modules || {};
  const lic = licenseOf(clinic);
  const on = (k) => !k || (mods[k] !== false && (k !== 'Atendimento' || mods['Comunicação'] !== false));
  const ok = (i) => on(i.modKey) && (can(i.perm) || (i.alt && can(i.alt)));
  const flow = MODULE_ORDER.map((k) => ({ label: MODULES[k].name, short: MODULES[k].short, icon: FLOW_ICONS[MODULES[k].icon], path: MODULES[k].path, perm: MODULES[k].permKey, locked: !lic[k] })).filter((i) => can(i.perm));
  return [{ id: 'dia', label: 'Dia a dia', items: WORK.filter(ok) }, { id: 'fluxo', label: 'Fluxo comercial', items: flow }, { id: 'apoio', label: 'Mais', dobra: true, items: KNOW.filter(ok) }].filter((s) => s.items.length);
}

export const isActive = (pathname, path) => (path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`));

