import { cx } from '@/lib/cx'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import {
  getCashCurrentQueryKey,
  getCashListQueryKey,
  useCashAddMovement,
  useCashClose,
  useCashCurrent,
  useCashList,
  useCashMovements,
  useCashOpen,
  useCashProvisionalClose,
} from '@/api/generated/cash-controller/cash-controller'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import type { MovementRequestType, SessionSummary } from '@/api/generated/model'
import { ApiError, errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { DeviceRing } from '@/components/DeviceRing'
import { Page } from '@/components/Page'
import { BigAmount, Button, Card, CardTitle, Field, inputClass, Modal, Notice, Pill, Skeleton } from '@/components/ui'
import { clock } from '@/lib/dates'
import { deviceTone } from '@/lib/labels'
import { dec, money, parseAmount } from '@/lib/money'

export const Route = createFileRoute('/_app/caja')({ component: CashPage })

const REFRESH = 20_000

function useInvalidateCash() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getCashCurrentQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getCashListQueryKey() }),
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('/cash-sessions/') }),
    ])
}

function CashPage() {
  const current = useCashCurrent({ query: { refetchInterval: REFRESH } })
  const list = useCashList({ limit: 8 }, { query: { refetchInterval: REFRESH } })
  const canOperate = useCan('CASH_OPERATE')
  const [moveOpen, setMoveOpen] = useState(false)
  const noSession = current.error instanceof ApiError && current.error.status === 404
  // Tras el cierre provisional la consulta responde 404, pero React Query conserva el dato anterior.
  const s = noSession ? undefined : current.data
  const provisional = (list.data ?? []).filter((x) => x.status === 'PROVISIONAL')
  const lastClosed = (list.data ?? []).find((x) => x.status === 'CLOSED')

  return (
    <Page
      title="Caja y cortes"
      subtitle={s ? `Abierta hoy a las ${clock(s.openedAt)} · ${s.salesCount === 1 ? '1 venta' : `${s.salesCount ?? 0} ventas`}` : noSession ? 'No hay una caja abierta' : undefined}
      actions={
        s &&
        canOperate && (
          <Button variant="white" onClick={() => setMoveOpen(true)}>
            + Registrar movimiento
          </Button>
        )
      }
    >
      {provisional.map((p) => (
        <ProvisionalCard key={p.id} session={p} />
      ))}

      {current.isPending ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : s ? (
        <>
          <div className="flex flex-wrap items-start gap-5">
            <ExpectedCard s={s} />
            <div className="flex flex-[2_1_300px] flex-col gap-5">
              {canOperate && <CountCard s={s} />}
              <DevicesCard />
            </div>
          </div>
          <Movements sessionId={s.id!} />
          {s.id && <MovementModal open={moveOpen} sessionId={s.id} onClose={() => setMoveOpen(false)} />}
        </>
      ) : noSession ? (
        <div className="flex flex-wrap items-start gap-5">
          {canOperate ? <OpenCard /> : <Notice tone="warn">No hay caja abierta. Pide a un encargado de caja que la abra.</Notice>}
          {lastClosed && <ClosedSummary s={lastClosed} />}
        </div>
      ) : (
        <Notice>{errorMessage(current.error)}</Notice>
      )}
    </Page>
  )
}

function FormulaRow({ op, label, value, tone }: { op: string; label: string; value: string | undefined; tone: 'plus' | 'minus' | 'base' }) {
  const sign = { plus: 'bg-pine-soft text-pine-dark', minus: 'bg-amber-soft text-amber-ink', base: 'bg-[#eef0ee] text-ink-2' }[tone]
  return (
    <div className="flex justify-between gap-3 border-b border-[#eef0ee] px-1 py-2.5 text-sm last:border-b-0">
      <span className="flex items-center gap-2.5">
        <span aria-hidden="true" className={cx('flex size-6 items-center justify-center rounded-full text-sm font-extrabold', sign)}>
          {op}
        </span>
        <span>
          <span className="sr-only">{tone === 'minus' ? 'menos ' : tone === 'plus' ? 'más ' : ''}</span>
          {label}
        </span>
      </span>
      <span className="tabular font-bold">{money(value)}</span>
    </div>
  )
}

