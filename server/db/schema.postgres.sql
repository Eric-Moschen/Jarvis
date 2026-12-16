-- Jarvis: estrutura do banco para PostgreSQL (13 ou mais novo).
-- O servidor roda este arquivo sozinho na primeira vez. Pode rodar de novo sem perder dados.

CREATE TABLE IF NOT EXISTS usuarios (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (char_length(email) <= 200),
  nome text CHECK (nome IS NULL OR char_length(nome) <= 120),
  senha_hash text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS senha_tokens (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS senha_tokens_user_idx ON senha_tokens (user_id);

CREATE TABLE IF NOT EXISTS perfis (
  user_id text PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('pessoal', 'empresa', 'ambos')),
  nome_empresa text CHECK (nome_empresa IS NULL OR char_length(nome_empresa) <= 120),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cartoes (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (char_length(nome) <= 120),
  limite numeric NOT NULL DEFAULT 0 CHECK (limite >= 0),
  dia_fechamento integer NOT NULL DEFAULT 1 CHECK (dia_fechamento BETWEEN 1 AND 31),
  dia_vencimento integer NOT NULL DEFAULT 10 CHECK (dia_vencimento BETWEEN 1 AND 31),
  escopo text NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cartoes_user_idx ON cartoes (user_id, criado_em);

CREATE TABLE IF NOT EXISTS transacoes (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  descricao text NOT NULL CHECK (char_length(descricao) <= 200),
  valor numeric NOT NULL CHECK (valor > 0 AND valor < 1000000000000),
  data date NOT NULL DEFAULT CURRENT_DATE,
  categoria text NOT NULL DEFAULT 'Outros' CHECK (char_length(categoria) <= 60),
  escopo text NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  cartao_id uuid REFERENCES cartoes(id) ON DELETE SET NULL,
  grupo_parcela uuid,
  parcela_num integer,
  parcelas_total integer,
  comprovante_path text CHECK (comprovante_path IS NULL OR char_length(comprovante_path) <= 500),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((grupo_parcela IS NULL AND parcela_num IS NULL AND parcelas_total IS NULL)
      OR (grupo_parcela IS NOT NULL AND parcelas_total BETWEEN 1 AND 120 AND parcela_num BETWEEN 1 AND parcelas_total))
);
CREATE INDEX IF NOT EXISTS transacoes_user_data_idx ON transacoes (user_id, data DESC);
CREATE INDEX IF NOT EXISTS transacoes_cartao_idx ON transacoes (cartao_id);
CREATE INDEX IF NOT EXISTS transacoes_grupo_idx ON transacoes (user_id, grupo_parcela);

CREATE TABLE IF NOT EXISTS contas (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('pagar', 'receber')),
  descricao text NOT NULL CHECK (char_length(descricao) <= 200),
  valor numeric NOT NULL CHECK (valor > 0 AND valor < 1000000000000),
  vencimento date NOT NULL,
  categoria text NOT NULL DEFAULT 'Outros' CHECK (char_length(categoria) <= 60),
  escopo text NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago')),
  pago_em date,
  grupo_parcela uuid,
  parcela_num integer,
  parcelas_total integer,
  comprovante_path text CHECK (comprovante_path IS NULL OR char_length(comprovante_path) <= 500),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((grupo_parcela IS NULL AND parcela_num IS NULL AND parcelas_total IS NULL)
      OR (grupo_parcela IS NOT NULL AND parcelas_total BETWEEN 1 AND 120 AND parcela_num BETWEEN 1 AND parcelas_total))
);
CREATE INDEX IF NOT EXISTS contas_user_venc_idx ON contas (user_id, vencimento);
CREATE INDEX IF NOT EXISTS contas_grupo_idx ON contas (user_id, grupo_parcela);

CREATE TABLE IF NOT EXISTS orcamentos (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  categoria text NOT NULL CHECK (char_length(categoria) <= 60),
  limite numeric NOT NULL CHECK (limite > 0),
  escopo text NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orcamentos_user_idx ON orcamentos (user_id, criado_em);

CREATE TABLE IF NOT EXISTS metas (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (char_length(nome) <= 120),
  valor_alvo numeric NOT NULL CHECK (valor_alvo > 0),
  valor_atual numeric NOT NULL DEFAULT 0 CHECK (valor_atual >= 0),
  prazo date,
  escopo text NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS metas_user_idx ON metas (user_id, criado_em);

CREATE TABLE IF NOT EXISTS investimentos (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (char_length(nome) <= 120),
  tipo text NOT NULL DEFAULT 'Renda fixa' CHECK (char_length(tipo) <= 60),
  valor_investido numeric NOT NULL CHECK (valor_investido >= 0),
  valor_atual numeric NOT NULL CHECK (valor_atual >= 0),
  data date NOT NULL DEFAULT CURRENT_DATE,
  escopo text NOT NULL DEFAULT 'pessoal' CHECK (escopo IN ('pessoal', 'empresa')),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS investimentos_user_idx ON investimentos (user_id, data);

-- Arquivos enviados (comprovantes): o conteúdo fica na pasta de uploads, aqui só o registro.
CREATE TABLE IF NOT EXISTS arquivos (
  path text PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  bucket text NOT NULL CHECK (bucket IN ('public', 'private')),
  tamanho integer NOT NULL,
  tipo text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS arquivos_user_idx ON arquivos (user_id, bucket, criado_em DESC);

-- Configurações do sistema (provedor de IA, credencial cifrada e limites).
CREATE TABLE IF NOT EXISTS config (
  chave text PRIMARY KEY,
  valor text NOT NULL
);

CREATE TABLE IF NOT EXISTS ia_uso (
  user_id text NOT NULL,
  dia text NOT NULL,
  qtd integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, dia)
);

-- Todas as tabelas públicas são acessadas exclusivamente pela API autenticada.
-- A API usa uma conexão de servidor privilegiada e aplica filtros explícitos por user_id.
-- RLS impede acesso direto via publishable/anon key do navegador.
ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE senha_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE perfis ENABLE ROW LEVEL SECURITY;
ALTER TABLE cartoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE transacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE contas ENABLE ROW LEVEL SECURITY;
ALTER TABLE orcamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE metas ENABLE ROW LEVEL SECURITY;
ALTER TABLE investimentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE arquivos ENABLE ROW LEVEL SECURITY;
ALTER TABLE config ENABLE ROW LEVEL SECURITY;
ALTER TABLE ia_uso ENABLE ROW LEVEL SECURITY;

-- Histórico idempotente dos e-mails de vencimento enviados pelo Resend.
CREATE TABLE IF NOT EXISTS email_reminders (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  conta_id uuid NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (reminder_type IN ('due_soon', 'due_today')),
  due_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (conta_id, reminder_type, due_date)
);
CREATE INDEX IF NOT EXISTS email_reminders_user_idx ON email_reminders (user_id, due_date DESC);
ALTER TABLE email_reminders ENABLE ROW LEVEL SECURITY;

-- Preferências privadas de interface por usuário.
CREATE TABLE IF NOT EXISTS preferencias_usuario (
  user_id text PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  nome_usuario text NOT NULL DEFAULT '' CHECK (char_length(nome_usuario) <= 40),
  nome_jarvis text NOT NULL DEFAULT 'Jarvis' CHECK (char_length(nome_jarvis) BETWEEN 1 AND 40),
  tema text NOT NULL DEFAULT 'system' CHECK (tema IN ('dark', 'light', 'system')),
  voz_ativa INTEGER NOT NULL DEFAULT 0 CHECK (voz_ativa IN (0, 1)),
  modo_compacto INTEGER NOT NULL DEFAULT 0 CHECK (modo_compacto IN (0, 1)),
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE preferencias_usuario ENABLE ROW LEVEL SECURITY;
