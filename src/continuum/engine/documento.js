// Os entregáveis do médico: o documento do plano, explicado etapa por etapa, e o checklist para
// tirar o plano do papel. O roteiro da consulta vem do motor. Tudo sai das respostas da conversa.
import { brl, brl2, calcular, dec1, num, patDe, perfilDe, tem } from './plano.js';
import { causasDe } from './balanca.js';
import { criseFala, falaCompleta, frase, lerFases, minus, secretariaFala, semSemana } from './motor.js';

const lista = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0] ?? '');
const meses = (n) => `${dec1(n)} ${n > 1 ? 'meses' : 'mês'}`;
const aspas = (s) => (tem(s) ? `“${falaCompleta(String(s).trim().replace(/^["“]|["”]$/g, ''))}”` : '');
// quantidade do caso complexo: em branco vale a do simples
const cx = (x, k) => num(tem(x[`${k}C`]) ? x[`${k}C`] : x[k]);

// Seções: { id, bloco, t, intro, pares: [[rótulo, texto]], tabelas: [{ t, cab, l }], etapas: [[nome, texto]] }.
// Cada seção aponta para o bloco da conversa de onde vem. `falta` conta o que ainda está em branco.
export function documento(p) {
  const c = calcular(p);
  const eq = p.parceiros.filter((x) => tem(x.quem));
  const pr = p.procs.filter((x) => tem(x.nome));
  const outros = p.custos.filter((x) => tem(x.nome));
  const q = (n) => (n ? dec1(n) : 'não entra');
  const R = (n) => (n ? brl(n) : '—');
  const s = [
    { id: 'patologia', bloco: 'patologia', t: 'A patologia', pares: [['O que este plano trata', p.pats.filter(tem).map(frase).join(', ')], ['Por que com você', frase(p.paciente.patologias)]] },
    { id: 'paciente', bloco: 'paciente', t: 'O paciente', intro: tem(p.paciente.quem) || tem(p.paciente.perfil) ? falaCompleta(p.paciente.quem || perfilDe(p)) : '', pares: [
      ['O problema, na voz dele', aspas(p.problema.queixa)], ['Há quanto tempo', frase(p.problema.tempo)], ['O que já tentou', frase(p.problema.tentou)], ['Por que não resolveu', frase(p.problema.porque)],
      ['O que deixou de fazer', frase(p.problema.deixou)], ['O que mais dói', frase(p.problema.dor)], ['O que quer de volta', frase(p.paciente.desejo)]] },
    { id: 'plano', bloco: 'plano', t: `O plano de ${meses(c.meses)}`, intro: causasDe(p).length ? `O que está por trás do problema: ${lista(causasDe(p).map(minus))}.` : '', pares: [
      ['Nome', frase(p.promessa.nome)], ['O trato', aspas(p.promessa.frase)], ['Como explicar para o paciente', aspas(p.promessa.como)], ['Uma comparação que ajuda', aspas(p.conexao.analogias.split('\n')[0]), true], ['O que melhora primeiro', semSemana(p.jornada.micro)], ['O que ele faz em casa', frase(p.trat.casa), true]],
      etapas: lerFases(p).map((f) => [f.nome, f.objetivo]), tabelas: [
        pr.length && { t: 'Procedimentos indicados', cab: ['Procedimento', 'O que se espera', 'Caso simples', 'Caso complexo'], l: pr.map((x) => [frase(x.nome), frase(x.espera), q(num(x.qtd)), q(cx(x, 'qtd'))]) },
        eq.length && { t: 'Profissionais indicados', cab: ['Profissional', 'O que se espera', 'Sessões no simples', 'Sessões no complexo'], l: eq.map((x) => [frase(x.quem), frase(x.espera), q(num(x.sessoes)), q(cx(x, 'sessoes'))]) },
        (tem(p.trat.simples) || tem(p.trat.complexo)) && { t: 'Caso simples e caso complexo', cab: ['', 'Simples', 'Complexo'], l: [['Como reconhecer', frase(p.trat.simples), frase(p.trat.complexo)], ...(c.cons ? [['Consultas previstas', dec1(c.cons), dec1(c.consC)], ['Custo para você', brl(c.piso), brl(c.pisoC)], ['Valor do plano', brl(c.alvo), brl(c.X2)]] : [])] },
        p.pilha.itens.some((i) => tem(i.ent)) && { t: 'O que pode atrapalhar, e o que você faz', cab: ['O que atrapalha', 'O que o plano faz'], l: p.pilha.itens.filter((i) => tem(i.ent)).map((i) => [frase(i.obs), frase(i.ent)]) },
      ].filter(Boolean) },
    { id: 'entregas', bloco: 'entregas', t: 'O cuidado entre as consultas', pares: [['Por onde ele fala com você', frase(p.entre.canal)], ['Quando a equipe responde', frase(p.entre.horario)], ['Conte comigo', aspas(p.entre.conte)], ['Quem faz o check-in', frase(p.entre.quem)], ['Dia do check-in', frase(p.entre.quando)], ['O que ela pergunta', frase(p.entre.regra)], ['O que chega até você', frase(p.entre.leva)], ['Se der uma crise', aspas(criseFala(p))]] },
    { id: 'custos', bloco: 'custos', t: 'Quanto custa entregar', pares: c.cons ? [] : [['Consultas previstas', '']], tabelas: c.cons ? [{ t: 'Por paciente', cab: ['', 'Caso simples', 'Caso complexo'], l: [
      ['Seu honorário', brl(c.simples.tempo), brl(c.complexo.tempo)], ...eq.map((x) => [frase(x.quem), R(num(x.sessoes) * num(x.valor)), R(cx(x, 'sessoes') * num(x.valor))]), ...pr.map((x) => [frase(x.nome), R(num(x.qtd) * num(x.valor)), R(cx(x, 'qtd') * num(x.valor))]),
      ...outros.map((x) => [frase(x.nome), R(num(x.valor)), R(cx(x, 'valor'))]), ['Total', brl(c.piso), brl(c.pisoC)]] }] : [] },
    { id: 'receita', bloco: 'receita', t: 'O valor do plano', pares: c.cons ? [
      ['Faixa que você fala', `${brl(c.alvo)} a ${brl(c.X2)}`], ['Margem', `${dec1(num(p.calc.margem))}% do valor`], ['No cartão', `${c.n}x de ${brl2(c.parcela)}`], ['À vista', brl(c.aVista)], ['Lucro no caso simples', brl(c.margem)], ['Se o simples complicar, sobra', brl(c.seComplicar)], ['Como pagar a equipe', frase(p.parcPag), true]] : [['Valor do plano', '']] },
  ];
  return s.map((x) => ({ tabelas: [], etapas: [], intro: '', ...x, falta: x.pares.filter(([, v, opc]) => !v && !opc).map(([r]) => r), pares: x.pares.filter(([, v]) => v).map(([r, v]) => [r, v]) }));
}

