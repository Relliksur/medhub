# Canvas Continuum (planos de acompanhamento)

Sistema à parte, na mesma infraestrutura do CRM: mesmo Worker, mesmo D1 e mesma publicação.
Endereço: `/continuum/`. O médico cria a própria conta e só vê os próprios planos.

| Parte | Onde |
|---|---|
| Motor (contas, Raio-X, sugestões, roteiro, linha do tempo, regras CFM) | `src/continuum/engine/`: funções puras, usadas pelo site e pelo servidor |
| Conteúdo dos passos, temas e modelos | `engine/passos.js`, `engine/repertorio.js`, `engine/temas.js`, `engine/modelos.js`, `engine/raiox-perguntas.js` |
| Telas | `src/continuum/` (CSS próprio, sem Tailwind; entrada `continuum/index.html`) |
| Servidor | `api/src/continuum/` (rotas `/api/continuum/*`) |
| Tabelas | `api/migrations/0011_continuum.sql` (`continuum_*`) |
| Testes | `api/test/continuum.test.ts`, `api/test/continuum-engine.test.ts` |

Método (decisão do dono, 28/12/2026; vale mais que a especificação):
- O valor vem da resolução do problema na vida do paciente: blocos 1, 2 e 3. **Nunca comparar o preço com o que ele gasta.**
- No investimento: fala o valor, silêncio, e só depois as formas de pagamento.
- Blocos 5, 6 e 7 ajudam a cortar custo sem mexer no resultado. Cortar custo mantém o valor do plano (`engine/balanca.js`).

Regras que não podem quebrar:
- Conta do Continuum não é `User` do CRM. Cookie próprio (`continuum_session`, caminho `/api/continuum`) e pepper derivado.
- Toda consulta de plano filtra pelo `user_id` da sessão. Plano de outra conta responde 404.
- As fórmulas e perguntas vêm da especificação (seções 8 a 14), com as mudanças acima, e só mudam com aprovação do dono.
- As sugestões são por regra, sem IA externa: custo zero por uso.
- Gravação com `rev`: se o plano mudou em outro lugar, o servidor devolve 409 e a tela pergunta qual versão manter.

Fechar o cadastro: variável `CONTINUUM_SIGNUP` = `"false"` em `api/wrangler.jsonc`.

Onboarding (facilitador):
- O papel `facilitador` só é dado no banco (`continuum_user.role`). Só ele envia convites.
- Convite: link de uso único, 14 dias, preso ao e-mail. Ao aceitar, o plano passa para o médico (`user_id`) e o facilitador fica como `mentor_id`, com acesso para ver e editar. O médico é avisado disso.
- O roteiro segue os 12 passos do Framework de Vendas. O plano e a metodologia são o passo 9; a explicação e as analogias ficam em `engine/explicacao.js`.

Regras do método (decisões do dono, valem mais que a especificação original):
- A promessa é o trato: o que o paciente vai voltar a viver (`promessa.frase`). Sem nota, sem semanas, sem garantia e sem kit de boas-vindas. `avisoTrato` acusa número no trato.
- O paciente pode contar com o médico o plano inteiro (`entre.conte`). Consultas: quantas precisar. O número de consultas existe só para o custo e nunca aparece para o paciente.
- Existe um combinado para crise fora do horário (`crise`, em quatro respostas), e o check-in semanal é da secretária.
- Paciente que vai exigir muito é caso complexo: a faixa começa mais alto.
- Nunca comparar o preço do plano com o gasto do paciente.
- Campos antigos (`promessa.resultado`, `promessa.prazo`, `jornada.intervalo`, `pilha.garantia`, `pilha.bonus`) continuam guardados, mas não aparecem.

