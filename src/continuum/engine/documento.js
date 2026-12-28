// Os entregáveis do médico: o documento do plano, explicado etapa por etapa, e o checklist para
// tirar o plano do papel. O roteiro da consulta vem do motor. Tudo sai das respostas da conversa.
import { brl, brl2, calcular, dec1, EVIDENCIA, idade, num, perfilDe, tem } from './plano.js';
import { causasDe } from './balanca.js';
import { falaCompleta, frase, haTempo, lerFases, minus, semSemana } from './motor.js';

const lista = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0] ?? '');
const meses = (n) => `${dec1(n)} ${n > 1 ? 'meses' : 'mês'}`;
const aspas = (s) => (tem(s) ? `“${falaCompleta(s).replace(/^["“]|["”]$/g, '')}”` : '');
const ORDEM = { alta: 0, moderada: 1, baixa: 2, '': 3 };
// o que tem mais evidência vem primeiro
const porEvidencia = (l) => [...l].sort((a, b) => ORDEM[a.evid] - ORDEM[b.evid]);
const entra = (x) => (x.caso === 'complexo' ? 'Só no complexo' : 'Todo paciente');

// Seções: { id, bloco, t, intro, pares: [[rótulo, texto]], tabelas: [{ t, cab, l }], etapas: [[nome, texto]] }.
// Cada seção aponta para o bloco da conversa de onde vem. `falta` conta o que ainda está em branco.
export function documento(p) {
  const c = calcular(p);
  const hab = porEvidencia(p.habitos.filter((x) => tem(x.nome)));
  const eq = porEvidencia(p.parceiros.filter((x) => tem(x.quem)));
  const pr = porEvidencia(p.procs.filter((x) => tem(x.nome)));
  const nomes = (l, k, complexo) => l.filter((x) => complexo || x.caso !== 'complexo').map((x) => frase(x[k]));
  const casos = (complexo) => [
    complexo ? frase(p.trat.complexo) : frase(p.trat.simples), meses(complexo ? c.mesesC : c.meses),
    lista([...nomes(eq, 'quem', complexo), ...nomes(pr, 'nome', complexo)]), c.cons ? brl(complexo ? c.X2 : c.X) : '',
  ];
  const [cs, cc] = [casos(false), casos(true)];
  const s = [
    { id: 'patologia', bloco: 'paciente', t: 'A patologia', pares: [['O que este plano trata', frase(p.pat.nome)], ['O que você faz de diferente', frase(p.paciente.patologias)], ['No consultório', num(p.paciente.agendaSemana) ? `Cerca de ${dec1(num(p.paciente.agendaSemana))} pacientes por semana${tem(p.paciente.onde) ? `, vindos de: ${minus(p.paciente.onde)}` : ''}` : '']] },
    { id: 'paciente', bloco: 'paciente', t: 'O paciente', intro: perfilDe(p) && `${perfilDe(p)}.`, pares: [
      ['Faixa etária', idade(p).replace(/^d/, 'D').replace(/^p/, 'P')], ['O problema, na voz dele', aspas(p.problema.queixa)], ['Quanto incomoda', num(p.problema.score) ? `${dec1(num(p.problema.score))} de 10` : ''], ['Há quanto tempo', haTempo(p)],
      ['O que já tentou', frase(p.problema.tentou)], ['Onde o convênio falha', frase(p.problema.convenio)], ['Por que não resolveu', frase(p.problema.porque)], ['O que deixou de fazer', frase(p.problema.deixou)],
      ['No dia a dia', frase(p.problema.impacto)], ['A dor por trás', frase(p.problema.dor)], ['O sonho', frase(p.paciente.desejo)], ['Outro objetivo', frase(p.paciente.objetivo2), true]] },
    { id: 'tratamento', bloco: 'plano', t: 'O tratamento', intro: causasDe(p).length ? `O que mantém o problema: ${lista(causasDe(p).map(minus))}.` : '', pares: [
      ['De quanto em quanto tempo volta', frase(p.trat.retorno)], ['Quando costuma responder', frase(p.trat.responde), true]], tabelas: [
      hab.length && { t: 'No dia a dia', cab: ['O que ajuda', 'Evidência', 'O que orientar', 'O que esperar'], l: hab.map((x) => [frase(x.nome), EVIDENCIA[x.evid] ?? '', frase(x.como), frase(x.espera)]) },
      eq.length && { t: 'Com a equipe', cab: ['Profissional', 'Evidência', 'Quanto', 'Para quem', 'O que esperar'], l: eq.map((x) => [frase(x.quem), EVIDENCIA[x.evid] ?? '', [num(x.sessoes) ? `${x.sessoes} ${num(x.sessoes) > 1 ? 'sessões' : 'sessão'}` : '', minus(x.cada)].filter(Boolean).join(', '), entra(x), frase(x.espera)]) },
      pr.length && { t: 'Procedimentos', cab: ['Procedimento', 'Evidência', 'Quanto', 'Para quem', 'O que esperar'], l: pr.map((x) => [frase(x.nome), EVIDENCIA[x.evid] ?? '', [num(x.qtd) ? `${x.qtd} ${num(x.qtd) > 1 ? 'vezes' : 'vez'}` : '', minus(x.cada)].filter(Boolean).join(', '), entra(x), frase(x.espera)]) },
      (tem(p.trat.simples) || tem(p.trat.complexo)) && { t: 'Caso simples e caso complexo', cab: ['', 'Simples', 'Complexo'], l: [['Quem é', cs[0], cc[0]], ['Tempo de acompanhamento', cs[1], cc[1]], ['O que entra', cs[2], cc[2]], ['Valor', cs[3], cc[3]]] },
    ].filter(Boolean) },
    { id: 'plano', bloco: 'plano', t: 'O plano, etapa por etapa', pares: [['Nome da metodologia', frase(p.promessa.nome)], ['O trato', aspas(p.promessa.frase)], ['Como explicar para o paciente', aspas(p.promessa.como)], ['Por que é diferente', aspas(p.promessa.diferente)], ['Conte comigo', aspas(p.entre.conte)], ['O que melhora primeiro', semSemana(p.jornada.micro)], ['Antes e depois da cirurgia', frase(p.jornada.preop), true]],
      etapas: lerFases(p).map((f) => [f.nome, f.objetivo]),
      tabelas: [p.pilha.itens.some((i) => tem(i.ent)) && { t: 'O que pode atrapalhar, e o que você faz', cab: ['O que atrapalha', 'O que o plano faz'], l: p.pilha.itens.filter((i) => tem(i.ent)).map((i) => [frase(i.obs), frase(i.ent)]) }].filter(Boolean) },
    { id: 'entregas', bloco: 'entregas', t: 'O cuidado entre as consultas', pares: [['Check-in da semana', [p.entre.quando, p.entre.canal].filter(tem).map(frase).join(', ')], ['Quem faz', frase(p.entre.quem)], ['O que perguntar', frase(p.entre.regra)], ['Se der uma crise', aspas(p.entre.intercorrencia)], ['O que medir', frase(p.metricas.scores)], ['Sinais de alerta', frase(p.metricas.alertas)], ['O que fazer no alerta', frase(p.metricas.acao)], ['O que mais entra', frase(p.entregas.procedimentos), true]] },
    { id: 'numeros', bloco: 'receita', t: 'Os números', pares: c.cons ? [
      ['Seu tempo', brl(c.tempo)], ['Equipe', brl(c.vParceiros)], ['Procedimentos e materiais', brl(c.vInsumos)], ['Custo do caso simples', brl(c.piso)], ...(c.pisoC > c.piso ? [['Custo do caso complexo', brl(c.pisoC)]] : []),
      ['Faixa que você fala', `${brl(c.alvo)} a ${brl(c.X2)}`], ['No cartão', `${c.n}x de ${brl2(c.parcela)}`], ['À vista', brl(c.aVista)], ['Sobra para você', brl(c.sobra)],
      ['Como pagar a equipe', frase(p.parcPag), true], ['Contrato', frase(p.invest.contrato)], ['Depois do plano', frase(p.ciclo.renovacao)]] : [['Consultas previstas', '']] },
  ];
  return s.map((x) => ({ tabelas: [], etapas: [], intro: '', ...x, falta: x.pares.filter(([, v, opc]) => !v && !opc).map(([r]) => r), pares: x.pares.filter(([, v]) => v).map(([r, v]) => [r, v]) }));
}

