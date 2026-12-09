import { cx } from '@/lib/cx'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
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
import { useSalePendingTransfers } from '@/api/generated/sale-controller/sale-controller'
import { ApiError, errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { DeviceRing } from '@/components/DeviceRing'
import { Page } from '@/components/Page'
import { BigAmount, Button, Card, CardTitle, Field, inputClass, Modal, Notice, Pill, Skeleton, StatCard } from '@/components/ui'
import { ago, clock } from '@/lib/dates'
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
  const [moveType, setMoveType] = useState<MovementRequestType | null>(null)
  const [count, setCount] = useState<BillCount>({})
  const noSession = current.error instanceof ApiError && current.error.status === 404
  // Tras el cierre provisional la consulta responde 404, pero React Query conserva el dato anterior.
  const s = noSession ? undefined : current.data
  const provisional = (list.data ?? []).filter((x) => x.status === 'PROVISIONAL')
  const lastClosed = (list.data ?? []).find((x) => x.status === 'CLOSED')

  return (
    <Page
      title="Caja y corte"
      subtitle={
        s
          ? `Caja compartida · abierta hoy a las ${clock(s.openedAt)} · ${s.salesCount === 1 ? '1 venta' : `${s.salesCount ?? 0} ventas`}`
          : noSession
            ? 'No hay una caja abierta'
            : undefined
      }
      actions={
        s &&
        canOperate && (
          <>
            <Button className="h-10" onClick={() => setMoveType('CASH_IN')}>
              + Entrada
            </Button>
            <Button variant="outline" className="h-10" onClick={() => setMoveType('CASH_OUT')}>
              − Retiro
            </Button>
            <Button variant="outline" className="h-10" onClick={() => setMoveType('EXPENSE')}>
              − Gasto
            </Button>
          </>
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
          <ExpectedStats s={s} />
          <div className="grid items-start gap-4 lg:grid-cols-[1.75fr_1fr]">
            {canOperate && <BillCountCard count={count} onChange={setCount} />}
            <BeforeCloseCard s={s} />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[1.75fr_1fr]">
            <Movements sessionId={s.id!} />
            {canOperate && <CloseCard s={s} count={count} onClosed={() => setCount({})} hasProvisional={provisional.length > 0} />}
          </div>
          {s.id && <MovementModal type={moveType} onType={setMoveType} sessionId={s.id} onClose={() => setMoveType(null)} />}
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

/**
 * Las cuatro cifras de arriba. Juntas explican el esperado: fondo + ventas en efectivo + entradas − retiros − gastos
 * − reembolsos ± ajustes. Lo que se cobró por transferencia o con vale no entra al cajón.
 */
function ExpectedStats({ s }: { s: SessionSummary }) {
  const adjustments = dec(s.adjustments)
  const outs = dec(s.cashOut).plus(dec(s.expenses))
  const away = dec(s.transfersConfirmed).plus(dec(s.transfersPending)).plus(dec(s.storeCredit))
  const pending = !dec(s.transfersPending).isZero()
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4">
      <StatCard hero label="Debe haber en el cajón" value={s.expectedNow} note="Se actualiza cada 20 s" />
      <StatCard
        label="Fondo inicial"
        value={s.openingAmount}
        note={
          <>
            Entradas {money(s.cashIn)} · retiros y gastos {money(outs.toFixed(2))}
            {!adjustments.isZero() && ` · ajustes ${money(adjustments.toFixed(2), { signed: true })}`}
          </>
        }
      />
      <StatCard label="Ventas en efectivo" value={s.cashPayments} note={`Reembolsos en efectivo ${money(s.refunds)}`} />
      <StatCard
        label="Fuera del cajón"
        value={away.toFixed(2)}
        tone={pending ? 'amber' : undefined}
        note={
          <>
            Transferencias {pending ? `por confirmar ${money(s.transfersPending)} · confirmadas ` : ''}
            {money(s.transfersConfirmed)} · vales {money(s.storeCredit)}
          </>
        }
      />
    </div>
  )
}

/** Piezas contadas por denominación; `coins` es el importe en otras monedas. */
type BillCount = Partial<Record<string, string>>

const BILLS: { key: string; label: string; value: number }[] = [
  { key: '1000', label: '$1,000', value: 1000 },
  { key: '500', label: '$500', value: 500 },
  { key: '200', label: '$200', value: 200 },
  { key: '100', label: '$100', value: 100 },
  { key: '50', label: '$50', value: 50 },
  { key: '20', label: '$20', value: 20 },
  { key: '10', label: 'Monedas $10', value: 10 },
]

const pieces = (raw: string | undefined) => (raw && /^\d+$/.test(raw) ? Number(raw) : 0)

/** Total contado, o null si todavía no se escribe nada o hay un importe mal escrito. */
function countedTotal(count: BillCount): string | null {
  const touched = Object.values(count).some((v) => v && v.trim() !== '')
  if (!touched) return null
  const coins = count.coins?.trim() ? parseAmount(count.coins) : '0'
  if (coins === null) return null
  return BILLS.reduce((sum, b) => sum.plus(dec(pieces(count[b.key]) * b.value)), dec(coins)).toFixed(2)
}

function BillCountCard({ count, onChange }: { count: BillCount; onChange: (c: BillCount) => void }) {
  const set = (key: string, value: string) => onChange({ ...count, [key]: value })
  const badCoins = !!count.coins?.trim() && parseAmount(count.coins) === null
  return (
    <Card className="flex flex-col gap-3.5">
      <CardTitle
        title="Cuenta el efectivo por billete"
        subtitle="El total y la diferencia se calculan al momento"
        action={
          <Button variant="soft" className="h-8 px-3.5 text-xs" onClick={() => onChange({})} disabled={countedTotal(count) === null && !badCoins}>
            Limpiar
          </Button>
        }
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2.5">
        {BILLS.map((b) => (
          <label key={b.key} className="flex flex-col gap-1.5 rounded-2xl bg-frame p-2.5">
            <span className="text-[13px] font-bold">{b.label}</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              aria-label={`Piezas de ${b.label}`}
              value={count[b.key] ?? ''}
              onChange={(e) => set(b.key, e.target.value.replace(/\D/g, ''))}
              className="tabular h-10 w-full rounded-xl border border-line bg-white px-3 text-right text-base font-bold focus:border-pine focus:outline-none"
            />
            <span className="text-right text-[11px] text-muted">{pieces(count[b.key]) ? money((pieces(count[b.key]) * b.value).toFixed(2)) : 'piezas'}</span>
          </label>
        ))}
        <label className="flex flex-col gap-1.5 rounded-2xl bg-frame p-2.5">
          <span className="text-[13px] font-bold">Otras monedas ($)</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            aria-label="Importe en otras monedas"
            aria-invalid={badCoins || undefined}
            value={count.coins ?? ''}
            onChange={(e) => set('coins', e.target.value)}
            className={cx(
              'tabular h-10 w-full rounded-xl border bg-white px-3 text-right text-base font-bold focus:outline-none',
              badCoins ? 'border-red focus:border-red' : 'border-line focus:border-pine',
            )}
          />
          <span className={cx('text-right text-[11px]', badCoins ? 'font-semibold text-red-ink' : 'text-muted')}>{badCoins ? 'Importe como 35.50' : 'importe'}</span>
        </label>
      </div>
    </Card>
  )
}

/** Lo que conviene resolver antes de cerrar: transferencias por confirmar y celulares con ventas sin enviar. */
function BeforeCloseCard({ s }: { s: SessionSummary }) {
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const canTransfers = useCan('PAYMENTS_CONFIRM_TRANSFER')
  const devices = useDeviceList({ query: { enabled: manage || closeCash, refetchInterval: REFRESH } })
  const transfers = useSalePendingTransfers({ query: { enabled: canTransfers, refetchInterval: REFRESH } })
  const active = (devices.data ?? []).filter((d) => d.status === 'ACTIVE' || d.status === 'RETIRING')
  const pendingAmount = dec(s.transfersPending)
  const pendingCount = transfers.data?.length
  const hasTransfers = !pendingAmount.isZero() || !!pendingCount
  const toResolve = (hasTransfers ? 1 : 0) + active.filter((d) => d.health !== 'GREEN').length

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle
        title="Antes del cierre"
        subtitle="Todo en verde para un corte exacto"
        action={toResolve ? <Pill tone="warn">{toResolve} por resolver</Pill> : <Pill tone="ok">Todo al día</Pill>}
      />
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {hasTransfers && (
          <li>
            <Row
              to={canTransfers ? '/transferencias' : undefined}
              badge={<span className="flex size-[38px] flex-none items-center justify-center rounded-full bg-amber-soft text-sm font-extrabold text-amber-ink">{pendingCount ?? '!'}</span>}
              title="Transferencias por confirmar"
              detail={`${money(s.transfersPending)} · confírmalas o recházalas`}
            />
          </li>
        )}
        {devices.isPending && (manage || closeCash) ? (
          <li>
            <Skeleton className="h-24" />
          </li>
        ) : (
          active.map((d) => {
            const tone = deviceTone(d)
            return (
              <li key={d.id}>
                <Row
                  to={manage && d.health !== 'GREEN' ? '/dispositivos' : undefined}
                  badge={
                    <ul className="m-0 list-none p-0" aria-hidden="true">
                      <DeviceRing device={d} size={38} />
                    </ul>
                  }
                  title={d.health === 'RED' ? `${d.deviceName ?? 'Celular'} sin contacto` : (d.deviceName ?? 'Celular')}
                  detail={d.health === 'RED' ? `${(d.lastHeartbeatAt ?? d.lastSyncAt) ? sentence(ago(d.lastHeartbeatAt ?? d.lastSyncAt)) : 'Nunca se ha conectado'} · puede tener ventas sin enviar` : tone.label}
                  tone={tone.tone}
                />
              </li>
            )
          })
        )}
        {!hasTransfers && !devices.isPending && active.length === 0 && (
          <li className="rounded-2xl bg-frame p-4 text-[13px] text-muted">{manage || closeCash ? 'Nada pendiente.' : 'Sin transferencias por confirmar.'}</li>
        )}
      </ul>
    </Card>
  )
}

function Row({ badge, title, detail, tone, to }: { badge: ReactNode; title: string; detail: string; tone?: 'ok' | 'warn' | 'bad' | 'neutral'; to?: '/transferencias' | '/dispositivos' }) {
  const body = (
    <>
      {badge}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13.5px] font-bold">{title}</span>
        <span className={cx('text-xs', tone === 'bad' ? 'font-semibold text-red-ink' : tone === 'warn' ? 'text-amber-ink' : 'text-muted')}>{detail}</span>
      </span>
      {to && (
        <span aria-hidden="true" className="text-lg text-muted">
          ›
        </span>
      )}
    </>
  )
  return to ? (
    <Link to={to} className="flex items-center gap-3 rounded-2xl px-1.5 py-2 text-ink no-underline hover:bg-frame">
      {body}
    </Link>
  ) : (
    <div className="flex items-center gap-3 px-1.5 py-2">{body}</div>
  )
}

/** Tarjeta oscura del cierre: contado contra esperado y los dos pasos del corte. */
function CloseCard({ s, count, onClosed, hasProvisional }: { s: SessionSummary; count: BillCount; onClosed: () => void; hasProvisional: boolean }) {
  const invalidate = useInvalidateCash()
  const canClose = useCan('CASH_CLOSE')
  const close = useCashProvisionalClose()
  const [confirming, setConfirming] = useState(false)
  const [notes, setNotes] = useState('')
  const total = countedTotal(count)
  const diff = total ? dec(total).minus(dec(s.expectedNow)) : null

  return (
    <section aria-label="Cierre" className="card-deep flex flex-col gap-3.5 rounded-3xl p-5">
      <h2 className="m-0 text-[15px] font-bold">Cierre</h2>
      <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2">
        <div className="flex flex-col">
          <dt className="text-[11.5px] text-white/65">Contado</dt>
          <dd className="m-0">
            <BigAmount value={total ?? 0} className="text-[30px] leading-tight text-[#f6f0e2]" centsClass="text-white/70" />
          </dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[11.5px] text-white/65">Diferencia</dt>
          <dd className="tabular m-0 text-[30px] leading-tight font-extrabold">{diff ? money(diff.toFixed(2), { signed: true }) : '—'}</dd>
        </div>
      </dl>
      <p className="m-0 text-[12px] leading-relaxed text-white/75">
        {!diff
          ? `Cuenta el cajón con los billetes de la izquierda. Debe haber ${money(s.expectedNow)}.`
          : diff.isZero()
            ? 'Cuadra con lo esperado.'
            : `${diff.isNegative() ? 'Falta' : 'Sobra'} efectivo: puede ser una venta que aún no llega de un celular.`}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="cream" className="flex-[1_1_150px] whitespace-nowrap" disabled={!total} onClick={() => setConfirming(true)}>
          Cierre provisional
        </Button>
        <Button
          variant="outline"
          className="flex-[1_1_150px] border-white/40 whitespace-nowrap text-white hover:bg-white/10"
          disabled={!hasProvisional || !canClose}
          title={!canClose ? 'El cierre definitivo lo hace un supervisor' : hasProvisional ? undefined : 'Primero haz el cierre provisional'}
          onClick={() => document.getElementById('corte-pendiente')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
        >
          Cierre definitivo
        </Button>
      </div>
      <p className="m-0 text-[11.5px] text-white/60">
        {hasProvisional ? 'Hay un corte provisional arriba esperando el cierre definitivo.' : 'El cierre definitivo se hace después del provisional, cuando todos los celulares estén en verde.'}
      </p>

      <Modal open={confirming} title="Cierre provisional" onClose={() => setConfirming(false)}>
        <div className="flex flex-col gap-4">
          <p className="m-0 text-sm leading-relaxed text-ink-2">
            Registrarás <strong>{money(total)}</strong> contados contra <strong>{money(s.expectedNow)}</strong> esperados. La caja se libera para abrir la siguiente; las ventas que lleguen
            después de los celulares se suman a este corte hasta el cierre definitivo.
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
                { id: s.id!, data: { countedAmount: total!, notes: notes.trim() || undefined } },
                {
                  onSuccess: async () => {
                    setConfirming(false)
                    setNotes('')
                    onClosed()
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
    </section>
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
        <p className="m-0 flex min-h-[120px] flex-col items-center justify-center rounded-2xl border border-dashed border-line p-5 text-center text-[13px] text-muted">
          <span>Sin entradas, retiros ni gastos todavía.</span>
          <span>Regístralos con los botones de arriba.</span>
        </p>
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
                <tr key={m.id} className="border-t border-line">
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

/** Se abre con el tipo del botón que se tocó; dentro se puede cambiar. */
function MovementModal({
  type,
  onType,
  sessionId,
  onClose,
}: {
  type: MovementRequestType | null
  onType: (t: MovementRequestType) => void
  sessionId: string
  onClose: () => void
}) {
  const invalidate = useInvalidateCash()
  const add = useCashAddMovement()
  const [value, setValue] = useState('')
  const [description, setDescription] = useState('')
  // Una clave por intento: si la red falla y se reintenta, el API no duplica el movimiento.
  const [key, setKey] = useState(() => crypto.randomUUID())
  const amount = parseAmount(value)
  const current = movementTypes.find((t) => t.value === type) ?? movementTypes[1]
  const close = () => {
    setValue('')
    setDescription('')
    setKey(crypto.randomUUID())
    add.reset()
    onClose()
  }

  return (
    <Modal open={type !== null} title={`Registrar ${current.label.toLowerCase()}`} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!amount || !description.trim()) return
          add.mutate(
            { id: sessionId, data: { type: current.value, amount, description: description.trim(), idempotencyKey: key } },
            { onSuccess: async () => (await invalidate(), close()) },
          )
        }}
      >
        <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
          <legend className="mb-1.5 text-[13px] font-bold text-ink-2">Tipo</legend>
          <div className="flex gap-1 rounded-full bg-soft p-1">
            {movementTypes.map((t) => (
              <label key={t.value} className={cx('flex h-9 flex-1 cursor-pointer items-center justify-center rounded-full text-sm font-bold', current.value === t.value ? 'bg-pine text-white' : 'text-ink-2')}>
                <input type="radio" name="type" value={t.value} checked={current.value === t.value} onChange={() => onType(t.value)} className="sr-only" />
                {t.label}
              </label>
            ))}
          </div>
          <span className="text-xs text-muted">{current.hint}</span>
        </fieldset>
        <Field label="Importe" htmlFor="mv-amount" error={value && !amount ? 'Escribe un importe como 500 o 320.50' : undefined}>
          <input id="mv-amount" inputMode="decimal" autoComplete="off" placeholder="$0.00" value={value} onChange={(e) => setValue(e.target.value)} className={cx(inputClass, 'tabular font-bold')} />
        </Field>
        <Field label="Descripción" htmlFor="mv-desc" hint="Para qué fue, como aparecerá en el corte.">
          <input id="mv-desc" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </Field>
        {!!add.error && <Notice>{errorMessage(add.error)}</Notice>}
        <Button type="submit" busy={add.isPending} disabled={!amount || !description.trim()}>
          Registrar {current.label.toLowerCase()}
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
      <div id="corte-pendiente" className="scroll-mt-24">
        <CardTitle
          title="Corte pendiente de cierre definitivo"
          subtitle={`Conteo hecho a las ${clock(s.provisionalAt)} · caja abierta a las ${clock(s.openedAt)}`}
          action={<Pill tone="warn">Provisional</Pill>}
        />
      </div>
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

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
