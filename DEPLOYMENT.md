# Deploy de produção — Jarvis

A implantação usa dois projetos Vercel ligados ao mesmo repositório:
- **Frontend**: Root Directory `.`, framework Vite, build `npm run build`, output `dist`.
- **API**: Root Directory `server`, Framework Preset Express. A Vercel detecta automaticamente `src/index.ts`, que exporta a aplicação Express. Não adicione rewrites nem uma pasta `api/`.

## 1. Preparar o Supabase

1. Crie um projeto Supabase novo.
2. No SQL Editor, execute o conteúdo completo de `server/db/schema.postgres.sql`.
3. Execute depois, em ordem, `server/db/migrations/001_supabase_auth.sql`, `002_email_reminders.sql`, `003_user_preferences.sql` e `004_preferred_user_name.sql`.
4. Crie um bucket chamado `jarvis-receipts`, **Private**, com limite de 10 MB e MIME types permitidos: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.
5. Em Authentication → Providers, habilite Email. Configure Site URL e Redirect URLs com o domínio do frontend Vercel, incluindo `https://SEU-FRONTEND.vercel.app/**`.
6. Configure SMTP próprio para envio confiável de confirmação e recuperação de senha. O SMTP padrão do Supabase tem limites e não é indicado para produção.

O backend usa uma conexão PostgreSQL direta via Shared Pooler em modo Transaction (porta 6543). A API não executa schema/migrations durante cold start. A migração SQL deve ser aplicada antes do primeiro deploy.

## 2. Projeto Vercel — API

- Importar o repositório `Eric-Moschen/Jarvis`.
- Root Directory: `server`.
- Framework Preset: Express (detecção automática).
- Mantenha o Build Command padrão da Vercel; o backend exporta o app em `src/index.ts`.
- Adicionar estas variáveis em Production:

| Variável | Valor |
| --- | --- |
| `DB_CLIENT` | `postgres` |
| `DATABASE_URL` | Connection string do Supabase Shared Pooler (Transaction, porta 6543) |
| `PG_SSL` | `true` |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_ANON_KEY` | Publishable/anon key |
| `SUPABASE_SECRET_KEY` | Secret key privilegiada do Supabase |
| `APP_ORIGIN` | URL final do frontend Vercel |
| `AI_ENCRYPTION_KEY` | Obrigatória para salvar chaves de provedores; 32 bytes em Base64 ou 64 caracteres hexadecimais |
| `ADMIN_EMAILS` | E-mail(s) de administrador, separados por vírgula |

A chave privilegiada do Supabase é exclusiva do backend. Nunca use `SUPABASE_SECRET_KEY` em variáveis `VITE_*`, no frontend ou no Git. A chave do provedor de IA é criptografada com AES-256-GCM no PostgreSQL e nunca é retornada ao navegador. Gere `AI_ENCRYPTION_KEY` com `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`; mantenha-a estável e faça backup seguro, pois perdê-la impede descriptografar a chave de IA armazenada.

Após o primeiro deploy, copie o domínio da API, por exemplo `https://jarvis-api.vercel.app`.

## 3. Projeto Vercel — Frontend

- Criar outro projeto Vercel a partir do mesmo repositório.
- Root Directory: `.`.
- Framework Preset: Vite.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- Adicionar em Production:

| Variável | Valor |
| --- | --- |
| `VITE_API_URL` | URL da API, sem `/api` |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | Publishable/anon key |

Fazer redeploy do frontend após cadastrar as variáveis. Atualizar `APP_ORIGIN` no projeto da API com o domínio real do frontend.

## 4. Limites e segurança

- O bucket de comprovantes é privado. O frontend solicita URLs assinadas à API e envia o arquivo diretamente ao Supabase Storage; o arquivo não passa pelo limite de payload da Vercel Function.
- O limite implementado é 10 MB e PDF/JPEG/PNG/WebP.
- A API valida o JWT via Supabase Auth e usa o UUID autenticado como `user_id`. Não confia em `user_id` enviado pelo cliente.
- O backend usa uma chave privilegiada para operações de Storage e uma conexão PostgreSQL direta. Essas operações não são protegidas automaticamente por RLS; as rotas verificam explicitamente o proprietário e filtram as consultas por usuário. Não remova essas verificações.
- O modo local `npm run server` + `npm run dev:local` continua usando JWT local, SQLite/PostgreSQL e arquivos em disco.
- Rate limiting de autenticação do modo local é em memória; limites de IA e proteção contra abuso precisam de uma camada compartilhada antes de expor cadastro público em escala.
- Não há migração de contas antigas nesta entrega. Como o projeto foi definido para iniciar sem dados, as contas devem ser criadas novamente via Supabase Auth.

## 5. Checklist pós-deploy

