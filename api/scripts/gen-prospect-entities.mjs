// Gera base44/entities/Prospect*.jsonc (módulo Prospecção) com a MESMA regra de acesso das demais entidades
// (leitura/escrita por clínica ou master). Roda uma vez; o resultado é versionado.
//   node scripts/gen-prospect-entities.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const dir = path.join(root, "base44", "entities");
const task = fs.readFileSync(path.join(dir, "Task.jsonc"), "utf8");
// aproveita o bloco rls já existente (clinic_ids ou master) para não divergir das outras entidades
const rls = JSON.parse(task.slice(task.indexOf('"rls"') + 6).replace(/\s*}\s*$/, "").replace(/,\s*$/, ""));

const T = (title) => ({ type: "string", title });
const N = (title) => ({ type: "number", title });
const B = (title) => ({ type: "boolean", title });
const J = (title) => ({ type: "object", title });
const A = (title) => ({ type: "array", items: {}, title });

const defs = {
  ProspectLead: {
    required: ["clinic_id"],
    props: {
      clinic_id: T("Clínica"), handle: T("Instagram (@, sem arroba)"), name: T("Primeiro nome"), full_name: T("Nome completo"),
      specialty: T("Especialidade"), area: T("Área"), city: T("Cidade"), phase: T("Fase (Instagram)"), icp: T("ICP"),
      source_type: T("Origem (tipo)"), source_detail: T("Origem (detalhe)"), approach: T("Abordagem"), accounts: A("Contas do Instagram"),
      validated_at: T("Validado em"), whatsapp: T("WhatsApp (wa.me)"), notes: T("Notas"), next_action: T("Próxima ação"), next_date: T("Próxima data"),
      last_interaction: T("Última interação"), stopped_at: T("Parou em"), dm_title: T("Título no direct"), evidence: T("Evidência"),
      followers: N("Seguidores"), hooks: T("Ganchos"), proposed_message: T("Mensagem proposta"), ex_student: B("Ex-aluno"),
      mentee_note: T("Mentorado (nota)"), duplicate_of: T("Duplicado de"), reason: T("Motivo"), ig_informed: T("Instagram informado"),
      contact_id: T("Contato no CRM"),
      last_out_date: T("Última mensagem nossa (data)"), last_in_date: T("Última resposta dele (data)"), touch_count: N("Qtde de toques"), last_speaker: T("Quem falou por último (us|lead)"),
      sdr_stage: T("SDR · etapa"), sdr_origin: T("SDR · origem"), sdr_score: T("SDR · score"), sdr_closer: T("SDR · closer"),
      sdr_product: T("SDR · produto"), sdr_phone: T("SDR · telefone"), sdr_entry_date: T("SDR · entrada"), sdr_cadence_start: T("SDR · início da cadência"),
      sdr_step: N("SDR · passo da cadência"), sdr_waiting: B("SDR · aguardando resposta"), sdr_next_action: T("SDR · próxima ação"),
      sdr_next_date: T("SDR · próxima data"), sdr_last_speaker: T("SDR · última fala (quem)"), sdr_last_speech_date: T("SDR · última fala (data)"),
      sdr_meeting_date: T("SDR · reunião (data)"), sdr_meeting: J("SDR · reunião"), sdr_form: J("SDR · formulário"),
      sdr_qualification: J("SDR · qualificação"), sdr_labels: A("SDR · etiquetas"), sdr_notes: T("SDR · notas"), sdr_extra: J("SDR · outros"),
    },
  },
  ProspectTouch: {
    required: ["clinic_id", "lead_id", "type"],
    props: { clinic_id: T("Clínica"), lead_id: T("Lead"), type: T("Tipo"), date: T("Data"), time: T("Hora"), channel: T("Canal"), account: T("Conta"), text: T("Texto"), by_who: T("Por"), by_label: T("Por (original)") },
  },
  ProspectAnchor: {
    required: ["clinic_id"],
    props: { clinic_id: T("Clínica"), source: T("Fonte"), kind: T("Tipo"), last_dig: T("Última garimpagem"), progress: T("Até onde foi"), leads_generated: N("Leads gerados"), notes: T("Notas"), gender: T("Gênero"), cite_name: T("Nome para citar") },
  },
  ProspectMentee: {
    required: ["clinic_id"],
    props: { clinic_id: T("Clínica"), name: T("Nome"), product: T("Produto"), instagram: T("Instagram"), specialty: T("Especialidade"), source: T("Fonte"), status: T("Situação"), notes: T("Notas") },
  },
  CallQueueItem: {
    required: ["clinic_id"],
    props: {
      clinic_id: T("Clínica"), lead_id: T("Lead"), name: T("Nome"), wa: T("WhatsApp"), tel: T("Telefone"), origin: T("Origem"), closer: T("Closer"),
      priority: N("Prioridade (1 = MQL)"), status: T("Situação"), reason: T("Motivo"), next_date: T("Próxima data"), next_block: T("Próximo bloco"),
      attempts: N("Tentativas"), blocks: A("Blocos"), last: J("Última tentativa"), position: N("Ordem"), info: T("Ficha"), msg: T("Follow se não atender"), script: J("Roteiro"),
    },
  },
  CallLog: {
    required: ["clinic_id"],
    props: {
      clinic_id: T("Clínica"), queue_key: T("Item da fila"), name: T("Nome"), wa: T("WhatsApp"), origin: T("Origem"), date: T("Data"), time: T("Hora"),
      block: T("Bloco"), channel: T("Canal"), result: T("Resultado"), outcome: T("Desfecho"), note: T("Nota"), follow_pending: B("Follow pendente"),
      follow_sent: B("Follow enviado"), follow_sent_at: T("Follow enviado em"), by_who: T("Por"),
      external_id: T("Id da chamada no VOIP"), duration: N("Duração (s)"), recording_url: T("Gravação"), direction: T("Sentido (out|in)"), lead_id: T("Lead"),
    },
  },
  AgendaEvent: {
    required: ["clinic_id"],
    props: {
      clinic_id: T("Clínica"), date: T("Data"), time: T("Hora"), end_time: T("Fim"), owner: T("Agenda (dono)"), kind: T("Tipo"), title: T("Título"),
      status: T("Situação"), lead_id: T("Lead"), proposal: J("Proposta de mudança"), notes: T("Notas"), event_origin: T("Origem do evento"), synced_at: T("Sincronizado em"),
    },
  },
  DayLog: {
    required: ["clinic_id", "day"],
    props: { clinic_id: T("Clínica"), day: T("Dia"), kind: T("Área (sdr|social)"), title: T("Título"), payload: J("Conteúdo do dia") },
  },
  ProspectConfig: {
    required: ["clinic_id"],
    props: {
      clinic_id: T("Empresa"), company: J("Empresa (nome de exibição, voz, assinatura, fuso)"), accounts: A("Contas do Instagram"),
      goals: J("Metas diárias por etapa"), sequence: J("Sequência (dias entre toques, follow infinito)"), sdr: J("SDR (faixas, closers, cadência)"),
      calls: J("Ligações (blocos, limite, respiros)"), agenda: J("Agendas (donos)"), integrations: J("Integrações e automações"),
      setup: J("Progresso do assistente de configuração"),
    },
  },
  ProspectTemplate: {
    required: ["clinic_id"],
    props: {
      clinic_id: T("Empresa"), code: T("Código (AT1, M1…)"), kind: T("Tipo (msg|roteiro)"), group: T("Grupo"), channel: T("Canal (instagram|whatsapp|ligacao)"),
      name: T("Nome"), body: T("Texto (\" / \" separa as mensagens)"), sections: A("Roteiro (seções)"), phase: T("Fase indicada"),
      position: N("Ordem"), active: B("Ativa"), notes: T("Quando usar"), builtin: B("Veio da biblioteca padrão"),
    },
  },
  VoipAccount: {
    required: ["clinic_id"],
    rls: "readOnly",
    props: {
      clinic_id: T("Empresa"), provider: T("Provedor (twilio|telnyx|generic|none)"), name: T("Nome"), from_number: T("Número de saída"),
      agent_phone: T("Telefone do atendente (toca primeiro)"), account_sid: T("Identificador da conta"), public_key: T("Chave do webhook"),
      status: T("Situação"), record_calls: B("Gravar ligações"), last_event_at: T("Último evento"), last_error: T("Último erro"),
    },
  },
};

for (const [name, d] of Object.entries(defs)) {
  const readOnly = { read: rls.read, create: false, update: false, delete: false };
  const def = { name, type: "object", properties: d.props, required: d.required, rls: d.rls === "readOnly" ? readOnly : rls };
  fs.writeFileSync(path.join(dir, `${name}.jsonc`), JSON.stringify(def, null, 2) + "\n");
}
console.log("Gerado:", Object.keys(defs).join(", "));
