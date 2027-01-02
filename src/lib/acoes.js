// O que aconteceu com uma pessoa → o que muda na ficha. Um lugar só para a fila do dia, a faxina e o assistente.
// Funções puras, testadas em api/test/acoes.test.ts.
import { isBusinessDay } from './calls.js';
import { addDays, fmtDate, phaseAfter, today } from './prospect.js';

const digits = (v) => String(v || '').replace(/\D/g, '');
/** Telefone utilizável da pessoa (ou vazio). */
export const waOf = (l) => [l?.sdr_phone, l?.whatsapp].find((v) => digits(v).length >= 10) || '';
/** A pessoa já está no atendimento por WhatsApp/ligação (e não só no Instagram)? */
export const noSdr = (l) => l?.phase === 'sdr' || (!!l?.sdr_stage && (!l.phase || l.phase === 'whatsapp'));
export const nomeDe = (l) => l?.full_name || l?.name || (l?.handle ? `@${l.handle}` : l?.dm_title || l?.sdr_phone || 'Sem nome');
/** Por onde se fala com ela. */
export const canalDe = (l) => (waOf(l) && (noSdr(l) || l.phase === 'whatsapp') ? 'whatsapp' : 'instagram');

const FERIADOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
export const ehUtil = (d) => isBusinessDay(d) && !FERIADOS.includes(d.slice(5));
/** O próprio dia se for útil; senão o próximo (pula fim de semana e feriado nacional de data fixa). */
export function diaUtil(d) { let x = d; while (!ehUtil(x)) x = addDays(x, 1); return x; }
/** n dias úteis depois de `d`. */
export function uteis(d, n) { let x = d; for (let i = 0; i < n; i++) x = diaUtil(addDays(x, 1)); return x; }
export const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR')}`;
/** "hoje", "amanhã" ou a data. */
export const quando = (d, hoje = today()) => (d === hoje ? 'hoje' : d === addDays(hoje, 1) ? 'amanhã' : fmtDate(d));

const falaSdr = (l) => (l.sdr_last_speaker === 'lead' ? l.sdr_last_speech_date || '' : '');
/** Combinado de voltar num dia. `viu` guarda a última fala da pessoa: se ela falar de novo, o combinado perde a validade. */
export function adiaPatch(l, ate, acao, hoje = today()) {
  const extra = { ...(l.sdr_extra || {}), adiado: { ate, em: hoje, acao: acao || '', viu: { ig: l.last_in_date || '', wa: falaSdr(l) } } };
  return { sdr_extra: extra, ...(noSdr(l) ? { sdr_next_date: ate, sdr_next_action: acao || null } : {}) };
}
/** O combinado que ainda vale (ou null). */
export function adiado(l) {
  const a = l?.sdr_extra?.adiado;
  if (!a?.ate) return null;
  if (noSdr(l) && (l.sdr_next_date || '') !== a.ate) return null; // alguém já remarcou por outro caminho
  if ((l.last_in_date || '') > (a.viu?.ig || '') || falaSdr(l) > (a.viu?.wa || '')) return null; // a pessoa falou depois
  const nossa = noSdr(l) ? (l.sdr_last_speaker === 'us' ? l.sdr_last_speech_date : '') : l.last_speaker === 'us' ? l.last_out_date : '';
  return (nossa || '') > a.em && (nossa || '') >= a.ate ? null : a; // já cumprido: falamos no dia combinado ou depois
}

export const RESULTADOS = [
  { id: 'fechou', nome: 'Fechou', dias: null },
  { id: 'contrato', nome: 'Contrato enviado', dias: 1, acao: 'Acompanhar a assinatura do contrato' },
  { id: 'negociacao', nome: 'Vai pensar', dias: 2, acao: 'Retomar depois da reunião' },
  { id: 'nao-quis', nome: 'Não quis', dias: null },
];
export const RESULTADO = Object.fromEntries(RESULTADOS.map((r) => [r.id, r]));
export const TIPOS = {
  novo: 'Lead novo', falei: 'Mandei mensagem', respondeu: 'Respondeu', 'nao-atendeu': 'Liguei, não atendeu', atendeu: 'Liguei, atendeu', remarcar: 'Voltar a falar', reuniao: 'Marcar reunião',
  compareceu: 'Veio à reunião', faltou: 'Não veio à reunião', perdeu: 'Perdido', follow: 'Follow infinito', nota: 'Anotação',
};
/** Ações que pedem um dia. */
export const PEDE_DIA = ['reuniao', 'remarcar'];

