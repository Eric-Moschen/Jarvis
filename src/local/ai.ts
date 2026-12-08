import { chamar } from './api'
export type AiSettings = { protocol: 'openai' | 'anthropic' | 'gemini'; provider: string; baseUrl: string; textModel: string; imageModel: string; perVisitorDay: number; totalDay: number }
export type AiStatus = { configured: boolean; admin: boolean; hint: string | null; settings: AiSettings | null; usedToday?: number }
export type AiConfig = AiSettings & { apiKey?: string }
type Msg = { role: 'system' | 'user' | 'assistant'; content: string }
export async function fileToBase64(file: Blob, maxSide = 1536): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
}
export const ai = {
  status: () => chamar<AiStatus>('GET', '/ai/status'),
  image: (input: { prompt: string; image?: string; size?: string; quality?: string }) => chamar<{ image: string }>('POST', '/ai/image', input),
  text: (input: { messages: Msg[]; json?: boolean; maxTokens?: number }) => chamar<{ text: string }>('POST', '/ai/text', input),
  saveConfig: (config: AiConfig) => chamar<{ configured: boolean; hint: string | null; settings: AiSettings }>('PUT', '/ai/config', config),
  removeConfig: () => chamar<{ ok: true }>('DELETE', '/ai/config'),
}
