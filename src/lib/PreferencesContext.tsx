import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from './auth'
import { db } from './db'

export type Tema = 'dark' | 'light' | 'system'
export interface Preferencias {
  nome_jarvis: string
  nome_usuario: string
  tema: Tema
  voz_ativa: boolean
  modo_compacto: boolean
}
interface PreferencesValue extends Preferencias {
  carregando: boolean
  salvar: (patch: Partial<Preferencias>) => Promise<void>
}
const DEFAULTS: Preferencias = { nome_jarvis: 'Jarvis', nome_usuario: '', tema: 'system', voz_ativa: false, modo_compacto: false }
const Context = createContext<PreferencesValue | null>(null)

function normalizar(row?: Record<string, unknown>): Preferencias {
  return {
    nome_jarvis: typeof row?.nome_jarvis === 'string' && row.nome_jarvis.trim() ? row.nome_jarvis.trim().slice(0, 40) : DEFAULTS.nome_jarvis,
    nome_usuario: typeof row?.nome_usuario === 'string' ? row.nome_usuario.trim().slice(0, 40) : DEFAULTS.nome_usuario,
    tema: row?.tema === 'dark' || row?.tema === 'light' ? row.tema : 'system',
    voz_ativa: row?.voz_ativa === true || row?.voz_ativa === 1,
    modo_compacto: row?.modo_compacto === true || row?.modo_compacto === 1,
  }
}
function aplicarTema(tema: Tema, compacto: boolean) {
  const sistemaClaro = window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false
  document.documentElement.dataset.theme = tema === 'system' ? (sistemaClaro ? 'light' : 'dark') : tema
  document.documentElement.classList.toggle('modo-compacto', compacto)
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [prefs, setPrefs] = useState<Preferencias>(DEFAULTS)
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let ativo = true
    if (!user) {
      setPrefs(DEFAULTS)
      setCarregando(false)
      return
    }
    setCarregando(true)
    void db.from('preferencias_usuario').select().limit(1)
      .then((rows) => {
        if (ativo) setPrefs(normalizar((rows as Record<string, unknown>[])[0]))
      })
      .catch(() => {
        if (ativo) setPrefs(DEFAULTS)
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => { ativo = false }
  }, [user?.id])

  useEffect(() => {
    aplicarTema(prefs.tema, prefs.modo_compacto)
    const media = window.matchMedia?.('(prefers-color-scheme: light)')
    const atualizar = () => { if (prefs.tema === 'system') aplicarTema('system', prefs.modo_compacto) }
    media?.addEventListener?.('change', atualizar)
    return () => media?.removeEventListener?.('change', atualizar)
  }, [prefs.tema, prefs.modo_compacto])

  const salvar = useCallback(async (patch: Partial<Preferencias>) => {
    if (!user) throw new Error('Entre na sua conta para salvar preferências.')
    const proximo = { ...prefs, ...patch }
    if (proximo.nome_jarvis.trim().length < 1 || proximo.nome_jarvis.trim().length > 40) throw new Error('O nome do assistente deve ter entre 1 e 40 caracteres.')
    if (typeof proximo.nome_usuario !== 'string' || proximo.nome_usuario.trim().length > 40) throw new Error('O nome de tratamento deve ter até 40 caracteres.')
    if (!['dark', 'light', 'system'].includes(proximo.tema)) throw new Error('Selecione um tema válido.')
    const existente = await db.from('preferencias_usuario').select().limit(1) as Record<string, unknown>[]
    const payload = {
      nome_jarvis: proximo.nome_jarvis.trim(),
      nome_usuario: proximo.nome_usuario.trim(),
      tema: proximo.tema,
      voz_ativa: proximo.voz_ativa ? 1 : 0,
      modo_compacto: proximo.modo_compacto ? 1 : 0,
      atualizado_em: new Date().toISOString(),
    }
    if (existente.length) await db.from('preferencias_usuario').update(payload).eq('user_id', user.id)
    else await db.from('preferencias_usuario').insert(payload)
    setPrefs(proximo)
  }, [prefs, user])
  const value = useMemo(() => ({ ...prefs, carregando, salvar }), [prefs, carregando, salvar])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function usePreferences() {
  const value = useContext(Context)
  if (!value) throw new Error('usePreferences precisa estar dentro de PreferencesProvider')
  return value
}
