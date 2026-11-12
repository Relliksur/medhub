import type { ServiceCtx } from './runtime.ts';

// Lembretes de agendamento (regras antigas, sem "passos"): cria tarefas para consultas que se
// aproximam. As regras no formato novo (com passos) são executadas pelo motor da função `meta`.
// Roda todo dia às 08:00 (horário de Brasília) pelo agendador e também sob demanda por um admin.

export async function runReminders(b: any, clinicId?: string) {
  const autoFilter: Record<string, unknown> = { trigger_type: 'appointment_approaching', enabled: true };
  if (clinicId) autoFilter.clinic_id = clinicId;
  const automations = (await b.entities.Automation.filter(autoFilter)).filter((a: any) => !(Array.isArray(a.steps) && a.steps.length));

  let tasksCreated = 0;
  const today = new Date();

  for (const auto of automations) {
    const daysBefore = auto.trigger_config?.days_before ?? 1;
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() + daysBefore);
    const targetStr = targetDate.toISOString().split('T')[0];

    const appointments = await b.entities.Appointment.filter({
      clinic_id: auto.clinic_id,
      date: targetStr,
      status: { $in: ['scheduled', 'confirmed'] },
    });

    const reminderTitle = auto.action_config?.task_title || 'Lembrete de agendamento';

    for (const apt of appointments) {
      // evita criar o mesmo lembrete a cada execução
      const existing = await b.entities.Task.filter({ clinic_id: auto.clinic_id, patient_id: apt.patient_id, title: reminderTitle });
      const alreadyExists = existing.some((t: any) => (t.due_date ? t.due_date.split('T')[0] : '') === targetStr);
      if (alreadyExists) continue;

      const dueDate = new Date(apt.date + 'T' + (apt.start_time || '09:00') + ':00');
      const assigneeId = auto.action_config?.assignee_id || apt.doctor_id || null;

      await b.entities.Task.create({
        clinic_id: auto.clinic_id,
        patient_id: apt.patient_id,
        title: reminderTitle,
        description: auto.action_config?.task_description || `Consulta de ${apt.patient_name || 'paciente'} em ${apt.date} às ${apt.start_time || ''}`,
        due_date: dueDate.toISOString(),
        priority: 'high',
        assignee_id: assigneeId,
        status: 'pending',
      });
      tasksCreated++;
    }

    await b.entities.Automation.update(auto.id, { runs: (auto.runs || 0) + 1 });
  }

  return { ok: true, tasks_created: tasksCreated, automations_checked: automations.length };
}

// Rota para uso manual (exige admin ou master).
export async function handleReminders(req: Request, base44: ServiceCtx): Promise<Response> {
  try {
    let user: any = null;
    try { user = await base44.auth.me(); } catch (_e) { /* sem sessão */ }
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'master') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body: any = await req.json().catch(() => ({}));
    // admin só roda para as próprias empresas; master para qualquer uma
    const ids: string[] = user.clinic_ids || user.data?.clinic_ids || [];
    const clinicId = body.clinic_id;
    if (user.role !== 'master' && (!clinicId || !ids.includes(clinicId))) return Response.json({ error: 'Forbidden' }, { status: 403 });
    return Response.json(await runReminders(base44.asServiceRole, clinicId));
  } catch (error) {
    console.error('checkAppointmentReminders error:', error);
    return Response.json({ error: 'Erro interno.' }, { status: 500 });
  }
}
