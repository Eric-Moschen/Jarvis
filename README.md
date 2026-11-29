# Jarvis: gestão financeira pessoal e da empresa

O Jarvis roda de dois jeitos:

| Modo | Banco | Como iniciar |
| --- | --- | --- |
| **1dollar** (online) | PostgreSQL da 1dollar | já funciona no site publicado |
| **Local** (seu computador ou servidor) | **SQLite** ou **PostgreSQL** | `npm run server` + `npm run dev:local` |

No modo local, a pasta `server/` é o servidor próprio do Jarvis: login com senha, banco de dados, comprovantes e IA.
O site é o mesmo: no modo local, o Vite troca as bibliotecas da 1dollar pelas de `src/local/`, que falam com esse servidor.

## O que você precisa

- [Node.js 20 ou mais novo](https://nodejs.org) (o instalador traz o `npm`)
- Para PostgreSQL: o PostgreSQL 14 ou mais novo instalado (ou em Docker)

## 1. Baixar e instalar

```bash
git clone https://github.com/Eric-Moschen/Jarvis.git
cd Jarvis
npm install
npm --prefix server install
```

No Windows, `npm --prefix server install` funciona igual no PowerShell.

## 2. Configurar o servidor

Copie o arquivo de exemplo:

```bash
cp server/.env.example server/.env        # Linux / macOS
copy server\.env.example server\.env      # Windows
```

Abra `server/.env` e troque `JWT_SECRET` por um texto aleatório. Para gerar um:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Opção A: SQLite (mais simples, nada para instalar)

Deixe no `server/.env`:

```env
DB_CLIENT=sqlite
SQLITE_FILE=./data/jarvis.db
```

O arquivo `server/data/jarvis.db` e todas as tabelas são criados sozinhos na primeira vez.
**Backup:** com o servidor parado, copie o arquivo `jarvis.db` e a pasta `server/uploads`.

### Opção B: PostgreSQL

1. Crie o usuário e o banco (no `psql` como administrador):

   ```sql
   CREATE USER jarvis WITH PASSWORD 'troque-esta-senha';
   CREATE DATABASE jarvis OWNER jarvis;
   ```

   Com Docker, isso é uma linha:

   ```bash
   docker run -d --name jarvis-pg -e POSTGRES_USER=jarvis -e POSTGRES_PASSWORD=troque-esta-senha -e POSTGRES_DB=jarvis -p 5432:5432 postgres:16
   ```

2. No `server/.env`:

   ```env
   DB_CLIENT=postgres
   DATABASE_URL=postgres://jarvis:troque-esta-senha@localhost:5432/jarvis
   PG_SSL=false
   ```

   Em banco na nuvem que exige SSL (Neon, Render, RDS...), use `PG_SSL=true`.

3. As tabelas são criadas sozinhas ao iniciar o servidor (arquivo `server/db/schema.postgres.sql`).
   **Backup:** `pg_dump -U jarvis jarvis > backup.sql` e a pasta `server/uploads`.

## 3. Rodar

Em dois terminais, na pasta do projeto:

```bash
npm run server      # servidor em http://127.0.0.1:3333
npm run dev:local   # site em http://localhost:5173
```

Abra http://localhost:5173, crie sua conta e escolha Pessoal, Empresa ou as duas.

**Usar como "programa" (um processo só):**

```bash
npm run build:local
npm --prefix server start
```

Depois disso, o site inteiro abre em http://127.0.0.1:3333.

## 4. Configurações úteis (`server/.env`)

| Variável | Para que serve |
| --- | --- |
| `ALLOW_SIGNUP=false` | Depois de criar sua conta, impede novos cadastros |
| `SESSION_HOURS=12` | Horas até a sessão expirar |
| `HOST=127.0.0.1` | Só este computador acessa. Use `0.0.0.0` para abrir na rede (de preferência atrás de HTTPS) |
| `OPENAI_API_KEY=sk-...` | Liga a IA do Jarvis (leitura de comprovantes e conversa livre) |
| `ADMIN_EMAILS=voce@email.com` | Quem pode trocar a chave da IA pela tela "Configurar IA" |
| `UPLOADS_DIR=./uploads` | Pasta onde ficam os comprovantes |

**Esqueci a senha:** no modo local não há envio de e-mail. Peça "Esqueci a senha" na tela de login e o link de nova senha aparece no terminal do servidor (vale 30 minutos).

## Segurança no modo local

- Cada consulta ao banco leva o usuário logado: ninguém lê, altera ou apaga dados de outra conta.
- Senhas guardadas com scrypt e sal próprio; sessão com token assinado que expira.
- Só colunas conhecidas são aceitas (sem SQL livre) e todos os valores vão como parâmetros.
- Pessoal/Empresa da conta é aplicado pelo servidor, e não é possível usar o cartão de outra pessoa.
- Limite de tentativas de login, comprovantes privados com link assinado que expira.
- Login com Google, GitHub e Apple só existe no modo 1dollar; no local é e-mail e senha.

## Estrutura

```
src/            site (React + Vite + Tailwind)
src/local/      login, banco, arquivos e IA do modo local
server/         servidor local (Express)
server/db/      schema.sqlite.sql e schema.postgres.sql
database/       schema.sql do modo 1dollar (PostgreSQL com RLS)
```
