// Assistente por regras (sem IA paga): lê "A Ana compareceu, vai pensar. Ligar na quinta" e devolve as ações.
// Nada é gravado aqui: a tela mostra o que entendeu e a pessoa confirma. Testado em api/test/assistente.test.ts.
import { nomeDe, noSdr } from './acoes.js';
import { addDays, today } from './prospect.js';

// preserva o tamanho do texto: cada letra continua na mesma posição do original
const semAcento = (s) => Array.from(String(s || '').normalize('NFC'), (c) => { const b = c.normalize('NFD')[0].toLowerCase(); return b.length === c.length ? b : c; }).join('');
export const norm = (s) => semAcento(s).replace(/\s+/g, ' ').trim();

// ---------- datas, horas, valores, telefone ----------
const SEMANA = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const MES = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, dez: 10, quinze: 15 };
const dow = (d) => new Date(`${d}T12:00:00`).getDay();
const existe = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null; };
const proxima = (m, d, hoje) => { const y = Number(hoje.slice(0, 4)); const a = existe(y, m, d); return a && a >= hoje ? a : existe(y + 1, m, d); };

/** Primeiro dia citado no texto (sempre de hoje em diante), ou null. */
export function lerData(texto, hoje = today()) {
  const t = norm(texto);
  let m;
  if ((m = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/))) {
    if (m[3]) { const d = existe(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[2]), Number(m[1])); return d && d >= hoje ? d : null; }
    return proxima(Number(m[2]), Number(m[1]), hoje);
  }
  if ((m = t.match(new RegExp(`\\b(\\d{1,2}) de (${Object.keys(MES).join('|')})\\b`)))) return proxima(MES[m[2]], Number(m[1]), hoje);
  if (/\bdepois de amanha\b/.test(t)) return addDays(hoje, 2);
  if (/\bamanha\b/.test(t)) return addDays(hoje, 1);
  if ((m = t.match(/\b(?:daqui(?: a)?|em|dentro de) (\d{1,2}|[a-z]+) (dias?|semanas?|mes|meses)\b/))) {
    const n = Number(m[1]) || NUM[m[1]];
    if (n) return addDays(hoje, n * (m[2].startsWith('dia') ? 1 : m[2].startsWith('sem') ? 7 : 30));
  }
  if ((m = t.match(/\bdia (\d{1,2})\b/))) {
    const [y, mm] = hoje.split('-').map(Number);
    for (let i = 0; i < 3; i++) { const d = existe(y + Math.floor((mm - 1 + i) / 12), ((mm - 1 + i) % 12) + 1, Number(m[1])); if (d && d >= hoje) return d; }
  }
  for (const x of t.matchAll(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?\b(?! (?:vez|reuniao|ligacao|tentativa|conversa|parcela|mensagem))/g)) {
    return addDays(hoje, ((SEMANA[x[1]] - dow(hoje) + 7) % 7) || 7);
  }
  if (/\b(semana que vem|proxima semana)\b/.test(t)) return addDays(hoje, ((1 - dow(hoje) + 7) % 7) || 7);
  if (/\b(mes que vem|proximo mes)\b/.test(t)) return addDays(hoje, 30);
  return /\bhoje\b/.test(t) ? hoje : null;
}

