-- Execute uma vez no SQL Editor do Supabase após criar o schema inicial.
-- Supabase Auth controla credenciais; usuarios mantém perfil e relações do Jarvis.
ALTER TABLE usuarios ALTER COLUMN senha_hash DROP NOT NULL;

-- Os identificadores do Supabase Auth são UUIDs armazenados como texto no schema legado.
-- O backend cria/atualiza o perfil em usuarios no primeiro request autenticado.
CREATE INDEX IF NOT EXISTS arquivos_user_bucket_created_idx
  ON arquivos (user_id, bucket, criado_em DESC);
