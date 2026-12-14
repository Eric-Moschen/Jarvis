-- Preferências privadas por usuário (nome do assistente, tema e acessibilidade).
CREATE TABLE IF NOT EXISTS preferencias_usuario (
  user_id text PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  nome_jarvis text NOT NULL DEFAULT 'Jarvis' CHECK (char_length(nome_jarvis) BETWEEN 1 AND 40),
  tema text NOT NULL DEFAULT 'system' CHECK (tema IN ('dark', 'light', 'system')),
  voz_ativa integer NOT NULL DEFAULT 0 CHECK (voz_ativa IN (0, 1)),
  modo_compacto integer NOT NULL DEFAULT 0 CHECK (modo_compacto IN (0, 1)),
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE preferencias_usuario ENABLE ROW LEVEL SECURITY;