Blocos e perguntas:
- O Canvas é o modelo do produto, como o Business Model Canvas é o de um negócio. São 7 blocos: Patologia, Paciente, Plano, Entregas, Parceiros, Custos, Receita (`BLOCOS` em `plano.js`, `PASSOS` em `passos.js`).
- Técnica de consulta e de venda (conexão, dois caminhos, faixa, fechamento) não é pergunta: o roteiro escreve sozinho com as respostas. Quem fecha e o nome da secretária ficam na tela do roteiro.
- Perguntas abertas e específicas, sem listas de opções para somar na resposta. Quem trava abre um exemplo (`exemplo` em `repertorio.js`). O motor tira o miolo da frase por regra (`nucleo`, `itens` em `motor.js`); resposta longa vira espaço entre parênteses na fala, com o texto inteiro como lembrete.
- São 16 telas. Nenhuma resposta é pedida duas vezes: antes de somar uma pergunta, confira se outra já traz a mesma resposta. Escolha com botão só para fato (quem decide, onde atende).
- `paciente.decide`: quando a família decide, o roteiro, a explicação e as objeções são outros (`roteiroFamilia`). O filho não é o paciente.
- `causas` são linhas (causa e o que o plano faz com ela): é a metodologia. `pendencias` lista o que ficou em branco; bloco concluído não quer dizer completo.
- Pergunta que saiu continua à vista só em plano que já tinha a resposta (`antigo` em `passos.js`).
- De 1 a 4 patologias (`pats`). Não perguntar quantidade nem origem de pacientes: isso é captação.
- Sem nível de evidência científica. O plano lista procedimentos e profissionais indicados, com o resultado esperado.
- Um plano tem uma duração. Outra duração é outro plano (`outraDuracao` copia e ajusta consultas e sessões).

Custo e preço:
- Cada linha de `parceiros`, `procs` e `custos` tem o caso simples e o complexo (campo com `C` no fim; em branco vale o do simples).
- Margem é sobre o preço: preço = custo / (1 - margem - impostos) / (1 - desconto à vista), sempre para cima, terminado em 997. Quem escolhe é o médico (de 0 a 80%); 20% é só o ponto de partida, e zero vale, porque o honorário já está no custo. O honorário do médico é custo, pago antes do lucro.
- O complexo usa a mesma margem sobre o custo dele. A folga (`calc.folga`) só vale enquanto o complexo não tem custo próprio, para a faixa existir. `seComplicar` diz se o valor do caso simples paga um caso que complicou.

Entregáveis: `engine/documento.js` monta o documento e o checklist; o roteiro vem do `motor.js`. O PDF junta os três.

Planos de versões anteriores (`rxv` menor que 5): `deAntes`, em `plano.js`, muda o texto de lugar sem perder nada e troca a margem antiga pela porcentagem equivalente, para o preço não mudar sozinho.

O PDF: `telas/Apresentacao.jsx` monta páginas de 1920 x 1080 com as respostas e o navegador imprime ("Baixar em PDF"). Página sem resposta some, e texto longo encolhe até caber. O texto é o da pessoa, com maiúscula, ponto final e acento corrigidos por regra (`acentos` em `motor.js`); não há IA reescrevendo. A folha do paciente continua em A4.

Versão 6 do formato: `deCinco` converte planos da versão 5 sem mudar o preço. A margem mostrada cai porque passa a contar o desconto à vista, que antes saía dela.

## Sugestões que a pessoa recusa

`diagnostico`, `economias` e `pendencias` devolvem itens com `id` estável. O que a pessoa recusa, dispensa ou já aplicou vai para `plano.recusados` e some da lista; passar `true` como segundo argumento traz tudo de novo. O id de avisos sobre uma lista (`procs:`, `equipe:`, `custos:`) leva os nomes: se entrar um item novo sem valor, o aviso volta.

Procedimento sem quantidade e sem valor já está no honorário (`noHonorario`) e aparece como incluído. Zero escrito é que não entra.

## Os desenhos do documento

`engine/desenhos.js` decide o que entra (corta respostas em itens, escolhe o modelo do mecanismo, escreve a fala) e `partes/Desenhos.jsx` desenha em SVG puro. Sem IA e sem custo por uso. São sete: a ponte, o mecanismo (quatro modelos: poupança de saúde, roda, vai e volta, iceberg), a escada, os dois caminhos, a equipe, a linha entre as consultas e o ciclo da semana. Desenho sem resposta suficiente não aparece. A escolha e a fala da pessoa ficam em `plano.desenho`; vazio, vale o sugerido. Para criar um modelo novo: um item em `MECANISMOS`, a fala em `falaDoMecanismo`, o SVG em `MODELO` e o id na lista de `normalizar`.
