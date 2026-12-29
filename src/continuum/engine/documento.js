// Os entregáveis do médico: o documento do plano, explicado etapa por etapa, e o checklist para
// tirar o plano do papel. O roteiro da consulta vem do motor. Tudo sai das respostas da conversa.
import { atendeEmCasa, brl, brl2, calcular, daFamilia, dec1, num, ONDE, patDe, perfilDe, tem } from './plano.js';
import { causasDe } from './balanca.js';
import { analogiaFalas, conteFala, criseFala, falaCompleta, frase, lerFases, maius, minus, secretariaFala, semSemana } from './motor.js';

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
  // sem quantidade e sem valor, o item faz parte do cuidado; zero escrito é que não entra
  const q = (x, k, c2) => { const n = c2 ? cx(x, k) : num(x[k]); return n ? dec1(n) : tem(x[k]) || tem(x[`${k}C`]) ? 'não entra' : 'incluído'; };
  const fam = daFamilia(p);
  const causas = p.causas.filter((x) => tem(x.causa));
  const temFaz = causas.some((x) => tem(x.faz));
  // a coluna “o que se espera” só aparece se alguém escreveu
  const itensDe = (l, nome, k, t, um, rs) => { const e = l.some((x) => tem(x.espera)); return { t, cab: [um, ...(e ? ['O que se espera'] : []), ...rs], l: l.map((x) => [frase(x[nome]), ...(e ? [frase(x.espera)] : []), q(x, k), q(x, k, true)]) }; };
  const R = (n) => (n ? brl(n) : '—');
  const s = [
    { id: 'patologia', bloco: 'patologia', t: 'A patologia', pares: [['O que este plano trata', p.pats.filter(tem).map(frase).join(', ')], ['Quem decide', p.paciente.decide ? (fam ? 'A família' : 'O próprio paciente') : '', true], ['Onde atende', lista(ONDE.filter(([k]) => p.paciente.onde.split(',').includes(k)).map(([, x]) => minus(x))).replace(/^./, (x) => x.toUpperCase()), true], ['Por que com você', frase(p.paciente.patologias)], ['Uma história', falaCompleta(p.paciente.historia), true]] },
    { id: 'paciente', bloco: 'paciente', t: 'O paciente', intro: tem(p.paciente.quem) || tem(p.paciente.perfil) ? falaCompleta(p.paciente.quem || perfilDe(p)) : '', pares: [
      [fam ? 'O problema, na voz da família' : 'O problema, na voz dele', aspas(p.problema.queixa)], ['Há quanto tempo', frase(p.problema.tempo)], ['O que já tentou', frase(p.problema.tentou)], ['O que faltou', frase(p.problema.porque)],
      [fam ? 'O que a família deixou de viver' : 'O que deixou de viver', frase(p.problema.deixou)], [fam ? 'Do que a família tem medo' : 'Do que tem medo', frase(p.problema.dor)], [fam ? 'O que a família mais quer' : 'O que quer de volta', frase(p.paciente.desejo)]] },
    { id: 'plano', bloco: 'plano', t: `O plano de ${meses(c.meses)}`, intro: causasDe(p).length && !temFaz ? `O que está por trás do problema: ${lista(causasDe(p).map(minus))}.` : '', pares: [
      ['Nome', frase(p.promessa.nome)], ['O trato', aspas(p.promessa.frase)], ['Como explicar para o paciente', aspas(p.promessa.como)], ['Uma comparação que ajuda', aspas(analogiaFalas(p).join(' ')), true], ['O que melhora primeiro', semSemana(p.jornada.micro), true], ['Quando o plano acaba', falaCompleta(p.ciclo.renovacao)], ['O que o paciente faz em casa', frase(p.trat.casa), true]],
      etapas: lerFases(p).map((f) => [f.nome, f.objetivo]), tabelas: [
        temFaz && { t: 'A metodologia', cab: ['O que está por trás do problema', 'O que o plano faz'], l: causas.map((x) => [maius(frase(x.causa)), frase(x.faz)]) },
        pr.length && itensDe(pr, 'nome', 'qtd', 'Procedimentos', 'Procedimento', ['Caso simples', 'Caso complexo']),
        eq.length && itensDe(eq, 'quem', 'sessoes', 'Profissionais', 'Profissional', ['Sessões no simples', 'Sessões no complexo']),
        (tem(p.trat.simples) || tem(p.trat.complexo)) && { t: 'Caso simples e caso complexo', cab: ['', 'Simples', 'Complexo'], l: [['Como reconhecer', frase(p.trat.simples), frase(p.trat.complexo)], ...(c.cons ? [['Consultas previstas', dec1(c.cons), dec1(c.consC)], ['Custo para você', brl(c.piso), brl(c.pisoC)], ['Valor do plano', brl(c.alvo), brl(c.X2)]] : [])] },
        p.pilha.itens.some((i) => tem(i.ent)) && { t: 'O que pode atrapalhar, e o que você faz', cab: ['O que atrapalha', 'O que o plano faz'], l: p.pilha.itens.filter((i) => tem(i.ent)).map((i) => [frase(i.obs), frase(i.ent)]) },
      ].filter(Boolean) },
    { id: 'entregas', bloco: 'entregas', t: 'O que está incluído', pares: [['O que você entrega', p.entregas.inclui.split('\n').map((x) => frase(x)).filter(Boolean).join('. ')], ['Por onde vocês se falam', frase(p.entre.canal)], ['Quando a equipe responde', frase(p.entre.horario)], ['Conte comigo', aspas(conteFala(p)), true], ['Quem faz o check-in', frase(p.entre.quem)], ['Dia do check-in', frase(p.entre.quando)], ['O que pergunta, e o que chega até você', frase(p.entre.regra)], ['O que chega até você', frase(p.entre.leva), true], ['Dúvida, urgência e emergência', aspas(criseFala(p))]] },
    { id: 'custos', bloco: 'custos', t: 'Quanto custa entregar', pares: c.cons ? [] : [['Consultas previstas', '']], tabelas: c.cons ? [{ t: 'Por paciente', cab: ['', 'Caso simples', 'Caso complexo'], l: [
      ['Seu honorário', brl(c.simples.tempo), brl(c.complexo.tempo)], ...(c.vDesloc ? [['Dele, em deslocamento', brl(c.vDesloc * c.cons), brl(c.vDesloc * c.consC)]] : []), ...eq.filter((x) => cx(x, 'sessoes') * num(x.valor)).map((x) => [frase(x.quem), R(num(x.sessoes) * num(x.valor)), R(cx(x, 'sessoes') * num(x.valor))]), ...pr.filter((x) => cx(x, 'qtd') * num(x.valor)).map((x) => [frase(x.nome), R(num(x.qtd) * num(x.valor)), R(cx(x, 'qtd') * num(x.valor))]),
      ...outros.map((x) => [frase(x.nome), R(num(x.valor)), R(cx(x, 'valor'))]), ['Total', brl(c.piso), brl(c.pisoC)]] }] : [] },
    { id: 'receita', bloco: 'receita', t: 'O valor do plano', pares: c.cons ? [
      ['Faixa que você fala', `${brl(c.alvo)} a ${brl(c.X2)}`], ['Margem', `${dec1(num(p.calc.margem))}%, já com o desconto à vista`], ['No cartão', `${c.n}x de ${brl2(c.parcela)}`], ['À vista', brl(c.aVista)], ['Sobra além do seu honorário', brl(c.margem)], ['Se um caso simples complicar', falaCompleta(p.trat.muda) || (c.seComplicar < 0 ? `Faltam ${brl(-c.seComplicar)}. Combine a reavaliação do plano e do valor` : `Ainda sobram ${brl(c.seComplicar)}`)], ['Como pagar a equipe', frase(p.parcPag), true]] : [['Valor do plano', '']] },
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
  const pr = p.procs.filter((x) => tem(x.nome) && num(x.valor)); // só o que tem material para comprar
  const sec = /secret/i.test(p.entre.quem);
  const T = (id, t, d = '') => ({ id, t, d });
  const g = [
    ['A equipe', eq.map((x) => T(`eq-${slug(x.quem)}`, `Fechar a parceria: ${frase(x.quem)}`, `Combinar ${num(x.valor) ? `${brl(num(x.valor))} por sessão` : 'o valor por sessão'}, agenda para os seus pacientes e pagamento contra nota.`))
      .concat(eq.length ? [T('eq-conversa', 'Criar um grupo da equipe', 'Para todos falarem do mesmo caso. Só quem atende o paciente, e com autorização dele ou da família.')] : [])],
    ['Os procedimentos', pr.flatMap((x) => [
      T(`pr-${slug(x.nome)}-lugar`, `Definir onde fazer: ${frase(x.nome)}`, `${atendeEmCasa(p) ? 'Na casa, no' : 'No'} consultório ou no hospital, com dia e equipamento disponíveis.`),
      T(`pr-${slug(x.nome)}-insumo`, `Ter fornecedor do material: ${frase(x.nome)}`, `Preço${num(x.valor) ? ` (você previu ${brl(num(x.valor))})` : ''}, prazo de entrega e um segundo fornecedor.`),
      T(`pr-${slug(x.nome)}-termo`, `Ter o termo de consentimento: ${frase(x.nome)}`)])],
    ['Os outros custos', p.custos.filter((x) => tem(x.nome)).map((x) => T(`cu2-${slug(x.nome)}`, `Confirmar o preço: ${frase(x.nome)}`, num(x.valor) || num(x.valorC) ? `Você previu ${brl(Math.max(num(x.valor), num(x.valorC)))} por paciente.` : ''))],
    ['O cuidado do dia a dia', [
      T('cu-canal', `Deixar pronto o canal: ${frase(p.entre.canal) || 'WhatsApp do consultório'}`, 'Com mensagem automática dizendo o horário e o que fazer numa urgência.'),
      T('cu-checkin', sec ? 'Treinar a secretária para o check-in da semana' : 'Deixar programada a mensagem do check-in da semana', falaCompleta(p.entre.regra) || 'As perguntas, o dia, e o que chega até você.'),
      T('cu-crise', 'Combinar quem atende quando você não pode', falaCompleta(p.crise.responde) || 'Em plantão, férias e de madrugada.'),
      ...(tem(p.trat.casa) ? [T('cu-guia', 'Escrever o guia do paciente', `Uma página com o que fazer em casa: ${minus(p.trat.casa).replace(/\n/g, ', ')}.`)] : []),
      T('cu-folha', 'Imprimir a folha do paciente')]],
    ['O dinheiro e o contrato', [
      T('di-contrato', 'Contrato revisado por advogado', 'Com o que está incluído, desistência, pausa, reembolso, e o que muda se o caso ficar mais complexo.'),
      T('di-imposto', 'Confirmar os impostos com o contador', num(p.calc.imp) ? `Você usou ${dec1(num(p.calc.imp))}% na conta.` : ''),
      T('di-taxa', 'Confirmar a taxa do cartão', `Você usou ${dec1(num(p.calc.taxa))}% em ${c.n} vezes.`)]],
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
