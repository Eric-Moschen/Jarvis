// IA no modo local: o servidor do Jarvis guarda a chave da OpenAI e repassa os pedidos.
import { chamar } from './api'

export type AiSettings = { imageModel: string; textModel: string; perVisitorDay: number; totalDay: number }
export type AiStatus = { configured: boolean; admin: boolean; hint: string | null; settings: AiSettings | null; usedToday?: number }
type Msg = { role: 'system' | 'user' | 'assistant'; content: string }

/** Lê um arquivo (input type=file) como base64 sem o prefixo, reduzindo fotos grandes no navegador. */
export async function fileToBase64(file: Blob, maxSide = 1536): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
}

export const ai = {
  status: () => chamar<AiStatus>('GET', '/ai/status'),
  image: (input: { prompt: string; image?: string; size?: string; quality?: string }) => chamar<{ image: string }>('POST', '/ai/image', input),
  text: (input: { messages: Msg[]; json?: boolean; maxTokens?: number }) => chamar<{ text: string }>('POST', '/ai/text', input),
  saveKey: (apiKey: string) => chamar<{ hint: string }>('PUT', '/ai/key', { apiKey }),
  removeKey: () => chamar<{ ok: true }>('DELETE', '/ai/key'),
  saveSettings: (settings: Partial<AiSettings>) => chamar<{ settings: AiSettings }>('PATCH', '/ai/settings', settings),
}
