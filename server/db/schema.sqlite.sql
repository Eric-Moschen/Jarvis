-- Jarvis: estrutura do banco para SQLite (um arquivo no computador).
-- O servidor roda este arquivo sozinho na primeira vez. Pode rodar de novo sem perder dados.
-- Datas ficam como texto AAAA-MM-DD e horários como texto ISO. Valores em REAL.

CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE CHECK (length(email) <= 200),
  nome TEXT CHECK (nome IS NULL OR length(nome) <= 120),
  senha_hash TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS senha_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS senha_tokens_user_idx ON senha_tokens (user_id);

CREATE TABLE IF NOT EXISTS perfis (
  user_id TEXT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('pessoal', 'empresa', 'ambos')),
  nome_empresa TEXT CHECK (nome_empresa IS NULL OR length(nome_empresa) <= 120),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS cartoes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL CHECK (length(nome) <= 120),
  limite REAL NOT NULL DEFAULT 0 CHECK (limite >= 0),
  dia_fechamento INTEGER NOT NULL DEFAULT 1 CHECK (dia_fechamento BETWEEN 1 AND 31),
  dia_vencimento INTEGER NOT NULL DEFAULT 10 CHECK (dia_vencimento BETWEEN 1 AND 31),
  escopo TEXT NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS cartoes_user_idx ON cartoes (user_id, criado_em);

CREATE TABLE IF NOT EXISTS transacoes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  descricao TEXT NOT NULL CHECK (length(descricao) <= 200),
  valor REAL NOT NULL CHECK (valor > 0 AND valor < 1000000000000),
  data TEXT NOT NULL DEFAULT (date('now', 'localtime')),
  categoria TEXT NOT NULL DEFAULT 'Outros' CHECK (length(categoria) <= 60),
  escopo TEXT NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  cartao_id TEXT REFERENCES cartoes(id) ON DELETE SET NULL,
  grupo_parcela TEXT,
  parcela_num INTEGER,
  parcelas_total INTEGER,
  comprovante_path TEXT CHECK (comprovante_path IS NULL OR length(comprovante_path) <= 500),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((grupo_parcela IS NULL AND parcela_num IS NULL AND parcelas_total IS NULL)
      OR (grupo_parcela IS NOT NULL AND parcelas_total BETWEEN 1 AND 120 AND parcela_num BETWEEN 1 AND parcelas_total))
);
CREATE INDEX IF NOT EXISTS transacoes_user_data_idx ON transacoes (user_id, data DESC);
CREATE INDEX IF NOT EXISTS transacoes_cartao_idx ON transacoes (cartao_id);
CREATE INDEX IF NOT EXISTS transacoes_grupo_idx ON transacoes (user_id, grupo_parcela);

CREATE TABLE IF NOT EXISTS contas (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('pagar', 'receber')),
  descricao TEXT NOT NULL CHECK (length(descricao) <= 200),
  valor REAL NOT NULL CHECK (valor > 0 AND valor < 1000000000000),
  vencimento TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT 'Outros' CHECK (length(categoria) <= 60),
  escopo TEXT NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago')),
  pago_em TEXT,
  grupo_parcela TEXT,
  parcela_num INTEGER,
  parcelas_total INTEGER,
  comprovante_path TEXT CHECK (comprovante_path IS NULL OR length(comprovante_path) <= 500),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((grupo_parcela IS NULL AND parcela_num IS NULL AND parcelas_total IS NULL)
      OR (grupo_parcela IS NOT NULL AND parcelas_total BETWEEN 1 AND 120 AND parcela_num BETWEEN 1 AND parcelas_total))
);
CREATE INDEX IF NOT EXISTS contas_user_venc_idx ON contas (user_id, vencimento);
CREATE INDEX IF NOT EXISTS contas_grupo_idx ON contas (user_id, grupo_parcela);

CREATE TABLE IF NOT EXISTS orcamentos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  categoria TEXT NOT NULL CHECK (length(categoria) <= 60),
  limite REAL NOT NULL CHECK (limite > 0),
  escopo TEXT NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS orcamentos_user_idx ON orcamentos (user_id, criado_em);

CREATE TABLE IF NOT EXISTS metas (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL CHECK (length(nome) <= 120),
  valor_alvo REAL NOT NULL CHECK (valor_alvo > 0),
  valor_atual REAL NOT NULL DEFAULT 0 CHECK (valor_atual >= 0),
  prazo TEXT,
  escopo TEXT NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS metas_user_idx ON metas (user_id, criado_em);

CREATE TABLE IF NOT EXISTS investimentos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL CHECK (length(nome) <= 120),
  tipo TEXT NOT NULL DEFAULT 'Renda fixa' CHECK (length(tipo) <= 60),
  valor_investido REAL NOT NULL CHECK (valor_investido >= 0),
  valor_atual REAL NOT NULL CHECK (valor_atual >= 0),
  data TEXT NOT NULL DEFAULT (date('now', 'localtime')),
  escopo TEXT NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS investimentos_user_idx ON investimentos (user_id, data);

CREATE TABLE IF NOT EXISTS arquivos (
  path TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL CHECK (bucket IN ('public', 'private')),
  tamanho INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS arquivos_user_idx ON arquivos (user_id, bucket, criado_em DESC);

CREATE TABLE IF NOT EXISTS config (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ia_uso (
  user_id TEXT NOT NULL,
  dia TEXT NOT NULL,
  qtd INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, dia)
);

-- Histórico idempotente dos e-mails de vencimento enviados pelo Resend.
CREATE TABLE IF NOT EXISTS email_reminders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  conta_id TEXT NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL CHECK (reminder_type IN ('due_soon', 'due_today')),
  due_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE (conta_id, reminder_type, due_date)
);
CREATE INDEX IF NOT EXISTS email_reminders_user_idx ON email_reminders (user_id, due_date DESC);

-- Preferências privadas de interface por usuário.
CREATE TABLE IF NOT EXISTS preferencias_usuario (
  user_id TEXT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  nome_usuario TEXT NOT NULL DEFAULT '' CHECK (length(nome_usuario) <= 40),
  nome_jarvis TEXT NOT NULL DEFAULT 'Jarvis' CHECK (length(nome_jarvis) BETWEEN 1 AND 40),
  tema TEXT NOT NULL DEFAULT 'system' CHECK (tema IN ('dark', 'light', 'system')),
  voz_ativa INTEGER NOT NULL DEFAULT 0 CHECK (voz_ativa IN (0, 1)),
  modo_compacto INTEGER NOT NULL DEFAULT 0 CHECK (modo_compacto IN (0, 1)),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

