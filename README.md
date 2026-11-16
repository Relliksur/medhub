# MedHub

CRM e atendimento para clínicas (funis, agenda, WhatsApp/Instagram/Messenger, automações).
Em migração da Base44 para o Cloudflare — veja `docs/MIGRACAO_CLOUDFLARE.md` para o estado.

## Estrutura

| Pasta | O que é |
|---|---|
| `src/` | Site (React + Vite). Fala com a API pelo cliente `src/api/client.js` |
| `api/` | Servidor (Cloudflare Worker + D1): dados, login, funções da Meta, agendador |
| `base44/` | Código legado da Base44 (esquemas das entidades e funções antigas). Só sai no fim da migração |
| `docs/` | Documentação (migração, atendimento e automações) |

## Rodar localmente

```bash
npm install && (cd api && npm install)
npm run build                      # gera o site em dist/
cd api && npm run demo             # site + API com dados fictícios em http://127.0.0.1:8787
```

Login de teste: `admin@demo.test`, `usuario@demo.test` ou `master@demo.test`, senha `Senha-Forte-123`.

Para mexer no site com recarga automática: deixe `npm run demo` rodando e, na raiz, `npm run dev`
(o Vite repassa `/api` e `/functions` para a porta 8787).

## Testes e verificações (pasta `api/`)

```bash
npm test               # API + funções da Meta (banco simulado e banco real)
npm run e2e:local      # sobe o Worker no runtime do Cloudflare e confere o fluxo completo
npm run audit:sql      # lista consultas que leem a tabela inteira (custo no D1)
npm run typecheck
```

Na raiz: `npm run lint`, `npm run typecheck`, `npm run build`.

## Primeiro acesso (sistema vazio)

O sistema novo começa do zero, só com o dono. Cadastro público fechado: os demais usuários entram por convite.

```bash
cd api
npm run bootstrap-owner -- rubenscorteztrindade@gmail.com --local     # ou --remote --url https://seu-site
```

Imprime um link de uso único (vale 7 dias) onde o dono escolhe a própria senha. Rodar de novo gera outro
link e invalida o anterior. Para ver o sistema vazio localmente: `DEMO_EMPTY=1 npm run demo`.

## Prospecção (Funil de Prospecção Médica)

Módulo de Social Selling/SDR trazido do artefato do Funil. Mapa de campos: `docs/PROSPECCAO_MAPA_CAMPOS.md`.
Importar os dados (sensíveis: ficam fora do git) e ver na tela:

```bash
cd api
node scripts/import-prospeccao.mjs --funil <pasta-do-export-do-funil> --base44 ../export --owner <email-do-dono>
DEMO_EMPTY=1 DEMO_IMPORT=import-out npm run demo     # sobe o sistema local com os dados importados
```

Configuração por empresa (`/setup`), biblioteca de mensagens, telefonia (VOIP) e webhooks: `docs/PROSPECCAO_SETUP_VOIP_API.md`.

## Publicar

Ainda não publicado. A lista do que falta (segredos, plano, chaves) está em
`docs/MIGRACAO_CLOUDFLARE.md`. Publicar é `cd api && npx wrangler deploy` (depois de `npm run build`
na raiz), sempre com as migrações do banco aplicadas antes.
