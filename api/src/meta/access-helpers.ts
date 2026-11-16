// Regras de acesso compartilhadas pelas funções do servidor (meta e prospect).

export function canAccessClinic(user: any, clinicId: string) {
  if (!user || !clinicId) return false;
  if (user.role === 'master') return true;
  const ids = user.clinic_ids || user.data?.clinic_ids || [];
  return ids.includes(clinicId);
}

export async function isClinicAdmin(b: any, user: any, clinicId: string) {
  if (!user) return false;
  if (user.role === 'master') return true;
  if (!canAccessClinic(user, clinicId)) return false;
  const email = String(user.email || '').toLowerCase();
  const rows = await b.entities.ClinicMember.filter({ organization_id: clinicId });
  return rows.some((m: any) => m.role === 'admin' && (m.user_id === user.id || String(m.email || '').toLowerCase() === email));
}

// Espelha as permissões do módulo "Comunicação" que a tela aplica: master e admin da empresa têm
// tudo; os demais dependem da função personalizada (view para ler, create para enviar).
export async function canUseInbox(b: any, user: any, clinicId: string, op: 'view' | 'create') {
  return canDo(b, user, clinicId, 'Comunicação', op);
}

// Mesma regra de usePermissions() no navegador, para qualquer módulo ("Comunicação", "Automações"…).
export async function canDo(b: any, user: any, clinicId: string, module: string, op: string) {
  if (!canAccessClinic(user, clinicId)) return false;
  if (user.role === 'master' || user.role === 'admin') return true;
  const email = String(user.email || '').toLowerCase();
  const rows = await b.entities.ClinicMember.filter({ organization_id: clinicId });
  const me = rows.find((m: any) => m.user_id === user.id || String(m.email || '').toLowerCase() === email);
  if (!me) return false;
  if (me.role === 'admin') return true;
  if (!me.custom_role_id) return false;
  const role = await b.entities.Role.get(me.custom_role_id).catch(() => null);
  return role?.clinic_id === clinicId && role?.permissions?.[module]?.[op] === true;
}

