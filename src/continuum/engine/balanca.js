// As duas forças de um plano: o valor que o paciente percebe (blocos 1 a 4) e o custo de entregar
// (blocos 5 e 6). O valor vem da resolução do problema na vida da pessoa. O sistema NUNCA compara
// o preço do plano com o que o paciente gasta: decisão do método, não reintroduzir.
import { avisoTrato, brl, calcular, dec1, num, pega, separaCausas, slug, tem, troca } from './plano.js';
import { PASSOS } from './passos.js';

const tamanho = (p, c, n) => String(pega(p, c) ?? '').trim().length >= n;
// As causas que o plano trata, uma por linha. Texto solto só em plano que ainda não foi convertido.
export const causasDe = (p) => { const l = (p.causas ?? []).map((x) => x.causa.trim().replace(/\.$/, '')).filter(Boolean); return l.length ? l.slice(0, 12) : separaCausas(p.promessa.causas); };

// Tudo o que entra no tratamento: procedimentos e profissionais.
export const frentes = (p) => [...p.procs.map((x) => x.nome), ...p.parceiros.map((x) => x.quem)].filter(tem);

// ---------- valor percebido: o que precisa estar claro ----------
const FORCAS = [
  ['patologia', 'patologia', 'As patologias do plano', 'Diga o que este plano trata. Plano que trata tudo não convence ninguém.', (p) => p.pats.some(tem)],
  ['patologia', 'historia', 'O seu diferencial', 'Conte o que você faz nesses casos que os outros não fazem.', (p) => tem(p.paciente.patologias)],
  ['paciente', 'quem', 'Quem é o paciente', 'Descreva o paciente: idade, trabalho, família, momento de vida.', (p) => tamanho(p, 'paciente.quem', 25) || tamanho(p, 'paciente.perfil', 25)],
  ['paciente', 'quem', 'O problema, na voz de quem procura você', 'Escreva o que essa pessoa fala quando senta na sua frente.', (p) => tem(p.problema.queixa)],
  ['paciente', 'tentou', 'Por que o que ele tentou não resolveu', 'Conte o que ele já tentou e o que faltou. É o que mostra por que desta vez é diferente.', (p) => tem(p.problema.tentou) && tem(p.problema.porque)],
  ['paciente', 'vida', 'O que ele deixou de viver', 'É aqui que está o maior valor: o que esse problema tirou da vida dele?', (p) => tem(p.problema.deixou)],
  ['paciente', 'vida', 'O medo por trás do problema', 'Escreva do que ele mais tem medo.', (p) => tem(p.problema.dor)],
  ['paciente', 'vida', 'O que ele quer de volta', 'Escreva o que ele faria primeiro se o problema sumisse.', (p) => tem(p.paciente.desejo)],
  ['plano', 'causas', 'O que está por trás do problema', 'Liste pelo menos 3 causas. É o que mostra que o seu método é diferente.', (p) => causasDe(p).length >= 3],
  ['plano', 'causas', 'O que o plano faz com cada causa', 'Diga o que o plano faz com cada causa. É a sua metodologia.', (p) => p.causas.filter((x) => tem(x.causa) && tem(x.faz)).length >= 3 || tamanho(p, 'promessa.como', 30)],
  ['plano', 'caminho', 'O caminho do paciente', 'Escreva as etapas, da primeira consulta até ele ficar bem.', (p) => tem(p.jornada.fases)],
  ['plano', 'explicacao', 'A explicação em palavras simples', 'Explique o plano como explicaria para alguém da sua família.', (p) => tamanho(p, 'promessa.como', 30)],
  ['plano', 'promessa', 'O trato', 'Escreva o trato: o que você assume com essa pessoa, sem nota, sem semanas e sem garantia.', (p) => tem(p.promessa.frase) && !avisoTrato(p.promessa.frase)],
  ['entregas', 'incluso', 'O que está incluído', 'Liste o que o paciente recebe, das consultas ao check-in da semana.', (p) => frentes(p).length > 0 || tem(p.entregas.inclui)],
  ['entregas', 'incluso', 'Ele sabe como falar com você', 'Diga por onde ele fala com você durante o plano inteiro.', (p) => tem(p.entre.canal)],
  ['entregas', 'crise', 'O combinado para uma crise', 'Combine quando mandar mensagem, quando ligar e quando é emergência. Todo paciente vai perguntar.', (p) => Object.values(p.crise).some(tem)],
];
export function valorPercebido(p) {
  // texto que veio de um modelo só conta depois que o médico confirma
  const pendente = (bloco, passo) => PASSOS[bloco].find((x) => x.id === passo).f.some((f) => p.confirmar.includes(f.c));
  const l = FORCAS.map(([bloco, passo, t, falta, ok]) => {
    const espera = !!ok(p) && pendente(bloco, passo);
    return { id: `valor:${slug(t)}`, bloco, passo, t, falta: espera ? `Confirme o texto que veio do modelo: ${t.toLowerCase()}.` : falta, ok: !!ok(p) && !espera };
  });
  return { itens: l, pontos: l.filter((x) => x.ok).length, total: l.length, faltam: l.filter((x) => !x.ok) };
}

