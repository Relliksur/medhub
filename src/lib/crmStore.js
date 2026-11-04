import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { fireCrmEvent } from "@/lib/automations";

const defaultStagesConfig = [
  { name: "Novo Lead", order: 0, color: "#6366f1" },
  { name: "Contato Feito", order: 1, color: "#3b82f6" },
  { name: "Qualificação", order: 2, color: "#0ea5e9" },
  { name: "Proposta", order: 3, color: "#f59e0b" },
  { name: "Fechamento", order: 4, color: "#f97316" },
  { name: "Ganho", order: 5, color: "#10b981" },
];

let state = {
  contacts: [],
  customFields: [],
  pipelines: [],
  stages: {},
  taskTemplates: {},
  quickActions: [],
  loading: false,
  initialized: false,
  clinicId: null,
  holdingId: null,
};

const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

// Current user, for stamping history entries. Set from the CRM page.
let actor = null;
const histEntry = (event, details = "") => ({
  event,
  date: new Date().toISOString(),
  details,
  user_id: actor?.id || null,
  user_name: actor?.name || null,
});

const formatDate = (dateStr) => {
  if (!dateStr) return "";
  try { return new Date(dateStr).toLocaleDateString("pt-BR"); } catch { return ""; }
};

const computeDays = (dateStr) => {
  if (!dateStr) return 0;
  try { return Math.floor((Date.now() - new Date(dateStr)) / 86400000); } catch { return 0; }
};

const mapContact = (e) => ({
  ...e,
  enteredDate: formatDate(e.entered_date),
  lastContact: formatDate(e.last_contact),
  daysInStage: computeDays(e.entered_date),
  tasks: 0,
  tasksList: [],
});

const mapCustomField = (e) => ({
  id: e.id,
  name: e.field_name,
  label: e.field_label,
  type: e.field_type,
  options: e.options || [],
  required: e.required,
  show_on_card: e.show_on_card,
  order: e.order || 0,
});

// Automations run on the server (function `meta` → engine.ts): it creates tasks, moves stages, sends
// WhatsApp/Instagram/Messenger messages and handles waits. The browser only reports what happened and
// refreshes the board when the server changed something in the CRM.
const reportCrmEvent = async (type, data, persisted = null) => {
  if (!state.clinicId) return;
  try {
    if (persisted) await persisted; // the server reads the lead: let our own write land first
    const res = await fireCrmEvent(state.clinicId, type, data);
    if (res?.changed) await crmStore.refreshContacts();
  } catch (e) {
    console.error(`Failed to report ${type} to automations:`, e);
  }
};

const fireStageChangeAutomations = (contact, toStageId, persisted) => {
  if (!contact) return;
  reportCrmEvent("stage_change", { contact_id: contact.id, stage_id: toStageId }, persisted);
};

const fireTaskCompletedAutomations = (contact, task, persisted) => {
  if (!contact || !task?.template_id) return;
  reportCrmEvent("task_completed", { contact_id: contact.id, template_id: task.template_id }, persisted);
};

// When a lead's stage changes (drag on the board, cross-pipeline move, or the bulk "mover de
// etapa" action), any tasks still pending on it are considered done — the point of the task
// was to get the lead to move forward, and it just did. Each one is logged individually in
// the history so the audit trail says exactly which tasks closed and why, not just that
// "something" happened. Automatic completions never fire fireTaskCompletedAutomations, so a
// task_completed → move_stage automation can't chain into another automatic move.
const findTemplateById = (templateId) => {
  for (const templates of Object.values(state.taskTemplates)) {
    const found = templates.find(t => t.id === templateId);
    if (found) return found;
  }
  return null;
};

// Only a task that came from a template scoped to the stage being LEFT gets auto-closed —
// a manually-added task, or one from a pipeline-wide (no stage_id) template, isn't tied to
// a single stage, so it's left pending for a human to close.
const autoCompleteTaskHistory = (contact) => {
  const pendingTasks = (contact.tasksList || []).filter(t => {
    if (t.done || !t.template_id) return false;
    const tpl = findTemplateById(t.template_id);
    return !!tpl && tpl.stage_id === contact.stage_id;
  });
  const historyEntries = pendingTasks.map(t => histEntry(`Tarefa concluída automaticamente ao mudar de etapa: "${t.title}"`));
  return { pendingTasks, historyEntries };
};

// Mirrors addContact's per-stage task creation, but for a lead already in the pipeline that
// just moved into a new stage. Idempotent per template (like applyTaskTemplates), so moving
// back into a stage the lead already visited doesn't spawn a second copy of its task.
const createStageEntryTasks = async (contact, pipelineId, toStageId) => {
  const templates = (state.taskTemplates[pipelineId] || []).filter(t => t.stage_id === toStageId);
  if (templates.length === 0) return;
  const existingTemplateIds = new Set((contact.tasksList || []).map(t => t.template_id).filter(Boolean));
  const toCreate = templates.filter(tpl => !existingTemplateIds.has(tpl.id));
  if (toCreate.length === 0) return;
  const created = [];
  for (const tpl of toCreate) {
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + (tpl.due_offset_days || 0));
    try {
      const task = await base44.entities.Task.create({
        clinic_id: state.clinicId,
        lead_id: contact.id,
        template_id: tpl.id,
        stage_id: tpl.stage_id,
        title: tpl.title,
        description: tpl.description || "",
        due_date: dueDate.toISOString(),
        priority: tpl.priority || "medium",
        assignee_id: tpl.assignee_id || contact.owner_id || null,
        status: "pending",
      });
      created.push({
        id: task.id,
        title: task.title,
        description: task.description || "",
        due: task.due_date ? new Date(task.due_date).toLocaleDateString("pt-BR") : "",
        priority: task.priority || "medium",
        assignee_id: task.assignee_id || null,
        done: false,
        completed_by_name: null,
        template_id: task.template_id || null,
      });
    } catch (e) { console.error("Failed to create stage-entry task:", e); }
  }
  if (created.length > 0) {
    state = {
      ...state,
      contacts: state.contacts.map(c => (c.id === contact.id
        ? { ...c, tasksList: [...(c.tasksList || []), ...created], tasks: (c.tasksList || []).length + created.length }
        : c)),
    };
    notify();
  }
};

