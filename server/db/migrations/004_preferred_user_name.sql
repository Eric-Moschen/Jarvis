-- Adiciona a forma de tratamento escolhida pelo usuário sem apagar preferências existentes.
ALTER TABLE preferencias_usuario
  ADD COLUMN IF NOT EXISTS nome_usuario text NOT NULL DEFAULT ''
  CHECK (char_length(nome_usuario) <= 40);
