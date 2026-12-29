// Repertório por tema para os exemplos de resposta e para as listas de nomes. São pontos de partida:
// quem define a conduta é o médico.
import { temaDe } from './temas.js';

const HABITOS = ['Exercício físico', 'Sono', 'Alimentação', 'Uso certo da medicação', 'Controle do estresse'];
const COMPLEXO = ['Já passou por vários médicos', 'Tem outras doenças junto', 'Precisa de mais de um procedimento', 'Ansiedade ou depressão junto', 'Vai exigir mais atenção'];
const SIMPLES = ['Problema recente', 'Sem outras doenças', 'Um procedimento resolve', 'Segue bem as orientações'];
const DORES = ['Medo de nunca mais melhorar', 'Sente que virou um peso para a família', 'Vergonha de reclamar', 'Medo de depender dos outros', 'Raiva de ter gasto anos sem resolver'];

const GERAL = { pats: [], dores: DORES, habitos: HABITOS, simples: SIMPLES, complexo: COMPLEXO };
export const REPERTORIO = {
  protese: { pats: ['Artrose do quadril', 'Artrose do joelho', 'Prótese de quadril', 'Prótese de joelho'], dores: ['Medo de operar', 'Medo de depender dos filhos', 'Sente que está ficando velho antes da hora', 'Vergonha de andar mancando'], habitos: ['Fortalecimento', 'Perda de peso', 'Alimentação', 'Sono', 'Casa preparada contra quedas'], complexo: ['Já operou antes', 'Diabetes ou problema no coração', 'Osteoporose', 'Mora sem ninguém para ajudar', 'Vai exigir mais atenção'] },
  joelho: { pats: ['Lesão de menisco', 'Lesão do ligamento do joelho', 'Dor no joelho ao correr', 'Tendinite do joelho'], dores: ['Medo de nunca mais jogar', 'Perdeu a turma do esporte', 'Medo de operar', 'Não se reconhece parado'], habitos: ['Fortalecimento', 'Volta ao treino em etapas', 'Sono', 'Alimentação', 'Tênis e terreno certos'], complexo: ['Já operou o joelho', 'Lesão antiga', 'Mais de uma estrutura machucada', 'Precisa voltar a competir', 'Vai exigir mais atenção'] },
  fibro: { pats: ['Fibromialgia', 'Dor difusa pelo corpo'], dores: ['Ninguém acredita na dor dela', 'Culpa por não dar conta da família', 'Medo de ser assim para sempre', 'Se sente sozinha'], habitos: ['Exercício leve e progressivo', 'Sono', 'Controle do estresse', 'Alimentação', 'Uso certo da medicação'], complexo: ['Depressão ou ansiedade junto', 'Usa muitos remédios', 'Afastada do trabalho', 'Dor há mais de 10 anos', 'Vai exigir mais atenção'] },
  cefaleia: { pats: ['Enxaqueca crônica', 'Cefaleia por excesso de analgésico', 'Cefaleia tensional'], dores: ['Medo da próxima crise', 'Culpa por cancelar compromissos', 'Acham que é frescura', 'Medo de perder o emprego'], habitos: ['Sono regular', 'Diário de dor', 'Alimentação e hidratação', 'Exercício físico', 'Menos analgésico'], simples: ['Poucas crises por mês', 'Usa pouco analgésico', 'Gatilho conhecido', 'Nunca fez prevenção'], complexo: ['Dor quase todo dia', 'Excesso de analgésico', 'Já falhou em outros preventivos', 'Ansiedade ou depressão junto', 'Vai exigir mais atenção'] },
  coluna: { pats: ['Dor lombar crônica', 'Hérnia de disco', 'Dor no pescoço', 'Ciática', 'Dor depois de cirurgia da coluna'], dores: ['Medo de cirurgia', 'Medo de travar a qualquer hora', 'Culpa por não brincar com os filhos', 'Medo de não conseguir trabalhar'], habitos: ['Exercício físico', 'Fortalecimento', 'Sono', 'Perda de peso', 'Pausas no trabalho'], simples: ['Dor recente', 'Só lombar, sem irradiar', 'Sem cirurgia antes', 'Um procedimento resolve'], complexo: ['Já operou a coluna', 'Dor que desce para a perna', 'Usa remédio forte todo dia', 'Precisa de mais de um procedimento', 'Vai exigir mais atenção'] },
  emag: { pats: ['Obesidade', 'Sobrepeso', 'Emagrecimento sem perder músculo', 'Ganho de peso depois dos 40'], dores: ['Não poder usar a roupa que gosta', 'Se sentir mal quando vai sair', 'Evitar foto com a família', 'Não conseguir engravidar', 'Vergonha na intimidade', 'Medo de não ver os filhos crescerem'], habitos: ['Treino de força', 'Alimentação', 'Sono', 'Controle da ansiedade', 'Uso certo da medicação'], simples: ['Poucos quilos para perder', 'Sem outras doenças', 'Já faz exercício', 'Primeira tentativa com médico'], complexo: ['Diabetes ou pressão alta', 'Compulsão alimentar', 'Já fez cirurgia bariátrica', 'Lesão que impede o treino', 'Vai exigir mais atenção'] },
  diabetes: { pats: ['Diabetes tipo 2', 'Pré-diabetes', 'Pressão alta', 'Colesterol alto'], dores: ['Medo de complicação', 'Medo de insulina', 'Viu alguém da família sofrer com isso', 'Culpa a cada refeição'], habitos: ['Alimentação', 'Exercício físico', 'Sono', 'Uso certo da medicação', 'Medir em casa'], complexo: ['Usa insulina', 'Já teve complicação', 'Problema no rim ou no coração', 'Usa muitos remédios', 'Vai exigir mais atenção'] },
  mente: { pats: ['Ansiedade', 'Depressão', 'Insônia', 'Burnout', 'TDAH no adulto'], dores: ['Medo de perder o controle', 'Culpa por não estar presente', 'Vergonha de pedir ajuda', 'Medo de depender de remédio'], habitos: ['Sono', 'Exercício físico', 'Menos tela à noite', 'Menos álcool e café', 'Uso certo da medicação'], simples: ['Primeiro episódio', 'Consegue trabalhar', 'Tem apoio em casa', 'Dorme razoavelmente'], complexo: ['Já ficou afastado', 'Mais de um diagnóstico', 'Já trocou de remédio várias vezes', 'Crises frequentes', 'Vai exigir mais atenção'] },
  menopausa: { pats: ['Menopausa', 'Climatério', 'Endometriose', 'Dor pélvica'], dores: ['Não se reconhece no espelho', 'Medo de perder o casamento', 'Se sente invisível', 'Vergonha de falar da intimidade'], habitos: ['Treino de força', 'Sono', 'Alimentação', 'Menos álcool', 'Controle do estresse'], complexo: ['Histórico de câncer na família', 'Osteoporose', 'Depressão junto', 'Não pode usar hormônio', 'Vai exigir mais atenção'] },
  pele: { pats: ['Melasma', 'Acne', 'Queda de cabelo', 'Psoríase'], dores: ['Vergonha de sair sem maquiagem', 'Evitar foto', 'Sente que os outros estão olhando', 'Cansaço de tentar de tudo'], habitos: ['Protetor solar', 'Rotina de cuidados simples', 'Alimentação', 'Sono', 'Menos estresse'], complexo: ['Já piorou com tratamento', 'Área grande', 'Pele muito sensível', 'Outra doença junto', 'Vai exigir mais atenção'] },
};
const repertorio = (p) => ({ ...GERAL, ...REPERTORIO[temaDe(p).id] });
const lista = (a) => a.map((x, i) => (i ? x[0].toLowerCase() + x.slice(1) : x)).join(', ').replace(/, ([^,]*)$/, ' e $1');