function ExpectedCard({ s }: { s: SessionSummary }) {
  const adjustments = dec(s.adjustments)
  return (
    <Card className="flex flex-[3_1_380px] flex-col gap-3.5">
      <CardTitle title="Efectivo esperado" subtitle="Cómo se llega a la cifra del cajón" />
      <div className="flex flex-wrap items-end justify-between gap-2.5 rounded-[18px] bg-pine p-[18px] text-white">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-semibold opacity-90">Debe haber en el cajón</span>
          <BigAmount value={s.expectedNow} className="text-4xl" centsClass="font-medium opacity-80" />
        </div>
        <span className="text-[13px] opacity-90">Se actualiza solo cada 20 s</span>
      </div>
      <div className="flex flex-col">
        <FormulaRow op="=" tone="base" label="Fondo inicial" value={s.openingAmount} />
        <FormulaRow op="+" tone="plus" label="Ventas cobradas en efectivo" value={s.cashPayments} />
        <FormulaRow op="+" tone="plus" label="Entradas" value={s.cashIn} />
        <FormulaRow op="−" tone="minus" label="Retiros" value={s.cashOut} />
        <FormulaRow op="−" tone="minus" label="Gastos" value={s.expenses} />
        <FormulaRow op="−" tone="minus" label="Reembolsos por cancelación y devolución" value={s.refunds} />
        {!adjustments.isZero() && <FormulaRow op={adjustments.isNegative() ? '−' : '+'} tone={adjustments.isNegative() ? 'minus' : 'plus'} label="Ajustes autorizados" value={adjustments.abs().toFixed(2)} />}
      </div>
      <p className="m-0 text-[13px] text-muted">
        Transferencias confirmadas ({money(s.transfersConfirmed)}), por confirmar ({money(s.transfersPending)}) y vales ({money(s.storeCredit)}) se reportan aparte: no
        entran al cajón.
      </p>
    </Card>
  )
}

function CountCard({ s }: { s: SessionSummary }) {
  const invalidate = useInvalidateCash()
  const [counted, setCounted] = useState('')
  const [notes, setNotes] = useState('')
  const [confirming, setConfirming] = useState(false)
  const close = useCashProvisionalClose()
  const amount = parseAmount(counted)
  const diff = amount ? dec(amount).minus(dec(s.expectedNow)) : null

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle title="Conteo del cajón" subtitle="Cuenta el efectivo para hacer el cierre provisional" />
      <Field label="Efectivo contado" htmlFor="counted" error={counted && !amount ? 'Escribe un importe como 1250.50' : undefined}>
        <input
          id="counted"
          inputMode="decimal"
          autoComplete="off"
          placeholder="$0.00"
          value={counted}
          onChange={(e) => setCounted(e.target.value)}
          className={cx(inputClass, 'tabular h-[52px] text-xl font-extrabold')}
        />
      </Field>
      <div className={cx('flex flex-col gap-0.5 rounded-[18px] px-3.5 py-3', !diff ? 'bg-frame' : diff.isZero() ? 'bg-pine-soft text-pine-dark' : 'bg-amber-soft text-amber-ink')}>
        <span className="text-xs">Diferencia</span>
        <span className="tabular text-[22px] font-extrabold">{diff ? money(diff.toFixed(2), { signed: true }) : '—'}</span>
        {diff && !diff.isZero() && <span className="text-xs">{diff.isNegative() ? 'Falta efectivo' : 'Sobra efectivo'}: puede ser una venta que aún no llega de un celular.</span>}
      </div>
      <Button variant="dark" disabled={!amount} onClick={() => setConfirming(true)}>
        Hacer cierre provisional
      </Button>

      <Modal open={confirming} title="Cierre provisional" onClose={() => setConfirming(false)}>
        <div className="flex flex-col gap-4">
          <p className="m-0 text-sm leading-relaxed text-ink-2">
            Registrarás <strong>{money(amount)}</strong> contados contra <strong>{money(s.expectedNow)}</strong> esperados. La caja se libera para abrir la siguiente; las ventas que
            lleguen después de los celulares se suman a este corte hasta el cierre definitivo.
          </p>
          <Field label="Notas (opcional)" htmlFor="notes">
            <input id="notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </Field>
          {!!close.error && <Notice>{errorMessage(close.error)}</Notice>}
          <Button
            variant="dark"
            busy={close.isPending}
            onClick={() =>
              close.mutate(
                { id: s.id!, data: { countedAmount: amount!, notes: notes.trim() || undefined } },
                {
                  onSuccess: async () => {
                    setConfirming(false)
                    setCounted('')
                    await invalidate()
                  },
                },
              )
            }
          >
            Confirmar cierre provisional
          </Button>
        </div>
      </Modal>
    </Card>
  )
}

