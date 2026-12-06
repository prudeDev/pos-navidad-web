import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { getAuthMeQueryKey, useAuthChangePassword, useAuthMe, useAuthSetPin } from '@/api/generated/auth-controller/auth-controller'
import { errorMessage } from '@/api/http'
import { useSession } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { Button, Card, CardTitle, Field, inputClass, Notice, Pill } from '@/components/ui'
import { cx } from '@/lib/cx'
import { dec } from '@/lib/money'

export const Route = createFileRoute('/_app/cuenta')({ component: AccountPage })

function AccountPage() {
  const user = useSession().user
  const me = useAuthMe()
  const needsPin = user?.permissions?.includes('AUTHORIZE') ?? false
  return (
    <Page title="Mi cuenta" subtitle={user ? `${user.fullName} · ${user.username}` : undefined}>
      <div className="flex flex-wrap items-start gap-5">
        <Card className="flex flex-[1_1_280px] flex-col gap-3">
          <CardTitle title="Tu acceso" />
          <div className="flex flex-wrap gap-1.5">
            {user?.roles?.map((r) => (
              <Pill key={r} tone={r === 'ADMIN' ? 'solid' : 'neutral'}>
                {r === 'ADMIN' ? 'Administrador' : r === 'SUPERVISOR' ? 'Supervisor' : r === 'CASHIER' ? 'Vendedor' : r}
              </Pill>
            ))}
          </div>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">Permisos</dt>
            <dd className="m-0 font-semibold">{user?.permissions?.length ?? 0}</dd>
            <dt className="text-muted">Descuento máximo</dt>
            <dd className="m-0 font-semibold">{dec(user?.maxDiscountPercent ?? 0).toString()}%</dd>
            <dt className="text-muted">PIN de supervisor</dt>
            <dd className="m-0 font-semibold">{me.data ? (me.data.hasPin ? 'Configurado' : 'Sin configurar') : '…'}</dd>
          </dl>
        </Card>
        <PasswordCard />
        {(needsPin || me.data?.hasPin) && <PinCard hasPin={!!me.data?.hasPin} />}
      </div>
    </Page>
  )
}

function PasswordCard() {
  const change = useAuthChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState(false)
  const mismatch = !!confirm && confirm !== next
  const ready = current && next.length >= 10 && confirm === next
  return (
    <Card className="flex flex-[1_1_300px] flex-col gap-3.5">
      <CardTitle title="Cambiar contraseña" subtitle="Al menos 10 caracteres, sin tu usuario y que no sea común" />
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready) return
          change.mutate(
            { data: { currentPassword: current, newPassword: next } },
            {
              onSuccess: () => {
                setDone(true)
                setCurrent('')
                setNext('')
                setConfirm('')
              },
            },
          )
        }}
      >
        <Field label="Contraseña actual" htmlFor="pw-current">
          <input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => (setDone(false), setCurrent(e.target.value))} className={inputClass} />
        </Field>
        <Field label="Contraseña nueva" htmlFor="pw-new">
          <input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => (setDone(false), setNext(e.target.value))} className={inputClass} />
        </Field>
        <Field label="Repite la nueva" htmlFor="pw-confirm" error={mismatch ? 'No coincide' : undefined}>
          <input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
        </Field>
        {!!change.error && <Notice>{errorMessage(change.error)}</Notice>}
        {done && <Notice tone="ok">Contraseña cambiada. Úsala la próxima vez que entres, también en el celular.</Notice>}
        <Button type="submit" busy={change.isPending} disabled={!ready}>
          Cambiar contraseña
        </Button>
      </form>
    </Card>
  )
}

function PinCard({ hasPin }: { hasPin: boolean }) {
  const queryClient = useQueryClient()
  const setPin = useAuthSetPin()
  const [current, setCurrent] = useState('')
  const [pin, setPinValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState(false)
  const pinValid = /^\d{6}$/.test(pin)
  const mismatch = !!confirm && confirm !== pin
  const ready = current && pinValid && confirm === pin
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6)
  return (
    <Card className="flex flex-[1_1_300px] flex-col gap-3.5">
      <CardTitle title={hasPin ? 'Cambiar PIN' : 'Configurar PIN'} subtitle="Con él autorizas cancelaciones, descuentos y devoluciones de otros" />
      {!hasPin && <Notice tone="warn">Todavía no tienes PIN: no podrás autorizar operaciones hasta que lo configures.</Notice>}
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready) return
          setPin.mutate(
            { data: { currentPassword: current, pin } },
            {
              onSuccess: async () => {
                setDone(true)
                setCurrent('')
                setPinValue('')
                setConfirm('')
                await queryClient.invalidateQueries({ queryKey: getAuthMeQueryKey() })
              },
            },
          )
        }}
      >
        <Field label="Tu contraseña" htmlFor="pin-pass" hint="Para confirmar que eres tú">
          <input id="pin-pass" type="password" autoComplete="current-password" value={current} onChange={(e) => (setDone(false), setCurrent(e.target.value))} className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="PIN nuevo" htmlFor="pin-new" error={pin && !pinValid ? '6 dígitos' : undefined}>
            <input id="pin-new" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => (setDone(false), setPinValue(digits(e.target.value)))} className={cx(inputClass, 'tabular tracking-[0.3em]')} />
          </Field>
          <Field label="Repite el PIN" htmlFor="pin-confirm" error={mismatch ? 'No coincide' : undefined}>
            <input id="pin-confirm" type="password" inputMode="numeric" autoComplete="off" value={confirm} onChange={(e) => setConfirm(digits(e.target.value))} className={cx(inputClass, 'tabular tracking-[0.3em]')} />
          </Field>
        </div>
        <p className="m-0 text-xs text-muted">No se aceptan dígitos repetidos ni seguidos, como 111111 o 123456.</p>
        {!!setPin.error && <Notice>{errorMessage(setPin.error)}</Notice>}
        {done && <Notice tone="ok">PIN guardado.</Notice>}
        <Button type="submit" busy={setPin.isPending} disabled={!ready}>
          Guardar PIN
        </Button>
      </form>
    </Card>
  )
}
