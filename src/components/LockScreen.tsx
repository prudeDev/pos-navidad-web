import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { type Locked, session } from '@/auth/session'
import { Icon } from './icons'
import { Button, Field, inputClass, Notice } from './ui'

function unlockError(body: Record<string, unknown>): string {
  if (body.code === 'TOO_MANY_ATTEMPTS') {
    const minutes = Math.ceil(Number(body.retryAfterSeconds ?? 60) / 60)
    return `Demasiados intentos. Espera ${minutes} min y vuelve a intentarlo.`
  }
  // Aquí el usuario ya es conocido: si son credenciales, lo que falló es la contraseña.
  if (body.code === 'INVALID_CREDENTIALS' || typeof body.detail !== 'string') return 'Contraseña incorrecta.'
  return body.detail
}

/** Pantalla de bloqueo por inactividad: solo la contraseña de quien estaba, o cambiar de usuario. */
export function LockScreen({ locked }: { locked: Locked }) {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  return (
    <main className="card-deep flex min-h-screen items-center justify-center p-6">
      <div className="flex w-full max-w-[400px] flex-col gap-5 rounded-3xl bg-frame p-8 text-center text-ink shadow-xl">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-gold text-ink">
          <Icon name="lock" size={24} />
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-2xl font-semibold tracking-tight">Panel bloqueado</h1>
          <p className="m-0 text-sm text-muted">
            Por inactividad. Escribe tu contraseña para seguir donde te quedaste, <strong className="text-ink">{locked.fullName}</strong>.
          </p>
        </div>
        <form
          className="flex flex-col gap-4 text-left"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!password) return
            setBusy(true)
            setError(null)
            try {
              const failure = await session.unlock(password)
              if (failure) {
                setError(unlockError(failure))
                setPassword('')
              }
            } catch {
              setError('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.')
            } finally {
              setBusy(false)
            }
          }}
        >
          <Field label="Contraseña" htmlFor="unlock-password">
            <input id="unlock-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" busy={busy} disabled={!password}>
            Desbloquear
          </Button>
        </form>
        <button
          type="button"
          className="cursor-pointer text-sm font-bold text-ink-2 underline-offset-2 hover:underline"
          onClick={() => {
            session.clearLock()
            void navigate({ to: '/login' })
          }}
        >
          Entrar con otro usuario
        </button>
      </div>
    </main>
  )
}
