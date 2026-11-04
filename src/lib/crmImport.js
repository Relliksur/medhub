// Spreadsheet -> Contact import engine used by ImportLeadsModal.
// Kept separate from the component so the row-transform / batching logic is easy to
// reason about (and test) without touching React state.
import { base44 } from "@/api/base44Client";
import { formatPhone, isValidPhone } from "@/lib/phoneUtils";
import { BUILTIN_FIELDS, IGNORE_FIELD, levenshtein } from "@/lib/importMatcher";

const BATCH_SIZE = 400; // stay under the SDK's 500/request cap on bulkCreate/bulkUpdate

export function slugifyFieldName(label, existingNames = []) {
  const base = String(label || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "campo";
  let name = base;
  let i = 1;
  const taken = new Set(existingNames);
  while (taken.has(name)) name = `${base}_${i++}`;
  return name;
}

function normalizeDateStr(str) {
  if (!str) return "";
  const s = String(str).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let [, d, mo, y] = m;
    if (y.length === 2) y = `20${y}`;
    return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return "";
}

const QUALITY_MAP = { ouro: "gold", gold: "gold", prata: "silver", silver: "silver", bronze: "bronze" };
const stripAccents = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const normalizeOwnerText = (s) => stripAccents(s).replace(/\s+/g, " ");
const normalizeInstagram = (s) => String(s || "").trim().replace(/^@+/, "").toLowerCase();

// Words that show up a lot in prospecting handles but aren't part of anyone's actual name.
const HANDLE_NOISE_WORDS = [
  "dr", "dra", "doutor", "doutora", "oficial", "official", "clinica", "consultorio",
  "medico", "medica", "cirurgiao", "cirurgia", "ortopedista", "ortopedia", "pediatra",
  "cardiologista", "dermatologista", "nutricionista", "fisioterapeuta", "estetica",
  "especialista", "saude", "gineco", "ginecologista", "arritmia", "neuro", "neurologista",
  "oftalmo", "oftalmologista", "cardio", "dermato", "onco", "oncologista",
];
const titleCase = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const isHandleNoiseWord = (token) => {
  const t = stripAccents(token);
  if (!t) return true;
  if (HANDLE_NOISE_WORDS.includes(t)) return true;
  // catches near-misses like "ortpedista" (missing a letter) without a full dictionary
  return HANDLE_NOISE_WORDS.some((w) => w.length >= 5 && levenshtein(t, w) <= 1);
};

/**
 * Best-effort "readable name" from an Instagram handle, for rows where no Nome column
 * was mapped. Splits on separators, drops digits and common medical/prospecting noise
 * words (dr, dra, ortopedista, ...), and title-cases what's left. Glued names with no
 * separator (e.g. "drrubioarruda") can't be reliably split into first/last name without
 * a name dictionary, so those stay as one word — still better than the raw handle.
 */
function humanizeInstagramHandle(handle) {
  const raw = normalizeInstagram(handle);
  if (!raw) return "";

  let tokens = raw.split(/[._-]+/).filter(Boolean);
  tokens = tokens.map((t) => t.replace(/\d+/g, "")).filter(Boolean);
  tokens = tokens.map((t) => t.replace(/^(dra|dr)(?=[a-z]{3,})/, "")).filter(Boolean);

  const meaningful = tokens.filter((t) => !isHandleNoiseWord(t));
  const finalTokens = meaningful.length > 0 ? meaningful : tokens;
  if (finalTokens.length === 0) return titleCase(raw);

  return finalTokens.slice(0, 4).map(titleCase).join(" ");
}

/**
 * Match a spreadsheet "owner" value against team members by e-mail, full name, first name,
 * or (as a last resort) a first name that is a near-typo of a member's first name.
 */
function findOwnerMember(ownerRaw, members) {
  if (!ownerRaw) return null;
  const exact = members.find(
    (m) => stripAccents(m.email) === ownerRaw || normalizeOwnerText(m.display_name) === ownerRaw
  );
  if (exact) return exact;

  const firstToken = ownerRaw.split(" ")[0];
  if (!firstToken) return null;

  const firstNameExact = members.filter((m) => normalizeOwnerText(m.display_name).split(" ")[0] === firstToken);
  if (firstNameExact.length === 1) return firstNameExact[0];
  if (firstNameExact.length > 1) return null; // ambiguous, don't guess

  // Typo tolerance: allow off-by-a-couple-characters first names (e.g. "Gabiela" -> "Gabriela"),
  // but only when exactly one member is close enough — ambiguity always wins over a guess.
  const MAX_DISTANCE = Math.max(1, Math.floor(firstToken.length * 0.25));
  const near = members.filter((m) => {
    const memberFirst = normalizeOwnerText(m.display_name).split(" ")[0];
    return memberFirst && levenshtein(firstToken, memberFirst) <= MAX_DISTANCE;
  });
  return near.length === 1 ? near[0] : null;
}

/** Invert a { headerIndex: targetKey } mapping into { targetKey: headerIndex }, dropping ignored columns. */
export function invertMapping(mapping) {
  const out = {};
  Object.entries(mapping).forEach(([index, key]) => {
    if (key && key !== IGNORE_FIELD) out[key] = Number(index);
  });
  return out;
}

/**
 * Turn one spreadsheet row into a Contact-shaped payload (or an error).
 * `keyToIndex` maps target field keys ("name", "phone", "custom:foo", ...) to column indexes.
 */
export function rowToPayload(row, keyToIndex, members, defaults) {
  const val = (key) => {
    const idx = keyToIndex[key];
    return idx == null ? "" : String(row[idx] ?? "").trim();
  };

  const phoneRaw = val("phone");
  const phone = phoneRaw ? formatPhone(phoneRaw) : "";
  const instagram = normalizeInstagram(val("instagram"));
  const name = val("name") || (instagram ? humanizeInstagramHandle(instagram) : "");
  if (!name) return { valid: false, error: "Nome vazio" };
  if (phoneRaw && !isValidPhone(phone)) return { valid: false, error: `Telefone inválido: "${phoneRaw}"` };
  if (!phone && !instagram) return { valid: false, error: "Informe Telefone ou Instagram" };

  const typeRaw = stripAccents(val("type"));
  const type = typeRaw.startsWith("pac") ? "patient" : defaults.type;
  const qualityRaw = stripAccents(val("quality"));
  const quality = QUALITY_MAP[qualityRaw] || defaults.quality;
  const tags = val("tags") ? val("tags").split(/[,;|]/).map(t => t.trim()).filter(Boolean) : [];
  const source = val("source") || defaults.source || "";
  const notes = val("notes") || "";
  const birth_date = normalizeDateStr(val("birth_date"));
  const ownerRaw = normalizeOwnerText(val("owner_id"));
  const ownerMember = findOwnerMember(ownerRaw, members);

  const custom_fields = {};
  Object.keys(keyToIndex).forEach(key => {
    if (key.startsWith("custom:")) {
      const value = val(key);
      if (value !== "") custom_fields[key.slice("custom:".length)] = value;
    }
  });

  return {
    valid: true,
    payload: {
      name, phone, instagram,
      email: val("email"),
      type, quality, tags, source, notes,
      ...(birth_date ? { birth_date } : {}),
      owner_id: ownerMember?.user_id || null,
      custom_fields,
    },
  };
}

/**
 * Run the import: create new contacts / update duplicates in batches, falling back to
 * one-by-one writes for any batch that fails so a single bad row can't sink the rest.
 */
export async function runImport({ rows, keyToIndex, members, defaults, existingByPhone, existingByInstagram, clinicId, pipelineId, stageId, duplicateMode, taskTemplates = [], onProgress }) {
  const results = { created: 0, updated: 0, skipped: 0, tasksCreated: 0, errors: [] };
  const toCreate = [];
  const toUpdate = [];
  const createdContacts = [];

  rows.forEach((row, i) => {
    const { valid, error, payload } = rowToPayload(row, keyToIndex, members, defaults);
    if (!valid) {
      results.errors.push({ row: i + 2, reason: error, raw: row.join(" | ") });
      return;
    }
    const digits = payload.phone.replace(/\D/g, "");
    const existing = digits ? existingByPhone.get(digits) : (payload.instagram ? existingByInstagram.get(payload.instagram) : null);
    if (existing) {
      if (duplicateMode === "skip") { results.skipped++; return; }
      if (duplicateMode === "update") {
        toUpdate.push({
          id: existing.id,
          name: payload.name,
          email: payload.email || existing.email,
          instagram: payload.instagram || existing.instagram,
          quality: payload.quality,
          tags: payload.tags.length ? payload.tags : existing.tags,
          source: payload.source || existing.source,
          notes: payload.notes || existing.notes,
          custom_fields: { ...(existing.custom_fields || {}), ...payload.custom_fields },
          ...(payload.birth_date ? { birth_date: payload.birth_date } : {}),
        });
        return;
      }
      // duplicateMode === "create" falls through and creates a second contact on purpose.
    }
    toCreate.push({
      clinic_id: clinicId,
      pipeline_id: pipelineId,
      stage_id: stageId,
      entered_date: new Date().toISOString().split("T")[0],
      status: "active",
      history: [{ event: "Lead importado via planilha", date: new Date().toISOString(), details: "" }],
      ...payload,
    });
  });

  const total = toCreate.length + toUpdate.length;
  let done = 0;
  const report = () => onProgress?.(done, total);
  report();

  for (let i = 0; i < toCreate.length; i += BATCH_SIZE) {
    const batch = toCreate.slice(i, i + BATCH_SIZE);
    try {
      const created = await base44.entities.Contact.bulkCreate(batch);
      results.created += created.length;
      createdContacts.push(...created);
    } catch {
      for (const item of batch) {
        try { const created = await base44.entities.Contact.create(item); results.created++; createdContacts.push(created); }
        catch (err) { results.errors.push({ row: null, reason: err.message || "Falha ao criar", raw: item.name }); }
      }
    }
    done += batch.length;
    report();
  }

  // Mirror the same-as-manual-creation behavior: stamp each new lead with the pipeline's default tasks.
  if (taskTemplates.length > 0 && createdContacts.length > 0) {
    const tasksToCreate = [];
    createdContacts.forEach((contact) => {
      taskTemplates.forEach((tpl) => {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + (tpl.due_offset_days || 0));
        tasksToCreate.push({
          clinic_id: clinicId,
          lead_id: contact.id,
          template_id: tpl.id,
          title: tpl.title,
          description: tpl.description || "",
          due_date: dueDate.toISOString(),
          priority: tpl.priority || "medium",
          assignee_id: tpl.assignee_id || contact.owner_id || null,
          status: "pending",
        });
      });
    });
    for (let i = 0; i < tasksToCreate.length; i += BATCH_SIZE) {
      const batch = tasksToCreate.slice(i, i + BATCH_SIZE);
      try {
        const created = await base44.entities.Task.bulkCreate(batch);
        results.tasksCreated += created.length;
      } catch {
        for (const item of batch) {
          try { await base44.entities.Task.create(item); results.tasksCreated++; }
          catch (err) { console.error("Failed to create task from template:", err); }
        }
      }
    }
  }

  for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
    const batch = toUpdate.slice(i, i + BATCH_SIZE);
    try {
      await base44.entities.Contact.bulkUpdate(batch);
      results.updated += batch.length;
    } catch {
      for (const item of batch) {
        try { await base44.entities.Contact.update(item.id, item); results.updated++; }
        catch (err) { results.errors.push({ row: null, reason: err.message || "Falha ao atualizar", raw: item.name }); }
      }
    }
    done += batch.length;
    report();
  }

  return results;
}

/** CSV template: one column per built-in field + one per existing custom field, plus an example row. */
export function buildTemplateRows(customFields = []) {
  const headers = [...BUILTIN_FIELDS.map(f => f.label), ...customFields.map(cf => cf.label || cf.name)];
  const example = [
    "Maria Souza", "(11) 98888-7777", "maria.souza", "maria@exemplo.com", "Lead", "Bronze",
    "vip, retorno", "Instagram", "Cliente indicado por amigo", "15/03/1990", "Joana Souza",
    ...customFields.map(() => ""),
  ].slice(0, headers.length);
  return { headers, rows: [example] };
}
