// As duas forças de um plano: o valor que o paciente percebe (blocos 1, 2 e 3) e o custo de entregar
// (blocos 4, 5 e 6). O valor vem da resolução do problema na vida da pessoa. O sistema NUNCA compara
// o preço do plano com o que o paciente gasta: decisão do método, não reintroduzir.
import { avisoTrato, brl, calcular, idade, num, pega, tem, troca } from './plano.js';
import { PASSOS } from './passos.js';

const tamanho = (p, c, n) => String(pega(p, c) ?? '').trim().length >= n;
export const causasDe = (p) => p.promessa.causas.split(/[,;\n]/).map((x) => x.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean).slice(0, 12);
const linhasDe = (s) => String(s ?? '').split('\n').filter((x) => x.trim()).length;

// Tudo o que entra no tratamento: hábitos, profissionais e procedimentos.
export const frentes = (p) => [...p.habitos.map((x) => x.nome), ...p.parceiros.map((x) => x.quem), ...p.procs.map((x) => x.nome)].filter(tem);

// ---------- valor percebido: o que precisa estar claro ----------
const FORCAS = [
  ['paciente', 'patologia', 'A patologia do plano', 'Escolha uma patologia. Plano que trata tudo não convence ninguém.', (p) => tem(p.pat.nome)],
  ['paciente', 'diferencial', 'O seu diferencial', 'Diga o que você faz de diferente nessa patologia.', (p) => tem(p.paciente.patologias)],
  ['paciente', 'quem', 'Paciente ideal bem definido', 'Diga quem é esse paciente e a faixa etária dele.', (p) => tamanho(p, 'paciente.perfil', 40) || (tem(p.paciente.quem) && !!idade(p))],
  ['paciente', 'problema', 'O problema que o plano resolve', 'Escreva o problema nas palavras do paciente.', (p) => tem(p.problema.queixa)],
  ['paciente', 'tempo', 'Há quanto tempo ele convive com isso', 'Anos de problema pesam mais do que qualquer número. Registre há quanto tempo.', (p) => tem(p.problema.tempo)],
  ['paciente', 'porque', 'Por que o que ele tentou não resolveu', 'O plano só faz sentido se ficar claro o que ele já tentou e por que desta vez é diferente.', (p) => tem(p.problema.tentou) && tem(p.problema.porque)],
  ['paciente', 'vida', 'O que ele deixou de fazer', 'É aqui que está o maior valor: o que esse problema tirou da vida dele?', (p) => tem(p.problema.deixou)],
  ['paciente', 'dor', 'A dor por trás do problema', 'Escreva o medo, a vergonha ou a culpa que ele sente por causa disso.', (p) => tem(p.problema.dor)],
  ['paciente', 'desejo', 'O que ele quer de volta', 'Escreva o que ele quer voltar a viver.', (p) => tem(p.paciente.desejo)],
  ['plano', 'causas', 'As causas que o seu método trata', 'Liste as causas que você trata. É o que mostra que o seu método é diferente e por que precisa de mais de um profissional.', (p) => causasDe(p).length >= 3],
  ['plano', 'habitos', 'O tratamento por todos os ângulos', 'Junte pelo menos 3 frentes: hábitos, profissionais ou procedimentos.', (p) => frentes(p).length >= 3],
  ['plano', 'resolve', 'Como o plano resolve o problema', 'Explique em palavras simples o que o seu plano faz de diferente.', (p) => tamanho(p, 'promessa.como', 30)],
  ['plano', 'meta', 'O trato: o que ele vai voltar a viver', 'Escreva o trato sobre a vida dele, sem nota, sem semanas: “quando você pegar o seu neto no colo, me manda uma foto”.', (p) => tem(p.promessa.frase) && !avisoTrato(p.promessa.frase)],
  ['plano', 'conte', 'Ele sabe que pode contar com você', 'Diga que ele pode contar com você o plano inteiro, para o que precisar. É isso que ele compra.', (p) => tem(p.entre.conte)],
  ['plano', 'vitoria', 'A primeira melhora', 'Defina a primeira coisa que vocês vão buscar melhorar, logo no começo.', (p) => tem(p.jornada.micro)],
  ['plano', 'obstaculos', 'Obstáculos resolvidos', 'Ligue pelo menos 3 itens do plano a obstáculos reais.', (p) => p.pilha.itens.filter((i) => tem(i.obs) && tem(i.ent)).length >= 3],
  ['conexao', 'perguntas', 'Perguntas que abrem a conversa', 'Prepare as perguntas que fazem ele contar a vida, não só o sintoma.', (p) => linhasDe(p.conexao.perguntas) >= 3],
  ['conexao', 'ponte', 'A ligação entre a vida dele e o plano', 'Escreva a frase que junta o que ele perdeu com o que o plano devolve.', (p) => tem(p.conexao.ponte)],
  ['conexao', 'analogias', 'Uma analogia sua', 'Uma boa comparação faz ele entender em segundos.', (p) => tem(p.conexao.analogias)],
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
  if (c.cons > c.meses + 1) l.push({ id: 'consulta', bloco: 'plano', passo: 'duracao', texto: `São ${c.cons} consultas previstas em ${c.meses} meses. Se esse paciente costuma precisar de menos, preveja uma a menos: o check-in da secretária cobre.`, economia: num(p.calc.consulta), aplicar: (x) => troca(x, 'jornada.consultas', String(c.cons - 1)) });
  p.parceiros.forEach((x, i) => {
    const s = num(x.sessoes); const v = num(x.valor);
    if (!tem(x.quem) || !s || !v || x.caso === 'complexo') return;
    if (s >= 6) { const n = Math.max(1, Math.round(s / 4)); l.push({ id: `sessoes-${i}`, bloco: 'parceiros', passo: 'equipe', texto: `${x.quem.trim()}: troque ${n} das ${s} sessões por encontro em grupo ou exercícios em vídeo.`, economia: n * v, aplicar: (y) => troca(y, 'parceiros', y.parceiros.map((z, j) => (j === i ? { ...z, sessoes: String(s - n) } : z))) }); }
  });
  if (c.vParceiros) l.push({ id: 'parceria', bloco: 'parceiros', passo: 'equipe', texto: 'Negocie um valor de parceria: cada 10% a menos por sessão já aparece aqui. Você entrega o paciente pronto, o parceiro não gasta para captar.', economia: c.vParceiros * 0.1 });
  if (c.vProcs > c.piso * 0.15) l.push({ id: 'insumos', bloco: 'custos', passo: 'insumos', texto: 'Procedimento que nem todo paciente precisa: marque como “só no caso complexo”, no bloco Plano.', economia: c.vProcs });
  if (num(p.calc.extras) > c.piso * 0.03) l.push({ id: 'extras', bloco: 'custos', passo: 'insumos', texto: 'Exame e material incluído só ficam se ajudarem o paciente a ficar bem.', economia: num(p.calc.extras) });
  return l.filter((x) => x.economia >= 1).sort((a, b) => b.economia - a.economia);
}
// Corta o custo e mantém o valor do plano: a margem sobe até o valor-alvo voltar ao que era.
export function enxugar(p, e) {
  const antes = calcular(p);
  let q = e.aplicar(p);
  for (let m = num(p.calc.mult); m <= 4.001; m = Math.round((m + 0.05) * 100) / 100) { q = troca(q, 'calc.mult', String(m)); if (calcular(q).alvo >= antes.alvo) break; }
  const depois = calcular(q);
  const mais = depois.sobra - antes.sobra;
  return { p: q, recado: `Custo caiu ${brl(antes.piso - depois.piso)}. ${mais > 1 ? `Sobram ${brl(mais)} a mais para você.` : 'Você recebe o mesmo, com menos horas suas.'}` };
}
