import { type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { FinanceProvider, useFinance } from './lib/FinanceContext'
import { JarvisProvider } from './lib/JarvisContext'
import { Layout } from './components/Layout'
import { LoadingScreen } from './components/ui'
import Onboarding from './pages/Onboarding'
import { Dashboard as Painel } from './pages/Dashboard'
import { Transacoes } from './pages/Transacoes'
import { Contas } from './pages/Contas'
import { Orcamento } from './pages/Orcamento'
import { Cartoes } from './pages/Cartoes'
import { Investimentos } from './pages/Investimentos'
import Relatorios from './pages/Relatorios'
import Alertas from './pages/Alertas'
import { Assistente } from './pages/Assistente'
import { Admin } from './pages/Admin'
import { Login } from './pages/Login'
import { SessionTimeout } from './components/SessionTimeout'
import { PreferencesProvider } from './lib/PreferencesContext'
import { Configuracoes } from './pages/Configuracoes'

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login" replace />
  return <SessionTimeout>{children}</SessionTimeout>
}

function PerfilGate({ children }: { children: ReactNode }) {
  const { loading, error, perfil, reload } = useFinance()
  if (loading) return <LoadingScreen />
  // Sem os dados carregados não dá para saber o tipo da conta: mostra o erro em vez de abrir o painel.
  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
        <p className="text-ink font-medium">Não consegui carregar seus dados.</p>
        <p className="text-sm text-soft max-w-sm">{error}</p>
        <button
          type="button"
          onClick={() => void reload()}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-bg hover:opacity-90"
        >
          Tentar de novo
        </button>
      </div>
    )
  }
  if (!perfil) return <Onboarding />
  return <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <RequireAuth>
              <FinanceProvider>
                <PerfilGate>
                  <PreferencesProvider>
                    <JarvisProvider>
                      <Layout />
                    </JarvisProvider>
                  </PreferencesProvider>
                </PerfilGate>
              </FinanceProvider>
            </RequireAuth>
          }
        >
          <Route path="/" element={<Painel />} />
          <Route path="/transacoes" element={<Transacoes />} />
          <Route path="/contas" element={<Contas />} />
          <Route path="/orcamento" element={<Orcamento />} />
          <Route path="/cartoes" element={<Cartoes />} />
          <Route path="/investimentos" element={<Investimentos />} />
          <Route path="/relatorios" element={<Relatorios />} />
          <Route path="/alertas" element={<Alertas />} />
          <Route path="/assistente" element={<Assistente />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/configuracoes" element={<Configuracoes />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
