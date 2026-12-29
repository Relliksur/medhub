// As duas forças de um plano: o valor que o paciente percebe (blocos 1 a 4) e o custo de entregar
// (blocos 5 e 6). O valor vem da resolução do problema na vida da pessoa. O sistema NUNCA compara
// o preço do plano com o que o paciente gasta: decisão do método, não reintroduzir.
import { avisoTrato, brl, calcular, dec1, num, pega, tem, troca } from './plano.js';
import { PASSOS } from './passos.js';

const tamanho = (p, c, n) => String(pega(p, c) ?? '').trim().length >= n;
// Texto aberto vira lista: vírgula, linha ou ponto e vírgula separam; o "e" final também.
export const causasDe = (p) => { const l = p.promessa.causas.split(/[,;\n]/).map((x) => x.trim().replace(/^(\d+[.)]|-|e )\s*/i, '').replace(/\.$/, '')).filter(Boolean); const u = l.at(-1); return (l.length > 1 && u.split(' e ').length === 2 ? [...l.slice(0, -1), ...u.split(' e ')] : l).map((x) => x.trim()).filter(Boolean).slice(0, 12); };

// Tudo o que entra no tratamento: procedimentos e profissionais.
export const frentes = (p) => [...p.procs.map((x) => x.nome), ...p.parceiros.map((x) => x.quem)].filter(tem);

// ---------- valor percebido: o que precisa estar claro ----------
const FORCAS = [
  ['patologia', 'patologia', 'As patologias do plano', 'Diga o que este plano trata. Plano que trata tudo não convence ninguém.', (p) => p.pats.some(tem)],
  ['patologia', 'diferencial', 'O seu diferencial', 'Conte o que você faz nesses casos que os outros não fazem.', (p) => tem(p.paciente.patologias)],
  ['paciente', 'quem', 'Quem é o paciente', 'Descreva o paciente: idade, trabalho, família, momento de vida.', (p) => tamanho(p, 'paciente.quem', 25) || tamanho(p, 'paciente.perfil', 25)],
  ['paciente', 'problema', 'O problema, na voz dele', 'Escreva o que ele fala quando senta na sua frente.', (p) => tem(p.problema.queixa)],
  ['paciente', 'problema', 'Há quanto tempo ele convive com isso', 'Anos de problema pesam mais do que qualquer número. Registre há quanto tempo.', (p) => tem(p.problema.tempo)],
  ['paciente', 'tentou', 'Por que o que ele tentou não resolveu', 'Conte o que ele já tentou e o que faltou. É o que mostra por que desta vez é diferente.', (p) => tem(p.problema.tentou) && tem(p.problema.porque)],
  ['paciente', 'vida', 'O que ele deixou de fazer', 'É aqui que está o maior valor: o que esse problema tirou da vida dele?', (p) => tem(p.problema.deixou)],
  ['paciente', 'vida', 'A dor que não é do corpo', 'Escreva o medo, a vergonha ou a culpa que ele sente por causa disso.', (p) => tem(p.problema.dor)],
  ['paciente', 'desejo', 'O que ele quer de volta', 'Escreva o que ele faria primeiro se o problema sumisse.', (p) => tem(p.paciente.desejo)],
  ['plano', 'procs', 'O que entra no tratamento', 'Coloque pelo menos um procedimento ou profissional.', (p) => frentes(p).length > 0],
  ['plano', 'explicacao', 'O que está por trás do problema', 'Liste pelo menos 3 causas. É o que mostra que o seu método é diferente e por que precisa de mais de um profissional.', (p) => causasDe(p).length >= 3],
  ['plano', 'explicacao', 'Como o plano resolve o problema', 'Explique em palavras simples o que o seu plano faz.', (p) => tamanho(p, 'promessa.como', 30)],
  ['plano', 'caminho', 'O caminho do paciente', 'Escreva as etapas e o que ele sente melhorar primeiro.', (p) => tem(p.jornada.fases) && tem(p.jornada.micro)],
  ['plano', 'promessa', 'O trato: o que ele vai voltar a viver', 'Escreva o trato sobre a vida dele, sem nota, sem semanas: “quando você pegar o seu neto no colo, me manda uma foto”.', (p) => tem(p.promessa.frase) && !avisoTrato(p.promessa.frase)],
  ['entregas', 'canal', 'Ele sabe que pode contar com você', 'Diga que ele pode contar com você o plano inteiro, para o que precisar. É isso que ele compra.', (p) => tem(p.entre.conte)],
  ['entregas', 'crise', 'O combinado para uma crise', 'Combine o que ele faz numa crise fora do horário. Todo paciente vai perguntar.', (p) => Object.values(p.crise).some(tem)],
];
export function valorPercebido(p) {
  // texto que veio de um modelo só conta depois que o médico confirma
  const pendente = (bloco, passo) => PASSOS[bloco].find((x) => x.id === passo).f.some((f) => p.confirmar.includes(f.c));
  const l = FORCAS.map(([bloco, passo, t, falta, ok]) => {
    const espera = !!ok(p) && pendente(bloco, passo);
    return { bloco, passo, t, falta: espera ? `Confirme o texto que veio do modelo: ${t.toLowerCase()}.` : falta, ok: !!ok(p) && !espera };
  });
  return { itens: l, pontos: l.filter((x) => x.ok).length, total: l.length, faltam: l.filter((x) => !x.ok) };
}

