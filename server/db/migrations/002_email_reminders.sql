-- Resend: controle idempotente de lembretes de vencimento.
-- Execute uma vez no SQL Editor do Supabase após a migration 001.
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
CREATE INDEX IF NOT EXISTS email_reminders_user_idx
  ON email_reminders (user_id, due_date DESC);
ALTER TABLE email_reminders ENABLE ROW LEVEL SECURITY;
