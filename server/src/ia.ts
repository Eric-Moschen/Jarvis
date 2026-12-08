// Integração de IA do Jarvis. Chaves criptografadas em repouso e usadas somente no servidor.
import crypto from 'node:crypto'
import net from 'node:net'
import { Router } from 'express'
import type { Banco } from './database.js'
import { config } from './config.js'
import { exigeLogin, type ReqLogada } from './auth.js'

type Ajustes = {
  protocol: 'openai' | 'anthropic' | 'gemini'
  provider: string
  baseUrl: string
  textModel: string
  imageModel: string
  perVisitorDay: number
  totalDay: number
}
const PADRAO: Ajustes = {
  protocol: 'openai',
  provider: 'OpenAI',
  baseUrl: 'https://api.openai.com/v1',
  textModel: 'gpt-4o-mini',
  imageModel: 'gpt-image-1',
  perVisitorDay: 100,
  totalDay: 1000,
}
const erro = (status: number, msg: string) => Object.assign(new Error(msg), { status })
const hoje = () => new Date().toISOString().slice(0, 10)
const dica = (k: string | null) => (k ? k.slice(0, 3) + '...' + k.slice(-4) : null)

function encryptionKey(): Buffer {
  const raw = config.aiEncryptionKey
  if (!raw) throw erro(503, 'Configure AI_ENCRYPTION_KEY no ambiente do servidor antes de salvar uma chave.')
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64')
  if (key.length !== 32) throw erro(500, 'AI_ENCRYPTION_KEY deve conter 32 bytes em hexadecimal (64 caracteres) ou Base64.')
  return key
}
function encrypt(value: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.')
}
function decrypt(value: string): string {
  const [version, iv, tag, data] = value.split('.')
  if (version !== 'v1' || !iv || !tag || !data) throw erro(500, 'A chave de IA armazenada possui formato inválido.')
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}
function validBaseUrl(input: unknown): string {
  if (typeof input !== 'string' || input.length > 500) throw erro(400, 'Informe uma URL base válida para a API do provedor.')
  let url: URL
  try { url = new URL(input.trim()) } catch { throw erro(400, 'URL base inválida.') }
  if (url.protocol !== 'https:') throw erro(400, 'A URL da API deve usar HTTPS.')
  if (url.username || url.password || url.search || url.hash) throw erro(400, 'A URL base não pode conter credenciais, parâmetros ou fragmentos.')
  const host = url.hostname.toLowerCase()
  const ip = host.replace(/^\[|\]$/g, '')
  const ipVersion = net.isIP(ip)
  const localHost = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')
  const privateV4 = ipVersion === 4 && /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(ip)
  const privateV6 = ipVersion === 6 && (ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80'))
  if (localHost || privateV4 || privateV6) throw erro(400, 'A URL da API deve apontar para um host público.')
  return url.toString().replace(/\/$/, '')
}
function validText(value: unknown, label: string, max = 120): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw erro(400, `Informe ${label} (até ${max} caracteres).`)
  return value.trim()
}

