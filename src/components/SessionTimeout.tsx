import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { signOut } from '../lib/1dollar-auth'

const IDLE_TIMEOUT_MS = 10 * 60 * 1000
const WARNING_BEFORE_MS = 2 * 60 * 1000
const TICK_MS = 1000

type Props = { children: ReactNode }

function formatRemaining(ms: number) {
  const totalSeconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes + ':' + String(seconds).padStart(2, '0')
}

/**
 * Controla a inatividade da sessão autenticada sem desmontar durante a navegação.
 * O token fica no sessionStorage pelo módulo de autenticação e desaparece ao fechar a aba.
 */
export function SessionTimeout({ children }: Props) {
  const navigate = useNavigate()
  const lastActivityAt = useRef(Date.now())
  const isSigningOut = useRef(false)
  const [remainingMs, setRemainingMs] = useState(IDLE_TIMEOUT_MS)

  useEffect(() => {
    lastActivityAt.current = Date.now()
    isSigningOut.current = false

    const registerActivity = () => {
      if (!isSigningOut.current) lastActivityAt.current = Date.now()
    }

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'pointermove',
      'keydown',
      'wheel',
      'scroll',
      'touchstart',
      'click',
    ]

    events.forEach((eventName) => {
      window.addEventListener(eventName, registerActivity, { passive: true })
    })

    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityAt.current
      const nextRemaining = Math.max(0, IDLE_TIMEOUT_MS - elapsed)
      setRemainingMs(nextRemaining)

      if (nextRemaining === 0 && !isSigningOut.current) {
        isSigningOut.current = true
        void signOut()
          .catch(() => {
            // A credencial local já foi descartada por signOut; o servidor foi contatado.
          })
          .finally(() => navigate('/login', { replace: true }))
      }
    }, TICK_MS)

    return () => {
      window.clearInterval(intervalId)
      events.forEach((eventName) => {
        window.removeEventListener(eventName, registerActivity)
      })
    }
  }, [navigate])

  const showWarning = remainingMs > 0 && remainingMs <= WARNING_BEFORE_MS

  return (
    <>
      {children}
      {showWarning && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4"
          role="presentation"
        >
          <section
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-ink shadow-2xl"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="session-timeout-title"
            aria-describedby="session-timeout-description"
          >
            <h2 id="session-timeout-title" className="text-lg font-semibold">
              Sua sessão está prestes a expirar
            </h2>
            <p id="session-timeout-description" className="mt-2 text-sm text-soft">
              Por segurança, você será desconectado por inatividade em{' '}
              <strong className="tabular-nums text-ink">{formatRemaining(remainingMs)}</strong>.
            </p>
            <button
              type="button"
              onClick={() => {
                lastActivityAt.current = Date.now()
                setRemainingMs(IDLE_TIMEOUT_MS)
              }}
              className="mt-5 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-bg transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Continuar conectado
            </button>
          </section>
        </div>
      )}
    </>
  )
}