const limpo = (l) => (l.sdr_extra?.adiado ? { sdr_extra: { ...l.sdr_extra, adiado: null } } : {});
// quem ainda estava só no Instagram entra no atendimento quando há ligação, WhatsApp ou reunião
const entra = (l, hoje) => (noSdr(l) ? (l.phase === 'sdr' ? {} : { phase: 'sdr' }) : { phase: 'sdr', sdr_stage: 'novo', sdr_origin: l.sdr_origin || 'social-selling', sdr_entry_date: l.sdr_entry_date || hoje });
const INICIO = ['novo', 'cadencia', 'no-show', 'follow-infinito'];

/**
 * Traduz uma ação em gravações: { patch (ficha), toque, evento (compromisso novo), fecha (o que fazer com a reunião em aberto), resumo }.
 * `a` = { tipo, lead, data, hora, texto, acao, resultado, produto, valor, closer, toque }.
 */
export function efeito(a, hoje = today()) {
  const l = a.lead;
  const texto = String(a.texto || '').trim();
  const em = (d) => quando(d, hoje);
  const volta = (base, dias, acao) => { const d = a.data || uteis(hoje, dias); return { d, patch: { ...base, ...adiaPatch({ ...l, ...base }, d, a.acao || acao, hoje) } }; };
  const stage = l.sdr_stage || 'novo';
  switch (a.tipo) {
    case 'falei': {
      if (canalDe(l) === 'instagram') {
        const type = a.toque || (['encontrado', 'validado'].includes(l.phase) ? 'msg-ativacao' : 'msg-followup');
        const phase = phaseAfter(l.phase, type);
        const base = { ...limpo(l), ...(phase !== l.phase ? { phase } : {}) };
        const v = a.data ? volta(base, 2, 'Seguir a conversa') : { patch: base };
        return { patch: v.patch, toque: { type, channel: 'instagram', text: texto }, resumo: `Registrar a mensagem no Instagram${v.d ? ` e voltar ${em(v.d)}` : ''}` };
      }
      const e = entra(l, hoje);
      const v = volta({ ...e, ...(stage === 'novo' ? { sdr_stage: 'cadencia' } : {}), sdr_waiting: true }, 2, 'Seguir a conversa');
      return { patch: v.patch, toque: { type: 'wa-followup', channel: 'whatsapp', text: texto }, resumo: `Registrar a mensagem no WhatsApp e voltar ${em(v.d)}` };
    }
    case 'respondeu': {
      const wa = canalDe(l) === 'whatsapp';
      const base = { ...limpo(l), ...(wa ? { ...entra(l, hoje), ...(INICIO.includes(stage) ? { sdr_stage: 'conversando' } : {}), sdr_waiting: false } : {}) };
      // com dia combinado, a própria resposta de hoje não pode derrubar o combinado
      const v = a.data ? volta({ ...base, ...(wa ? { sdr_last_speaker: 'lead', sdr_last_speech_date: hoje } : { last_in_date: hoje }) }, 1, 'Voltar a falar') : { patch: base };
      return { patch: v.patch, toque: { type: wa ? 'lead-respondeu' : 'resposta-lead', channel: wa ? 'whatsapp' : 'instagram', text: texto, lead: true }, resumo: v.d ? `Registrar a resposta e voltar ${em(v.d)}` : 'Registrar a resposta e pôr na frente da fila' };
    }
    case 'nao-atendeu': {
      const v = volta({ ...entra(l, hoje), ...(stage === 'novo' ? { sdr_stage: 'cadencia' } : {}) }, 1, 'Ligar de novo');
      return { patch: v.patch, toque: { type: 'lig-tentativa', channel: 'whatsapp', text: texto || 'Ligação sem atender' }, resumo: `Registrar a tentativa e ligar de novo ${em(v.d)}` };
    }
    case 'atendeu': {
      const v = volta({ ...entra(l, hoje), ...(INICIO.includes(stage) || stage === 'ligacao-marcada' ? { sdr_stage: 'conversando' } : {}) }, 2, 'Seguir a conversa');
      return { patch: v.patch, toque: { type: 'sdr-atendeu', channel: 'whatsapp', text: texto || 'Ligação atendida' }, resumo: `Registrar a ligação e voltar ${em(v.d)}` };
    }
    case 'remarcar': {
      const v = volta({}, 1, l.sdr_next_action || 'Voltar a falar');
      return { patch: v.patch, toque: texto ? { type: 'nota', channel: canalDe(l), text: texto } : null, resumo: `Voltar a falar ${em(v.d)}${a.acao ? `: ${a.acao}` : ''}` };
    }
    case 'reuniao': {
      const closer = String(a.closer || '').trim();
      const q = `${em(a.data)}${a.hora ? ` às ${a.hora}` : ''}${closer ? ` com ${closer}` : ''}`;
      return {
        patch: { ...entra(l, hoje), ...limpo(l), sdr_stage: 'agendado', sdr_meeting_date: a.data, sdr_meeting: { data: a.data, hora: a.hora || '', closer, status: 'pendente' }, sdr_next_date: a.data, sdr_next_action: 'Reunião', sdr_waiting: false, ...(closer ? { sdr_closer: closer } : {}) },
        toque: { type: 'nota', channel: 'whatsapp', text: `Reunião marcada para ${fmtDate(a.data)}${a.hora ? ` às ${a.hora}` : ''}${texto ? `. ${texto}` : ''}` },
        evento: { date: a.data, time: a.hora || undefined, owner: closer || undefined, kind: 'reuniao', title: `Reunião com ${nomeDe(l)}`, status: 'pendente' }, fecha: { status: 'reagendado', todos: true }, resumo: `Marcar reunião ${q}`,
      };
    }
    case 'compareceu': {
      const r = RESULTADO[a.resultado] || RESULTADO.negociacao;
      const valor = a.valor === '' || a.valor === undefined || a.valor === null ? null : Number(a.valor);
      const deal = { ...(l.sdr_extra?.deal || {}), ...(valor ? { value: valor } : {}), status: { fechou: 'Assinado', contrato: 'Contrato enviado', negociacao: 'Em negociação' }[r.id] || null, ...(r.id === 'fechou' ? { signed_at: hoje } : {}) };
      const extra = { ...(l.sdr_extra || {}), flow_module: r.id === 'fechou' ? 'pos' : 'vendas', adiado: null, deal, ...(r.id === 'fechou' ? { pos_col: 'onboarding' } : {}) };
      const base = {
        ...entra(l, hoje), sdr_stage: { fechou: 'venda', contrato: 'contrato', negociacao: 'negociacao', 'nao-quis': 'perdido' }[r.id], sdr_waiting: false,
        sdr_meeting_date: l.sdr_meeting_date && l.sdr_meeting_date <= hoje ? l.sdr_meeting_date : hoje, sdr_meeting: { ...(l.sdr_meeting || {}), status: 'realizado' }, ...(a.produto ? { sdr_product: a.produto } : {}), sdr_extra: extra,
      };
      const v = r.dias ? volta(base, r.dias, r.acao) : { patch: { ...base, sdr_next_date: null, sdr_next_action: null } };
      const partes = [r.nome.toLowerCase(), a.produto, valor ? reais(valor) : ''].filter(Boolean).join(', ');
      return { patch: v.patch, toque: { type: 'call-closer', channel: 'whatsapp', text: `Veio à reunião: ${partes}${texto ? `. ${texto}` : ''}` }, fecha: { status: 'realizado' }, resumo: `Veio: ${partes}${v.d ? `, voltar ${em(v.d)}` : ''}` };
    }
    case 'faltou': {
      const v = volta({ ...entra(l, hoje), sdr_stage: 'no-show', sdr_meeting: { ...(l.sdr_meeting || {}), status: 'no-show' } }, 1, 'Chamar para remarcar');
      return { patch: v.patch, toque: { type: 'nota', channel: 'whatsapp', text: `Não veio à reunião${texto ? `. ${texto}` : ''}` }, fecha: { status: 'no-show' }, resumo: `Marcar que não veio e chamar ${em(v.d)} para remarcar` };
    }
    case 'perdeu': {
      const sdr = noSdr(l);
      return { patch: { ...(sdr ? { ...entra(l, hoje), sdr_stage: 'perdido', sdr_next_date: null, sdr_next_action: null } : { phase: 'descartado' }), ...limpo(l) }, toque: { type: 'nota', channel: canalDe(l), text: `Perdido${texto ? `: ${texto}` : ''}` }, fecha: { status: 'cancelado', todos: true }, resumo: 'Marcar como perdido e tirar das filas' };
    }
    case 'follow': {
      const sdr = noSdr(l);
      return { patch: { ...(sdr ? { ...entra(l, hoje), sdr_stage: 'follow-infinito', sdr_next_date: addDays(hoje, 30), sdr_next_action: null } : { phase: 'follow-infinito' }), ...limpo(l) }, toque: texto ? { type: 'nota', channel: canalDe(l), text: texto } : null, fecha: { status: 'cancelado', todos: true }, resumo: 'Mandar para o follow infinito' };
    }
    default:
      return { patch: {}, toque: { type: 'nota', channel: canalDe(l), text: texto }, resumo: `Anotar: “${texto}”` };
  }
}

/** Como estavam os campos que a ação vai mudar: é o que permite desfazer. */
export const antes = (l, patch) => Object.fromEntries(Object.keys(patch).map((k) => [k, l[k] ?? null]));
