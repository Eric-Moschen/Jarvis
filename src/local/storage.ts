// Arquivos no modo local: guardados pelo servidor do Jarvis numa pasta do computador.
import { chamar, urlApi } from './api'

export type StoredFile = {
  bucket: 'public' | 'private'
  path: string
  size: number
  contentType: string
  url: string | null
  createdAt: string
  updatedAt: string
}

const caminho = (p: string) => p.split('/').map(encodeURIComponent).join('/')
const nomeAleatorio = (f: File | Blob) => {
  const ext = f instanceof File && /\.[a-z0-9]{1,8}$/i.test(f.name) ? f.name.slice(f.name.lastIndexOf('.')).toLowerCase() : ''
  return crypto.randomUUID() + ext
}

export function upload(file: File | Blob, options: { private?: boolean; path?: string; upsert?: boolean; original?: boolean } = {}) {
  const bucket = options.private ? 'private' : 'public'
  const nome = (options.path ?? nomeAleatorio(file)).replace(/[^a-zA-Z0-9._\-/]/g, '_')
  return chamar<StoredFile>('POST', `/storage/object/${bucket}/${caminho(nome)}`, undefined, {
    bruto: file,
    headers: { 'content-type': file.type || 'application/octet-stream', ...(options.upsert ? { 'x-upsert': 'true' } : {}) },
  })
}

export async function remove(path: string, options: { private?: boolean } = {}) {
  await chamar('DELETE', `/storage/object/${options.private ? 'private' : 'public'}/${caminho(path)}`)
}

export async function list(options: { private?: boolean; prefix?: string; limit?: number; offset?: number } = {}) {
  const q = new URLSearchParams()
  if (options.prefix) q.set('prefix', options.prefix)
  if (options.limit) q.set('limit', String(options.limit))
  if (options.offset) q.set('offset', String(options.offset))
  const r = await chamar<{ items: StoredFile[] }>('GET', `/storage/list/${options.private ? 'private' : 'public'}?${q}`)
  return r.items
}

export async function signedUrl(path: string, expiresIn = 3600) {
  const r = await chamar<{ url: string }>('POST', '/storage/sign', { path, expiresIn })
  return r.url
}

export const publicUrl = (path: string) => urlApi('/storage/public/' + caminho(path))

export const storage = { upload, remove, list, signedUrl, publicUrl }
