import { Router } from 'express'
import type { Banco } from './database.js'
import { config } from './config.js'
import { exigeLogin, type ReqLogada } from './auth.js'

const BUCKET = 'jarvis-receipts'
const MAX_BYTES = 10 * 1024 * 1024
const TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
function magicMatches(type: string, data: Buffer) {
  if (type === 'application/pdf') return data.subarray(0, 5).toString() === '%PDF-'
  if (type === 'image/jpeg') return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
  if (type === 'image/png') return data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
  if (type === 'image/webp') return data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP'
  return false
}
const erro = (status: number, message: string) => Object.assign(new Error(message), { status })

function pathSeguro(value: unknown, userId: string) {
  if (typeof value !== 'string' || !value.startsWith(userId + '/') || value.length > 500 ||
      value.split('/').some(part => !part || part === '.' || part === '..') ||
      !/^[a-zA-Z0-9._/-]+$/.test(value)) throw erro(400, 'Caminho de arquivo inválido.')
  return value
}
function headers() {
  if (!config.supabaseUrl || !config.supabaseServiceKey) throw erro(503, 'Storage do Supabase não configurado no servidor.')
  const key = config.supabaseServiceKey
  return { apikey: key, ...(key.startsWith('sb_secret_') ? {} : { authorization: 'Bearer ' + key }), 'content-type': 'application/json' }
}
async function supabaseRequest(path: string, init: RequestInit) {
  const response = await fetch(config.supabaseUrl + path, init)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw erro(response.status >= 500 ? 502 : response.status, 'Não foi possível concluir a operação de armazenamento.')
  return data as any
}
export function rotasSupabaseStorage(banco: Banco) {
  const r = Router()
  r.use(exigeLogin(banco))

  r.post('/sign-upload', async (req, res, next) => {
    try {
      const userId = (req as ReqLogada).userId
      const path = pathSeguro(req.body?.path, userId)
      const contentType = String(req.body?.contentType ?? '')
      const size = Number(req.body?.size)
      if (!TYPES.has(contentType) || !Number.isInteger(size) || size <= 0 || size > MAX_BYTES) throw erro(400, 'Tipo de arquivo não permitido ou arquivo acima de 10 MB.')
      const [existing] = await banco.query('SELECT path FROM arquivos WHERE path = ? AND user_id = ?', [path, userId])
      if (existing && req.body?.upsert !== true) throw erro(409, 'Já existe um arquivo com esse nome.')
      const result = await supabaseRequest('/storage/v1/object/upload/sign/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/'), {
        method: 'POST', headers: { ...headers(), 'x-upsert': req.body?.upsert === true ? 'true' : 'false' },
      })
      const token = String(result.token ?? '')
      if (!token) throw erro(502, 'O Storage não retornou um token de upload.')
      res.json({ signedUrl: result.url ?? result.signedURL ?? '', token, path })
    } catch (e) { next(e) }
  })

  r.post('/confirm-upload', async (req, res, next) => {
    try {
      const userId = (req as ReqLogada).userId
      const path = pathSeguro(req.body?.path, userId)
      const contentType = String(req.body?.contentType ?? '')
      const size = Number(req.body?.size)
      if (!TYPES.has(contentType) || !Number.isInteger(size) || size <= 0 || size > MAX_BYTES) throw erro(400, 'Metadados do arquivo inválidos.')
      const objectResponse = await fetch(config.supabaseUrl + '/storage/v1/object/authenticated/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/'), {
        method: 'GET', headers: headers(),
      })
      if (!objectResponse.ok) throw erro(400, 'Não foi possível validar o arquivo enviado.')
      const bytes = Buffer.from(await objectResponse.arrayBuffer())
      if (bytes.length !== size || bytes.length > MAX_BYTES || !magicMatches(contentType, bytes)) {
        await supabaseRequest('/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: headers(), body: JSON.stringify({ prefixes: [path] }) }).catch(() => null)
        throw erro(400, 'O conteúdo do arquivo não corresponde ao tipo declarado ou excede o limite.')
      }
      await banco.query(
        'INSERT INTO arquivos (path, user_id, bucket, tamanho, tipo) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET tamanho = EXCLUDED.tamanho, tipo = EXCLUDED.tipo',
        [path, userId, 'private', size, contentType],
      )
      res.json({ ok: true })
    } catch (e) { next(e) }
  })

  r.post('/sign-download', async (req, res, next) => {
    try {
      const userId = (req as ReqLogada).userId
      const path = pathSeguro(req.body?.path, userId)
      const [file] = await banco.query('SELECT path FROM arquivos WHERE path = ? AND user_id = ? AND bucket = ?', [path, userId, 'private'])
      if (!file) throw erro(404, 'Arquivo não encontrado.')
      const expiresIn = Math.min(Math.max(Number(req.body?.expiresIn) || 3600, 60), 86400)
      const result = await supabaseRequest('/storage/v1/object/sign/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/'), {
        method: 'POST', headers: headers(), body: JSON.stringify({ expiresIn }),
      })
      const signed = String(result.signedURL ?? result.signedUrl ?? '')
      if (!signed) throw erro(502, 'O Storage não retornou uma URL assinada.')
      res.json({ url: signed.startsWith('http') ? signed : config.supabaseUrl + '/storage/v1' + signed })
    } catch (e) { next(e) }
  })

  r.delete('/object', async (req, res, next) => {
    try {
      const userId = (req as ReqLogada).userId
      const path = pathSeguro(req.body?.path, userId)
      const [file] = await banco.query('SELECT path FROM arquivos WHERE path = ? AND user_id = ?', [path, userId])
      if (!file) throw erro(404, 'Arquivo não encontrado.')
      await supabaseRequest('/storage/v1/object/' + BUCKET, {
        method: 'DELETE', headers: headers(), body: JSON.stringify({ prefixes: [path] }),
      })
      await banco.query('DELETE FROM arquivos WHERE path = ? AND user_id = ?', [path, userId])
      res.json({ ok: true })
    } catch (e) { next(e) }
  })

  r.get('/list', async (req, res, next) => {
    try {
      const userId = (req as ReqLogada).userId
      const prefix = typeof req.query.prefix === 'string' ? req.query.prefix : ''
      if (prefix.includes('..') || prefix.includes('\\')) throw erro(400, 'Prefixo inválido.')
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500)
      const offset = Math.max(Number(req.query.offset) || 0, 0)
      const prefixPath = userId + '/' + prefix
      const rows = await banco.query(
        'SELECT path, tamanho, tipo, criado_em FROM arquivos WHERE user_id = ? AND bucket = ? AND substr(path, 1, ?) = ? ORDER BY criado_em DESC LIMIT ' + limit + ' OFFSET ' + offset,
        [userId, 'private', prefixPath.length, prefixPath],
      )
      res.json({ items: rows.map(row => ({ bucket: 'private', path: row.path, size: Number(row.tamanho), contentType: row.tipo, url: null, createdAt: row.criado_em, updatedAt: row.criado_em })) })
    } catch (e) { next(e) }
  })
  return r
}
