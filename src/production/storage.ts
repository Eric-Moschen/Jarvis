import { supabase } from './supabase'
const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '') + '/api'
export type StoredFile = {
  bucket: 'public' | 'private'; path: string; size: number; contentType: string;
  url: string | null; createdAt: string; updatedAt: string
}
async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Entre na sua conta para continuar.')
  const res = await fetch(API + '/storage' + path, {
    method, headers: { authorization: 'Bearer ' + session.access_token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Falha ao acessar o arquivo.')
  return data as T
}
export async function upload(file: File | Blob, options: { private?: boolean; path?: string; upsert?: boolean; original?: boolean } = {}) {
  if (file.size > 10 * 1024 * 1024) throw new Error('O comprovante deve ter no máximo 10 MB.')
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Entre na sua conta para continuar.')
  const ext = file instanceof File && /\.[a-z0-9]{1,8}$/i.test(file.name) ? file.name.split('.').pop()!.toLowerCase() : 'bin'
  const path = options.path ?? `${session.user.id}/${crypto.randomUUID()}.${ext}`
  const { signedUrl, token, path: objectPath } = await api<{ signedUrl: string; token: string; path: string }>('/sign-upload', 'POST', {
    path, contentType: file.type || 'application/octet-stream', size: file.size, upsert: options.upsert ?? false,
  })
  const { error } = await supabase.storage.from('jarvis-receipts').uploadToSignedUrl(objectPath, token, file, { contentType: file.type || 'application/octet-stream', upsert: options.upsert ?? false })
  if (error) throw error
  await api('/confirm-upload', 'POST', { path: objectPath, contentType: file.type || 'application/octet-stream', size: file.size })
  return { bucket: 'private' as const, path: objectPath, size: file.size, contentType: file.type, url: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } satisfies StoredFile
}
export async function remove(path: string) { await api('/object', 'DELETE', { path }) }
export async function list(options: { private?: boolean; prefix?: string; limit?: number; offset?: number } = {}) {
  const q = new URLSearchParams()
  if (options.prefix) q.set('prefix', options.prefix)
  if (options.limit) q.set('limit', String(options.limit))
  if (options.offset) q.set('offset', String(options.offset))
  return (await api<{ items: StoredFile[] }>('/list?' + q)).items
}
export async function signedUrl(path: string, expiresIn = 3600) {
  const { url } = await api<{ url: string }>('/sign-download', 'POST', { path, expiresIn })
  return url
}
export const publicUrl = (_path: string) => { throw new Error('O bucket de comprovantes é privado; use signedUrl().') }
export const storage = { upload, remove, list, signedUrl, publicUrl }
