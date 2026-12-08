import { supabase } from './supabase'
const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '') + '/api'
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Entre na sua conta para continuar.')
  const res = await fetch(API + '/ai' + path, {
    method,
    headers: { authorization: 'Bearer ' + session.access_token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Falha ao chamar a IA.'), { status: res.status })
  return data as T
}
export type AiSettings = { protocol: 'openai' | 'anthropic' | 'gemini'; provider: string; baseUrl: string; textModel: string; imageModel: string; perVisitorDay: number; totalDay: number }
export type AiStatus = { configured: boolean; admin: boolean; hint: string | null; settings: AiSettings | null; usedToday?: number }
export type AiConfig = AiSettings & { apiKey?: string }
export async function fileToBase64(file: Blob, maxSide = 1536): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
}
export const ai = {
  status: () => call<AiStatus>('/status'),
  image: (p: { prompt: string; image?: string; size?: '1024x1024' | '1024x1536' | '1536x1024'; quality?: 'low' | 'medium' | 'high' }) => call<{ image: string; left: number }>('/image', 'POST', p),
  text: (p: { messages: { role: 'system' | 'user' | 'assistant'; content: string }[]; json?: boolean; maxTokens?: number }) => call<{ text: string }>('/text', 'POST', p),
  saveConfig: (config: AiConfig) => call<{ configured: boolean; hint: string | null; settings: AiSettings }>('/config', 'PUT', config),
  removeConfig: () => call<{ ok: true }>('/config', 'DELETE'),
}