/** "14h30", "às 9", "às 3 da tarde" → "HH:MM" (ou ''). */
export function lerHora(texto) {
  const t = norm(texto);
  if (/\bmeio[- ]dia\b/.test(t)) return '12:00';
  const m = t.match(/\b(\d{1,2})(?:h|:)(\d{2})\b/) || t.match(/\b(\d{1,2}) ?(?:h|hs|hrs|horas?)\b/) || t.match(/\bas (\d{1,2})\b(?![/-]|,?\d)/);
  if (!m) return '';
  let h = Number(m[1]); const min = Number(m[2] || (/ e meia\b/.test(t.slice(m.index + m[0].length, m.index + m[0].length + 8)) ? 30 : 0));
  if (h > 23 || min > 59) return '';
  if (h < 12 && /\bda (tarde|noite)\b/.test(t)) h += 12;
  else if (h < 7 && !/\bda manha\b/.test(t)) h += 12; // ninguém marca reunião às 3 da madrugada
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

const num = (s) => Number(s.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
/** "25 mil", "25k", "R$ 12.997", "12.997 reais" → número (ou null). */
export function lerValor(texto) {
  const t = norm(texto);
  const m = t.match(/(?:r\$ ?)?\b(\d+(?:[.,]\d+)?) ?(?:mil|k)\b/);
  if (m) return Math.round(num(m[1]) * 1000);
  const r = t.match(/r\$ ?(\d[\d.]*(?:,\d{1,2})?)/) || t.match(/\b(\d[\d.]*(?:,\d{1,2})?) reais\b/) || t.match(/\bpor (\d{1,3}(?:\.\d{3})+(?:,\d{2})?)\b/);
  return r ? num(r[1].replace(/\.$/, '')) : null;
}

/** Telefone brasileiro com DDD, só dígitos e com 55 (ou ''). */
export function lerTelefone(texto) {
  for (const m of String(texto || '').matchAll(/\+?\d[\d\s().-]{8,}\d/g)) {
    const d = m[0].replace(/\D/g, '');
    if (d.length === 10 || d.length === 11) return `55${d}`;
    if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  }
  return '';
}

// ---------- pessoas ----------
const TITULO = new Set(['dr', 'dra', 'doutor', 'doutora', 'prof', 'professor', 'professora', 'sr', 'sra']);
const LIGA = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
// palavras do dia a dia que também podem abrir o nome de uma ficha (clínica, perfil): nunca valem sozinhas
const COMUM = new Set(['clinica', 'instituto', 'consultorio', 'centro', 'grupo', 'hospital', 'medico', 'medica', 'lead', 'reuniao', 'contrato', 'proposta', 'mentoria', 'imersao', 'agenda', 'domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'amanha', 'hoje', 'ontem', 'mensagem', 'ligacao', 'ligar', 'whatsapp', 'instagram', 'vai', 'nao', 'que', 'com', 'para', 'por', 'ela', 'ele', 'meu', 'minha', 'saude', 'vida', 'sem', 'nome', 'marco', 'abril', 'maio']);
const palavras = (s) => [...semAcento(s).matchAll(/[a-z0-9_]+(?:\.[a-z0-9_]+)*/g)].map((m) => ({ t: m[0], i: m.index, f: m.index + m[0].length }));
const partesDe = (l) => palavras(l.full_name || l.name || '').map((x) => x.t).filter((x) => !TITULO.has(x) && !LIGA.has(x) && x.length > 1);

/** Índice das fichas por nome e @: monta uma vez e serve para várias frases. */
export function indice(leads) {
  const por = new Map();
  const poe = (k, v) => { const a = por.get(k); if (a) a.push(v); else por.set(k, [v]); };
  for (const l of leads) {
    if (['duplicado', 'nao-lead'].includes(l.phase)) continue;
    const p = partesDe(l);
    p.forEach((t, j) => poe(t, { l, p, j }));
    if (l.handle) poe(`@${semAcento(l.handle)}`, { l, p: [], j: 0 });
  }
  return por;
}
const peso = (l) => (noSdr(l) && !['perdido', 'desqualificado', 'follow-infinito'].includes(l.sdr_stage) ? 0 : ['descartado', 'bloqueado', 'recusou'].includes(l.phase) || ['perdido', 'desqualificado'].includes(l.sdr_stage) ? 2 : 1);
const recente = (l) => l.last_interaction || l.sdr_last_speech_date || l.last_out_date || '';

/** Pessoas citadas no texto: [{ i, f, lead, outros, incerto }], na ordem em que aparecem. */
export function pessoasEm(texto, idx) {
  const ps = palavras(texto); const out = [];
  const maiuscula = (x) => /\p{Lu}/u.test(texto[x.i]);
  for (let k = 0; k < ps.length; k++) {
    const w = ps[k];
    const arroba = texto[w.i - 1] === '@' ? idx.get(`@${w.t}`) : null;
    if (arroba) { out.push({ i: w.i - 1, f: w.f, lead: arroba[0].l, outros: arroba.slice(1).map((x) => x.l), incerto: arroba.length > 1 }); continue; }
    if (TITULO.has(w.t) || LIGA.has(w.t) || w.t.length < 3) continue;
    const ant = ps[k - 1]?.t; const titulo = TITULO.has(ant);
    const cands = (idx.get(w.t) || []).filter((c) => c.j === 0 || titulo);
    if (!cands.length) continue;
    let best = 0; let fim = w.f; let casou = new Map(); let ult = k;
    for (const c of cands) {
      let j = c.j + 1; let n = 1; let f = w.f; let q = k; let x = k + 1;
      while (x < ps.length) {
        if (LIGA.has(ps[x].t)) { x++; continue; }
        const at = c.p.indexOf(ps[x].t, j);
        if (at < 0 || /[.!?;,\n]/.test(texto.slice(f, ps[x].i))) break;
        n++; j = at + 1; f = ps[x].f; q = x; x++;
      }
      if (n > best) { best = n; fim = f; ult = q; casou = new Map([[c.l.id, c.l]]); } else if (n === best) casou.set(c.l.id, c.l);
    }
    // um nome solto só vale se tiver cara de nome: maiúscula, título ou artigo/preposição antes
    const cara = maiuscula(w) || titulo || ['o', 'a', 'com', 'para', 'pra', 'pro', 'do', 'da', 'ao', 'dona', 'seu'].includes(ant) || k === 0;
    if (best === 1 && (COMUM.has(w.t) || !cara)) continue;
    const ls = [...casou.values()].sort((a, b) => peso(a) - peso(b) || recente(b).localeCompare(recente(a)) || nomeDe(a).localeCompare(nomeDe(b)));
    // veio um sobrenome que não é desta ficha ("Ana Beatriz" e só existe "Ana Souza")
    const prox = ps[ult + 1]; const sobra = prox && maiuscula(prox) && /^ $/.test(texto.slice(fim, prox.i)) && !COMUM.has(prox.t) && !TITULO.has(prox.t);
    out.push({ i: titulo ? ps[k - 1].i : w.i, f: fim, lead: ls[0], outros: ls.slice(1, 30), incerto: ls.length > 1 || !!sobra });
    k = ult;
  }
  return out;
}

// ---------- intenções ----------
const FUTURO = /\b(ligar|chamar|voltar|retomar|retornar|falar|cobrar|lembrar|mandar|enviar|confirmar|acompanhar|procurar)\b/;
const FAZER = { ligar: 'Ligar', chamar: 'Chamar', voltar: 'Voltar a falar', retomar: 'Retomar a conversa', retornar: 'Retornar', falar: 'Falar', cobrar: 'Cobrar a resposta', lembrar: 'Lembrar', mandar: 'Mandar mensagem', enviar: 'Mandar mensagem', confirmar: 'Confirmar', acompanhar: 'Acompanhar', procurar: 'Procurar' };
const teveReuniao = (l, hoje) => !!l && (['compareceu', 'negociacao', 'contrato'].includes(l.sdr_stage) || (l.sdr_stage === 'agendado' && l.sdr_meeting_date && l.sdr_meeting_date <= hoje));

/** O que a frase diz que aconteceu: { tipo, resultado? } ou null. */
export function detectar(frase, { lead = null, hoje = today() } = {}) {
  const t = norm(frase);
  const ha = (r) => r.test(t);
  if (ha(/^(por favor )?(anota|anote|anotar|observacao|obs|nota|registra que|registre que)\b/)) return { tipo: 'nota' };
  if (ha(/\bfollow[- ]?(up)? infinito\b/)) return { tipo: 'follow' };
  if (ha(/\bnao (veio|vieram|compareceu|compareceram|apareceu|apareceram|entrou na|entraram na)\b|\bfaltou\b|\bfaltaram\b|\bno[- ]?show\b|\b(deu|levei) (o |um )?(bolo|cano)\b/)) return { tipo: 'faltou' };
  const recusa = ha(/\bnao (quis|quer|quiseram|querem|tem interesse|vai fechar|vai querer|topou|aceitou)\b|\bdesistiu\b|\bdesistiram\b|\bsem interesse\b|\brecusou\b|\bperdemos\b|\b(marca|marcar|deu) (como )?perdid[oa]\b/);
  const presente = ha(/\b(compareceu|compareceram|participou|participaram|fez a (reuniao|call)|fizemos a (reuniao|call)|entrou na (reuniao|call)|tive a? ?(reuniao|call))\b|\b(veio|vieram)\b(?! (falar|perguntar|me|do|da|de|pelo|pela))|\breuniao (com .{2,40} )?(foi|aconteceu|rolou)\b/);
  if (recusa) return presente || teveReuniao(lead, hoje) ? { tipo: 'compareceu', resultado: 'nao-quis' } : { tipo: 'perdeu' };
  const naoFechou = ha(/\b(nao|ainda nao) (fechou|assinou|comprou|pagou|fecharam)\b/);
  const fechou = !naoFechou && ha(/\b(assinou|assinaram|comprou|compraram|fechamos|vendi)\b|\bfech(ou|aram)\b(?! (o|a|os|as|seu|sua|uma?|no|na) (seu |sua |novo |nova )?(consultorio|clinica|agenda|porta|convenio|hospital|parceria|unidade|mes))|\bpagou (a|o|tudo|entrada|sinal)\b/);
  if (fechou) return { tipo: 'compareceu', resultado: 'fechou' };
  if (ha(/\b(contrato|minuta) (foi |ja )*(enviado|mandado)\b|\b(enviei|mandei|enviamos|mandamos|passei) (o |um )?contrato\b|\bpediu o contrato\b/)) return { tipo: 'compareceu', resultado: 'contrato' };
  const pensa = naoFechou || ha(/\b(vai|ficou de|quer|pediu (para|pra)) (pensar|analisar|avaliar|ver com)\b|\bpensando\b|\bem negociacao\b|\b(mandei|enviei|enviamos|mandamos) (a |uma )?proposta\b/);
  if (presente || (pensa && teveReuniao(lead, hoje))) return { tipo: 'compareceu', resultado: 'negociacao' };
  const marcou = ha(/\b(marquei|marcou|marcamos|marcar|marca|marque|agendei|agendou|agendamos|agendar|agenda|agende|remarquei|remarcou|remarcamos|remarcar|remarca|reagendei|reagendou|reagendar|adiou)\b/);
  const evento = ha(/\b(reuniao|call|apresentacao)\b/);
  const chamarParaRemarcar = ha(/\b(chamar|ligar|falar|voltar)\b.*\b(para|pra) (re)?marcar\b/);
  if (!chamarParaRemarcar && ((marcou && !ha(/\b(marquei|marcou|marcar|agendei|agendar) (uma |a |de )?(ligacao|ligar|retorno)\b/) && (evento || lerHora(t) || /\bremarc|reagend|adiou/.test(t))) || ha(/\breuniao (ficou )?(marcada|agendada|remarcada|confirmada|para|pra|dia|as|amanha|hoje)\b/))) return { tipo: 'reuniao' };
  if (ha(/\bnao (me )?(atend\w+)\b|\bcaixa postal\b|\bninguem atendeu\b|\bso chama\b|\bdeu ocupado\b|\bnao consegui (falar|ligar|contato)\b/)) return { tipo: 'nao-atendeu' };
  if (ha(/\bnao (me )?(respond\w+|retornou|visualizou)\b/)) return { tipo: FUTURO.test(t) ? 'remarcar' : 'falei' };
  if (ha(/\b(atendeu|atenderam)\b|\b(falei|conversei|falamos|conversamos) (com .{2,40} )?(por|no|pelo) telefone\b/)) return { tipo: 'atendeu' };
  if (ha(/\b(respondeu|responderam|me retornou|retornou|me chamou|me mandou|mandou (mensagem|audio|um audio))\b/)) return { tipo: 'respondeu' };
  if (ha(/\b(liguei|ligamos|ligacao feita)\b/)) return { tipo: 'atendeu', confere: 'Atendeu a ligação? Se não, troque abaixo.' };
  if (ha(/\b(mandei|enviei|falei|chamei|escrevi|conversei|respondi|cobrei|mandamos|falamos)\b/)) return { tipo: 'falei' };
  if (pensa || FUTURO.test(t) || ha(/\bretorno\b/)) return { tipo: 'remarcar' };
  return null;
}

// ---------- texto → ações ----------
/** Quebra em frases sem se enganar com "Dr." nem com "25.000". */
export function frases(texto) {
  return String(texto || '').replace(/(?<![@\w.])(dra?|sra?|prof|Dra?|Sra?|Prof|DRA?)\.(?:\s|(?=\p{Lu}))/gu, '$1 ').split(/(?<=[!?;])\s+|\.(?=\s|$)|[;\n]+/).map((s) => s.trim().replace(/[!?;]+$/, '').trim()).filter(Boolean);
}
const VERBO3 = /^(nao|ja|ainda|me|so|tambem|vai|quer|respondeu|atendeu|veio|compareceu|apareceu|fechou|assinou|comprou|pagou|pediu|disse|falou|faltou|desistiu|recusou|remarcou|marcou|agendou|retornou|mandou|chamou|ficou|deu|topou|aceitou|participou|sumiu)\b/;
const ABRE = new Set(['ele', 'ela', 'eles', 'elas', 'nao', 'ja', 'mas', 'e', 'ai', 'depois', 'entao', 'agora', 'ontem', 'hoje', 'amanha', 'tambem', 'ainda', 'so', 'que', 'quem', 'ninguem', 'alguem', 'pessoal', 'esposa', 'marido', 'secretaria', 'secretario', 'mae', 'pai', 'filho', 'filha', 'socio', 'socia', 'paciente', 'equipe', 'pessoa', 'cliente', 'mesmo', 'mesma', 'gente', 'inclusive', 'porem', 'hora', 'parece', 'acho', 'casa']);
const ehVerbo = (w) => VERBO3.test(w) || /(ei|ou|eu|iu|ar|er|ir|ando|endo|indo|amos|aram|eram)$/.test(w);
/** A frase fala de alguém que não está nas fichas? ("Zulmira respondeu", "falei com o Zenóbio") Então não pode cair na pessoa anterior. */
export function desconhecido(s) {
  const ps = palavras(s).filter((x) => !TITULO.has(x.t)); let k = 0;
  while (ps[k] && ['e', 'mas', 'ja', 'o', 'a'].includes(ps[k].t)) k++;
  const nome = (x) => x && x.t.length > 2 && !/^\d/.test(x.t) && !COMUM.has(x.t) && !ABRE.has(x.t) && !LIGA.has(x.t);
  if (nome(ps[k]) && !ehVerbo(ps[k].t)) for (let j = k + 1; j <= k + 3 && ps[j]; j++) { if (VERBO3.test(ps[j].t)) return true; if (!nome(ps[j]) && !LIGA.has(ps[j].t)) break; }
  return ps.some((x, i) => i > 0 && nome(x) && !ehVerbo(x.t) && /^\p{Lu}\p{Ll}/u.test(s.slice(x.i, x.f)) && (/^(com|para|pra|pro)$/.test(ps[i - 1].t) || (/^(o|a)$/.test(ps[i - 1].t) && /^(com|para|pra)$/.test(ps[i - 2]?.t || ''))));
}
/** "Falei com a Ana e o Bruno não atendeu" são duas coisas; "Ana e Bruno não atenderam" é uma só. */
function oracoes(frase, idx, hoje) {
  const ped = frase.split(/(\s+e\s+|,\s*(?:e\s+|mas\s+|ja\s+|já\s+)?|\s+mas\s+|\s+já\s+)/i);
  const tem = (s) => (pessoasEm(s, idx).length > 0 || desconhecido(s)) && !!detectar(s, { hoje });
  const out = []; let cur = ped[0];
  for (let i = 1; i < ped.length; i += 2) {
    if (tem(ped[i + 1]) && tem(cur)) { out.push(cur); cur = ped[i + 1]; } else cur += ped[i] + ped[i + 1];
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

const LUGAR = [[/\bagenda\b/, '/schedule'], [/\bfaxina\b/, '/faxina'], [/\b(conversas|inbox|mensagens)\b/, '/inbox'], [/\bligacoes\b/, '/ligacoes'], [/\b(roteiros?|biblioteca)\b/, '/biblioteca'], [/\bsocial\b/, '/social'], [/\batendimento\b/, '/atendimento'], [/\b(pos[- ]vendas?|alunos|clientes)\b/, '/pos-vendas'], [/\bvendas\b/, '/vendas'], [/\b(hoje|fila|inicio)\b/, '/']];
const ABRIR = /^(abre|abrir|abra|mostra|mostrar|mostre|ver|vai para|ir para|cade|procura|busca|buscar)\b/;
const NOVO = /\b(novo lead|lead novo|nova lead|novo contato|contato novo|cadastra|cadastre|cadastrar|nova indicacao|indicacao nova)\b/;
const ESPEC = ['ortopedista', 'dermatologista', 'cardiologista', 'nutrologo', 'nutrologa', 'ginecologista', 'endocrinologista', 'psiquiatra', 'pediatra', 'urologista', 'neurologista', 'oftalmologista', 'cirurgiao plastico', 'cirurgia plastica', 'geriatra', 'reumatologista', 'fisiatra', 'otorrino', 'anestesista', 'dentista', 'neurocirurgiao', 'gastroenterologista', 'pneumologista', 'nefrologista', 'oncologista', 'mastologista', 'clinico geral'];

function novoLead(frase) {
  const fone = lerTelefone(frase);
  const i = semAcento(frase).search(NOVO);
  const resto = frase.slice(i).replace(/^\S+(\s+(lead|contato|novo|nova|indica\S+))?/i, '').replace(/\+?\d[\d\s().-]{8,}\d/g, ',').replace(/^[\s:,-]+(o|a|do|da)?\s*/i, '');
  const ps = resto.split(',').map((s) => s.trim()).filter(Boolean);
  const nome = (ps.shift() || '').replace(/\s+(telefone|whatsapp|fone|zap|numero|número)\b.*$/i, '').replace(/^(dra?)\b\.?\s*/i, (m) => `${/a/i.test(m) ? 'Dra.' : 'Dr.'} `).trim();
  const sp = ESPEC.find((e) => norm(frase).includes(e));
  const spOrig = sp && frase.slice(semAcento(frase).indexOf(sp), semAcento(frase).indexOf(sp) + sp.length);
  return { full_name: nome.replace(/(^|\s)(\p{Ll})(?=\p{L}{2})/gu, (m, a, b) => a + b.toUpperCase()), ...(fone ? { sdr_phone: fone } : {}), ...(spOrig ? { specialty: spOrig[0].toUpperCase() + spOrig.slice(1) } : {}) };
}

/** Trecho onde procurar o dia: numa reunião, depois do verbo de marcar; no resto, só o que é para a frente. */
function diaDe(frase, tipo, hoje) {
  const t = semAcento(frase);
  if (tipo === 'reuniao') { const i = t.search(/\b(re)?(marc|agend|adiou|reuniao)/); return lerData(t.slice(Math.max(0, i)), hoje) || lerData(t, hoje); }
  if (tipo === 'remarcar') return lerData(t, hoje);
  const i = t.search(FUTURO); const j = t.search(/\b(ate|retorno|ficou para|fica para|volta|pediu (para|pra))\b/);
  const k = [i, j].filter((x) => x >= 0).sort((a, b) => a - b)[0];
  return k === undefined ? null : lerData(t.slice(k), hoje);
}

/** Junta o que a frase diz (dia, hora, produto, valor, o que fazer depois) numa ação pronta para conferir. */
function monta(frase, d, p, { hoje, produtos = [], closer = '' }) {
  const a = { ...d, lead: p.lead, outros: p.outros || [], incerto: !!p.incerto, frase, texto: frase };
  if (d.tipo === 'nota') return { ...a, texto: frase.replace(/^(por favor\s+)?(anot\S+|observa\S+|obs|nota|registr\S+)\s*(a[ií](?=[\s:])\s*)?(que\b\s*)?:?\s*/i, '') };
  const data = diaDe(frase, d.tipo, hoje);
  if (data && !['fechou', 'nao-quis'].includes(d.resultado)) a.data = data;
  if (d.tipo === 'reuniao') { a.hora = lerHora(frase); if (closer) a.closer = closer; return a; }
  if (d.tipo === 'compareceu') {
    const pr = produtos.find((x) => norm(frase).includes(norm(x))); const v = lerValor(frase);
    if (pr) a.produto = pr;
    if (v) a.valor = v;
  }
  const m = norm(frase).match(FUTURO);
  if (m && a.data) a.acao = d.tipo === 'faltou' ? 'Chamar para remarcar' : FAZER[m[1]];
  return a;
}
/** A mesma frase, com a pessoa (e, se preciso, o tipo) escolhida à mão. null = não deu para entender o que aconteceu. */
export function acaoPara(frase, lead, { tipo = '', hoje = today(), produtos = [] } = {}) {
  const d = tipo ? { tipo, ...(tipo === 'compareceu' ? { resultado: 'negociacao' } : {}) } : detectar(frase, { lead, hoje });
  return d ? monta(frase, d, { lead }, { hoje, produtos }) : null;
}

/**
 * Lê o texto inteiro. `closers` = nomes de quem faz a reunião (não são leads nesta frase).
 * `pessoa` = ficha de onde o assistente foi aberto: vale para as frases sem nome.
 * Devolve { acoes, duvidas: [{ frase, motivo }], ir: { lead } | { path } | null }.
 */
export function entender(texto, { leads = [], idx = indice(leads), hoje = today(), produtos = [], closers = [], pessoa = null } = {}) {
  const acoes = []; const duvidas = []; let ir = null;
  const ors = [];
  for (const f of frases(texto)) {
    if (NOVO.test(semAcento(f)) || ABRIR.test(norm(f))) { ors.push(f); continue; }
    for (const o of oracoes(f, idx, hoje)) {
      // frase sem nome continua falando da mesma pessoa
      const solta = ors.length > 0 && !pessoasEm(o, idx).length && !desconhecido(o) && !NOVO.test(semAcento(ors[ors.length - 1]));
      if (solta) ors[ors.length - 1] += `. ${o}`; else ors.push(o);
    }
  }
  const quem = closers.map(norm).filter(Boolean);
  for (const frase of ors) {
    if (NOVO.test(semAcento(frase))) {
      const dados = novoLead(frase);
      if (!dados.full_name) duvidas.push({ frase, motivo: 'Diga o nome da pessoa.' });
      else acoes.push({ tipo: 'novo', dados, frase });
      continue;
    }
    const abre = ABRIR.test(norm(frase));
    let ps = pessoasEm(frase, idx);
    if (abre) {
      const p = ps[0]; const l = LUGAR.find(([r]) => r.test(norm(frase)));
      if (p && !p.incerto) ir = { lead: p.lead }; else if (p) ir = { lead: p.lead, outros: p.outros }; else if (l) ir = { path: l[1] }; else duvidas.push({ frase, motivo: 'Não achei o que abrir.' });
      continue;
    }
    let closer = '';
    if (quem.length) {
      // "reunião da Ana com o Rafael": Rafael é quem atende, não o lead
      const c = quem.findIndex((q) => new RegExp(`\\bcom (o |a )?(dra? )?${q.split(' ')[0].replace(/[^a-z0-9]/g, '')}\\b`).test(norm(frase)));
      if (c >= 0) { const q = quem[c].split(' ')[0]; const resto = ps.filter((p) => !norm(frase.slice(p.i, p.f)).replace(/^dra? /, '').startsWith(q)); if (resto.length) { closer = closers[c]; ps = resto; } }
    }
    if (!ps.length && pessoa && !desconhecido(frase)) ps = [{ lead: pessoa }];
    if (!ps.length) { duvidas.push({ frase, motivo: 'Não achei essa pessoa. Escreva o nome como está na ficha.' }); continue; }
    const d = detectar(frase, { lead: ps[0].lead, hoje });
    if (!d) { duvidas.push({ frase, motivo: 'Não entendi o que aconteceu. Diga, por exemplo, "respondeu", "não atendeu" ou "marquei reunião".', lead: ps[0].lead }); continue; }
    const juntos = ps.length > 1 && /\w(ram|aram)\b/.test(norm(frase));
    for (const p of juntos ? ps : ps.slice(0, 1)) acoes.push(monta(frase, d, p, { hoje, produtos, closer }));
  }
  return { acoes, duvidas, ir };
}
