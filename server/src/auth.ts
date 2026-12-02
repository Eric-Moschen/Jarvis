// Login local: senha com scrypt (sal próprio por usuário) e sessão com JWT assinado.
import crypto from 'node:crypto'
import { promisify } from 'node:util'
import { Router, type Request, type Response, type NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import type { Banco } from './database.js'
import { config } from './config.js'

const scrypt = promisify(crypto.scrypt) as (s: string, salt: Buffer, len: number) => Promise<Buffer>

export type ReqLogada = Request & { userId: string; email: string }

async function gerarHash(senha: string) {
  const sal = crypto.randomBytes(16)
  const h = await scrypt(senha, sal, 64)
  return `scrypt$${sal.toString('base64')}$${h.toString('base64')}`
}
async function confere(senha: string, guardado: string) {
  const [alg, sal, h] = guardado.split('$')
  if (alg !== 'scrypt' || !sal || !h) return false
  const esperado = Buffer.from(h, 'base64')
  const calculado = await scrypt(senha, Buffer.from(sal, 'base64'), esperado.length)
  return crypto.timingSafeEqual(esperado, calculado)
}
// Hash de uma senha qualquer: usado quando o e-mail não existe, para o tempo de resposta não denunciar isso.
const HASH_FALSO = gerarHash(crypto.randomBytes(12).toString('hex'))

function validaSenha(s: unknown): string {
  if (typeof s !== 'string' || s.length < 8) throw erro(400, 'A senha precisa ter pelo menos 8 caracteres.')
  if (s.length > 200) throw erro(400, 'Senha muito longa.')
  if (!/[a-zA-Z]/.test(s) || !/\d/.test(s)) throw erro(400, 'A senha precisa ter letras e números.')
  return s
}
function validaEmail(e: unknown): string {
  const v = typeof e === 'string' ? e.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 200) throw erro(400, 'Informe um e-mail válido.')
  return v
}
function erro(status: number, msg: string) {
  return Object.assign(new Error(msg), { status })
}

// Limite simples de tentativas por IP (protege contra quem tenta adivinhar senha).
const tentativas = new Map<string, { n: number; ate: number }>()
function limita(chave: string, max = 10, janelaMs = 15 * 60_000) {
  const agora = Date.now()
  const t = tentativas.get(chave)
  if (!t || t.ate < agora) {
    tentativas.set(chave, { n: 1, ate: agora + janelaMs })
    return
  }
  t.n++
  if (t.n > max) throw erro(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.')
}
setInterval(() => {
  const agora = Date.now()
  for (const [k, v] of tentativas) if (v.ate < agora) tentativas.delete(k)
}, 60_000).unref()

const publico = (u: { id: string; email: string; nome: string | null }) => ({
  id: u.id,
  email: u.email,
  name: u.nome,
  avatarUrl: null,
  emailVerified: false,
})

function emitirToken(u: { id: string; email: string }) {
  return jwt.sign({ email: u.email }, config.jwtSecret, { subject: u.id, expiresIn: config.sessaoHoras * 3600, algorithm: 'HS256' })
}

/** Lê o token do cabeçalho Authorization e confere a assinatura. */
export function lerSessao(req: Request): { userId: string; email: string } | null {
  const h = req.headers.authorization
  if (!h?.startsWith('Bearer ')) return null
  try {
    const p = jwt.verify(h.slice(7), config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload
    if (typeof p.sub !== 'string' || typeof p.email !== 'string') return null
    return { userId: p.sub, email: p.email }
  } catch {
    return null
  }
}

export function exigeLogin(banco?: Banco) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authorization = req.headers.authorization
    if (config.supabaseUrl && config.supabaseAnonKey) {
      if (!authorization?.startsWith('Bearer ')) return res.status(401).json({ error: 'Entre na sua conta para continuar.' })
      try {
        const response = await fetch(config.supabaseUrl + '/auth/v1/user', {
          headers: { apikey: config.supabaseAnonKey, authorization },
        })
        if (!response.ok) return res.status(401).json({ error: 'Sessão inválida ou expirada.' })
        const user = await response.json() as { id?: string; email?: string; user_metadata?: { name?: string; full_name?: string } }
        if (!user.id || !user.email) return res.status(401).json({ error: 'Sessão inválida.' })
        if (banco) {
          await banco.query(
            'INSERT INTO usuarios (id, email, nome, senha_hash) VALUES (?, ?, ?, NULL) ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, nome = COALESCE(EXCLUDED.nome, usuarios.nome)',
            [user.id, user.email.toLowerCase(), user.user_metadata?.name ?? user.user_metadata?.full_name ?? null],
          )
        }
        Object.assign(req, { userId: user.id, email: user.email })
        return next()
      } catch (e) { return next(e) }
    }
    const session = lerSessao(req)
    if (!session) return res.status(401).json({ error: 'Entre na sua conta para continuar.' })
    Object.assign(req, session)
    next()
  }
}