export const documentoTexto = (p) => documento(p).map((s) => [s.t.toUpperCase(), s.intro, ...s.pares.map(([r, v]) => `${r}: ${v}`), ...s.etapas.map(([n, t]) => `${n}: ${t}`), ...s.tabelas.flatMap((t) => [t.t, ...t.l.map((l) => l.filter(Boolean).join(' | '))])].filter(Boolean).join('\n')).join('\n\n');

// ---------- checklist: o que precisa estar resolvido para o plano acontecer ----------
const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
export function checklist(p) {
  const c = calcular(p);
  const pat = patDe(p);
  const eq = p.parceiros.filter((x) => tem(x.quem));
  const pr = p.procs.filter((x) => tem(x.nome));
  const T = (id, t, d = '') => ({ id, t, d });
  const g = [
    ['A equipe', eq.map((x) => T(`eq-${slug(x.quem)}`, `Fechar a parceria: ${frase(x.quem)}`, `Combinar ${num(x.valor) ? `${brl(num(x.valor))} por sessão` : 'o valor por sessão'}, agenda para os seus pacientes e pagamento contra nota.`))
      .concat(eq.length ? [T('eq-conversa', 'Criar um grupo da equipe', 'Para todos falarem do mesmo caso sem o paciente repetir a história.')] : [])],
    ['Os procedimentos', pr.flatMap((x) => [
      T(`pr-${slug(x.nome)}-lugar`, `Definir onde fazer: ${frase(x.nome)}`, 'Consultório, clínica ou hospital, com dia e equipamento disponíveis.'),
      T(`pr-${slug(x.nome)}-insumo`, `Ter fornecedor do material: ${frase(x.nome)}`, `Preço${num(x.valor) ? ` (você previu ${brl(num(x.valor))})` : ''}, prazo de entrega e um segundo fornecedor.`),
      T(`pr-${slug(x.nome)}-termo`, `Ter o termo de consentimento: ${frase(x.nome)}`)])],
    ['Os outros custos', p.custos.filter((x) => tem(x.nome)).map((x) => T(`cu2-${slug(x.nome)}`, `Confirmar o preço: ${frase(x.nome)}`, num(x.valor) || num(x.valorC) ? `Você previu ${brl(Math.max(num(x.valor), num(x.valorC)))} por paciente.` : ''))],
    ['O cuidado do dia a dia', [
      T('cu-canal', `Deixar pronto o canal: ${frase(p.entre.canal) || 'WhatsApp do consultório'}`, 'Com mensagem automática dizendo o horário e o que fazer numa urgência.'),
      T('cu-checkin', 'Treinar a secretária para o check-in da semana', tem(p.entre.leva) ? falaCompleta(p.entre.leva) : 'As perguntas, o dia, e o que passar para você.'),
      T('cu-crise', 'Combinar quem responde uma crise fora do horário', 'Quem vê a mensagem, e quem liga no dia seguinte.'),
      ...(tem(p.trat.casa) ? [T('cu-guia', 'Escrever o guia do paciente', `Uma página com o que fazer em casa: ${minus(p.trat.casa).replace(/\n/g, ', ')}.`)] : []),
      T('cu-folha', 'Imprimir a folha do paciente')]],
    ['O dinheiro e o contrato', [
      T('di-contrato', 'Contrato revisado por advogado', 'Com regras de desistência, interrupção e reembolso.'),
      T('di-imposto', 'Confirmar os impostos com o contador', num(p.calc.imp) ? `Você usou ${dec1(num(p.calc.imp))}% na conta.` : ''),
      T('di-taxa', 'Confirmar a taxa da maquininha', `Você usou ${dec1(num(p.calc.taxa))}% em ${c.n} vezes.`)]],
    ['A consulta', [
      T('co-roteiro', 'Ensaiar o roteiro três vezes em voz alta', 'Com alguém fazendo o papel do paciente.'),
      T('co-secretaria', 'Ensinar a secretária a apresentar a metodologia', aspas(secretariaFala(p))),
      T('co-lista', `Listar os 5 primeiros pacientes${pat ? ` com ${pat}` : ''} para oferecer`, 'Da agenda ou por indicação. Se o consultório está começando, peça a colegas.'),
      T('co-primeira', 'Marcar a primeira consulta em que vai oferecer o plano')]],
  ].filter(([, l]) => l.length);
  const vistos = new Set();
  const grupos = g.map(([t, l]) => ({ t, itens: l.filter((x) => !vistos.has(x.id) && vistos.add(x.id)).map((x) => ({ ...x, ok: !!p.tarefas[x.id] })) }));
  const todos = [...grupos.flatMap((x) => x.itens), ...p.minhasTarefas];
  return { grupos, feitos: todos.filter((x) => x.ok).length, total: todos.length };
}
export const checklistTexto = (p) => { const k = checklist(p); return `CHECKLIST${tem(p.promessa.nome) ? `: ${frase(p.promessa.nome)}` : ''} (${k.feitos} de ${k.total})\n\n${[...k.grupos, ...(p.minhasTarefas.length ? [{ t: 'Minhas tarefas', itens: p.minhasTarefas }] : [])].map((g) => `${g.t.toUpperCase()}\n${g.itens.map((x) => `${x.ok ? '[x]' : '[ ]'} ${x.t}`).join('\n')}`).join('\n\n')}`; };
