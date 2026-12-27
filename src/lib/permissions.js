import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useClinic } from '@/lib/ClinicContext';

/** Módulos que podem ser liberados ou bloqueados por papel. */
export const allModules = ["Dashboard", "Pacientes", "Prontuário", "Agenda", "CRM", "Comunicação", "Financeiro", "Equipe", "Configurações", "Automações", "Prospecção"];
const ops = ["view", "create", "edit", "delete", "export"];
const crmExtras = ["create_pipeline", "create_stage", "add_lead"];

function blankPerms() {
  const m = {};
  allModules.forEach(mod => {
    m[mod] = {};
    ops.forEach(op => { m[mod][op] = false; });
    if (mod === "CRM") crmExtras.forEach(e => { m[mod][e] = false; });
  });
  return m;
}

function allTruePerms() {
  const m = {};
  allModules.forEach(mod => {
    m[mod] = {};
    ops.forEach(op => { m[mod][op] = true; });
    if (mod === "CRM") crmExtras.forEach(e => { m[mod][e] = true; });
  });
  return m;
}

function buildPerms(config) {
  const m = blankPerms();
  Object.keys(config).forEach(mod => {
    if (!m[mod]) return;
    Object.keys(config[mod]).forEach(op => { m[mod][op] = config[mod][op]; });
  });
  return m;
}

const VIEW = { view: true };
const WORK = { view: true, create: true, edit: true };
/** Papéis prontos para começar: a pessoa que administra escolhe um e ajusta. */
export const ROLE_PRESETS = [
  { name: 'Comercial', description: 'Social, atendimento e ligações: prospecta, conversa, liga e agenda.', permissions: buildPerms({ Dashboard: VIEW, 'Prospecção': WORK, 'Comunicação': WORK, Agenda: WORK, CRM: { ...WORK, add_lead: true }, Pacientes: VIEW }) },
  { name: 'Closer', description: 'Reuniões, negociação e pós-vendas.', permissions: buildPerms({ Dashboard: VIEW, 'Prospecção': WORK, 'Comunicação': WORK, Agenda: WORK, CRM: { ...WORK, add_lead: true }, Pacientes: WORK, Financeiro: VIEW }) },
  { name: 'Acompanha os resultados', description: 'Vê tudo do comercial e não altera nada.', permissions: buildPerms({ Dashboard: VIEW, 'Prospecção': VIEW, 'Comunicação': VIEW, Agenda: VIEW, CRM: VIEW, Pacientes: VIEW }) },
];

// papel criado antes de existir o módulo Prospecção: vale o que ele podia no CRM
const complete = (p) => (p && p['Prospecção'] === undefined ? { ...p, 'Prospecção': p.CRM || {} } : p);

const defaultRolePermissions = {
  Admin: allTruePerms(),
};

let rolePermissions = { ...defaultRolePermissions };
let currentRoleOverride = null; // set by the "Simular papel" preview in the sidebar
let currentUserRole = null;     // the logged-in user's real custom role (from ClinicMember.custom_role_id)
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

export const permissionsStore = {
  subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  getRolePermissions: (role) => complete(rolePermissions[role]) || blankPerms(),
  updateRolePermissions: (role, perms) => { rolePermissions = { ...rolePermissions, [role]: perms }; notify(); },
  getCurrentRoleOverride: () => currentRoleOverride,
  setCurrentRoleOverride: (role) => { currentRoleOverride = role; notify(); },
  getCurrentUserRole: () => currentUserRole,
  setCurrentUserRole: (role) => { if (role === currentUserRole) return; currentUserRole = role; notify(); },
  getRoleNames: () => Object.keys(rolePermissions),
  blankPerms,
};

export function usePermissions() {
  const { user } = useAuth();
  const { clinicRole } = useClinic();
  const [, forceUpdate] = useState({});
  useEffect(() => permissionsStore.subscribe(() => forceUpdate({})), []);

  const override = permissionsStore.getCurrentRoleOverride();
  const userRole = permissionsStore.getCurrentUserRole();
  const isAdmin = user?.role === 'admin' || user?.role === 'master' || clinicRole === 'admin';
  // Priority: role simulation > admin (full access) > the user's assigned custom role > deny-by-default
  const roleName = override || (isAdmin ? 'Admin' : userRole);
  const perms = permissionsStore.getRolePermissions(roleName);

  return {
    can: (module, action) => perms[module]?.[action] || false,
    role: roleName,
    isOverridden: !!override,
  };
}