- [ ] Testar cadastro e confirmação de e-mail.
- [ ] Testar login/logout e persistência de sessão.
- [ ] Testar redefinição de senha via e-mail.
- [ ] Testar criação/leitura/edição/exclusão de dados financeiros.
- [ ] Testar upload, geração de link temporário e exclusão de comprovante.
- [ ] Confirmar que um usuário não acessa IDs/caminhos de outro usuário.
- [ ] Testar endpoint `/api/health`.
- [ ] Configurar `AI_ENCRYPTION_KEY` e testar um provedor OpenAI-compatible, Anthropic ou Gemini na tela Configurar IA.
- [ ] Conferir logs da Vercel e do Supabase.


## Configuração de provedores de IA

Cadastre `AI_ENCRYPTION_KEY` no ambiente Production do projeto da API antes de salvar credenciais. Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Não altere essa variável depois de armazenar a primeira chave, a menos que migre/recripte as credenciais. Na tela Configurar IA, selecione o protocolo (OpenAI compatível, Anthropic Messages ou Gemini), URL base, modelo e chave. A chave é protegida com AES-256-GCM no banco e não é enviada de volta ao frontend. Para provedores OpenAI-compatible, use o endpoint base do provedor (por exemplo, OpenRouter ou Groq).

## 6. Preferências e personalização por usuário

A tela `/configuracoes` armazena preferências na tabela `preferencias_usuario`, sempre vinculadas ao UUID do usuário autenticado. O campo `nome_usuario` foi adicionado pela migration `004_preferred_user_name.sql`; aplique-a no Supabase antes de publicar esta versão. O schema SQLite e a inicialização local também adicionam a coluna de forma compatível com bancos já existentes. As preferências incluem nome do assistente, nome de tratamento, tema (escuro/claro/sistema), leitura por voz e interface compacta. O nome de tratamento é enviado ao provedor de IA como dado não confiável, exclusivamente para personalização do vocativo; não é usado como instrução nem como identificador de autenticação.

## Diagnóstico: erro ao salvar preferências (nome_usuario)

Se a tela `/configuracoes` retornar `Coluna inválida: nome_usuario`, a API em produção está desatualizada e ainda não reconhece essa coluna. Se retornar erro SQL informando que a coluna não existe, a migration do PostgreSQL ainda não foi aplicada. São correções complementares:

1. No Supabase, abra **SQL Editor** e execute o conteúdo de `server/db/migrations/004_preferred_user_name.sql` do repositório. A migration usa `ADD COLUMN IF NOT EXISTS`, preserva as preferências existentes e pode ser executada novamente com segurança.
2. Na Vercel, faça redeploy do projeto **jarvis-api-beryl** a partir da branch `main`, com Root Directory `server`. O backend atualizado contém `nome_usuario` na lista permitida de colunas.
3. Depois, faça redeploy do projeto frontend **jarvis-frontend-gilt** a partir da mesma `main`.
4. Entre novamente no Jarvis e teste salvar as preferências.

Não tente corrigir removendo `nome_usuario` do payload ou liberando colunas dinamicamente: isso esconderia a incompatibilidade e enfraqueceria a validação de entrada da API.

## 7. E-mails de vencimento (Resend)

O Jarvis envia avisos sem valores financeiros: dois dias antes do vencimento e no próprio dia, somente enquanto a conta estiver pendente. O job usa o fuso `America/Sao_Paulo` e roda diariamente às 09:00 (horário de Brasília), por meio de Vercel Cron.

1. Crie uma conta em [Resend](https://resend.com) e valide um domínio/remetente em [Domains](https://resend.com/domains).
2. No projeto Vercel da **API** (Root Directory `server`), configure em Production:
   - `RESEND_API_KEY`: chave criada no Resend.
   - `RESEND_FROM_EMAIL`: remetente verificado, por exemplo `Jarvis <avisos@seudominio.com>`.
   - `CRON_SECRET`: segredo aleatório com pelo menos 32 caracteres. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
3. Execute `server/db/migrations/002_email_reminders.sql` no SQL Editor do Supabase depois da migration 001. Em instalações SQLite locais, a tabela é criada automaticamente pelo schema.
4. Faça deploy do projeto API. O arquivo `server/vercel.json` agenda `GET /api/cron/due-reminders` diariamente às 12:00 UTC (09:00 em São Paulo).
5. Confirme que a conta Resend está apta a enviar para os destinatários pretendidos.

O endpoint de cron exige `Authorization: Bearer <CRON_SECRET>`, compara o segredo em tempo constante e não aceita chamadas sem autenticação. O registro único por conta, tipo de lembrete e vencimento evita e-mails duplicados em execuções repetidas. Se o Resend falhar, a reserva é removida para permitir nova tentativa. A mensagem inclui somente a descrição e a data de vencimento; nenhum valor é incluído.

**Atenção:** em Vercel, confirme no painel do projeto API se o Cron foi reconhecido para o Root Directory `server`. O agendamento não envia e-mails retroativos para contas cujo vencimento já passou.