// ---------- custo: onde dá para enxugar sem mexer no resultado ----------
export const MIN_CHECK = 3; // a secretária organiza e o médico vê só os alertas
// Cada item: { id, bloco, passo, texto, economia (R$ por paciente), aplicar? }. Sem `aplicar`, a decisão é clínica ou de negociação.
export function economias(p) {
  const c = calcular(p);
  const l = [];
  const min = num(p.calc.minCheck);
  if (min > MIN_CHECK && c.vCheckins) l.push({ id: 'checkin', bloco: 'custos', passo: 'seutempo', texto: `Deixe a secretária organizar o check-in e veja só os alertas: de ${min} para ${MIN_CHECK} minutos seus por semana.`, economia: c.vCheckins * (1 - MIN_CHECK / min), aplicar: (x) => troca(x, 'calc.minCheck', String(MIN_CHECK)) });
  if (c.cons > c.meses + 1) l.push({ id: 'consulta', bloco: 'custos', passo: 'seutempo', texto: `São ${c.cons} consultas previstas em ${c.meses} meses. Se esse paciente costuma precisar de menos, preveja uma a menos: o check-in da secretária cobre.`, economia: num(p.calc.consulta), aplicar: (x) => troca(x, 'jornada.consultas', String(c.cons - 1)) });
  p.parceiros.forEach((x, i) => {
    const s = num(x.sessoes); const v = num(x.valor);
    if (!tem(x.quem) || !s || !v) return;
    if (s >= 6) { const n = Math.max(1, Math.round(s / 4)); l.push({ id: `sessoes-${i}`, bloco: 'parceiros', passo: 'equipe', texto: `${x.quem.trim()}: troque ${n} das ${s} sessões por encontro em grupo ou exercícios em vídeo.`, economia: n * v, aplicar: (y) => troca(y, 'parceiros', y.parceiros.map((z, j) => (j === i ? { ...z, sessoes: String(s - n) } : z))) }); }
  });
  if (c.vParceiros) l.push({ id: 'parceria', bloco: 'parceiros', passo: 'equipe', texto: 'Negocie um valor de parceria: cada 10% a menos por sessão já aparece aqui. Você entrega o paciente pronto, o parceiro não gasta para captar.', economia: c.vParceiros * 0.1 });
  if (c.vProcs > c.piso * 0.15 && p.procs.some((x) => num(x.qtd) && num(x.valor) && (!tem(x.qtdC) || num(x.qtdC) <= num(x.qtd)))) l.push({ id: 'insumos', bloco: 'custos', passo: 'insumos', texto: 'Procedimento que nem todo paciente precisa: deixe zero no caso simples e conte só no complexo.', economia: c.vProcs });
  return l.filter((x) => x.economia >= 1).sort((a, b) => b.economia - a.economia);
}
// Corta o custo e mantém o valor do plano: a margem sobe até o valor-alvo voltar ao que era.
export function enxugar(p, e) {
  const antes = calcular(p);
  let q = e.aplicar(p);
  for (let m = Math.round(num(p.calc.margem)); m <= 85; m++) { q = troca(q, 'calc.margem', String(m)); if (calcular(q).alvo >= antes.alvo) break; }
  const depois = calcular(q);
  const mais = depois.sobra - antes.sobra;
  const [m0, m1] = [num(p.calc.margem), num(q.calc.margem)];
  return { p: q, recado: `Custo caiu ${brl(antes.piso - depois.piso)}. ${m1 > m0 ? `Mantive o valor do plano, e a margem foi de ${dec1(m0)}% para ${dec1(m1)}%. ` : ''}${mais > 1 ? `Sobram ${brl(mais)} a mais para você.` : 'Você recebe o mesmo, com menos horas suas.'}` };
}
