// Fila do dia (o que fazer agora, uma pessoa por vez) e faxina (o que ficou parado, em lote).
// Funções puras, testadas em api/test/fila-engine.test.ts.
import { adiaPatch, adiado, antes, diaUtil, efeito, noSdr } from './acoes.js';
import { addDays, nextStep, today } from './prospect.js';
import { sdrNext } from './sdr.js';

export const LIMITE = 25; // pessoas por dia
export const PARADO = 15; // dias sem ação para sair da fila e ir para a faxina

const dias = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);
const NOTA = { A: 0, B: 1, C: 2, D: 3 };

export const ORDEM = {
  hoje: { n: 0, nome: 'Reunião hoje' }, desfecho: { n: 1, nome: 'Como foi a reunião?' }, fechar: { n: 2, nome: 'Perto de fechar' }, responder: { n: 3, nome: 'Esperando a sua resposta' },
  conversa: { n: 4, nome: 'Conversa em andamento' }, novo: { n: 5, nome: 'Primeiro contato' }, cadencia: { n: 6, nome: 'Seguir a cadência' }, follow: { n: 7, nome: 'Follow-up no Instagram' },
};
const FECHAR = ['compareceu', 'negociacao', 'contrato'];
const CONVERSA = ['conversando', 'ligacao-marcada', 'no-show', 'agendado'];

/** O que esta ficha pede hoje: { lead, tipo, acao, due, atraso } ou null. */
export function pedido(l, { hoje = today(), cfg = null } = {}) {
  const sdr = noSdr(l);
  const s = sdr ? sdrNext({ ...l, sdr_stage: l.sdr_stage || 'novo' }, hoje) : nextStep(l, hoje, cfg);
  if (!s?.due || s.due > hoje || ['fi', 'inf', 'fila'].includes(s.kind)) return null; // follow infinito e ativação têm rotina própria
  const tipo = s.kind === 'reuniao' ? (s.due === hoje ? 'hoje' : 'desfecho')
    : sdr && FECHAR.includes(l.sdr_stage) ? 'fechar'
      : s.kind === 'resp' ? 'responder'
        : s.kind === 'novo' || s.kind === 'wpp' ? 'novo'
          : sdr ? (CONVERSA.includes(l.sdr_stage) ? 'conversa' : 'cadencia')
            : adiado(l) ? 'conversa' : 'follow';
  return { lead: l, tipo, acao: s.action, due: s.due, atraso: dias(s.due, hoje) };
}

// reunião sem resultado e venda quase fechada nunca "esfriam": ficam na fila até alguém dizer o que houve
const parado = (r) => r.atraso > PARADO && !['desfecho', 'fechar', 'hoje'].includes(r.tipo);
const vem = (a, b) => ORDEM[a.tipo].n - ORDEM[b.tipo].n || (NOTA[a.lead.sdr_score] ?? 9) - (NOTA[b.lead.sdr_score] ?? 9) || a.atraso - b.atraso || String(a.lead.id).localeCompare(String(b.lead.id));

/** { fila: até `limite` pessoas, depois: o que não coube, parados: vai para a faxina }. */
export function filaDoDia(leads, { hoje = today(), cfg = null, limite = LIMITE } = {}) {
  const todos = leads.map((l) => pedido(l, { hoje, cfg })).filter(Boolean);
  const vivos = todos.filter((r) => !parado(r)).sort(vem);
  // reunião de hoje e sem resultado entram sempre, mesmo com a cota do dia cumprida
  const fixos = vivos.filter((r) => ORDEM[r.tipo].n <= 1).length;
  const n = Math.max(fixos, limite);
  return { fila: vivos.slice(0, n), depois: vivos.slice(n), parados: todos.filter(parado) };
}

