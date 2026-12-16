# Jarvis — gestão financeira pessoal e empresarial

O Jarvis possui dois modos de execução:

| Modo | Autenticação | Banco | Arquivos |
| --- | --- | --- | --- |
| Local | JWT local | SQLite ou PostgreSQL | Disco local |
| Produção | Supabase Auth | Supabase PostgreSQL | Supabase Storage privado |

## Desenvolvimento local

Requisitos: Node.js 20+.

```bash
npm install
npm --prefix server install
npm run server
npm run dev:local
```

O backend local inicia em `http://127.0.0.1:3333` e o frontend em `http://localhost:5173`.

Copie `server/.env.example` para `server/.env`. Por padrão, o modo local usa SQLite:

```env
DB_CLIENT=sqlite
SQLITE_FILE=./data/jarvis.db
```

Para usar PostgreSQL local, configure `DB_CLIENT=postgres`, `DATABASE_URL` e `PG_SSL=false`.

Build e execução como um único serviço local:

```bash
npm run build:local
npm --prefix server start
```

## Produção

A produção utiliza **dois projetos Vercel** conectados ao mesmo repositório:

- Frontend: Root Directory `.`, build `npm run build`, output `dist`.
- API: Root Directory `server`, framework Express detectado automaticamente. A entrada é `server/src/index.ts`.

O backend usa Supabase Auth para validar tokens, PostgreSQL para persistência e Storage privado para comprovantes. A chave privilegiada do Supabase e a chave de criptografia da IA permanecem exclusivamente nas variáveis de ambiente do projeto de API. O Jarvis aceita provedores compatíveis com OpenAI Chat Completions; a chave é criptografada no PostgreSQL e nunca chega ao navegador.

O procedimento de configuração, variáveis, SQL inicial, bucket e checklist está em [DEPLOYMENT.md](./DEPLOYMENT.md).

## Regras financeiras

- **Contas** é um controle de obrigações a pagar/receber. Marcar uma conta como paga atualiza somente o status e a data de pagamento; não cria transação no extrato.
- **Lançamentos** compõem o extrato financeiro. Ao cadastrar um novo lançamento, a opção de incluí-lo também na aba Contas é opcional e vem desmarcada.
- Quando habilitada, uma despesa cria uma conta a pagar e uma receita cria uma conta a receber. Descrição, valor, categoria e escopo são herdados; o vencimento inicial usa a data do lançamento.
- Em lançamentos parcelados, cada parcela gera uma conta correspondente, com sua data e valor. Editar um lançamento existente não cria contas automaticamente.
- O painel soma as faturas abertas dos cartões visíveis no escopo selecionado. O histórico mensal permite escolher uma competência independente para cada cartão, identifica a fatura pelo mês de vencimento e considera o período entre vencimentos.

Detalhes em [docs/FINANCIAL_RULES.md](./docs/FINANCIAL_RULES.md). As opções de personalização estão descritas em [docs/USER_PREFERENCES.md](./docs/USER_PREFERENCES.md).

## Segurança e isolamento de dados

- O backend valida os tokens com Supabase Auth e deriva o `user_id` da identidade validada; não aceita proprietário informado pelo navegador.
- Preferências de personalização são armazenadas em `preferencias_usuario`, isoladas por `user_id`; nomes informados pelo usuário são limitados e tratados como dados não confiáveis no prompt da IA.
- As rotas de dados restringem consultas pelo usuário autenticado.
- Comprovantes ficam em bucket privado; uploads e downloads usam URLs assinadas com validação de propriedade.
- A API usa conexão PostgreSQL privilegiada. Portanto, RLS não substitui as verificações explícitas de propriedade implementadas no backend.
- Nunca exponha `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_ENCRYPTION_KEY` ou qualquer chave de provedor em variáveis `VITE_*` ou no repositório.

## Estrutura

```
src/                 Frontend React + Vite
src/local/           Adaptadores locais
src/production/      Adaptadores Supabase + API Jarvis
server/src/          API Express, autenticação e regras de negócio
server/api/          Entry point para Vercel Functions
server/db/           Schemas e migrations PostgreSQL/SQLite
DEPLOYMENT.md        Runbook de produção
```


O painel permite selecionar o mês de referência. Lançamentos com descrição iniciada por "Salário" são atribuídos, apenas no cálculo gerencial, ao mês anterior ao recebimento. Por exemplo, `SalárioJaneiro` registrado em janeiro compõe o resumo de dezembro e não quita nem altera contas. As despesas do cartão são atribuídas ao período entre o dia seguinte ao vencimento anterior e o vencimento da competência selecionada.

## E-mails de vencimento

O serviço opcional de lembretes usa Resend e Vercel Cron. Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` e `CRON_SECRET` no projeto de API e aplique `server/db/migrations/002_email_reminders.sql`, `003_user_preferences.sql` e `004_preferred_user_name.sql` no Supabase. O job envia avisos sem valores em D-2 e D-0 para contas a pagar ainda pendentes. Consulte [DEPLOYMENT.md](./DEPLOYMENT.md).