// Um exemplo de boa resposta para cada pergunta aberta, no tema do plano. Serve para destravar.
export function exemplo(p, caminho) {
  const t = temaDe(p);
  const r = repertorio(p);
  return {
    'paciente.historia': t.id === 'geral' ? 'Uma senhora chegou depois de três médicos, sem dormir e com medo de não melhorar. Eu revi tudo o que ela tomava, montei um plano com a equipe e acompanhei toda semana. Hoje ela voltou a viajar com a família.' : `${t.queixa[0] ? `Chegou me dizendo: “${t.queixa[0]}” ` : ''}Eu olhei o problema por inteiro, montei um plano com a equipe e acompanhei toda semana. Hoje voltou a viver o que mais queria: ${(t.desejo[0] ?? 'a rotina de antes').toLowerCase()}.`,
    'paciente.patologias': 'Minha primeira consulta dura uma hora. Eu olho o problema por inteiro, junto o procedimento com a fisioterapia no mesmo plano e acompanho toda semana. A maioria receita um remédio e pede para voltar daqui a meses.',
    'paciente.quem': t.id === 'geral' ? 'Mulheres e homens de 40 a 60 anos, ativos no trabalho, com filhos em casa, que já passaram por vários médicos e cansaram de tentar.' : t.perfil[0],
    'problema.queixa': t.queixa[0] ? `“Doutor, eu não aguento mais. ${t.queixa[0]}”` : '“Doutor, eu já fui em todo mundo e ninguém resolve.”',
    'problema.tentou': `${lista(t.tentou.slice(0, 4))}.`,
    'problema.porque': 'Cada tratamento cuidou de uma parte. Pelo convênio a consulta é rápida, o retorno demora meses e ninguém acompanha entre uma consulta e outra.',
    'problema.deixou': `${lista(t.deixou.slice(0, 3))}.`,
    'problema.dor': `${lista(r.dores.slice(0, 3))}.`,
    'paciente.desejo': `${lista(t.desejo.slice(0, 3))}.`,
    'trat.simples': `${lista(r.simples.slice(0, 3))}. Costuma melhorar com o plano base.`,
    'trat.complexo': `${lista(r.complexo.slice(0, 3))}. Vai precisar de mais sessões e de mais atenção.`,
    'trat.casa': `${lista(r.habitos.slice(0, 3))}.`,
    causas: `${t.causas[0] ?? 'Sono ruim'}: ajuste da rotina e da medicação. ${t.causas[1] ?? 'Falta de força'}: fortalecimento com o fisioterapeuta. ${t.causas[2] ?? 'Alimentação'}: orientação do nutricionista.`,
  }[caminho] ?? '';
}
// Sugestões de nome para as listas de patologias e procedimentos.
export const exemplosDePats = (p) => REPERTORIO[temaDe({ ...p, pats: [''] }).id]?.pats ?? ['Dor lombar crônica', 'Enxaqueca crônica', 'Obesidade'];