// ---------- custo: onde dá para enxugar sem mexer no resultado ----------
export const MIN_CHECK = 3; // a secretária organiza e o médico vê só os alertas
// Cada item: { id, bloco, passo, texto, economia (R$ por paciente), aplicar? }. Sem `aplicar`, a decisão é clínica ou de negociação.
// O que a pessoa recusou sai da lista; `todas` traz também as recusadas.
export function economias(p, todas) {
  const c = calcular(p);
  const l = [];
  const min = num(p.calc.minCheck);
  // muito tempo é prontuário e atualização: a secretária adianta e o médico confere, cai pela metade, não para o mínimo
  const novo = min > 10 ? Math.max(5, Math.round(min / 10) * 5) : MIN_CHECK;
  if (min > novo && c.vCheckins) l.push({ id: 'eco:checkin', bloco: 'custos', passo: 'seutempo', texto: min > 10 ? `Passe para a secretária o preenchimento e a atualização dos pacientes, e só confira: de ${min} para ${novo} minutos seus por semana. Se ela cobrar por isso, ponha em outros custos.` : `Deixe a secretária organizar o check-in e veja só os alertas: de ${min} para ${novo} minutos seus por semana.`, economia: c.vCheckins * (1 - novo / min), aplicar: (x) => troca(x, 'calc.minCheck', String(novo)) });
  if (c.cons > c.meses + 1) l.push({ id: 'eco:consulta', bloco: 'custos', passo: 'seutempo', texto: `São ${c.cons} consultas previstas em ${c.meses} meses. Se esse paciente costuma precisar de menos, preveja uma a menos: o check-in da secretária cobre.`, economia: num(p.calc.consulta), aplicar: (x) => troca(x, 'jornada.consultas', String(c.cons - 1)) });
  p.parceiros.forEach((x, i) => {
    const s = num(x.sessoes); const v = num(x.valor);
    if (!tem(x.quem) || !s || !v) return;
    if (s >= 6) { const n = Math.max(1, Math.round(s / 4)); l.push({ id: `eco:sessoes-${slug(x.quem)}`, bloco: 'parceiros', passo: 'equipe', texto: `${x.quem.trim()}: troque ${n} das ${s} sessões por encontro em grupo ou exercícios em vídeo.`, economia: n * v, aplicar: (y) => troca(y, 'parceiros', y.parceiros.map((z, j) => (j === i ? { ...z, sessoes: String(s - n) } : z))) }); }
  });
  if (c.vParceiros) l.push({ id: 'eco:parceria', bloco: 'parceiros', passo: 'equipe', texto: 'Negocie um valor de parceria: cada 10% a menos por sessão já aparece aqui. Você entrega o paciente pronto, o parceiro não gasta para captar.', economia: c.vParceiros * 0.1 });
  if (c.vProcs > c.piso * 0.15 && p.procs.some((x) => num(x.qtd) && num(x.valor) && (!tem(x.qtdC) || num(x.qtdC) <= num(x.qtd)))) l.push({ id: 'eco:insumos', bloco: 'parceiros', passo: 'equipe', texto: 'Procedimento que nem todo paciente precisa: deixe zero no caso simples e conte só no complexo.', economia: c.vProcs });
  return l.filter((x) => x.economia >= 1 && (todas || !p.recusados.includes(x.id))).sort((a, b) => b.economia - a.economia);
}
// Corta o custo e mantém o valor do plano: a margem sobe até o valor-alvo voltar ao que era.
export function enxugar(p, e) {
  const antes = calcular(p);
  let q = e.aplicar(p);
  for (let m = Math.round(num(p.calc.margem)); m <= 85; m++) { q = troca(q, 'calc.margem', String(m)); if (calcular(q).alvo >= antes.alvo) break; }
  const depois = calcular(q);
  const mais = depois.sobra - antes.sobra;
  const [m0, m1] = [num(p.calc.margem), num(q.calc.margem)];
  return { p: q, recado: `Custo caiu ${brl(antes.piso - depois.piso)}. ${m1 > m0 ? `Mantive o valor do caso simples, e a margem foi de ${dec1(m0)}% para ${dec1(m1)}%. ${depois.X2 !== antes.X2 ? `O caso complexo foi de ${brl(antes.X2)} para ${brl(depois.X2)}. ` : ''}` : ''}${mais > 1 ? `Sobram ${brl(mais)} a mais para você.` : 'Você recebe o mesmo, com menos horas suas.'}` };
}