// ---------- faxina ----------
export const GRUPOS = [
  { id: 'reunioes', nome: 'Reuniões sem resultado', explica: 'A data passou e ninguém disse o que houve. Estas são uma a uma.', sugere: null, umaUma: true },
  { id: 'vendas', nome: 'Perto de fechar, com data vencida', explica: 'Já fizeram reunião ou estão com contrato. Também uma a uma.', sugere: null, umaUma: true },
  { id: 'responder', nome: 'Ficaram sem a sua resposta', explica: 'A pessoa falou por último há mais de 15 dias. Vale uma mensagem de retomada, aos poucos.', sugere: 'espalhar' },
  { id: 'conversas', nome: 'Conversas que esfriaram', explica: 'Estavam conversando ou com ligação marcada e pararam há mais de 15 dias.', sugere: 'espalhar' },
  { id: 'novos', nome: 'Leads novos nunca chamados', explica: 'Têm telefone e entraram há mais de 15 dias sem primeiro contato.', sugere: 'espalhar' },
  { id: 'cadencia', nome: 'Cadências que pararam', explica: 'Receberam contato no WhatsApp e a sequência não seguiu.', sugere: 'follow' },
  { id: 'instagram', nome: 'Follow-ups do Instagram atrasados', explica: 'Não responderam e passaram muito do dia do follow-up. Pelo método, seguem para o follow infinito.', sugere: 'follow' },
];
export function grupoDe(r) {
  if (r.tipo === 'desfecho') return 'reunioes';
  if (r.tipo === 'fechar') return r.atraso > 0 ? 'vendas' : null;
  return parado(r) ? { responder: 'responder', conversa: 'conversas', novo: 'novos', cadencia: 'cadencia', follow: 'instagram' }[r.tipo] : null;
}
/** Os grupos, sempre todos, com as pessoas de cada um (melhor nota e mais recente primeiro). */
export function faxina(leads, { hoje = today(), cfg = null } = {}) {
  const por = Object.fromEntries(GRUPOS.map((g) => [g.id, []]));
  for (const l of leads) { const r = pedido(l, { hoje, cfg }); const g = r && grupoDe(r); if (g) por[g].push(r); }
  return GRUPOS.map((g) => ({ ...g, linhas: por[g.id].sort(vem) }));
}

/** Quantas pessoas já têm algo marcado em cada dia daqui para a frente. */
export function cargaDe(leads, hoje = today()) {
  const m = {};
  for (const l of leads) {
    const d = adiado(l)?.ate || (noSdr(l) ? l.sdr_next_date : null);
    if (d > hoje) m[d] = (m[d] || 0) + 1;
  }
  return m;
}
/** Datas para n pessoas: no máximo `porDia` por dia útil, contando o que já está marcado. */
export function espalhar(n, hoje, porDia, carga = {}) {
  const out = []; const c = { ...carga };
  let d = diaUtil(addDays(hoje, 1));
  while (out.length < n) {
    if ((c[d] || 0) < Math.max(1, porDia)) { c[d] = (c[d] || 0) + 1; out.push(d); } else d = diaUtil(addDays(d, 1));
  }
  return out;
}

const RETOMAR = { responder: 'Retomar: a pessoa ficou sem resposta', conversas: 'Retomar a conversa', novos: 'Primeiro contato (ligar)' };
/** Um acerto para várias pessoas: { grava: [{ id, …campos }], volta: [{ id, …como estava }], ate }. */
export function lote(linhas, acao, { hoje = today(), porDia = 10, carga = {}, grupo = '', closer = '', motivo = '' } = {}) {
  const datas = acao === 'espalhar' ? espalhar(linhas.length, hoje, porDia, carga) : [];
  const grava = []; const volta = [];
  linhas.forEach((r, i) => {
    const l = r.lead;
    const patch = acao === 'espalhar' ? adiaPatch(l, datas[i], RETOMAR[grupo] || l.sdr_next_action || 'Voltar a falar', hoje)
      : acao === 'closer' ? { sdr_closer: closer.trim() }
        : efeito({ tipo: acao, lead: l, texto: motivo }, hoje).patch;
    grava.push({ id: l.id, ...patch }); volta.push({ id: l.id, ...antes(l, patch) });
  });
  return { grava, volta, ate: datas[datas.length - 1] || null };
}