export function rotasAuth(banco: Banco) {
  const r = Router()
  const ip = (req: Request) => req.ip ?? 'desconhecido'

  r.get('/providers', (_req, res) => res.json({ password: true, oauth: [] }))

  r.post('/signup', async (req, res, next) => {
    try {
      limita('signup:' + ip(req), 5, 60 * 60_000)
      if (!config.cadastroAberto) throw erro(403, 'Novos cadastros estão desligados neste servidor.')
      const email = validaEmail(req.body?.email)
      const senha = validaSenha(req.body?.password)
      const nome = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) || null : null
      const [existe] = await banco.query('SELECT id FROM usuarios WHERE email = ?', [email])
      if (existe) throw erro(409, 'Já existe uma conta com este e-mail. Entre com sua senha.')
      const u = { id: crypto.randomUUID(), email, nome }
      await banco.query('INSERT INTO usuarios (id, email, nome, senha_hash) VALUES (?, ?, ?, ?)', [u.id, email, nome, await gerarHash(senha)])
      res.json({ token: emitirToken(u), user: publico(u) })
    } catch (e) {
      next(e)
    }
  })

  r.post('/signin', async (req, res, next) => {
    try {
      limita('signin:' + ip(req))
      const email = validaEmail(req.body?.email)
      const senha = typeof req.body?.password === 'string' ? req.body.password : ''
      const [u] = await banco.query('SELECT id, email, nome, senha_hash FROM usuarios WHERE email = ?', [email])
      const ok = u ? await confere(senha, u.senha_hash) : (await confere(senha, await HASH_FALSO), false)
      if (!u || !ok) throw erro(401, 'E-mail ou senha incorretos.')
      tentativas.delete('signin:' + ip(req))
      res.json({ token: emitirToken(u as { id: string; email: string }), user: publico(u as any) })
    } catch (e) {
      next(e)
    }
  })

  r.post('/signout', (_req, res) => res.json({ ok: true }))

  r.get('/me', exigeLogin(banco), async (req, res, next) => {
    try {
      const [u] = await banco.query('SELECT id, email, nome FROM usuarios WHERE id = ?', [(req as ReqLogada).userId])
      if (!u) return res.status(401).json({ error: 'Sessão expirada. Entre de novo.' })
      res.json({ user: publico(u as any) })
    } catch (e) {
      next(e)
    }
  })

  r.patch('/me', exigeLogin(banco), async (req, res, next) => {
    try {
      const nome = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : ''
      if (!nome) throw erro(400, 'Informe seu nome.')
      const id = (req as ReqLogada).userId
      await banco.query('UPDATE usuarios SET nome = ? WHERE id = ?', [nome, id])
      const [u] = await banco.query('SELECT id, email, nome FROM usuarios WHERE id = ?', [id])
      res.json({ user: publico(u as any) })
    } catch (e) {
      next(e)
    }
  })

  // Sem servidor de e-mail no modo local: o link de nova senha aparece no terminal do servidor.
  r.post('/password/forgot', async (req, res, next) => {
    try {
      limita('forgot:' + ip(req), 5)
      const email = validaEmail(req.body?.email)
      const destino = typeof req.body?.redirectTo === 'string' ? req.body.redirectTo : ''
      const permitido = config.origens.some((o) => destino === o || destino.startsWith(o + '/'))
      const [u] = await banco.query('SELECT id FROM usuarios WHERE email = ?', [email])
      if (u && permitido) {
        const token = crypto.randomBytes(32).toString('base64url')
        const hash = crypto.createHash('sha256').update(token).digest('hex')
        const expira = new Date(Date.now() + 30 * 60_000).toISOString()
        await banco.query('DELETE FROM senha_tokens WHERE user_id = ?', [u.id])
        await banco.query('INSERT INTO senha_tokens (token_hash, user_id, expira_em) VALUES (?, ?, ?)', [hash, u.id, expira])
        const url = new URL(destino)
        url.searchParams.set('reset_token', token)
        console.log(`\n[Jarvis] Link para criar nova senha de ${email} (vale 30 minutos):\n${url}\n`)
      }
      res.json({ ok: true })
    } catch (e) {
      next(e)
    }
  })

  r.post('/password/reset', async (req, res, next) => {
    try {
      limita('reset:' + ip(req))
      const token = typeof req.body?.token === 'string' ? req.body.token : ''
      const senha = validaSenha(req.body?.password)
      const hash = crypto.createHash('sha256').update(token).digest('hex')
      const [t] = await banco.query('SELECT user_id, expira_em FROM senha_tokens WHERE token_hash = ?', [hash])
      if (!t || Date.parse(String(t.expira_em)) < Date.now()) throw erro(400, 'Link inválido ou expirado. Peça um novo.')
      await banco.query('UPDATE usuarios SET senha_hash = ? WHERE id = ?', [await gerarHash(senha), t.user_id])
      await banco.query('DELETE FROM senha_tokens WHERE user_id = ?', [t.user_id])
      res.json({ ok: true })
    } catch (e) {
      next(e)
    }
  })

  return r
}
