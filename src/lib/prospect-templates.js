// Motor das mensagens padrão: preenche variáveis, separa em balões e confere as regras de cópia.
// Funções puras (sem servidor), testadas em api/test/prospect-templates.test.ts.

export const saudacao = (hora = new Date().getHours()) => (hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite');

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Variáveis que o sistema sabe preencher sozinho (entre colchetes na mensagem). */
export const VARIABLES = [
  { key: 'nome', label: '[Nome]', hint: 'Primeiro nome do lead' },
  { key: 'cidade', label: '[cidade]', hint: 'Cidade do lead' },
  { key: 'saudacao', label: '[Saudação]', hint: 'Bom dia / Boa tarde / Boa noite pela hora do envio' },
  { key: 'especialidade', label: '[especialidade]', hint: 'Especialidade do lead' },
  { key: 'rubens', label: '[Rubens]', hint: 'Nome do SDR da empresa' },
];

/**
 * Preenche o texto. `vars` = { nome, cidade, especialidade, rubens, hora }.
 * Colchetes que o sistema não sabe preencher (ex.: [gancho], [o que ele disse]) continuam no texto
 * e voltam em `missing`, para a pessoa completar antes de enviar.
 */
export function fillTemplate(body, vars = {}) {
  const map = {
    nome: vars.nome, cidade: vars.cidade || 'por aí', saudacao: saudacao(vars.hora), 'saudação': saudacao(vars.hora),
    especialidade: vars.especialidade, rubens: vars.rubens,
  };
  const missing = [];
  const text = String(body || '').replace(/\[([^\]]+)\]/g, (all, raw) => {
    const k = norm(raw);
    if (map[k]) return map[k];
    if (!missing.includes(raw)) missing.push(raw);
    return all;
  });
  // "aí em por aí" não existe: sem cidade a frase vira "por aí"
  return { text: text.replace(/ aí em por aí/gi, ' por aí'), missing };
}

/** Cada " / " vira um balão (mensagem separada). */
export const bubbles = (text) => String(text || '').split(/\s+\/\s+/).map((s) => s.trim()).filter(Boolean);

const GUILT = [
  /falta de retorno/i, /t[aá] dif[ií]cil falar/i, /n[aã]o [eé] prioridade/i, /vamos ceder sua vaga/i,
  /n[aã]o est[aá] no momento de crescer/i, /pela falta de resposta/i,
];
const PRICE = /R\$\s?\d|\bpre[çc]o\b|\bpor apenas\b|\bdesconto\b|\bparcel/i;

/**
 * Regras de cópia das skills. Devolve [{ level: 'erro'|'aviso'|'info', msg }].
 * `ctx` = { group, channel }.
 */
export function lintMessage(text, ctx = {}) {
  const out = [];
  const t = String(text || '');
  const parts = bubbles(t);
  if (!parts.length) return [{ level: 'erro', msg: 'Mensagem vazia.' }];
  if (/\s!/.test(t)) out.push({ level: 'aviso', msg: 'Há espaço antes do "!" (escreva "Oi!", não "Oi !").' });
  if ((t.match(/!/g) || []).length > 2) out.push({ level: 'aviso', msg: 'Muitos "!": use no máximo um por mensagem.' });
  if (GUILT.some((r) => r.test(t))) out.push({ level: 'erro', msg: 'Cobrança ou culpa ("falta de retorno", "vamos ceder sua vaga"…): não use em follow-up.' });
  if (PRICE.test(t)) out.push({ level: 'erro', msg: 'Nunca passe preço, condição ou desconto por mensagem: puxe para a ligação.' });
  if (/\bDra?\.?\s*\[Nome\]/i.test(t) && ctx.channel === 'instagram') out.push({ level: 'aviso', msg: 'No Instagram use o primeiro nome, sem "Dr./Dra.".' });
  const question = ['ativacao', 'mapeamento', 'followup'].includes(ctx.group);
  if (question && !/\?\s*$/.test(parts[parts.length - 1]) && !/\b(sucesso|fico à disposição)\b/i.test(t)) {
    out.push({ level: 'aviso', msg: 'Termine com uma pergunta (a mensagem precisa abrir a conversa).' });
  }
  if (ctx.group === 'direcionamento' && !/seu WhatsApp/i.test(t)) out.push({ level: 'aviso', msg: 'O direcionamento pede o WhatsApp ("Se fizer sentido, me passa seu WhatsApp…").' });
  const rest = fillTemplate(t, { nome: 'X', cidade: 'X' }).missing;
  if (rest.length) out.push({ level: 'info', msg: `Preencher antes de enviar: ${rest.map((r) => `[${r}]`).join(' ')}.` });
  return out;
}

export const hasBlockingIssue = (issues) => issues.some((i) => i.level === 'erro');

/** Troca os nomes da biblioteca padrão pelos da empresa que está sendo configurada. */
export function personalize(body, { sdr, doctor } = {}) {
  let s = String(body || '');
  if (sdr && sdr !== 'Rubens') s = s.replace(/\bRubens\b/g, sdr);
  if (doctor && doctor !== 'Adriano Scaff') s = s.replace(/Adriano Scaff/g, doctor).replace(/Dr\. Adriano/g, `Dr. ${doctor.split(' ')[0]}`);
  return s;
}

/** Linhas da biblioteca padrão que a empresa ainda não tem (pelo código). */
export function missingDefaults(defaults, existing) {
  const have = new Set((existing || []).map((t) => t.code).filter(Boolean));
  return defaults.filter((t) => !have.has(t.code));
}
