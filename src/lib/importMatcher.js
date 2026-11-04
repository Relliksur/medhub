// Fuzzy column -> CRM field matching for the spreadsheet importer.
// Pure functions, no React/DOM dependencies, so this can be unit-tested on its own.

const normalize = (str) =>
  String(str || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Built-in Contact fields the importer knows how to write to directly.
// `synonyms` are compared after normalize(), so accents/case/punctuation don't matter.
export const BUILTIN_FIELDS = [
  { key: "name", label: "Nome", required: true, synonyms: ["nome", "nome completo", "cliente", "paciente", "lead", "contato", "razao social"] },
  { key: "phone", label: "Telefone", synonyms: ["telefone", "celular", "whatsapp", "fone", "numero", "telefone celular", "contato telefonico", "tel"] },
  { key: "instagram", label: "Instagram", synonyms: ["instagram", "insta", "perfil", "usuario instagram", "handle", "arroba"] },
  { key: "email", label: "E-mail", synonyms: ["email", "e mail", "correio eletronico"] },
  { key: "type", label: "Tipo (lead/paciente)", synonyms: ["tipo", "categoria"] },
  { key: "quality", label: "Qualidade", synonyms: ["qualidade", "classificacao", "score", "nivel"] },
  { key: "tags", label: "Tags", synonyms: ["tags", "etiquetas", "marcadores", "categorias"] },
  { key: "source", label: "Origem", synonyms: ["origem", "fonte", "canal", "como conheceu"] },
  { key: "notes", label: "Observações", synonyms: ["observacoes", "observacao", "obs", "notas", "comentarios", "comentario"] },
  { key: "birth_date", label: "Data de Nascimento", synonyms: ["data de nascimento", "nascimento", "aniversario", "dob", "data nasc"] },
  { key: "owner_id", label: "Responsável (nome ou e-mail)", synonyms: ["responsavel", "vendedor", "atendente", "owner", "dono"] },
];

export { levenshtein };

export const IGNORE_FIELD = "__ignore__";
export const NEW_CUSTOM_FIELD = "__new_custom__";

/** Levenshtein distance, small-string only (column headers) — O(n*m), fine at this scale. */
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

function similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const dist = levenshtein(a, b);
  return 1 - dist / Math.max(a.length, b.length);
}

/**
 * Score how well a spreadsheet column header matches one target field.
 * Returns 0-100.
 */
// A header shorter than this can't carry enough signal for substring/fuzzy matching —
// e.g. a single-letter column "S" would otherwise "contain-match" into "score"/"saude"/etc.
// and get auto-mapped to an unrelated field. Exact matches (checked first) are unaffected.
const MIN_HEADER_LEN_FOR_FUZZY = 3;

function scoreMatch(header, field) {
  const h = normalize(header);
  if (!h) return 0;
  if (h === normalize(field.label)) return 100;
  for (const syn of field.synonyms) {
    const s = normalize(syn);
    if (!s) continue;
    if (h === s) return 95;
    if (h.length >= MIN_HEADER_LEN_FOR_FUZZY && (h.includes(s) || s.includes(h))) return 80;
  }
  if (h.length < MIN_HEADER_LEN_FOR_FUZZY) return 0;
  const labelSim = similarity(h, normalize(field.label));
  const bestSynSim = Math.max(0, ...field.synonyms.map(s => similarity(h, normalize(s))));
  const best = Math.max(labelSim, bestSynSim);
  return best >= 0.72 ? Math.round(best * 70) : 0;
}

/**
 * Build the full target field list: built-ins + the clinic's custom fields.
 * customFields: [{ name, label, type }]
 */
export function buildTargetFields(customFields = []) {
  const custom = customFields.map(cf => ({
    key: `custom:${cf.name}`,
    label: cf.label || cf.name,
    synonyms: [cf.label || "", cf.name],
    isCustom: true,
    customType: cf.type,
  }));
  return [...BUILTIN_FIELDS, ...custom];
}

/**
 * For each spreadsheet header, pick the best-scoring target field (score > threshold),
 * without letting two headers claim the same target — the higher-scoring one wins,
 * the loser falls back to being ignored (the user can still remap it by hand).
 *
 * Returns: { [headerIndex]: targetKey }  (targetKey is IGNORE_FIELD when nothing matched)
 */
export function autoMatchColumns(headers, targetFields) {
  const candidates = headers.map((header, index) => {
    const scored = targetFields
      .map(f => ({ key: f.key, score: scoreMatch(header, f) }))
      .filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score);
    return { index, scored };
  });

  // Greedy assignment: process the single best (header, field) pairs first.
  const flat = [];
  candidates.forEach(c => c.scored.forEach(s => flat.push({ index: c.index, key: s.key, score: s.score })));
  flat.sort((a, b) => b.score - a.score);

  const assignment = {};
  const takenTargets = new Set();
  const takenHeaders = new Set();
  const MIN_SCORE = 55;

  for (const { index, key, score } of flat) {
    if (score < MIN_SCORE) continue;
    if (takenHeaders.has(index) || takenTargets.has(key)) continue;
    assignment[index] = key;
    takenHeaders.add(index);
    takenTargets.add(key);
  }
  headers.forEach((_, index) => {
    if (!(index in assignment)) assignment[index] = IGNORE_FIELD;
  });
  return assignment;
}
