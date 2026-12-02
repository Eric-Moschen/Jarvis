import { useEffect, useState } from 'react'
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type AuthUser = { id: string; email: string; name: string | null; avatarUrl: string | null; emailVerified: boolean }
export type OAuthProvider = 'google' | 'github' | 'apple'

const mapUser = (u: User | null): AuthUser | null => u ? ({
  id: u.id,
  email: u.email ?? '',
  name: (u.user_metadata?.name as string | undefined) ?? (u.user_metadata?.full_name as string | undefined) ?? null,
  avatarUrl: (u.user_metadata?.avatar_url as string | undefined) ?? null,
  emailVerified: Boolean(u.email_confirmed_at),
}) : null

let current: AuthUser | null = null
let ready: Promise<AuthUser | null> | null = null
const listeners = new Set<(user: AuthUser | null) => void>()
const publish = (user: AuthUser | null) => { current = user; listeners.forEach((fn) => fn(user)) }

supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
  const user = mapUser(session?.user ?? null)
  ready = Promise.resolve(user)
  publish(user)
})

export const getAuthToken = async () => (await supabase.auth.getSession()).data.session?.access_token ?? null

export async function getUser(): Promise<AuthUser | null> {
  if (!ready) ready = supabase.auth.getUser().then(({ data, error }) => {
    if (error) throw error
    const user = mapUser(data.user)
    publish(user)
    return user
  }).catch(() => { publish(null); return null })
  return ready
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(current)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    listeners.add(setUser)
    void getUser().finally(() => setLoading(false))
    return () => { listeners.delete(setUser) }
  }, [])
  return { user, loading }
}

export async function signUp(input: { email: string; password: string; name?: string }) {
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { name: input.name ?? '' } },
  })
  if (error) throw error
  const user = mapUser(data.user)
  publish(data.session ? user : null)
  ready = Promise.resolve(data.session ? user : null)
  if (!data.session) throw new Error('Cadastro iniciado. Confirme seu e-mail para entrar.')
  return user as AuthUser
}

export async function signIn(input: { email: string; password: string }) {
  const { data, error } = await supabase.auth.signInWithPassword(input)
  if (error) throw error
  const user = mapUser(data.user)
  publish(user)
  ready = Promise.resolve(user)
  return user as AuthUser
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
  ready = Promise.resolve(null)
  publish(null)
}

export const getProviders = async () => ({ password: true, oauth: [] as OAuthProvider[] })

export async function updateProfile(input: { name: string }) {
  const { data, error } = await supabase.auth.updateUser({ data: { name: input.name } })
  if (error) throw error
  const user = mapUser(data.user)
  publish(user)
  return user as AuthUser
}

export async function requestPasswordReset(email: string, redirectTo = location.origin + '/login') {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
  if (error) throw error
  return { ok: true as const }
}

export async function resetPassword(_token: string, password: string) {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
  return { ok: true as const }
}

export async function signInWithProvider(provider: OAuthProvider, options: { redirectTo?: string } = {}) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: options.redirectTo ?? location.origin },
  })
  if (error) throw error
}
export const providerIcon = (_provider: OAuthProvider, _theme: 'light' | 'dark' = 'light') => ''
export const providerLabel = (provider: OAuthProvider) => ({ google: 'Google', github: 'GitHub', apple: 'Apple' })[provider]
export const lastAuthError = (): string | null => null
