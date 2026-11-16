import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useClinic } from '@/lib/ClinicContext';

const allModules = ["Dashboard", "Pacientes", "Prontuário", "Agenda", "CRM", "Comunicação", "Marketing", "Financeiro", "Equipe", "Configurações", "Agentes IA", "Automações", "Prospecção"];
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
  getRolePermissions: (role) => rolePermissions[role] || blankPerms(),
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