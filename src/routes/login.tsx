import { zodResolver } from '@hookform/resolvers/zod'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { session } from '@/auth/session'
import { Icon } from '@/components/icons'
import { Button, Field, inputClass, Notice } from '@/components/ui'
import { businessDay, daysToChristmasEve } from '@/lib/dates'

const search = z.object({ redirect: z.string().optional() })

export const Route = createFileRoute('/login')({
  validateSearch: search,
  beforeLoad: async () => {
    if (session.accessToken() || (await session.refresh())) throw redirect({ to: '/' })
  },
  component: Login,
})

const schema = z.object({
  username: z.string().trim().min(1, 'Escribe tu usuario'),
  password: z.string().min(1, 'Escribe tu contraseña'),
})
type Form = z.infer<typeof schema>

function loginError(body: Record<string, unknown>): string {
  if (body.code === 'TOO_MANY_ATTEMPTS') {
    const minutes = Math.ceil(Number(body.retryAfterSeconds ?? 60) / 60)
    return `Demasiados intentos. Espera ${minutes} min y vuelve a intentarlo.`
  }
  return typeof body.detail === 'string' ? body.detail : 'Usuario o contraseña incorrectos.'
}

function Login() {
  const navigate = useNavigate()
  const { redirect: to } = Route.useSearch()
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) })

  const onSubmit = handleSubmit(async ({ username, password }) => {
    setError(null)
    try {
      const failure = await session.login(username, password)
      if (failure) return setError(loginError(failure))
      await navigate({ to: to?.startsWith('/') ? to : '/' })
    } catch {
      setError('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.')
    }
  })

  const days = daysToChristmasEve()

  return (
    <main className="flex min-h-screen p-2 sm:p-4">
      <div className="mx-auto grid w-full max-w-[1440px] gap-3 lg:grid-cols-2">
        <section aria-hidden="true" className="card-deep relative hidden flex-col justify-between overflow-hidden rounded-3xl p-10 lg:flex">
          <span className="candy-stripe block h-1.5 w-full max-w-[420px] rounded-full" />
          <svg viewBox="0 0 100 100" className="absolute top-14 -right-8 size-44 text-white/10" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round">
            <path d="M50 8v84M14 29l72 42M14 71l72-42M38 16l12 10 12-10M38 84l12-10 12 10" />
          </svg>
          <div className="flex flex-col gap-6">
            <span className="flex size-11 items-center justify-center rounded-full bg-pine text-[#f6f0e2]">
              <Icon name="tree" size={20} strokeWidth={2.2} />
            </span>
            <p className="m-0 max-w-[420px] text-[44px] leading-[1.05] font-extrabold tracking-tight text-[#f6f0e2]">La temporada se vende rápido. El panel, también.</p>
          </div>
          <p className="m-0 text-xs text-white/60">
            Temporada {businessDay().slice(0, 4)} · {days === 0 ? 'hoy es Nochebuena' : days === 1 ? 'falta 1 día para Nochebuena' : `faltan ${days} días para Nochebuena`}
          </p>
        </section>

        <section className="flex items-center justify-center rounded-3xl bg-frame p-6 sm:p-10">
          <div className="flex w-full max-w-[340px] flex-col gap-5">
            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-2 text-xs font-bold text-pine">
                <Icon name="tree" size={14} className="lg:hidden" />
                POS Navidad
              </span>
              <h1 className="m-0 text-[28px] leading-tight font-extrabold tracking-tight">Panel de supervisión</h1>
              <p className="m-0 text-[13px] text-muted">Entra con tu usuario del sistema.</p>
            </div>
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
              {error && <Notice>{error}</Notice>}
              <Field label="Usuario" htmlFor="username" error={formState.errors.username?.message}>
                <input id="username" autoComplete="username" autoFocus className={inputClass} aria-invalid={!!formState.errors.username} {...register('username')} />
              </Field>
              <Field label="Contraseña" htmlFor="password" error={formState.errors.password?.message}>
                <input id="password" type="password" autoComplete="current-password" className={inputClass} aria-invalid={!!formState.errors.password} {...register('password')} />
              </Field>
              <Button type="submit" busy={formState.isSubmitting} className="mt-1 h-12 text-[15px]">
                Entrar
              </Button>
              <p className="m-0 text-xs text-muted">Por seguridad, la sesión se bloquea tras unos minutos sin uso.</p>
            </form>
          </div>
        </section>
      </div>
    </main>
  )
}
