// Camada única de acesso ao banco: o resto do servidor escreve SQL com "?" e não sabe se é SQLite ou PostgreSQL.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from './config.js'

export type Linha = Record<string, any>

export interface Banco {
  dialeto: 'sqlite' | 'postgres'
  /** Roda um comando e devolve as linhas (use RETURNING em insert/update/delete para receber as linhas). */
  query(sql: string, params?: unknown[]): Promise<Linha[]>
  /** Roda várias operações numa transação: se uma falhar, nenhuma vale. */
  transacao<T>(fn: (q: Banco['query']) => Promise<T>): Promise<T>
  fechar(): Promise<void>
}

const SCHEMA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../db')

async function abrirSqlite(arquivo: string): Promise<Banco> {
  const { default: Database } = await import('better-sqlite3')
  fs.mkdirSync(path.dirname(path.resolve(arquivo)), { recursive: true })
  const db = new Database(arquivo)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.exec(fs.readFileSync(path.join(SCHEMA_DIR, 'schema.sqlite.sql'), 'utf8'))
  // Atualiza bancos SQLite existentes sem recriar tabelas nem afetar os dados do usuário.
  const preferenciasColunas = db.pragma('table_info(preferencias_usuario)') as Array<{ name: string }>
  if (!preferenciasColunas.some((coluna) => coluna.name === 'nome_usuario')) {
    db.exec("ALTER TABLE preferencias_usuario ADD COLUMN nome_usuario TEXT NOT NULL DEFAULT '' CHECK (length(nome_usuario) <= 40)")
  }

  // SQLite não aceita true/false nem objetos: converte antes de enviar.
  const prep = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v)
  const query = async (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql)
    const args = params.map(prep)
    if (st.reader) return st.all(...args) as Linha[]
    st.run(...args)
    return []
  }
  return {
    dialeto: 'sqlite',
    query,
    async transacao(fn) {
      db.exec('BEGIN')
      try {
        const r = await fn(query)
        db.exec('COMMIT')
        return r
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    async fechar() {
      db.close()
    },
  }
}

async function abrirPostgres(url: string): Promise<Banco> {
  const pg = await import('pg')
  const { Pool, types } = pg.default
  // Datas voltam como texto AAAA-MM-DD, números decimais como número e horários como ISO, igual ao SQLite.
  types.setTypeParser(1082, (v: string) => v)
  types.setTypeParser(1700, (v: string) => Number(v))
  types.setTypeParser(20, (v: string) => Number(v))
  types.setTypeParser(1184, (v: string) => new Date(v).toISOString())
  const ca = process.env.SUPABASE_CA_CERT

if (config.isVercel && config.pgSsl && !ca) {
  throw new Error('SUPABASE_CA_CERT não configurado')
}

const pool = new Pool({
  connectionString: url,
  max: config.isVercel ? 1 : 10,
  ssl: config.pgSsl
    ? {
        ca,
        rejectUnauthorized: true
      }
    : undefined
})
  if (!config.isVercel) await pool.query(fs.readFileSync(path.join(SCHEMA_DIR, 'schema.postgres.sql'), 'utf8'))

  // Troca os "?" por $1, $2... (o servidor nunca põe "?" dentro de textos do SQL).
  const numerar = (sql: string) => {
    let i = 0
    return sql.replace(/\?/g, () => '$' + ++i)
  }
  const rodar = (c: { query: (s: string, p: unknown[]) => Promise<{ rows: Linha[] }> }) => async (sql: string, params: unknown[] = []) =>
    (await c.query(numerar(sql), params.map((v) => (v === undefined ? null : v)))).rows

  return {
    dialeto: 'postgres',
    query: rodar(pool),
    async transacao(fn) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const r = await fn(rodar(client))
        await client.query('COMMIT')
        return r
      } catch (e) {
        await client.query('ROLLBACK')
        throw e
      } finally {
        client.release()
      }
    },
    async fechar() {
      await pool.end()
    },
  }
}

export async function abrirBanco(): Promise<Banco> {
  if (config.dbClient === 'postgres') return abrirPostgres(config.databaseUrl)
  return abrirSqlite(config.sqliteFile)
}
