// Leitura do diário que as conversas gravam (OpsNote): JSON livre → blocos legíveis, na ordem do dia.
const LABELS = { obs: 'Observação', hora: 'Hora', leads: 'Leads', envios: 'Mensagens', fechamento: 'Fechamento do dia', pendente: 'Pendente', pendencias: 'Pendências', reunioesDeHoje: 'Reuniões de hoje', agendaFinanceiro: 'Agenda', referidos: 'Indicados' };
const SKIP = new Set(['data', 'hora', 'clinic_id', 'holding_id']);

/** "filaLigacoes14h" → "Fila ligações 14h"; "check0831" → "Verificação das 08:31". */
export function humanize(key) {
  if (LABELS[key]) return LABELS[key];
  const chk = /^check(\d{2})(\d{2})$/.exec(key);
  if (chk) return `Verificação das ${chk[1]}:${chk[2]}`;
  const s = String(key).replace(/[_-]+/g, ' ').replace(/([a-zà-ú])([A-Z0-9])/g, '$1 $2').replace(/\s+/g, ' ').trim().toLowerCase()
    .replace(/\bwhats app\b/g, 'WhatsApp').replace(/\bligacoes\b/g, 'ligações').replace(/\breunioes\b/g, 'reuniões').replace(/\breuniao\b/g, 'reunião').replace(/\bligacao\b/g, 'ligação').replace(/\bamanha\b/g, 'amanhã').replace(/\bpendencias\b/g, 'pendências');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const scalar = (v) => (typeof v === 'boolean' ? (v ? 'sim' : 'não') : String(v));

/** Valor qualquer → linhas { label, text, depth }. */
export function linesOf(value, label = '', depth = 0) {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) {
    if (value.every((x) => !isObj(x))) return value.length ? [{ label, text: value.map(scalar).join(' · '), depth }] : [];
    return value.flatMap((x, i) => [...(i === 0 && label ? [{ label, text: '', depth }] : []), ...linesOf(x, '', label ? depth + 1 : depth)]);
  }
  if (isObj(value)) {
    const inner = Object.entries(value).filter(([k]) => !SKIP.has(k)).flatMap(([k, v]) => linesOf(v, humanize(k), label ? depth + 1 : depth));
    return label && inner.length ? [{ label, text: '', depth }, ...inner] : inner;
  }
  return [{ label, text: scalar(value), depth }];
}

const timeOf = (key, v) => {
  const chk = /^check(\d{2})(\d{2})$/.exec(key);
  return (isObj(v) && typeof v.hora === 'string' && /^\d{1,2}[:h]\d{2}/.test(v.hora) ? v.hora.replace('h', ':').slice(0, 5).padStart(5, '0') : '') || (chk ? `${chk[1]}:${chk[2]}` : '');
};
const QUIET = /^(nada|nenhum|nenhuma|sem )/i;

/**
 * Documento do diário → { messages, entries }. `messages` são os envios (nome, texto, situação); `entries` são os demais
 * blocos em ordem de horário. `quiet` marca verificação sem novidade, para a tela mostrar recolhida.
 */
export function readDiary(data) {
  if (!isObj(data)) return { messages: [], entries: [] };
  const messages = [];
  const entries = [];
  for (const [key, v] of Object.entries(data)) {
    if (SKIP.has(key)) continue;
    if (key === 'envios' && isObj(v)) {
      for (const [id, e] of Object.entries(v)) if (isObj(e)) messages.push({ id, name: e.nome || humanize(id), text: e.texto || '', status: e.status || '', when: e.quando || e.previsto || e.hora || '' });
      continue;
    }
    const lines = linesOf(v);
    if (!lines.length) continue;
    const quiet = /^check\d{4}$/.test(key) && lines.every((l) => QUIET.test(l.text));
    entries.push({ key, title: humanize(key), time: timeOf(key, v), lines, quiet });
  }
  entries.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  return { messages, entries };
}