export function rotasIA(banco: Banco) {
  const r = Router()
  r.use(exigeLogin(banco))

  async function lerConfig(chave: string) {
    const [l] = await banco.query('SELECT valor FROM config WHERE chave = ?', [chave])
    return l ? String(l.valor) : null
  }
  async function ajustes(): Promise<Ajustes> {
    const raw = await lerConfig('ai_settings')
    try { return { ...PADRAO, ...(raw ? JSON.parse(raw) : {}) } } catch { return PADRAO }
  }
  async function chaveAtual() {
    const encrypted = await lerConfig('ai_api_key_enc')
    if (encrypted) return decrypt(encrypted)
    // Migra a configuração local antiga, antes salva sem criptografia, para o formato cifrado.
    const legacy = await lerConfig('openai_key')
    if (!legacy) return null
    const sealed = encrypt(legacy)
    await banco.transacao(async (query) => {
      await query('DELETE FROM config WHERE chave = ?', ['openai_key'])
      await query('INSERT INTO config (chave, valor) VALUES (?, ?)', ['ai_api_key_enc', sealed])
    })
    return legacy
  }
  const ehAdmin = (req: unknown) => config.admins.includes((req as ReqLogada).email.toLowerCase())

  r.get('/status', async (req, res, next) => {
    try {
      const key = await chaveAtual()
      const [usage] = await banco.query('SELECT qtd FROM ia_uso WHERE user_id = ? AND dia = ?', [(req as ReqLogada).userId, hoje()])
      const settings = await ajustes()
      res.json({
        configured: !!key,
        admin: ehAdmin(req),
        hint: dica(key),
        settings: { ...settings, baseUrl: settings.baseUrl },
        usedToday: Number(usage?.qtd ?? 0),
      })
    } catch (e) { next(e) }
  })

  r.put('/config', async (req, res, next) => {
    try {
      if (!ehAdmin(req)) throw erro(403, 'Somente administradores listados em ADMIN_EMAILS podem configurar a IA.')
      const apiKeyInput = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : ''
      const apiKey = apiKeyInput ? validText(apiKeyInput, 'a chave da API', 2000) : await chaveAtual()
      if (!apiKey) throw erro(400, 'Informe a chave de API do provedor.')
      const settings: Ajustes = {
        protocol: (['openai', 'anthropic', 'gemini'].includes(req.body?.protocol) ? req.body.protocol : 'openai') as Ajustes['protocol'],
        provider: validText(req.body?.provider, 'o provedor', 80),
        baseUrl: validBaseUrl(req.body?.baseUrl),
        textModel: validText(req.body?.textModel, 'o modelo de texto', 160),
        imageModel: typeof req.body?.imageModel === 'string' && req.body.imageModel.trim().length <= 160 ? req.body.imageModel.trim() : PADRAO.imageModel,
        perVisitorDay: Number.isInteger(req.body?.perVisitorDay) ? Math.min(Math.max(req.body.perVisitorDay, 1), 100000) : PADRAO.perVisitorDay,
        totalDay: Number.isInteger(req.body?.totalDay) ? Math.min(Math.max(req.body.totalDay, 1), 1000000) : PADRAO.totalDay,
      }
      const encrypted = encrypt(apiKey)
      await banco.transacao(async (query) => {
        await query('DELETE FROM config WHERE chave IN (?, ?, ?)', ['ai_api_key_enc', 'ai_settings', 'openai_key'])
        await query('INSERT INTO config (chave, valor) VALUES (?, ?)', ['ai_api_key_enc', encrypted])
        await query('INSERT INTO config (chave, valor) VALUES (?, ?)', ['ai_settings', JSON.stringify(settings)])
      })
      res.json({ configured: true, hint: dica(apiKey), settings })
    } catch (e) { next(e) }
  })

  r.delete('/config', async (req, res, next) => {
    try {
      if (!ehAdmin(req)) throw erro(403, 'Somente administradores podem remover a configuração da IA.')
      await banco.query('DELETE FROM config WHERE chave IN (?, ?, ?)', ['ai_api_key_enc', 'ai_settings', 'openai_key'])
      res.json({ ok: true })
    } catch (e) { next(e) }
  })

  r.post('/text', async (req, res, next) => {
    try {
      const { userId } = req as ReqLogada
      const key = await chaveAtual()
      if (!key) throw erro(503, 'Configure um provedor e uma chave de API na tela Configurar IA.')
      const messages = req.body?.messages
      const valid = Array.isArray(messages) && messages.length > 0 && messages.length <= 60 &&
        messages.every((m: any) => ['system', 'user', 'assistant'].includes(m?.role) && typeof m.content === 'string' && m.content.length <= 60000)
      if (!valid) throw erro(400, 'Mensagens inválidas.')
      const settings = await ajustes()
      const day = hoje()
      const [mine] = await banco.query('SELECT qtd FROM ia_uso WHERE user_id = ? AND dia = ?', [userId, day])
      if (Number(mine?.qtd ?? 0) >= settings.perVisitorDay) throw erro(429, 'Você atingiu o limite diário de uso da IA.')
      const [total] = await banco.query('SELECT COALESCE(SUM(qtd), 0) AS n FROM ia_uso WHERE dia = ?', [day])
      if (Number(total?.n ?? 0) >= settings.totalDay) throw erro(429, 'O limite diário de uso da IA foi atingido.')
      await banco.query('INSERT INTO ia_uso (user_id, dia, qtd) VALUES (?, ?, 1) ON CONFLICT (user_id, dia) DO UPDATE SET qtd = ia_uso.qtd + 1', [userId, day])

      const maxTokens = Number.isInteger(req.body?.maxTokens) ? Math.min(Math.max(req.body.maxTokens, 16), 4000) : 1500
      let endpoint = ''
      let headers: Record<string, string> = { 'content-type': 'application/json' }
      let payload: Record<string, unknown>
      if (settings.protocol === 'anthropic') {
        endpoint = settings.baseUrl.replace(/\/$/, '') + '/messages'
        headers = { ...headers, 'x-api-key': key, 'anthropic-version': '2023-06-01' }
        const system = messages.filter((m: any) => m.role === 'system').map((m: any) => m.content).join('\n\n')
        payload = { model: settings.textModel, max_tokens: maxTokens, messages: messages.filter((m: any) => m.role !== 'system'), ...(system ? { system } : {}) }
      } else if (settings.protocol === 'gemini') {
        endpoint = settings.baseUrl.replace(/\/$/, '') + '/models/' + encodeURIComponent(settings.textModel) + ':generateContent?key=' + encodeURIComponent(key)
        const system = messages.filter((m: any) => m.role === 'system').map((m: any) => m.content).join('\n\n')
        payload = {
          contents: messages.filter((m: any) => m.role !== 'system').map((m: any) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          generationConfig: { maxOutputTokens: maxTokens, ...(req.body?.json ? { responseMimeType: 'application/json' } : {}) },
        }
      } else {
        endpoint = settings.baseUrl.replace(/\/$/, '') + '/chat/completions'
        headers.authorization = 'Bearer ' + key
        payload = { model: settings.textModel, messages, max_tokens: maxTokens, ...(req.body?.json ? { response_format: { type: 'json_object' } } : {}) }
      }
      const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(60000), redirect: 'error' })
      const data: any = await response.json().catch(() => ({}))
      if (!response.ok) {
        console.error('[IA] Provedor retornou HTTP', response.status, data?.error?.code ?? '')
        throw erro(502, response.status === 401 || response.status === 403 ? 'O provedor recusou a chave de API. Confira a chave e as permissões.' : 'O provedor de IA não respondeu corretamente. Verifique o modelo, os créditos e a URL base.')
      }
      const text = settings.protocol === 'anthropic'
        ? data?.content?.find((item: any) => item?.type === 'text')?.text
        : settings.protocol === 'gemini'
          ? data?.candidates?.[0]?.content?.parts?.map((part: any) => part?.text ?? '').join('')
          : data?.choices?.[0]?.message?.content
      if (typeof text !== 'string') throw erro(502, 'O provedor não retornou uma resposta de texto válida.')
      res.json({ text })
    } catch (e) { next(e) }
  })

  r.post('/image', (_req, res) => res.status(501).json({ error: 'Geração de imagens ainda não está disponível nesta integração.' }))
  return r
}
