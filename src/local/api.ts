// Modo local: conversa com o servidor do Jarvis (pasta server/). Só é usado com "npm run dev:local" ou "build:local".
const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '') + '/api'
const TOKEN_KEY = 'jarvis_local_token'

let memoria: string | null = null

export function lerToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? memoria
  } catch {
    return memoria
  }
}
export function gravarToken(t: string | null) {
  memoria = t
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* navegador bloqueou o armazenamento: fica só na memória */
  }
}

/** Avisado quando o servidor diz que a sessão acabou (401). */
export const aoExpirar = new Set<() => void>()

export const urlApi = (caminho: string) => BASE + caminho

export async function chamar<T>(metodo: string, caminho: string, corpo?: unknown, extra: { headers?: Record<string, string>; bruto?: BodyInit } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(extra.headers ?? {}) }
  const token = lerToken()
  if (token) headers.authorization = 'Bearer ' + token
  let body: BodyInit | undefined = extra.bruto
  if (corpo !== undefined) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(corpo)
  }
  let res: Response
  try {
    res = await fetch(BASE + caminho, { method: metodo, headers, body })
  } catch {
    throw new Error('Não foi possível falar com o servidor do Jarvis. Confira se ele está rodando (npm run dev na pasta server).')
  }
  const dados = await res.json().catch(() => ({}))
  if (res.status === 401 && token && !caminho.startsWith('/auth/sign')) {
    gravarToken(null)
    aoExpirar.forEach((f) => f())
  }
  if (!res.ok) throw new Error(dados?.error || 'Algo deu errado. Tente de novo.')
  return dados as T
}