const persistAutoCompletedTasks = (pendingTasks) => {
  pendingTasks.forEach(t => {
    if (String(t.id).startsWith("task_")) return;
    base44.entities.Task.update(t.id, {
      status: "completed",
      completed_by_id: actor?.id || null,
      completed_by_name: actor?.name || null,
    }).catch(e => console.error("Failed to auto-complete task on stage move:", e));
  });
};

const applyTasksDoneToList = (tasksList, pendingTasks) => {
  if (pendingTasks.length === 0) return tasksList;
  const pendingIds = new Set(pendingTasks.map(t => t.id));
  return (tasksList || []).map(t => (pendingIds.has(t.id) ? { ...t, done: true, completed_by_name: actor?.name || null } : t));
};

export const crmStore = {
  subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  setActor: (user) => {
    actor = user ? { id: user.id, name: user.full_name || user.data?.display_name || user.email || "" } : null;
  },
  // Re-fetch contacts (and their tasks) + custom field definitions from the server.
  // Used after a bulk write that bypassed the optimistic in-store update paths above
  // (e.g. the spreadsheet importer), so the board reflects what actually landed in the DB.
  refreshContacts: async () => {
    if (!state.clinicId) return;
    try {
      const [rawContacts, tasks, cfDefs] = await Promise.all([
        base44.entities.Contact.filter({ clinic_id: state.clinicId }),
        base44.entities.Task.filter({ clinic_id: state.clinicId }),
        state.holdingId ? base44.entities.CustomFieldDefinition.filter({ holding_id: state.holdingId }) : Promise.resolve(null),
      ]);
      const tasksByLead = {};
      tasks.forEach(t => {
        if (!t.lead_id) return;
        if (!tasksByLead[t.lead_id]) tasksByLead[t.lead_id] = [];
        tasksByLead[t.lead_id].push({
          id: t.id, title: t.title, description: t.description || "",
          due: t.due_date ? new Date(t.due_date).toLocaleDateString("pt-BR") : "",
          priority: t.priority || "medium", assignee_id: t.assignee_id || null,
          done: t.status === "completed", completed_by_name: t.completed_by_name || null,
          template_id: t.template_id || null,
        });
      });
      const contacts = rawContacts.map(mapContact).map(c => (
        tasksByLead[c.id] ? { ...c, tasksList: tasksByLead[c.id], tasks: tasksByLead[c.id].length } : c
      ));
      state = { ...state, contacts, ...(cfDefs ? { customFields: cfDefs.map(mapCustomField) } : {}) };
      notify();
    } catch (error) {
      console.error("Failed to refresh contacts:", error);
    }
  },
  // Reflect a task status change made outside the CRM board (e.g. the Tasks page).
  markTaskStatus: (taskId, done, completedByName = null) => {
    let touched = false;
    const contacts = state.contacts.map(c => {
      if (!(c.tasksList || []).some(t => t.id === taskId)) return c;
      touched = true;
      return {
        ...c,
        tasksList: c.tasksList.map(t => (t.id === taskId ? { ...t, done, completed_by_name: done ? completedByName : null } : t)),
      };
    });
    if (touched) { state = { ...state, contacts }; notify(); }
  },
  getContacts: () => state.contacts.filter(c => !c.deleted_at),
  getTrashedContacts: () => state.contacts.filter(c => !!c.deleted_at),
  getCustomFields: () => state.customFields,
  getPipelines: () => state.pipelines,
  getStages: (pipelineId) => state.stages[pipelineId] || [],
  getTaskTemplates: (pipelineId) => state.taskTemplates[pipelineId] || [],
  getQuickActions: () => state.quickActions,
  isLoading: () => state.loading,

  initClinic: async (clinicId, holdingId) => {
    if (state.clinicId === clinicId && state.initialized) return;
    state = { ...state, loading: true, clinicId, holdingId };
    notify();

    try {
      let pipelines = (await base44.entities.Pipeline.filter({ clinic_id: clinicId })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

      if (pipelines.length === 0) {
        const defaultPipe = await base44.entities.Pipeline.create({
          clinic_id: clinicId, name: "Vendas", type: "sales", is_default: true,
        });
        pipelines = [defaultPipe];
        for (const s of defaultStagesConfig) {
          await base44.entities.PipelineStage.create({
            pipeline_id: defaultPipe.id, clinic_id: clinicId,
            name: s.name, order: s.order, color: s.color,
          });
        }
      }

      // "Triagem" is every company's default inbox: all integrations drop new leads here and
      // the operator decides which funnel each one goes to (or discards it). Created once per
      // company and pinned first; it can't be renamed or deleted (see updatePipeline/deletePipeline).
      if (!pipelines.some(p => p.is_triage)) {
        try {
          const triage = await base44.entities.Pipeline.create({
            clinic_id: clinicId, name: "Triagem", type: "custom", is_default: false, is_triage: true, order: -1,
          });
          await base44.entities.PipelineStage.create({
            pipeline_id: triage.id, clinic_id: clinicId, name: "Entrada", order: 0, color: "#94a3b8",
          });
          pipelines = [triage, ...pipelines];
        } catch (e) { console.error("Failed to create Triagem pipeline:", e); }
      }
      pipelines = [...pipelines].sort((a, b) => (b.is_triage ? 1 : 0) - (a.is_triage ? 1 : 0) || (a.order ?? 0) - (b.order ?? 0));

      const stages = {};
      for (const p of pipelines) {
        const pStages = await base44.entities.PipelineStage.filter({ pipeline_id: p.id });
        stages[p.id] = pStages.sort((a, b) => (a.order || 0) - (b.order || 0));
      }

      const contacts = (await base44.entities.Contact.filter({ clinic_id: clinicId })).map(mapContact);

      const tasks = await base44.entities.Task.filter({ clinic_id: clinicId });
      const tasksByLead = {};
      tasks.forEach(t => {
        const lid = t.lead_id;
        if (!lid) return;
        if (!tasksByLead[lid]) tasksByLead[lid] = [];
        tasksByLead[lid].push({
          id: t.id,
          title: t.title,
          description: t.description || "",
          due: t.due_date ? new Date(t.due_date).toLocaleDateString("pt-BR") : "",
          priority: t.priority || "medium",
          assignee_id: t.assignee_id || null,
          done: t.status === "completed",
          completed_by_name: t.completed_by_name || null,
          template_id: t.template_id || null,
        });
      });
      contacts.forEach(c => {
        if (tasksByLead[c.id]) {
          c.tasksList = tasksByLead[c.id];
          c.tasks = tasksByLead[c.id].length;
        }
      });

      let customFields = [];
      if (holdingId) {
        const cfDefs = await base44.entities.CustomFieldDefinition.filter({ holding_id: holdingId });
        customFields = cfDefs.map(mapCustomField);
      }

      let taskTemplates = {};
      try {
        const tplList = await base44.entities.TaskTemplate.filter({ clinic_id: clinicId });
        tplList.forEach(t => {
          if (!taskTemplates[t.pipeline_id]) taskTemplates[t.pipeline_id] = [];
          taskTemplates[t.pipeline_id].push(t);
        });
      } catch (e) { console.error("Failed to load task templates:", e); }

      let quickActions = [];
      try {
        quickActions = await base44.entities.Template.filter({ clinic_id: clinicId, category: "quick_action" });
        if (quickActions.length === 0) {
          const defaults = [
            { name: "Boas-vindas", channel: "whatsapp", description: "Mensagem de boas-vindas para novos leads", body: "Olá {nome}! Seja muito bem-vindo(a) à nossa clínica. 😊 Como podemos te ajudar hoje?" },
            { name: "Confirmar Consulta", channel: "whatsapp", description: "Confirmação de presença", body: "Olá {nome}! Passando para confirmar sua consulta. Podemos confirmar sua presença? 😊" },
            { name: "Lembrete de Retorno", channel: "whatsapp", description: "Lembrete para agendar retorno", body: "Olá {nome}! Está na hora de agendar seu retorno. Tem algum horário de preferência para essa semana?" },
            { name: "Proposta Enviada", channel: "email", description: "Acompanhamento de proposta", body: "Olá {nome},\n\nEnviamos a proposta para o tratamento solicitado. Ficamos à disposição para quaisquer dúvidas.\n\nAtenciosamente,\nEquipe da Clínica" },
            { name: "Feliz Aniversário", channel: "whatsapp", description: "Mensagem de aniversário", body: "Olá {nome}! Desejamos um feliz aniversário! 🎉 Que seu novo ano seja repleto de saúde e sorrisos." },
            { name: "Reativação de Lead", channel: "whatsapp", description: "Reativar lead que esfriou", body: "Olá {nome}! Faz um tempo que não falamos. Ainda tem interesse em prosseguir com o tratamento? Estamos com uma condição especial para você!" },
          ];
          for (const d of defaults) {
            const created = await base44.entities.Template.create({ clinic_id: clinicId, category: "quick_action", ...d });
            quickActions.push(created);
          }
        }
      } catch (e) { console.error("Failed to load quick actions:", e); }

      state = { ...state, contacts, customFields, pipelines, stages, taskTemplates, quickActions, loading: false, initialized: true };
      notify();
    } catch (error) {
      console.error("Failed to load CRM data:", error);
      state = { ...state, loading: false, initialized: true };
      notify();
    }
  },

  addContact: (contact) => {
    const tempId = `temp_${Date.now()}`;
    const tempContact = {
      ...contact,
      id: tempId,
      clinic_id: state.clinicId,
      custom_fields: contact.customFields || contact.custom_fields || {},
      enteredDate: formatDate(new Date().toISOString()),
      daysInStage: 0,
      tasks: 0,
      tasksList: [],
    };
    state = { ...state, contacts: [...state.contacts, tempContact] };
    notify();

    base44.entities.Contact.create({
      clinic_id: state.clinicId,
      name: contact.name,
      phone: contact.phone,
      instagram: contact.instagram,
      email: contact.email,
      type: contact.type || "lead",
      quality: contact.quality || "bronze",
      tags: contact.tags || [],
      source: contact.source,
      pipeline_id: contact.pipeline_id,
      stage_id: contact.stage_id,
      owner_id: contact.owner_id || null,
      custom_fields: contact.customFields || contact.custom_fields || {},
      entered_date: new Date().toISOString().split("T")[0],
      status: "active",
      history: [histEntry("Lead criado", contact.source ? `Origem: ${contact.source}` : "")],
    }).then(async created => {
      state = { ...state, contacts: state.contacts.map(c => c.id === tempId ? mapContact(created) : c) };
      notify();

      // Auto-create tasks from templates that apply here: pipeline-wide ones (no stage_id)
      // plus whichever one is scoped to the stage this lead is starting in.
      if (contact.pipeline_id) {
        const templates = (state.taskTemplates[contact.pipeline_id] || []).filter(t => !t.stage_id || t.stage_id === contact.stage_id);
        for (const tpl of templates) {
          const dueDate = new Date();
          dueDate.setDate(dueDate.getDate() + (tpl.due_offset_days || 0));
          try {
            await base44.entities.Task.create({
              clinic_id: state.clinicId,
              lead_id: created.id,
              template_id: tpl.id,
              stage_id: tpl.stage_id || null,
              title: tpl.title,
              description: tpl.description || "",
              due_date: dueDate.toISOString(),
              priority: tpl.priority || "medium",
              assignee_id: tpl.assignee_id || contact.owner_id || null,
              status: "pending",
            });
          } catch (e) { console.error("Failed to create task from template:", e); }
        }
        // Refresh tasks for this contact
        if (templates.length > 0) {
          try {
            const tasks = await base44.entities.Task.filter({ lead_id: created.id });
            const tasksList = tasks.map(t => ({
              id: t.id,
              title: t.title,
              description: t.description || "",
              due: t.due_date ? new Date(t.due_date).toLocaleDateString("pt-BR") : "",
              priority: t.priority || "medium",
              assignee_id: t.assignee_id || null,
              done: t.status === "completed",
              completed_by_name: t.completed_by_name || null,
              template_id: t.template_id || null,
            }));
            state = {
              ...state,
              contacts: state.contacts.map(c => c.id === created.id ? { ...c, tasksList, tasks: tasksList.length } : c),
            };
            notify();
          } catch (e) { console.error("Failed to refresh tasks:", e); }
        }
      }
    }).catch(error => {
      console.error("Failed to create contact:", error);
      state = { ...state, contacts: state.contacts.filter(c => c.id !== tempId) };
      notify();
    });
  },

  updateContact: (id, data) => {
    state = {
      ...state,
      contacts: state.contacts.map(c => {
        if (c.id !== id) return c;
        const merged = { ...c, ...data };
        if (data.entered_date !== undefined) {
          merged.enteredDate = formatDate(data.entered_date);
          merged.daysInStage = computeDays(data.entered_date);
        }
        return merged;
      }),
    };
    notify();

    const entityData = {};
    ["name", "phone", "instagram", "email", "type", "quality", "tags", "source", "pipeline_id", "stage_id", "custom_fields", "notes", "owner_id", "entered_date", "history"].forEach(k => {
      if (data[k] !== undefined) entityData[k] = data[k];
    });

    base44.entities.Contact.update(id, entityData).catch(error => console.error("Failed to update contact:", error));
  },

  deleteContact: (id) => {
    state = { ...state, contacts: state.contacts.filter(c => c.id !== id) };
    notify();
    if (!String(id).startsWith("temp_")) {
      base44.entities.Contact.delete(id).catch(error => console.error("Failed to delete contact:", error));
    }
  },

  deleteContacts: (ids) => {
    state = { ...state, contacts: state.contacts.filter(c => !ids.includes(c.id)) };
    notify();
    const realIds = ids.filter(id => !String(id).startsWith("temp_"));
    if (realIds.length > 0) {
      base44.entities.Contact.deleteMany({ id: { $in: realIds } }).catch(error => console.error("Failed to delete contacts:", error));
    }
  },

  moveContact: (contactId, toStageId) => {
    const contact = state.contacts.find(c => c.id === contactId);
    if (!contact || contact.stage_id === toStageId) return;
    const stageName = (state.stages[contact.pipeline_id] || []).find(s => s.id === toStageId)?.name;
    const { pendingTasks, historyEntries } = autoCompleteTaskHistory(contact);
    const history = [...(contact.history || []), histEntry(stageName ? `Movido para a etapa "${stageName}"` : "Etapa alterada"), ...historyEntries];
    state = {
      ...state,
      contacts: state.contacts.map(c => (c.id === contactId
        ? { ...c, stage_id: toStageId, daysInStage: 0, history, tasksList: applyTasksDoneToList(c.tasksList, pendingTasks) }
        : c)),
    };
    notify();
    const persisted = String(contactId).startsWith("temp_")
      ? Promise.resolve()
      : base44.entities.Contact.update(contactId, { stage_id: toStageId, history }).catch(error => console.error("Failed to move contact:", error));
    persistAutoCompletedTasks(pendingTasks);
    createStageEntryTasks(contact, contact.pipeline_id, toStageId);
    fireStageChangeAutomations(contact, toStageId, persisted);
  },

  // Move a lead to a different pipeline, landing it in that pipeline's first stage.
  // Returns false (and does nothing) if the target pipeline has no stages.
  moveContactToPipeline: (contactId, toPipelineId) => {
    const contact = state.contacts.find(c => c.id === contactId);
    if (!contact || contact.pipeline_id === toPipelineId) return false;
    const targetStages = state.stages[toPipelineId] || [];
    const firstStage = targetStages[0]?.id || null;
    if (!firstStage) {
      console.warn("moveContactToPipeline: target pipeline has no stages");
      return false;
    }
    const fromPipe = state.pipelines.find(p => p.id === contact.pipeline_id);
    const toPipe = state.pipelines.find(p => p.id === toPipelineId);
    const fromName = fromPipe?.name || "funil";
    const toName = toPipe?.name || "funil";
    // A lead leaving Triagem keeps the date it actually arrived (the form submission), so the
    // dashboard's "Hoje/Ontem" still reflects when it came in, not when someone triaged it.
    const todayStr = (fromPipe?.is_triage && contact.entered_date) ? contact.entered_date : new Date().toISOString().split("T")[0];

    // Keep the lead visible in the destination: sales funnels only show "lead",
    // post-sale funnels only show "patient". Convert the contact type to match.
    let newType = contact.type;
    if (toPipe?.type === "sales" && contact.type !== "lead") newType = "lead";
    else if (toPipe?.type === "post_sale" && contact.type !== "patient") newType = "patient";

    const { pendingTasks, historyEntries } = autoCompleteTaskHistory(contact);
    const history = [...(contact.history || []), histEntry(
      `Movido do funil "${fromName}" para "${toName}"`,
      newType !== contact.type ? `Tipo alterado para ${newType === "patient" ? "Paciente" : "Lead"}` : "",
    ), ...historyEntries];
    state = {
      ...state,
      contacts: state.contacts.map(c => (c.id === contactId
        ? { ...c, pipeline_id: toPipelineId, stage_id: firstStage, type: newType, daysInStage: 0, enteredDate: formatDate(todayStr), entered_date: todayStr, history, tasksList: applyTasksDoneToList(c.tasksList, pendingTasks) }
        : c)),
    };
    notify();
    const persisted = String(contactId).startsWith("temp_")
      ? Promise.resolve()
      : base44.entities.Contact.update(contactId, { pipeline_id: toPipelineId, stage_id: firstStage, type: newType, entered_date: todayStr, history })
        .catch(error => console.error("Failed to move contact to pipeline:", error));
    persistAutoCompletedTasks(pendingTasks);
    createStageEntryTasks(contact, toPipelineId, firstStage);
    fireStageChangeAutomations(contact, firstStage, persisted);
    return true;
  },

  addTask: (contactId, task) => {
    const tempId = `task_${Date.now()}`;
    state = {
      ...state,
      contacts: state.contacts.map(c => {
        if (c.id !== contactId) return c;
        const tasksList = [...(c.tasksList || []), { ...task, id: tempId, done: false }];
        return { ...c, tasksList, tasks: tasksList.length };
      }),
    };
    notify();

    const dueDate = (() => {
      if (!task.due || task.due === "Sem data") return new Date().toISOString();
      const m = task.due.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
      if (m) {
        const [, dd, mm, yyyy, hh, min] = m;
        return new Date(`${yyyy}-${mm}-${dd}T${hh || "23"}:${min || "59"}:00`).toISOString();
      }
      return new Date().toISOString();
    })();
    base44.entities.Task.create({
      clinic_id: state.clinicId,
      lead_id: contactId,
      title: task.title,
      description: task.description || "",
      due_date: dueDate,
      priority: task.priority || "medium",
      assignee_id: task.assignee_id || null,
      status: "pending",
    }).then(created => {
      state = {
        ...state,
        contacts: state.contacts.map(c => {
          if (c.id !== contactId) return c;
          const tasksList = (c.tasksList || []).map(t => (t.id === tempId ? { ...t, id: created.id, description: created.description, assignee_id: created.assignee_id } : t));
          return { ...c, tasksList, tasks: tasksList.length };
        }),
      };
      notify();
    }).catch(e => console.error("Failed to create task:", e));
  },

  toggleTask: (contactId, taskId) => {
    const contact = state.contacts.find(c => c.id === contactId);
    const task = contact?.tasksList?.find(t => t.id === taskId);
    if (!task) return;
    const newDone = !task.done;
    const historyAppend = newDone ? [histEntry(`Tarefa concluída: "${task.title}"`)] : [];

    state = {
      ...state,
      contacts: state.contacts.map(c => {
        if (c.id !== contactId) return c;
        const tasksList = (c.tasksList || []).map(t => t.id === taskId ? { ...t, done: newDone } : t);
        const history = historyAppend.length > 0 ? [...(c.history || []), ...historyAppend] : c.history;
        return { ...c, tasksList, tasks: tasksList.length, history };
      }),
    };
    notify();

    if (historyAppend.length > 0 && contact) {
      const updatedHistory = [...(contact.history || []), ...historyAppend];
      const persisted = base44.entities.Contact.update(contactId, { history: updatedHistory })
        .catch(e => console.error("Failed to log task completion to history:", e));
      fireTaskCompletedAutomations({ ...contact, history: updatedHistory }, task, persisted);
    }

    if (!String(taskId).startsWith("task_")) {
      base44.auth.me().then(user => {
        const userName = user?.full_name || user?.email || "";
        const updateData = {
          status: newDone ? "completed" : "pending",
          completed_by_id: newDone ? user.id : null,
          completed_by_name: newDone ? userName : null,
        };
        state = {
          ...state,
          contacts: state.contacts.map(c => {
            if (c.id !== contactId) return c;
            const tasksList = (c.tasksList || []).map(t => t.id === taskId ? { ...t, completed_by_name: newDone ? userName : null } : t);
            return { ...c, tasksList };
          }),
        };
        notify();
        base44.entities.Task.update(taskId, updateData).catch(e => console.error(e));
      }).catch(e => console.error(e));
    }
  },

  addCustomField: (field) => {
    const tempId = `cf_${Date.now()}`;
    state = { ...state, customFields: [...state.customFields, { ...field, id: tempId }] };
    notify();

    if (state.holdingId) {
      base44.entities.CustomFieldDefinition.create({
        holding_id: state.holdingId,
        entity_type: field.entity_type || "lead",
        field_name: field.name,
        field_label: field.label,
        field_type: field.type,
        options: field.options || [],
        required: field.required || false,
        show_on_card: field.show_on_card || false,
        order: field.order || 0,
      }).then(created => {
        state = { ...state, customFields: state.customFields.map(f => (f.id === tempId ? mapCustomField(created) : f)) };
        notify();
      }).catch(error => {
        console.error("Failed to create custom field:", error);
        state = { ...state, customFields: state.customFields.filter(f => f.id !== tempId) };
        notify();
      });
    }
  },

  deleteCustomField: (id) => {
    state = { ...state, customFields: state.customFields.filter(f => f.id !== id) };
    notify();
    if (!String(id).startsWith("cf_")) {
      base44.entities.CustomFieldDefinition.delete(id).catch(error => console.error("Failed to delete custom field:", error));
    }
  },

  updateCustomField: (id, data) => {
    state = { ...state, customFields: state.customFields.map(f => (f.id === id ? { ...f, ...data } : f)) };
    notify();
    const entityData = {};
    if (data.name !== undefined) entityData.field_name = data.name;
    if (data.label !== undefined) entityData.field_label = data.label;
    if (data.type !== undefined) entityData.field_type = data.type;
    if (data.options !== undefined) entityData.options = data.options;
    if (data.required !== undefined) entityData.required = data.required;
    if (!String(id).startsWith("cf_")) {
      base44.entities.CustomFieldDefinition.update(id, entityData).catch(error => console.error("Failed to update custom field:", error));
    }
  },

  addPipeline: async (name) => {
    const tempId = `pipe_${Date.now()}`;
    const newOrder = state.pipelines.length;
    state = { ...state, pipelines: [...state.pipelines, { id: tempId, name, type: "custom", order: newOrder }], stages: { ...state.stages, [tempId]: [] } };
    notify();

    try {
      const created = await base44.entities.Pipeline.create({
        clinic_id: state.clinicId, name, type: "custom", is_default: false, order: newOrder,
      });
      const { [tempId]: _, ...restStages } = state.stages;
      state = {
        ...state,
        pipelines: state.pipelines.map(p => (p.id === tempId ? created : p)),
        stages: { ...restStages, [created.id]: [] },
      };
      notify();
      return created.id;
    } catch (error) {
      console.error("Failed to create pipeline:", error);
      const { [tempId]: _, ...restStages } = state.stages;
      state = { ...state, pipelines: state.pipelines.filter(p => p.id !== tempId), stages: restStages };
      notify();
      return null;
    }
  },

  reorderPipelines: (fromIndex, toIndex) => {
    // Triagem stays pinned in the first slot: it can't be dragged, and nothing can be dropped before it.
    if (state.pipelines[fromIndex]?.is_triage) return;
    if (state.pipelines[0]?.is_triage && toIndex === 0) toIndex = 1;
    const next = [...state.pipelines];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    const reordered = next.map((p, i) => ({ ...p, order: i }));
    state = { ...state, pipelines: reordered };
    notify();
    reordered.forEach(p => {
      if (!String(p.id).startsWith("pipe_")) {
        base44.entities.Pipeline.update(p.id, { order: p.order }).catch(e => console.error("Failed to update pipeline order:", e));
      }
    });
  },

  reorderStages: (pipelineId, fromIndex, toIndex) => {
    const current = [...(state.stages[pipelineId] || [])];
    const [moved] = current.splice(fromIndex, 1);
    current.splice(toIndex, 0, moved);
    const reordered = current.map((s, i) => ({ ...s, order: i }));
    state = { ...state, stages: { ...state.stages, [pipelineId]: reordered } };
    notify();
    reordered.forEach(s => {
      if (!String(s.id).startsWith("stage_")) {
        base44.entities.PipelineStage.update(s.id, { order: s.order }).catch(e => console.error("Failed to update stage order:", e));
      }
    });
  },

  addStage: (pipelineId, stage) => {
    const tempId = `stage_${Date.now()}`;
    const tempStage = { ...stage, id: tempId, pipeline_id: pipelineId, order: (state.stages[pipelineId] || []).length };
    state = { ...state, stages: { ...state.stages, [pipelineId]: [...(state.stages[pipelineId] || []), tempStage] } };
    notify();

    base44.entities.PipelineStage.create({
      pipeline_id: pipelineId,
      clinic_id: state.clinicId,
      name: stage.name,
      order: tempStage.order,
      color: stage.color || "#6366f1",
    }).then(created => {
      state = {
        ...state,
        stages: {
          ...state.stages,
          [pipelineId]: state.stages[pipelineId].map(s => (s.id === tempId ? created : s)),
        },
      };
      notify();
      // Every stage gets its own default task, so the "lead moves stage → task closes /
      // next stage's task opens" flow always has something concrete to open and close.
      // Editable/removable afterwards like any other template via Tarefas Padrão.
      crmStore.addTaskTemplate(pipelineId, {
        title: created.name,
        stage_id: created.id,
        priority: "medium",
        due_offset_days: 1,
      });
    }).catch(error => {
      console.error("Failed to create stage:", error);
      state = { ...state, stages: { ...state.stages, [pipelineId]: state.stages[pipelineId].filter(s => s.id !== tempId) } };
      notify();
    });
  },

  updateStage: (pipelineId, stageId, data) => {
    const prevStages = state.stages[pipelineId] || [];
    state = {
      ...state,
      stages: {
        ...state.stages,
        [pipelineId]: prevStages.map(s => (s.id === stageId ? { ...s, ...data } : s)),
      },
    };
    notify();
    const entityData = {};
    if (data.name !== undefined) entityData.name = data.name;
    if (data.color !== undefined) entityData.color = data.color;
    if (!String(stageId).startsWith("stage_")) {
      base44.entities.PipelineStage.update(stageId, entityData).catch(e => console.error("Failed to update stage:", e));
    }
  },

  deleteStage: async (pipelineId, stageId, destStageId) => {
    const stageLeads = state.contacts.filter(c => c.stage_id === stageId);
    if (destStageId && stageLeads.length > 0) {
      state = {
        ...state,
        contacts: state.contacts.map(c => (c.stage_id === stageId ? { ...c, stage_id: destStageId } : c)),
      };
      notify();
      try {
        await base44.entities.Contact.updateMany({ stage_id: stageId }, { $set: { stage_id: destStageId } });
      } catch (e) { console.error("Failed to move leads:", e); }
    }
    state = {
      ...state,
      stages: {
        ...state.stages,
        [pipelineId]: (state.stages[pipelineId] || []).filter(s => s.id !== stageId),
      },
    };
    notify();
    if (!String(stageId).startsWith("stage_")) {
      base44.entities.PipelineStage.delete(stageId).catch(e => console.error("Failed to delete stage:", e));
    }
  },

  updatePipeline: (pipelineId, data) => {
    if (state.pipelines.find(p => p.id === pipelineId)?.is_triage) return;
    state = { ...state, pipelines: state.pipelines.map(p => (p.id === pipelineId ? { ...p, ...data } : p)) };
    notify();
    const entityData = {};
    if (data.name !== undefined) entityData.name = data.name;
    if (!String(pipelineId).startsWith("pipe_")) {
      base44.entities.Pipeline.update(pipelineId, entityData).catch(e => console.error("Failed to update pipeline:", e));
    }
  },

  deletePipeline: async (pipelineId, destPipelineId, destStageId) => {
    if (state.pipelines.find(p => p.id === pipelineId)?.is_triage) return;
    const pipeLeads = state.contacts.filter(c => c.pipeline_id === pipelineId);
    if (destPipelineId && destStageId && pipeLeads.length > 0) {
      state = {
        ...state,
        contacts: state.contacts.map(c => (c.pipeline_id === pipelineId ? { ...c, pipeline_id: destPipelineId, stage_id: destStageId } : c)),
      };
      notify();
      try {
        await base44.entities.Contact.updateMany({ pipeline_id: pipelineId }, { $set: { pipeline_id: destPipelineId, stage_id: destStageId } });
      } catch (e) { console.error("Failed to move leads:", e); }
    }
    const { [pipelineId]: _, ...restStages } = state.stages;
    state = {
      ...state,
      pipelines: state.pipelines.filter(p => p.id !== pipelineId),
      stages: restStages,
    };
    notify();
    if (!String(pipelineId).startsWith("pipe_")) {
      try {
        await base44.entities.PipelineStage.deleteMany({ pipeline_id: pipelineId });
      } catch (e) { console.error("Failed to delete stages:", e); }
      base44.entities.Pipeline.delete(pipelineId).catch(e => console.error("Failed to delete pipeline:", e));
    }
  },

  addTaskTemplate: (pipelineId, template) => {
    const tempId = `tpl_${Date.now()}`;
    const tempTemplate = { ...template, id: tempId, pipeline_id: pipelineId, clinic_id: state.clinicId };
    state = {
      ...state,
      taskTemplates: {
        ...state.taskTemplates,
        [pipelineId]: [...(state.taskTemplates[pipelineId] || []), tempTemplate],
      },
    };
    notify();

    base44.entities.TaskTemplate.create({
      pipeline_id: pipelineId,
      stage_id: template.stage_id || null,
      clinic_id: state.clinicId,
      title: template.title,
      description: template.description || "",
      priority: template.priority || "medium",
      due_offset_days: template.due_offset_days || 0,
      assignee_id: template.assignee_id || null,
    }).then(created => {
      state = {
        ...state,
        taskTemplates: {
          ...state.taskTemplates,
          [pipelineId]: state.taskTemplates[pipelineId].map(t => (t.id === tempId ? created : t)),
        },
      };
      notify();
    }).catch(error => {
      console.error("Failed to create task template:", error);
      state = {
        ...state,
        taskTemplates: {
          ...state.taskTemplates,
          [pipelineId]: state.taskTemplates[pipelineId].filter(t => t.id !== tempId),
        },
      };
      notify();
    });
  },

  updateTaskTemplate: (id, data) => {
    state = {
      ...state,
      taskTemplates: Object.fromEntries(
        Object.entries(state.taskTemplates).map(([pid, templates]) => [
          pid,
          templates.map(t => (t.id === id ? { ...t, ...data } : t)),
        ])
      ),
    };
    notify();
    const entityData = {};
    ["title", "description", "priority", "due_offset_days", "assignee_id", "stage_id"].forEach(k => {
      if (data[k] !== undefined) entityData[k] = data[k];
    });
    if (!String(id).startsWith("tpl_")) {
      base44.entities.TaskTemplate.update(id, entityData).catch(e => console.error(e));
    }
  },

  deleteTaskTemplate: (id) => {
    state = {
      ...state,
      taskTemplates: Object.fromEntries(
        Object.entries(state.taskTemplates).map(([pid, templates]) => [
          pid,
          templates.filter(t => t.id !== id),
        ])
      ),
    };
    notify();
    if (!String(id).startsWith("tpl_")) {
      base44.entities.TaskTemplate.delete(id).catch(e => console.error(e));
    }
  },

  /**
   * Backfill the pipeline's default tasks onto leads that don't have them yet — for leads
   * imported before a template existed, or created before this template was added.
   * Idempotent: a lead already carrying a task from a given template is skipped for that
   * template (matched by template_id, not by title, so renaming a template's title later
   * doesn't cause duplicates).
   */
  applyTaskTemplates: async (pipelineId, { stageId = null } = {}) => {
    const templates = state.taskTemplates[pipelineId] || [];
    if (templates.length === 0) return { created: 0, skipped: 0 };
    const targets = state.contacts.filter(c => {
      if (c.deleted_at) return false;
      if (c.pipeline_id !== pipelineId) return false;
      if (stageId && c.stage_id !== stageId) return false;
      return true;
    });

    let skipped = 0;
    const tasksToCreate = [];
    targets.forEach(contact => {
      const existingTemplateIds = new Set((contact.tasksList || []).map(t => t.template_id).filter(Boolean));
      const applicable = templates.filter(tpl => !tpl.stage_id || tpl.stage_id === contact.stage_id);
      applicable.forEach(tpl => {
        if (existingTemplateIds.has(tpl.id)) { skipped++; return; }
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + (tpl.due_offset_days || 0));
        tasksToCreate.push({
          clinic_id: state.clinicId,
          lead_id: contact.id,
          template_id: tpl.id,
          stage_id: tpl.stage_id || null,
          title: tpl.title,
          description: tpl.description || "",
          due_date: dueDate.toISOString(),
          priority: tpl.priority || "medium",
          assignee_id: tpl.assignee_id || contact.owner_id || null,
          status: "pending",
        });
      });
    });

    let created = 0;
    if (tasksToCreate.length > 0) {
      try {
        const createdTasks = await base44.entities.Task.bulkCreate(tasksToCreate);
        created = createdTasks.length;
      } catch {
        for (const item of tasksToCreate) {
          try { await base44.entities.Task.create(item); created++; }
          catch (e) { console.error("Failed to backfill task:", e); }
        }
      }
      await crmStore.refreshContacts();
    }
    return { created, skipped };
  },

  /**
   * Apply the same field change (+ an optional history line) to many contacts at once —
   * the engine behind the CRM list view's bulk "change owner" / "change stage" actions.
   */
  bulkUpdateContacts: async (ids, data, historyEvent = null) => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    const isStageChange = Object.prototype.hasOwnProperty.call(data, "stage_id");
    const plans = state.contacts.filter(c => idSet.has(c.id)).map(c => {
      const { pendingTasks, historyEntries } = isStageChange ? autoCompleteTaskHistory(c) : { pendingTasks: [], historyEntries: [] };
      const history = [...(c.history || []), ...(historyEvent ? [histEntry(historyEvent)] : []), ...historyEntries];
      return { contact: c, pendingTasks, history };
    });
    const planById = new Map(plans.map(p => [p.contact.id, p]));

    state = {
      ...state,
      contacts: state.contacts.map(c => {
        const plan = planById.get(c.id);
        if (!plan) return c;
        return { ...c, ...data, history: plan.history, tasksList: applyTasksDoneToList(c.tasksList, plan.pendingTasks) };
      }),
    };
    notify();

    await Promise.all(plans.map(({ contact, pendingTasks, history }) => {
      persistAutoCompletedTasks(pendingTasks);
      if (isStageChange) createStageEntryTasks(contact, data.pipeline_id || contact.pipeline_id, data.stage_id);
      return base44.entities.Contact.update(contact.id, { ...data, history })
        .catch(e => console.error("Failed to bulk-update contact:", contact.id, e));
    }));
  },

  softDeleteContacts: (ids, reason = "Movido para a lixeira") =>
    crmStore.bulkUpdateContacts(ids, { deleted_at: new Date().toISOString() }, reason),

  restoreContacts: (ids, reason = "Restaurado da lixeira") =>
    crmStore.bulkUpdateContacts(ids, { deleted_at: null }, reason),

  permanentlyDeleteContacts: (ids) => crmStore.deleteContacts(ids),

  addQuickAction: (data) => {
    const tempId = `qa_${Date.now()}`;
    const tempAction = { ...data, id: tempId, clinic_id: state.clinicId, category: "quick_action" };
    state = { ...state, quickActions: [...state.quickActions, tempAction] };
    notify();
    base44.entities.Template.create({
      clinic_id: state.clinicId,
      category: "quick_action",
      name: data.name,
      channel: data.channel,
      description: data.description || "",
      body: data.body,
    }).then(created => {
      state = { ...state, quickActions: state.quickActions.map(q => (q.id === tempId ? created : q)) };
      notify();
    }).catch(error => {
      console.error("Failed to create quick action:", error);
      state = { ...state, quickActions: state.quickActions.filter(q => q.id !== tempId) };
      notify();
    });
  },

  updateQuickAction: (id, data) => {
    state = { ...state, quickActions: state.quickActions.map(q => (q.id === id ? { ...q, ...data } : q)) };
    notify();
    const entityData = {};
    if (data.name !== undefined) entityData.name = data.name;
    if (data.channel !== undefined) entityData.channel = data.channel;
    if (data.description !== undefined) entityData.description = data.description;
    if (data.body !== undefined) entityData.body = data.body;
    if (!String(id).startsWith("qa_")) {
      base44.entities.Template.update(id, entityData).catch(e => console.error(e));
    }
  },

  deleteQuickAction: (id) => {
    state = { ...state, quickActions: state.quickActions.filter(q => q.id !== id) };
    notify();
    if (!String(id).startsWith("qa_")) {
      base44.entities.Template.delete(id).catch(e => console.error(e));
    }
  },
};

export function useCrmStore() {
  const [, forceUpdate] = useState({});
  useEffect(() => crmStore.subscribe(() => forceUpdate({})), []);
  return crmStore;
}

export function useCrmSync(selectedClinicId, holdingId) {
  useEffect(() => {
    if (selectedClinicId) {
      crmStore.initClinic(selectedClinicId, holdingId);
    }
  }, [selectedClinicId, holdingId]);
}