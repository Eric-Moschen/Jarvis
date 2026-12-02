-- Execute uma vez no SQL Editor do Supabase após criar o schema inicial.
-- Supabase Auth controla credenciais; usuarios mantém perfil e relações do Jarvis.
ALTER TABLE usuarios ALTER COLUMN senha_hash DROP NOT NULL;

-- Os identificadores do Supabase Auth são UUIDs armazenados como texto no schema legado.
-- O backend cria/atualiza o perfil em usuarios no primeiro request autenticado.
CREATE INDEX IF NOT EXISTS arquivos_user_bucket_created_idx
  ON arquivos (user_id, bucket, criado_em DESC);

-- Bloqueia acesso direto via PostgREST com publishable/anon key.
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
