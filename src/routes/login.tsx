import { zodResolver } from '@hookform/resolvers/zod'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { session } from '@/auth/session'
import { Icon } from '@/components/icons'
import { Button, Field, inputClass, Notice } from '@/components/ui'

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

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="flex w-full max-w-[420px] flex-col gap-6 rounded-[32px] bg-frame p-8">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-full bg-pine text-white">
            <Icon name="tree" size={18} strokeWidth={2.2} />
          </span>
          <span className="text-lg font-extrabold text-pine">POS Navidad</span>
        </div>
        <div>
          <h1 className="m-0 text-3xl font-semibold tracking-tight">Panel de supervisión</h1>
          <p className="m-0 mt-1 text-sm text-muted">Entra con tu usuario del sistema.</p>
        </div>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error && <Notice>{error}</Notice>}
          <Field label="Usuario" htmlFor="username" error={formState.errors.username?.message}>
            <input id="username" autoComplete="username" autoFocus className={inputClass} aria-invalid={!!formState.errors.username} {...register('username')} />
          </Field>
          <Field label="Contraseña" htmlFor="password" error={formState.errors.password?.message}>
            <input id="password" type="password" autoComplete="current-password" className={inputClass} aria-invalid={!!formState.errors.password} {...register('password')} />
          </Field>
          <Button type="submit" busy={formState.isSubmitting} className="mt-2 h-12 text-[15px]">
            Entrar
          </Button>
        </form>
      </div>
    </main>
  )
}
