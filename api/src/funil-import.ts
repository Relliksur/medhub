// Conversão dos documentos do artefato "Funil de Prospecção Médica" para as entidades do módulo Prospecção.
// Mapa de campos: docs/PROSPECCAO_MAPA_CAMPOS.md. Função pura (sem banco): devolve registros prontos para
// `runImport` (src/importer.ts), que valida, preserva ids/datas e gera o SQL.
type Rec = Record<string, any>;
export interface FunilDoc extends Rec { id: string }
export interface FunilInput {
  leads: FunilDoc[];
  ancoras?: FunilDoc[];
  mentorados?: FunilDoc[];
  fila?: FunilDoc[];
  ligacoes?: FunilDoc[];
  agenda?: FunilDoc[];
  diario?: FunilDoc[];
  diarioSocial?: FunilDoc[];
}
export interface FunilOpts {
  /** clínica (unidade de negócio) de cada lead; padrão: Med Mentory, exceto quem só tem a conta da Bonevie */
  clinics: { medmentory: string; bonevie: string };
  /** contatos do CRM já existentes (Base44), para ligar pelo Instagram/telefone */
  contacts?: { id: string; instagram?: string; phone?: string }[];
  now?: string;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const iso = (d: unknown, fallback: string): string => {
  const s = str(d);
  if (!s) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T12:00:00.000Z`;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : fallback;
};
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const igKey = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/[/?].*$/, "");
const compact = (o: Rec): Rec => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));

// "por" do toque: normaliza o autor, mantendo o texto original em by_label
export function normalizeBy(raw: unknown): string | undefined {
  const s = str(raw)?.trim();
  if (!s) return undefined;
  const l = s.toLowerCase();
  if (l.startsWith("claude")) return "claude";
  if (l.startsWith("rubens")) return "rubens";
  if (l.startsWith("equipe")) return "equipe";
  if (l === "lead") return "lead";
  if (l === "sistema") return "sistema";
  if (l.includes("adriano")) return "dr-adriano";
  return "outro";
}

// Resumo dos toques guardado no lead (a tela Hoje não precisa ler a tabela de toques)
export function summarize(toques: unknown): Rec {
  const T: Rec[] = (Array.isArray(toques) ? toques : []).filter((t) => t && t.tipo);
  const date = (t: Rec) => str(t.data);
  const out = T.filter((t) => String(t.tipo).startsWith("msg-") && date(t)).map(date as (t: Rec) => string).sort().pop();
  const inn = T.filter((t) => (t.tipo === "resposta-lead" || t.tipo === "lead-respondeu") && date(t)).map(date as (t: Rec) => string).sort().pop();
  // quem falou por último, pela ORDEM dos toques (a data sozinha não distingue o mesmo dia)
  const talk = T.filter((t) => String(t.tipo).startsWith("msg-") || t.tipo === "resposta-lead" || t.tipo === "lead-respondeu");
  const lastT = talk[talk.length - 1];
  const last_speaker = lastT ? (String(lastT.tipo).startsWith("msg-") ? "us" : "lead") : undefined;
  return compact({ last_out_date: out, last_in_date: inn, last_speaker, touch_count: T.length || undefined });
}

export function clinicOf(l: Rec, c: FunilOpts["clinics"]): string {
  const contas: string[] = Array.isArray(l.contas) ? l.contas : [];
  const onlyBonevie = contas.length > 0 && contas.every((x) => x === "bonevie.academy");
  const posGrad = l.sdr?.produto === "pos-graduacao";
  return onlyBonevie || posGrad ? c.bonevie : c.medmentory;
}

export function convertLead(d: FunilDoc, o: FunilOpts, link: { byIg: Map<string, string>; byPhone: Map<string, string> }): { lead: Rec; touches: Rec[] } {
  const now = o.now ?? new Date().toISOString();
  const clinic_id = clinicOf(d, o.clinics);
  const s: Rec = d.sdr && typeof d.sdr === "object" ? d.sdr : {};
  const handle = str(d.handle)?.replace(/^@/, "").toLowerCase();
  const phone = digits(s.telefone || d.whatsapp);
  const extraKeys = ["nomeWhatsapp", "mapeadoEm", "contatoSalvo", "fiAngulos", "motivoDesq", "naoMql", "whatsappAtivo", "msg"];
  const sdr_extra = compact(Object.fromEntries(extraKeys.map((k) => [k, s[k]])));
  const reuniao = s.reuniao && typeof s.reuniao === "object" ? s.reuniao : undefined;
  const contact_id = (handle && link.byIg.get(handle)) || (phone.length >= 8 ? link.byPhone.get(phone.slice(-8)) : undefined);

  const lead = compact({
    id: d.id, created_date: iso(d.criadoEm, now), updated_date: iso(d.atualizadoEm, now), clinic_id,
    handle, name: str(d.nome), full_name: str(d.nomeCompleto), specialty: str(d.especialidade), area: str(d.area), city: str(d.cidade),
    phase: str(d.fase), icp: str(d.icp), source_type: str(d.origemTipo), source_detail: str(d.origemDetalhe), approach: str(d.abordagem),
    accounts: Array.isArray(d.contas) ? d.contas : undefined, validated_at: str(d.validadoEm), whatsapp: str(d.whatsapp), notes: str(d.notas),
    next_action: str(d.proximaAcao), next_date: str(d.proximaData), last_interaction: str(d.ultimaInteracao), stopped_at: str(d.parouEm),
    dm_title: str(d.dmTitulo), evidence: str(d.evidencia), followers: num(d.seguidores), hooks: str(d.ganchos), proposed_message: str(d.mensagemProposta),
    ex_student: typeof d.exAluno === "boolean" ? d.exAluno : undefined, mentee_note: str(d.mentorado), duplicate_of: str(d.duplicadoDe),
    reason: str(d.motivo), ig_informed: str(d.igInformado), contact_id,
    ...summarize(d.toques),
    sdr_stage: str(s.etapa), sdr_origin: str(s.origem), sdr_score: str(s.score), sdr_closer: str(s.closer), sdr_product: str(s.produto),
    sdr_phone: phone || undefined, sdr_entry_date: str(s.entradaData), sdr_cadence_start: str(s.cadenciaInicio), sdr_step: num(s.passo),
    sdr_waiting: typeof s.aguardandoResposta === "boolean" ? s.aguardandoResposta : undefined, sdr_next_action: str(s.proximaAcao), sdr_next_date: str(s.proximaData),
    sdr_last_speaker: str(s.ultimaFala), sdr_last_speech_date: str(s.ultimaFalaData), sdr_meeting_date: str(reuniao?.data), sdr_meeting: reuniao,
    sdr_form: s.form && typeof s.form === "object" ? s.form : undefined, sdr_qualification: s.qualificacao && typeof s.qualificacao === "object" ? s.qualificacao : undefined,
    sdr_labels: Array.isArray(s.etiquetas) ? s.etiquetas : undefined, sdr_notes: str(s.notas) ?? str(d.notas_sdr),
    sdr_extra: Object.keys(sdr_extra).length ? sdr_extra : undefined,
  });

  const touches: Rec[] = [];
  (Array.isArray(d.toques) ? d.toques : []).forEach((t: Rec, i: number) => {
    const type = str(t?.tipo);
    if (!type) return;
    const date = str(t.data) ?? str(d.criadoEm);
    touches.push(compact({
      id: `${d.id}~${String(i + 1).padStart(4, "0")}`, created_date: iso(date, now), updated_date: iso(date, now), clinic_id, lead_id: d.id, type,
      date, time: str(t.hora), channel: str(t.canal), account: str(t.conta), text: str(t.texto), by_who: normalizeBy(t.por), by_label: str(t.por),
    }));
  });
  return { lead, touches };
}

const slugDate = (d: unknown, now: string) => iso(d, now);

export function convertFunil(input: FunilInput, o: FunilOpts): { entity: string; records: Rec[] }[] {
  const now = o.now ?? new Date().toISOString();
  const link = { byIg: new Map<string, string>(), byPhone: new Map<string, string>() };
  for (const c of o.contacts ?? []) {
    const ig = igKey(c.instagram);
    if (ig) link.byIg.set(ig, c.id);
    const p = digits(c.phone);
    if (p.length >= 8) link.byPhone.set(p.slice(-8), c.id);
  }
  const leads: Rec[] = [];
  const touches: Rec[] = [];
  for (const d of input.leads) {
    const r = convertLead(d, { ...o, now }, link);
    leads.push(r.lead);
    touches.push(...r.touches);
  }
  // O mesmo telefone aparece com 2 grafias (com e sem o 9): quando o id da fila/agenda não existe, acha o lead
  // `wa-` pelos 8 últimos dígitos (só se for único).
  const ids = new Set(input.leads.map((l) => l.id));
  const waTail = new Map<string, string[]>();
  for (const l of input.leads) if (l.id.startsWith("wa-")) { const t = l.id.replace(/\D/g, "").slice(-8); waTail.set(t, [...(waTail.get(t) ?? []), l.id]); }
  const resolveLead = (v: unknown): string | undefined => {
    const id = str(v);
    if (!id || ids.has(id)) return id;
    const hit = waTail.get(id.replace(/\D/g, "").slice(-8));
    return hit && hit.length === 1 ? hit[0] : id;
  };
  const med = o.clinics.medmentory;
  const base = (d: FunilDoc, created?: unknown) => ({ id: d.id, created_date: iso(created ?? d.criadoEm ?? d.data, now), updated_date: iso(d.atualizadoEm ?? d.sincronizadoEm ?? created ?? d.data, now), clinic_id: med });

  const ancoras = (input.ancoras ?? []).map((d) => compact({ ...base(d), source: str(d.fonte), kind: str(d.tipo), last_dig: str(d.ultimaGarimpagem), progress: str(d.progresso), leads_generated: num(d.leadsGerados), notes: str(d.notas), gender: str(d.genero), cite_name: str(d.nomeCitar) }));
  const mentorados = (input.mentorados ?? []).map((d) => compact({ ...base(d), name: str(d.nome), product: str(d.produto), instagram: str(d.instagram), specialty: str(d.especialidade), source: str(d.fonte), status: str(d.status), notes: str(d.notas) }));
  const fila = (input.fila ?? []).map((d) => compact({ ...base(d, d.atualizadoEm), lead_id: resolveLead(d.leadId), name: str(d.nome), wa: str(d.wa), tel: str(d.tel), origin: str(d.origem), closer: str(d.closer), priority: num(d.prioridade), status: str(d.status), reason: str(d.motivo), next_date: str(d.proxData), next_block: str(d.proxBloco), attempts: num(d.tentativas), blocks: Array.isArray(d.blocos) ? d.blocos : undefined, last: d.ultimo && typeof d.ultimo === "object" ? d.ultimo : undefined, position: num(d.ordem), info: str(d.info), msg: str(d.msg), script: d.roteiro && typeof d.roteiro === "object" ? d.roteiro : undefined }));
  const ligacoes = (input.ligacoes ?? []).map((d) => compact({ ...base(d, d.data), queue_key: str(d.key), name: str(d.nome), wa: str(d.wa), origin: str(d.origem), date: str(d.data), time: str(d.hora), block: str(d.bloco), channel: str(d.canal), result: str(d.resultado), outcome: str(d.desfecho), note: str(d.nota), follow_pending: typeof d.followPendente === "boolean" ? d.followPendente : undefined, follow_sent: typeof d.followEnviado === "boolean" ? d.followEnviado : undefined, follow_sent_at: str(d.followEnviadoEm), by_who: str(d.por) }));
  const agenda = (input.agenda ?? []).map((d) => compact({ ...base(d, d.data), date: str(d.data), time: str(d.hora), end_time: str(d.fim), owner: str(d.dono), kind: str(d.tipo), title: str(d.titulo), status: str(d.status), lead_id: resolveLead(d.leadId), proposal: d.proposta && typeof d.proposta === "object" ? d.proposta : undefined, notes: str(d.notas), event_origin: str(d.origemEvento), synced_at: str(d.sincronizadoEm) }));
  const dayLogs = [
    ...(input.diario ?? []).map((d) => ({ d, kind: "sdr" })),
    ...(input.diarioSocial ?? []).map((d) => ({ d, kind: "social" })),
  ].map(({ d, kind }) => {
    const { data, titulo, ...rest } = d;
    return compact({ id: `${kind}-${d.id}`, created_date: slugDate(d.id, now), updated_date: slugDate(d.id, now), clinic_id: med, day: str(data) ?? d.id, kind, title: str(titulo), payload: rest });
  });

  return [
    { entity: "ProspectLead", records: leads }, { entity: "ProspectTouch", records: touches },
    { entity: "ProspectAnchor", records: ancoras }, { entity: "ProspectMentee", records: mentorados },
    { entity: "CallQueueItem", records: fila }, { entity: "CallLog", records: ligacoes },
    { entity: "AgendaEvent", records: agenda }, { entity: "DayLog", records: dayLogs },
  ].filter((x) => x.records.length > 0);
}