export const documentoTexto = (p) => documento(p).map((s) => [s.t.toUpperCase(), s.intro, ...s.pares.map(([r, v]) => `${r}: ${v}`), ...s.etapas.map(([n, t]) => `${n}: ${t}`), ...s.tabelas.flatMap((t) => [t.t, ...t.l.map((l) => l.filter(Boolean).join(' | '))])].filter(Boolean).join('\n')).join('\n\n');

// ---------- checklist: o que precisa estar resolvido para o plano acontecer ----------
const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
export function checklist(p) {
  const c = calcular(p);
  const pat = minus(p.pat.nome);
  const eq = p.parceiros.filter((x) => tem(x.quem));
  const pr = p.procs.filter((x) => tem(x.nome));
  const T = (id, t, d = '') => ({ id, t, d });
  const g = [
    ['A equipe', eq.flatMap((x) => [
      T(`eq-${slug(x.quem)}`, `Fechar a parceria: ${frase(x.quem)}`, `Combinar ${num(x.valor) ? `${brl(num(x.valor))} por sessão` : 'o valor por sessão'}, agenda para os seus pacientes e pagamento contra nota.`)])
      .concat(eq.length ? [T('eq-conversa', 'Criar um grupo da equipe', 'Para todos falarem do mesmo caso sem o paciente repetir a história.')] : [])],
    ['Os procedimentos', pr.flatMap((x) => [
      T(`pr-${slug(x.nome)}-lugar`, `Definir onde fazer: ${frase(x.nome)}`, 'Consultório, clínica ou hospital, com dia e equipamento disponíveis.'),
      T(`pr-${slug(x.nome)}-insumo`, `Ter fornecedor do insumo: ${frase(x.nome)}`, `Preço${num(x.valor) ? ` (você previu ${brl(num(x.valor))})` : ''}, prazo de entrega e um segundo fornecedor.`),
      T(`pr-${slug(x.nome)}-termo`, `Ter o termo de consentimento: ${frase(x.nome)}`)])],
    ['O cuidado do dia a dia', [
      T('cu-canal', `Deixar pronto o canal: ${frase(p.entre.canal) || 'WhatsApp do consultório'}`, 'Com mensagem automática dizendo o que fazer numa urgência.'),
      T('cu-checkin', 'Treinar a secretária para o check-in da semana', 'As perguntas, o dia, e o que passar para você.'),
      T('cu-crise', 'Combinar quem responde uma crise fora do horário', 'Quem vê a mensagem, e quem liga no dia seguinte.'),
      T('cu-medidas', 'Montar a ficha de acompanhamento', tem(p.metricas.scores) ? frase(p.metricas.scores) : 'O que medir no começo, no meio e no fim.'),
      ...(p.habitos.some((x) => tem(x.nome)) ? [T('cu-guia', 'Escrever o guia do paciente', `Uma página com o que fazer em casa: ${lista(p.habitos.filter((x) => tem(x.nome)).map((x) => minus(x.nome)))}.`)] : []),
      T('cu-folha', 'Imprimir a folha do paciente')]],
    ['O dinheiro e o contrato', [
      T('di-contrato', 'Contrato revisado por advogado', 'Com regras de desistência, interrupção e reembolso.'),
      T('di-imposto', 'Confirmar os impostos com o contador', num(p.calc.imp) ? `Você usou ${dec1(num(p.calc.imp))}% na conta.` : ''),
      T('di-taxa', 'Confirmar a taxa da maquininha', `Você usou ${dec1(num(p.calc.taxa))}% em ${c.n} vezes.`)]],
    ['A consulta', [
      T('co-roteiro', 'Ensaiar o roteiro três vezes em voz alta', 'Com alguém fazendo o papel do paciente.'),
      T('co-secretaria', 'Ensinar a secretária a apresentar a metodologia', aspas(p.promessa.secretaria)),
      T('co-lista', `Listar 5 pacientes${pat ? ` com ${pat}` : ''} da sua agenda`, 'São os primeiros para quem você vai oferecer.'),
      T('co-primeira', 'Marcar a primeira consulta em que vai oferecer o plano')]],
  ].filter(([, l]) => l.length);
  const vistos = new Set();
  const grupos = g.map(([t, l]) => ({ t, itens: l.filter((x) => !vistos.has(x.id) && vistos.add(x.id)).map((x) => ({ ...x, ok: !!p.tarefas[x.id] })) }));
  const todos = [...grupos.flatMap((x) => x.itens), ...p.minhasTarefas];
  return { grupos, feitos: todos.filter((x) => x.ok).length, total: todos.length };
}
export const checklistTexto = (p) => { const k = checklist(p); return `CHECKLIST${tem(p.promessa.nome) ? `: ${frase(p.promessa.nome)}` : ''} (${k.feitos} de ${k.total})\n\n${[...k.grupos, ...(p.minhasTarefas.length ? [{ t: 'Minhas tarefas', itens: p.minhasTarefas }] : [])].map((g) => `${g.t.toUpperCase()}\n${g.itens.map((x) => `${x.ok ? '[x]' : '[ ]'} ${x.t}`).join('\n')}`).join('\n\n')}`; };
