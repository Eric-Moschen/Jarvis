// IA do Jarvis no modo local: o servidor guarda a chave da OpenAI e repassa os pedidos. O navegador nunca vê a chave.
import { Router } from 'express'
import type { Banco } from './database.js'
import { config } from './config.js'
import { exigeLogin(banco), type ReqLogada } from './auth.js'

type Ajustes = { imageModel: string; textModel: string; perVisitorDay: number; totalDay: number }
const PADRAO: Ajustes = { imageModel: 'gpt-image-1', textModel: 'gpt-4o-mini', perVisitorDay: 100, totalDay: 1000 }

const erro = (status: number, msg: string) => Object.assign(new Error(msg), { status })
const hoje = () => new Date().toISOString().slice(0, 10)

export function rotasIA(banco: Banco) {
  const r = Router()
  r.use(exigeLogin(banco))

  async function lerConfig(chave: string) {
    const [l] = await banco.query('SELECT valor FROM config WHERE chave = ?', [chave])
    return l ? String(l.valor) : null
  }
  async function gravarConfig(chave: string, valor: string | null) {
    await banco.query('DELETE FROM config WHERE chave = ?', [chave])
    if (valor !== null) await banco.query('INSERT INTO config (chave, valor) VALUES (?, ?)', [chave, valor])
  }
  // A chave do .env tem prioridade sobre a salva pela tela.
  const chaveAtual = async () => config.openaiKey ?? (await lerConfig('openai_key'))
  async function ajustes(): Promise<Ajustes> {
    const s = await lerConfig('ia_ajustes')
    try {
      return { ...PADRAO, ...(s ? JSON.parse(s) : {}) }
    } catch {
      return PADRAO
    }
  }
  const ehAdmin = (req: unknown) => config.admins.includes((req as ReqLogada).email.toLowerCase())
  const dica = (k: string | null) => (k ? k.slice(0, 3) + '...' + k.slice(-4) : null)

  r.get('/status', async (req, res, next) => {
    try {
      const k = await chaveAtual()
      const [u] = await banco.query('SELECT qtd FROM ia_uso WHERE user_id = ? AND dia = ?', [(req as ReqLogada).userId, hoje()])
      res.json({ configured: !!k, admin: ehAdmin(req), hint: dica(k), settings: await ajustes(), usedToday: Number(u?.qtd ?? 0) })
    } catch (e) {
      next(e)
    }
  })

  r.put('/key', async (req, res, next) => {
    try {
      if (!ehAdmin(req)) throw erro(403, 'Só o administrador (e-mail em ADMIN_EMAILS no .env do servidor) pode configurar a IA.')
      const k = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : ''
      if (!/^sk-[A-Za-z0-9_\-]{20,}$/.test(k)) throw erro(400, 'Essa não parece uma chave da OpenAI (começa com sk-).')
      await gravarConfig('openai_key', k)
      res.json({ hint: dica(k) })
    } catch (e) {
      next(e)
    }
  })

  r.delete('/key', async (req, res, next) => {
    try {
      if (!ehAdmin(req)) throw erro(403, 'Só o administrador pode configurar a IA.')
      await gravarConfig('openai_key', null)
      res.json({ ok: true })
    } catch (e) {
      next(e)
    }
  })

  r.patch('/settings', async (req, res, next) => {
    try {
      if (!ehAdmin(req)) throw erro(403, 'Só o administrador pode configurar a IA.')
      const atual = await ajustes()
      const b = req.body ?? {}
      const novo: Ajustes = {
        imageModel: typeof b.imageModel === 'string' && b.imageModel.length <= 60 ? b.imageModel : atual.imageModel,
        textModel: typeof b.textModel === 'string' && b.textModel.length <= 60 ? b.textModel : atual.textModel,
        perVisitorDay: Number.isInteger(b.perVisitorDay) && b.perVisitorDay >= 0 ? b.perVisitorDay : atual.perVisitorDay,
        totalDay: Number.isInteger(b.totalDay) && b.totalDay >= 0 ? b.totalDay : atual.totalDay,
      }
      await gravarConfig('ia_ajustes', JSON.stringify(novo))
      res.json({ settings: novo })
    } catch (e) {
      next(e)
    }
  })

  r.post('/text', async (req, res, next) => {
    try {
      const { userId } = req as ReqLogada
      const k = await chaveAtual()
      if (!k) throw erro(503, 'A IA ainda não foi configurada neste servidor.')
      const msgs = req.body?.messages
      const valido =
        Array.isArray(msgs) &&
        msgs.length > 0 &&
        msgs.length <= 60 &&
        msgs.every((m: any) => ['system', 'user', 'assistant'].includes(m?.role) && typeof m.content === 'string' && m.content.length <= 60_000)
      if (!valido) throw erro(400, 'Mensagem inválida.')

      const a = await ajustes()
      const dia = hoje()
      const [meu] = await banco.query('SELECT qtd FROM ia_uso WHERE user_id = ? AND dia = ?', [userId, dia])
      if (Number(meu?.qtd ?? 0) >= a.perVisitorDay) throw erro(429, 'Você atingiu o limite de uso da IA por hoje.')
      const [tot] = await banco.query('SELECT COALESCE(SUM(qtd), 0) AS n FROM ia_uso WHERE dia = ?', [dia])
      if (Number(tot?.n ?? 0) >= a.totalDay) throw erro(429, 'O limite diário de IA do sistema acabou. Tente amanhã.')
      await banco.query(
        'INSERT INTO ia_uso (user_id, dia, qtd) VALUES (?, ?, 1) ON CONFLICT (user_id, dia) DO UPDATE SET qtd = ia_uso.qtd + 1',
        [userId, dia],
      )

      const maxTokens = Number.isInteger(req.body?.maxTokens) ? Math.min(Math.max(req.body.maxTokens, 16), 4000) : 1500
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + k },
        body: JSON.stringify({
          model: a.textModel,
          messages: msgs,
          max_tokens: maxTokens,
          ...(req.body?.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      })
      const data: any = await resp.json().catch(() => ({}))
      if (!resp.ok) {
        const m = data?.error?.code === 'insufficient_quota' ? 'Sua conta da OpenAI está sem créditos.' : 'A IA não respondeu agora. Tente de novo.'
        throw erro(502, m)
      }
      res.json({ text: String(data?.choices?.[0]?.message?.content ?? '') })
    } catch (e) {
      next(e)
    }
  })

  r.post('/image', (_req, res) => res.status(501).json({ error: 'Geração de imagem não está disponível no modo local.' }))

  return r
}
