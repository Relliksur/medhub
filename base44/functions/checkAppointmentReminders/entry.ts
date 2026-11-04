import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'master') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const clinicId = body.clinic_id;

    const b = base44.asServiceRole;

    // Load enabled appointment_approaching automations
    const autoFilter = { trigger_type: "appointment_approaching", enabled: true };
    if (clinicId) autoFilter.clinic_id = clinicId;
    // Regras no formato novo (com passos) são executadas pelo motor da função `meta` (workflow "Automações").
    const automations = (await b.entities.Automation.filter(autoFilter)).filter((a) => !(Array.isArray(a.steps) && a.steps.length));

    let tasksCreated = 0;
    const today = new Date();

    for (const auto of automations) {
      const daysBefore = auto.trigger_config?.days_before ?? 1;
      const targetDate = new Date(today);
      targetDate.setDate(targetDate.getDate() + daysBefore);
      const targetStr = targetDate.toISOString().split("T")[0];

      // Load appointments on the target date for this clinic
      const appointments = await b.entities.Appointment.filter({
        clinic_id: auto.clinic_id,
        date: targetStr,
        status: { $in: ["scheduled", "confirmed"] }
      });

      const reminderTitle = auto.action_config?.task_title || "Lembrete de agendamento";

      for (const apt of appointments) {
        // Check if a reminder task already exists for this patient + appointment date
        // to avoid creating a duplicate every time the workflow runs.
        const existing = await b.entities.Task.filter({
          clinic_id: auto.clinic_id,
          patient_id: apt.patient_id,
          title: reminderTitle,
        });

        const alreadyExists = existing.some(t => {
          const tDate = t.due_date ? t.due_date.split("T")[0] : "";
          return tDate === targetStr;
        });
        if (alreadyExists) continue;

        const dueDate = new Date(apt.date + "T" + (apt.start_time || "09:00") + ":00");
        const assigneeId = auto.action_config?.assignee_id || apt.doctor_id || null;

        await b.entities.Task.create({
          clinic_id: auto.clinic_id,
          patient_id: apt.patient_id,
          title: reminderTitle,
          description: auto.action_config?.task_description || `Consulta de ${apt.patient_name || "paciente"} em ${apt.date} às ${apt.start_time || ""}`,
          due_date: dueDate.toISOString(),
          priority: "high",
          assignee_id: assigneeId,
          status: "pending",
        });
        tasksCreated++;
      }

      // Increment run counter
      await b.entities.Automation.update(auto.id, { runs: (auto.runs || 0) + 1 });
    }

    return Response.json({ ok: true, tasks_created: tasksCreated, automations_checked: automations.length });
  } catch (error) {
    console.error("checkAppointmentReminders error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}