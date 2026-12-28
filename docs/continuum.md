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
- Existe um combinado para crise fora do horário (`entre.intercorrencia`), e o check-in semanal é da secretária.
- Paciente que vai exigir muito é caso complexo: a faixa começa mais alto.
- Nunca comparar o preço do plano com o gasto do paciente.
- Campos antigos (`promessa.resultado`, `promessa.prazo`, `jornada.intervalo`, `pilha.garantia`, `pilha.bonus`) continuam guardados, mas não aparecem.

Blocos e perguntas:
- Os 7 blocos do Canvas não saem: Patologia e paciente, Plano, Conexão, Entregas, Parceiros, Custos, Receita. A ordem de preencher e as perguntas podem mudar (`BLOCOS` em `plano.js`, `PASSOS` em `passos.js`).
- Uma pergunta curta por tela, começando pela patologia (`pat.nome`). As opções de toque por tema ficam em `engine/repertorio.js`. O id de cada passo é único: é por ele que `comentar` acha o comentário.
- O retrato do paciente (`perfilDe`) sai das respostas; `paciente.perfil` só existe se a pessoa quiser escrever do jeito dela.
- Tratamento: `habitos`, `parceiros` e `procs`, com nível de evidência (`evid`, sempre dado pelo médico), periodicidade, resultado esperado e `caso: 'complexo'` para o que não entra no caso simples.
- Custos: a mesma lista ganha valor nos blocos Parceiros e Custos ou na tela Números. O que é só do caso complexo fica fora do custo do simples e entra em `pisoC`; se o topo da faixa não cobre, o sistema avisa.
- Entregáveis: `engine/documento.js` monta o documento e o checklist; o roteiro vem do `motor.js`. O PDF junta os três.
- Planos da versão anterior (`rxv` menor que 4): nada some; só o primeiro bloco volta a ficar em aberto, porque pede a patologia. O antigo `calc.insumos` vira a primeira linha de `procs`.
