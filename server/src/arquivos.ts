// Arquivos enviados (comprovantes), guardados numa pasta do computador. Cada usuário só mexe na própria pasta.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import express, { Router, type Response } from 'express'
import type { Banco } from './database.js'
import { config } from './config.js'
import { exigeLogin(banco), type ReqLogada } from './auth.js'

const RAIZ = path.resolve(config.uploadsDir)
const MAX = 50 * 1024 * 1024
// Tipos que o navegador pode abrir direto. O resto sempre baixa como arquivo (evita página maliciosa enviada como "anexo").
const ABRE_NO_NAVEGADOR = /^(image\/(png|jpe?g|webp|gif)|application\/pdf|text\/plain)$/

type Bucket = 'public' | 'private'
const bucketDe = (v: string): Bucket => {
  if (v !== 'public' && v !== 'private') throw Object.assign(new Error('Pasta inválida.'), { status: 400 })
  return v
}
/** Nome seguro: sem "..", sem barra no começo, só letras, números e . _ - / */
function nomeSeguro(nome: string) {
  const n = nome.replace(/^\/+/, '')
  if (!n || n.length > 300 || n.split('/').some((p) => p === '' || p === '.' || p === '..') || !/^[a-zA-Z0-9._\-/]+$/.test(n)) {
    throw Object.assign(new Error('Nome de arquivo inválido.'), { status: 400 })
  }
  return n
}
function caminhoNoDisco(bucket: Bucket, p: string) {
  const f = path.resolve(RAIZ, bucket, p)
  if (!f.startsWith(path.join(RAIZ, bucket) + path.sep)) throw Object.assign(new Error('Caminho inválido.'), { status: 400 })
  return f
}
const assinar = (p: string, exp: number) => crypto.createHmac('sha256', config.jwtSecret).update(`arquivo:${p}:${exp}`).digest('base64url')

export function rotasArquivos(banco: Banco, urlBase: () => string) {
  const r = Router()

  const info = (l: Record<string, any>) => ({
    bucket: l.bucket,
    path: l.path,
    size: Number(l.tamanho),
    contentType: l.tipo,
    url: l.bucket === 'public' ? `${urlBase()}/public/${l.path}` : null,
    createdAt: l.criado_em,
    updatedAt: l.criado_em,
  })

  r.post('/object/:bucket/*', exigeLogin(banco), express.raw({ type: () => true, limit: MAX }), async (req, res, next) => {
    try {
      const { userId } = req as ReqLogada
      const bucket = bucketDe(req.params.bucket)
      const p = `${userId}/${nomeSeguro((req.params as any)[0])}`
      const corpo = req.body as Buffer
      if (!Buffer.isBuffer(corpo) || corpo.length === 0) throw Object.assign(new Error('Arquivo vazio.'), { status: 400 })
      const tipo = String(req.headers['content-type'] ?? 'application/octet-stream').slice(0, 100)
      const [existe] = await banco.query('SELECT path FROM arquivos WHERE path = ?', [p])
      if (existe && req.headers['x-upsert'] !== 'true') throw Object.assign(new Error('Já existe um arquivo com esse nome.'), { status: 409 })
      const f = caminhoNoDisco(bucket, p)
      fs.mkdirSync(path.dirname(f), { recursive: true })
      fs.writeFileSync(f, corpo)
      if (existe) await banco.query('DELETE FROM arquivos WHERE path = ?', [p])
      const criado = new Date().toISOString()
      await banco.query('INSERT INTO arquivos (path, user_id, bucket, tamanho, tipo, criado_em) VALUES (?, ?, ?, ?, ?, ?)', [p, userId, bucket, corpo.length, tipo, criado])
      res.json(info({ path: p, bucket, tamanho: corpo.length, tipo, criado_em: criado }))
    } catch (e) {
      next(e)
    }
  })

  r.delete('/object/:bucket/*', exigeLogin(banco), async (req, res, next) => {
    try {
      const { userId } = req as ReqLogada
      const bucket = bucketDe(req.params.bucket)
      const p = nomeSeguro((req.params as any)[0])
      if (!p.startsWith(userId + '/')) throw Object.assign(new Error('Arquivo não encontrado.'), { status: 404 })
      await banco.query('DELETE FROM arquivos WHERE path = ? AND user_id = ? AND bucket = ?', [p, userId, bucket])
      fs.rmSync(caminhoNoDisco(bucket, p), { force: true })
      res.json({ ok: true })
    } catch (e) {
      next(e)
    }
  })

  r.get('/list/:bucket', exigeLogin(banco), async (req, res, next) => {
    try {
      const { userId } = req as ReqLogada
      const bucket = bucketDe(req.params.bucket)
      const prefixo = typeof req.query.prefix === 'string' ? nomeSeguro(req.query.prefix) : ''
      const limite = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000)
      const pulo = Math.max(Number(req.query.offset) || 0, 0)
      const linhas = await banco.query(
        `SELECT * FROM arquivos WHERE user_id = ? AND bucket = ? AND substr(path, 1, ?) = ? ORDER BY criado_em DESC LIMIT ${limite} OFFSET ${pulo}`,
        [userId, bucket, (userId + '/' + prefixo).length, userId + '/' + prefixo],
      )
      res.json({ items: linhas.map(info) })
    } catch (e) {
      next(e)
    }
  })

  r.post('/sign', exigeLogin(banco), express.json(), async (req, res, next) => {
    try {
      const { userId } = req as ReqLogada
      const p = nomeSeguro(String(req.body?.path ?? ''))
      const [a] = await banco.query('SELECT path FROM arquivos WHERE path = ? AND user_id = ?', [p, userId])
      if (!a) throw Object.assign(new Error('Arquivo não encontrado.'), { status: 404 })
      const segundos = Math.min(Math.max(Number(req.body?.expiresIn) || 3600, 60), 7 * 24 * 3600)
      const exp = Math.floor(Date.now() / 1000) + segundos
      res.json({ url: `${urlBase()}/signed/${p}?exp=${exp}&sig=${assinar(p, exp)}` })
    } catch (e) {
      next(e)
    }
  })

  async function enviar(res: Response, bucket: Bucket, p: string) {
    const [a] = await banco.query('SELECT tipo FROM arquivos WHERE path = ? AND bucket = ?', [p, bucket])
    const f = caminhoNoDisco(bucket, p)
    if (!a || !fs.existsSync(f)) return res.status(404).json({ error: 'Arquivo não encontrado.' })
    const tipo = String(a.tipo)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Type', ABRE_NO_NAVEGADOR.test(tipo) ? tipo : 'application/octet-stream')
    res.setHeader('Content-Disposition', ABRE_NO_NAVEGADOR.test(tipo) ? 'inline' : 'attachment')
    res.setHeader('Cache-Control', bucket === 'public' ? 'public, max-age=3600' : 'private, no-store')
    res.sendFile(f)
  }

  r.get('/public/*', async (req, res, next) => {
    try {
      await enviar(res, 'public', nomeSeguro((req.params as any)[0]))
    } catch (e) {
      next(e)
    }
  })

  r.get('/signed/*', async (req, res, next) => {
    try {
      const p = nomeSeguro((req.params as any)[0])
      const exp = Number(req.query.exp)
      const sig = String(req.query.sig ?? '')
      const certo = assinar(p, exp)
      const valido = Number.isFinite(exp) && exp > Date.now() / 1000 && sig.length === certo.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(certo))
      if (!valido) return res.status(403).json({ error: 'Link expirado. Abra o comprovante de novo.' })
      await enviar(res, 'private', p)
    } catch (e) {
      next(e)
    }
  })

  return r
}
