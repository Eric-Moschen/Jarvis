import 'dotenv/config'
import crypto from 'node:crypto'

const env = process.env

function segredo() {
  const s = env.JWT_SECRET?.trim()
  if (s && s.length >= 32) return s
  if (env.SUPABASE_URL && (env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY)) return crypto.randomBytes(48).toString('hex')
  if (env.NODE_ENV === 'production') {
    throw new Error('Defina JWT_SECRET no arquivo .env com pelo menos 32 caracteres antes de rodar em produção.')
  }
  console.warn('[aviso] JWT_SECRET ausente ou curto: usando um segredo temporário. Todos saem da conta quando o servidor reinicia.')
  return crypto.randomBytes(48).toString('hex')
}

const cliente = (env.DB_CLIENT ?? 'sqlite').trim().toLowerCase()
if (cliente !== 'sqlite' && cliente !== 'postgres') {
  throw new Error('DB_CLIENT deve ser "sqlite" ou "postgres".')
}
if (cliente === 'postgres' && !env.DATABASE_URL) {
  throw new Error('Com DB_CLIENT=postgres, defina DATABASE_URL no .env (ex.: postgres://usuario:senha@localhost:5432/jarvis).')
}

export const config = {
  porta: Number(env.PORT ?? 3333),
  host: env.HOST ?? '127.0.0.1',
  dbClient: cliente as 'sqlite' | 'postgres',
  sqliteFile: env.SQLITE_FILE ?? './data/jarvis.db',
  databaseUrl: env.DATABASE_URL ?? '',
  pgSsl: env.PG_SSL === 'true',
  supabaseUrl: (env.SUPABASE_URL ?? '').replace(/\/$/, ''),
  supabaseAnonKey: env.SUPABASE_ANON_KEY ?? env.SUPABASE_PUBLISHABLE_KEY ?? '',
  supabaseServiceKey: env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  isVercel: env.VERCEL === '1',
  jwtSecret: segredo(),
  /** Tempo de sessão em horas. */
  sessaoHoras: Number(env.SESSION_HOURS ?? 12),
  /** Endereços que podem chamar a API (separados por vírgula). */
  origens: [
    ...(env.APP_ORIGIN ?? 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
    `http://localhost:${env.PORT ?? 3333}`,
    `http://127.0.0.1:${env.PORT ?? 3333}`,
  ],
  uploadsDir: env.UPLOADS_DIR ?? './uploads',
  /** E-mails que podem configurar a IA na tela Configurar IA (separados por vírgula). */
  admins: (env.ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  aiEncryptionKey: env.AI_ENCRYPTION_KEY?.trim() || null,
  /** Segredo exclusivo para autenticar o cron de lembretes. */
  cronSecret: env.CRON_SECRET?.trim() || null,
  resendApiKey: env.RESEND_API_KEY?.trim() || null,
  resendFromEmail: env.RESEND_FROM_EMAIL?.trim() || null,
  /** Liga o cadastro de novas contas. Depois de criar a sua, pode desligar com ALLOW_SIGNUP=false. */
  cadastroAberto: env.ALLOW_SIGNUP !== 'false',
}
