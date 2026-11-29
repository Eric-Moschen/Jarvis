// Login no modo local. Mesmas funções do 1dollar Auth, falando com o servidor do Jarvis.
import { useEffect, useState } from 'react'
import { aoExpirar, chamar, gravarToken, lerToken } from './api'

export type AuthUser = { id: string; email: string; name: string | null; avatarUrl: string | null; emailVerified: boolean }
export type OAuthProvider = 'google' | 'github' | 'apple'

let atual: AuthUser | null = null
let pronto: Promise<AuthUser | null> | null = null
const ouvintes = new Set<(u: AuthUser | null) => void>()

function definir(u: AuthUser | null) {
  atual = u
  ouvintes.forEach((f) => f(u))
}
aoExpirar.add(() => definir(null))

export const getAuthToken = () => lerToken()

export function getUser(): Promise<AuthUser | null> {
  if (!pronto) {
    pronto = lerToken()
      ? chamar<{ user: AuthUser }>('GET', '/auth/me')
          .then((r) => (definir(r.user), r.user))
          .catch(() => (gravarToken(null), definir(null), null))
      : Promise.resolve(null)
  }
  return pronto
}

async function entrar(caminho: string, corpo: unknown) {
  const r = await chamar<{ token: string; user: AuthUser }>('POST', caminho, corpo)
  gravarToken(r.token)
  pronto = Promise.resolve(r.user)
  definir(r.user)
  return r.user
}

export const signUp = (input: { email: string; password: string; name?: string }) => entrar('/auth/signup', input)
export const signIn = (input: { email: string; password: string }) => entrar('/auth/signin', input)

export async function signOut() {
  await chamar('POST', '/auth/signout').catch(() => undefined)
  gravarToken(null)
  pronto = Promise.resolve(null)
  definir(null)
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(atual)
  const [loading, setLoading] = useState(!atual)
  useEffect(() => {
    ouvintes.add(setUser)
    getUser().then((u) => {
      setUser(u)
      setLoading(false)
    })
    return () => {
      ouvintes.delete(setUser)
    }
  }, [])
  return { user, loading }
}

export const getProviders = () => chamar<{ password: boolean; oauth: OAuthProvider[] }>('GET', '/auth/providers')

export async function updateProfile(input: { name: string }) {
  const r = await chamar<{ user: AuthUser }>('PATCH', '/auth/me', input)
  definir(r.user)
  return r.user
}

export const requestPasswordReset = (email: string, redirectTo: string = location.origin + location.pathname) =>
  chamar<{ ok: true }>('POST', '/auth/password/forgot', { email, redirectTo })
export const resetPassword = (token: string, password: string) => chamar<{ ok: true }>('POST', '/auth/password/reset', { token, password })

// No modo local não há login com Google, GitHub ou Apple (getProviders devolve lista vazia).
export async function signInWithProvider(_provider: OAuthProvider, _options: { redirectTo?: string } = {}): Promise<void> {
  throw new Error('Login social não está disponível no modo local. Use e-mail e senha.')
}
export const providerIcon = (_provider: OAuthProvider, _theme: 'light' | 'dark' = 'light') => ''
export const providerLabel = (provider: OAuthProvider) => ({ google: 'Google', github: 'GitHub', apple: 'Apple' })[provider]
export const lastAuthError = (): string | null => null