function DevicesCard() {
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const devices = useDeviceList({ query: { enabled: manage || closeCash, refetchInterval: REFRESH } })
  if (!manage && !closeCash) return null
  const active = (devices.data ?? []).filter((d) => d.status === 'ACTIVE' || d.status === 'RETIRING')
  const toReview = active.filter((d) => d.health !== 'GREEN').length
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle
        title="Antes del cierre"
        subtitle="Todos en verde para un corte exacto"
        action={toReview ? <Pill tone="warn">{toReview === 1 ? '1 por revisar' : `${toReview} por revisar`}</Pill> : active.length ? <Pill tone="ok">Todo al día</Pill> : undefined}
      />
      {devices.isPending ? (
        <Skeleton className="h-32" />
      ) : active.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">Aún no hay celulares registrados.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {active.map((d) => (
            <li key={d.id} className="flex items-center gap-3">
              <ul className="m-0 list-none p-0" aria-hidden="true">
                <DeviceRing device={d} size={42} />
              </ul>
              <span className="flex flex-col">
                <span className="text-sm font-bold">{d.deviceName}</span>
                <span className="text-xs text-muted">{deviceTone(d).label}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

const movementLabels: Record<string, string> = {
  OPENING: 'Apertura',
  CASH_IN: 'Entrada',
  CASH_OUT: 'Retiro',
  EXPENSE: 'Gasto',
  REFUND: 'Reembolso',
  ADJUSTMENT: 'Ajuste',
}

function Movements({ sessionId }: { sessionId: string }) {
  const movements = useCashMovements(sessionId, { query: { refetchInterval: REFRESH } })
  const rows = movements.data ?? []
  return (
    <Card className="flex min-w-0 flex-col gap-2.5">
      <CardTitle title="Movimientos de la sesión" subtitle="Entradas, retiros, gastos y reembolsos" />
      {movements.isPending ? (
        <Skeleton className="h-40" />
      ) : rows.length === 0 ? (
        <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">Sin movimientos manuales todavía.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 pr-2 font-semibold">Movimiento</th>
                <th className="p-2 font-semibold">Hora</th>
                <th className="p-2 font-semibold">Autorización</th>
                <th className="py-2 pl-2 text-right font-semibold">Importe</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-t border-[#eef0ee]">
                  <td className="py-2.5 pr-2">
                    <span className="flex flex-col">
                      <span className="font-bold">{movementLabels[m.movementType ?? ''] ?? m.movementType}</span>
                      <span className="text-xs text-muted">{m.description || (m.sourceType === 'MANUAL' ? 'Sin descripción' : 'Automático')}</span>
                    </span>
                  </td>
                  <td className="tabular p-2 text-ink-2">{clock(m.createdAt)}</td>
                  <td className="p-2 text-ink-2">{m.authorizationId ? 'Con PIN de supervisor' : '—'}</td>
                  <td className="tabular py-2.5 pl-2 text-right font-bold">{money(dec(m.amount).times(m.direction ?? 1).toFixed(2), { signed: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

const movementTypes: { value: MovementRequestType; label: string; hint: string }[] = [
  { value: 'CASH_IN', label: 'Entrada', hint: 'Dinero que entra al cajón, por ejemplo cambio en monedas.' },
  { value: 'CASH_OUT', label: 'Retiro', hint: 'Dinero que sale del cajón, por ejemplo hacia la caja fuerte.' },
  { value: 'EXPENSE', label: 'Gasto', hint: 'Una compra pagada con efectivo del cajón.' },
]

function MovementModal({ open, sessionId, onClose }: { open: boolean; sessionId: string; onClose: () => void }) {
  const invalidate = useInvalidateCash()
  const add = useCashAddMovement()
  const [type, setType] = useState<MovementRequestType>('CASH_OUT')
  const [value, setValue] = useState('')
  const [description, setDescription] = useState('')
  // Una clave por intento: si la red falla y se reintenta, el API no duplica el movimiento.
  const [key, setKey] = useState(() => crypto.randomUUID())
  const amount = parseAmount(value)
  const close = () => {
    setValue('')
    setDescription('')
    setKey(crypto.randomUUID())
    add.reset()
    onClose()
  }

  return (
    <Modal open={open} title="Registrar movimiento" onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!amount || !description.trim()) return
          add.mutate({ id: sessionId, data: { type, amount, description: description.trim(), idempotencyKey: key } }, { onSuccess: async () => (await invalidate(), close()) })
        }}
      >
        <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
          <legend className="mb-1.5 text-[13px] font-bold text-ink-2">Tipo</legend>
          <div className="flex gap-1 rounded-full bg-soft p-1">
            {movementTypes.map((t) => (
              <label key={t.value} className={cx('flex h-9 flex-1 cursor-pointer items-center justify-center rounded-full text-sm font-bold', type === t.value ? 'bg-pine text-white' : 'text-ink-2')}>
                <input type="radio" name="type" value={t.value} checked={type === t.value} onChange={() => setType(t.value)} className="sr-only" />
                {t.label}
              </label>
            ))}
          </div>
          <span className="text-xs text-muted">{movementTypes.find((t) => t.value === type)?.hint}</span>
        </fieldset>
        <Field label="Importe" htmlFor="mv-amount" error={value && !amount ? 'Escribe un importe como 500 o 320.50' : undefined}>
          <input id="mv-amount" inputMode="decimal" autoComplete="off" placeholder="$0.00" value={value} onChange={(e) => setValue(e.target.value)} className={cx(inputClass, 'tabular font-bold')} />
        </Field>
        <Field label="Descripción" htmlFor="mv-desc" hint="Para qué fue, como aparecerá en el corte.">
          <input id="mv-desc" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </Field>
        {!!add.error && <Notice>{errorMessage(add.error)}</Notice>}
        <Button type="submit" busy={add.isPending} disabled={!amount || !description.trim()}>
          Registrar {movementTypes.find((t) => t.value === type)?.label.toLowerCase()}
        </Button>
      </form>
    </Modal>
  )
}

function OpenCard() {
  const invalidate = useInvalidateCash()
  const open = useCashOpen()
  const [value, setValue] = useState('')
  const amount = parseAmount(value)
  return (
    <Card className="flex flex-[1_1_340px] flex-col gap-3.5">
      <CardTitle title="Abrir caja" subtitle="Cuenta el fondo con el que empieza el cajón" />
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          if (amount) open.mutate({ data: { openingAmount: amount } }, { onSuccess: () => invalidate() })
        }}
      >
        <Field label="Fondo inicial" htmlFor="opening" error={value && !amount ? 'Escribe un importe como 2000' : undefined}>
          <input id="opening" inputMode="decimal" autoComplete="off" placeholder="$0.00" value={value} onChange={(e) => setValue(e.target.value)} className={cx(inputClass, 'tabular h-[52px] text-xl font-extrabold')} />
        </Field>
        {!!open.error && <Notice>{errorMessage(open.error)}</Notice>}
        <Button type="submit" busy={open.isPending} disabled={!amount}>
          Abrir caja
        </Button>
      </form>
    </Card>
  )
}

function ClosedSummary({ s }: { s: SessionSummary }) {
  const unexplained = dec(s.unexplainedDifference)
  return (
    <Card className="flex flex-[1_1_340px] flex-col gap-3">
      <CardTitle title="Último corte" subtitle={`Cerrado a las ${clock(s.closedAt)}${s.closedWithPending ? ' con celulares pendientes' : ''}`} />
      <dl className="m-0 grid grid-cols-2 gap-2.5">
        <Stat label="Esperado" value={money(s.expectedAmount)} />
        <Stat label="Contado" value={money(s.countedAmount)} />
        <Stat label="Diferencia" value={money(s.difference, { signed: true })} />
        <Stat label="Sin explicar" value={money(s.unexplainedDifference, { signed: true })} tone={unexplained.isZero() ? 'ok' : 'warn'} />
      </dl>
      {!dec(s.lateCash).isZero() && <p className="m-0 text-[13px] text-muted">Incluye {money(s.lateCash)} de ventas que llegaron después del cierre.</p>}
    </Card>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' }) {
  return (
    <div className={cx('flex flex-col gap-0.5 rounded-[18px] px-3.5 py-3', tone === 'ok' ? 'bg-pine-soft text-pine-dark' : tone === 'warn' ? 'bg-amber-soft text-amber-ink' : 'bg-frame')}>
      <dt className="text-xs">{label}</dt>
      <dd className="tabular m-0 text-lg font-extrabold">{value}</dd>
    </div>
  )
}

type PendingDevice = { id?: string; name?: string; reportedPendingCount?: number }

function ProvisionalCard({ session: s }: { session: SessionSummary }) {
  const canClose = useCan('CASH_CLOSE')
  const invalidate = useInvalidateCash()
  const close = useCashClose()
  const [pending, setPending] = useState<PendingDevice[] | null>(null)
  const [accept, setAccept] = useState(false)
  const diff = dec(s.countedAmount).minus(dec(s.expectedNow))

  const submit = (acceptPending: boolean) =>
    close.mutate(
      { id: s.id!, data: { acceptPending } },
      {
        onSuccess: () => invalidate(),
        onError: (e) => {
          if (e instanceof ApiError && e.code === 'DEVICES_PENDING') setPending((e.body.devices as PendingDevice[]) ?? [])
        },
      },
    )

  return (
    <Card className="flex flex-col gap-3.5 ring-2 ring-amber-ring/50">
      <CardTitle
        title="Corte pendiente de cierre definitivo"
        subtitle={`Conteo hecho a las ${clock(s.provisionalAt)} · caja abierta a las ${clock(s.openedAt)}`}
        action={<Pill tone="warn">Provisional</Pill>}
      />
      <dl className="m-0 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat label="Contado" value={money(s.countedAmount)} />
        <Stat label="Esperado al conteo" value={money(s.provisionalExpectedAmount)} />
        <Stat label="Esperado ahora" value={money(s.expectedNow)} />
        <Stat label="Diferencia" value={money(diff.toFixed(2), { signed: true })} tone={diff.isZero() ? 'ok' : 'warn'} />
      </dl>
      <p className="m-0 text-[13px] text-muted">
        Si un celular estaba sin conexión, sus ventas siguen llegando a este corte y el esperado se ajusta solo. Haz el cierre definitivo cuando todos estén en verde.
      </p>
      {pending && pending.length > 0 && (
        <Notice tone="warn">
          <strong>Hay celulares con ventas sin enviar:</strong> {pending.map((d) => `${d.name} (${d.reportedPendingCount ?? '?'})`).join(', ')}.
          <label className="mt-2 flex cursor-pointer items-start gap-2">
            <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-1 size-4 accent-[var(--color-amber)]" />
            <span>Cerrar de todos modos. Lo que llegue después quedará como venta tardía de este corte.</span>
          </label>
        </Notice>
      )}
      {!!close.error && !(close.error instanceof ApiError && close.error.code === 'DEVICES_PENDING') && <Notice>{errorMessage(close.error)}</Notice>}
      {canClose ? (
        <div>
          <Button variant="dark" busy={close.isPending} disabled={!!pending?.length && !accept} onClick={() => submit(!!pending?.length && accept)}>
            Hacer cierre definitivo
          </Button>
        </div>
      ) : (
        <p className="m-0 text-[13px] font-semibold text-ink-2">El cierre definitivo lo hace un supervisor.</p>
      )}
    </Card>
  )
}
