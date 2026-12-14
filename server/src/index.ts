// Servidor local do Jarvis: login, banco (SQLite ou PostgreSQL), arquivos e IA numa porta só.
import fs from 'node:fs'
import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import { config } from './config.js'
import { abrirBanco } from './database.js'
import { rotasAuth } from './auth.js'
import { rotasDados } from './dados.js'
import { rotasArquivos } from './arquivos.js'
import { rotasSupabaseStorage } from './storage-supabase.js'
import { rotasIA } from './ia.js'
import { rotasLembretesEmail } from './lembretes-email.js'
import { ErroDados } from './tabelas.js'

const banco = await abrirBanco()
const app = express()
app.disable('x-powered-by')

// Cabeçalhos de segurança básicos.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site')
  next()
})

// Só os endereços do .env (APP_ORIGIN) podem chamar a API pelo navegador.
app.use('/api', (req, res, next) => {
  const origem = req.headers.origin
  if (origem && config.origens.includes(origem)) {
    res.setHeader('Access-Control-Allow-Origin', origem)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, x-upsert, x-original')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE')
    res.setHeader('Access-Control-Max-Age', '600')
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})

app.get('/api/health', (_req, res) => res.json({ ok: true, banco: banco.dialeto }))
app.use('/api', express.json({ limit: '2mb' }))
app.use('/api/storage', config.isVercel ? rotasSupabaseStorage(banco) : rotasArquivos(banco, () => (process.env.PUBLIC_URL ?? '') + '/api/storage'))
if (!config.isVercel) app.use('/api/auth', rotasAuth(banco))
app.use('/api/db', rotasDados(banco))
app.use('/api/ai', rotasIA(banco))
app.use('/api/cron', rotasLembretesEmail(banco))
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }))

// Depois do "npm run build:local", o servidor também entrega o site pronto (pasta dist).
const site = path.resolve(process.env.STATIC_DIR ?? '../dist')
if (!config.isVercel && fs.existsSync(path.join(site, 'index.html'))) {
  app.use(express.static(site, { index: false, maxAge: '1h' }))
  app.get('*', (_req, res) => res.sendFile(path.join(site, 'index.html')))
}

// Erros: mensagens claras para o usuário, sem expor detalhes internos do banco.
app.use((e: any, _req: Request, res: Response, _next: NextFunction) => {
  if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'Arquivo ou pedido grande demais.' })
  if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Pedido inválido.' })
  if (e instanceof ErroDados || (e?.status && e.status < 500 && e.expose !== false)) {
    return res.status(e.status ?? 400).json({ error: e.message })
  }
  if (e?.status && e.status >= 500 && e.status < 600 && e.message) return res.status(e.status).json({ error: e.message })
  const codigo = String(e?.code ?? '')
  if (codigo.startsWith('SQLITE_CONSTRAINT') || /^(23|22)/.test(codigo)) {
    if (codigo === '23505' || codigo === 'SQLITE_CONSTRAINT_PRIMARYKEY' || codigo === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Esse registro já existe.' })
    }
    return res.status(400).json({ error: 'Dados inválidos. Confira os valores e tente de novo.' })
  }
  console.error('[erro]', e)
  res.status(500).json({ error: 'Algo deu errado no servidor. Tente de novo.' })
})

if (!config.isVercel) {
  const servidor = app.listen(config.porta, config.host, () => {
    console.log(`Jarvis rodando em http://${config.host}:${config.porta} com ${banco.dialeto === 'postgres' ? 'PostgreSQL' : 'SQLite (' + config.sqliteFile + ')'}`)
  })
  const sair = async () => { servidor.close(); await banco.fechar(); process.exit(0) }
  process.on('SIGINT', sair)
  process.on('SIGTERM', sair)
}

export default app
