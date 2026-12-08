import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useCashCurrent } from '@/api/generated/cash-controller/cash-controller'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import type { SessionSummary } from '@/api/generated/model'
import { usePurchaseList } from '@/api/generated/purchase-controller/purchase-controller'
import { getReportExportUrl, useReportSales } from '@/api/generated/report-controller/report-controller'
import { useReviewSummary } from '@/api/generated/review-controller/review-controller'
import { getSalePendingTransfersQueryKey, useSaleConfirm, useSalePendingTransfers, useSaleSearch } from '@/api/generated/sale-controller/sale-controller'
import { useUserAdminList } from '@/api/generated/user-admin-controller/user-admin-controller'
import { ApiError, downloadFile, errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { DeviceRing } from '@/components/DeviceRing'
import { Icon, type IconName } from '@/components/icons'
import { Page } from '@/components/Page'
import { Button, Notice, Skeleton, StatCard, Tag } from '@/components/ui'
import { cx } from '@/lib/cx'
import { addDays, ago, businessDay, clock, elapsedClock, longDate, weekdayLabel } from '@/lib/dates'
import { initialsOf, saleState } from '@/lib/labels'
import { dec, money } from '@/lib/money'

export const Route = createFileRoute('/_app/')({ component: Dashboard })

const REFRESH = 30_000

/** Sesión de caja abierta, o null si no hay (el API responde 404). */
function useOpenCash() {
  const cash = useCashCurrent({ query: { refetchInterval: REFRESH } })
  const closed = cash.error instanceof ApiError && cash.error.status === 404
  return { cash, open: closed ? null : (cash.data ?? undefined), closed }
}

function Dashboard() {
  const { open, closed } = useOpenCash()
  const canReports = useCan('REPORTS_VIEW')
  const { today } = useDailySales()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<unknown>(null)

  const subtitle = [longDate(), open ? `caja abierta desde las ${clock(open.openedAt)}` : closed ? 'caja cerrada' : null, canReports ? plural(today.count, 'venta', 'ventas') : null]
    .filter(Boolean)
    .join(' · ')

  const exportToday = async () => {
    setExporting(true)
    setExportError(null)
    try {
      const day = businessDay()
      await downloadFile(getReportExportUrl({ report: 'SALES', from: day, to: day }), `ventas_${day}.xlsx`)
    } catch (e) {
      setExportError(e)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Page
      title="Tablero"
      subtitle={subtitle}
      actions={
        <>
          <Link to="/caja" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-pine px-4 text-[13px] font-bold text-white hover:bg-pine-dark">
            <Icon name="plus" size={15} strokeWidth={2.5} />
            {closed ? 'Abrir caja' : 'Hacer corte'}
          </Link>
          {canReports && (
            <Button variant="outline" className="h-10 px-4 text-[13px]" busy={exporting} onClick={() => void exportToday()}>
              Exportar a Excel
            </Button>
          )}
        </>
      }
    >
      {!!exportError && <Notice>{errorMessage(exportError)}</Notice>}
      <KeyFigures open={open} />
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr_1fr]">
        <SalesByDay />
        <NextTransfer />
        <Pending />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr_1fr]">
        <LatestSales />
        <Collection open={open} />
        <OpenCash open={open} closed={closed} />
      </div>
    </Page>
  )
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

type DayRow = { key: string; total: string; count: number }

function useDailySales() {
  const canReports = useCan('REPORTS_VIEW')
  const today = businessDay()
  const from = addDays(today, -6)
  const report = useReportSales({ from, to: today, groupBy: 'DAY' }, { query: { enabled: canReports, refetchInterval: REFRESH } })
  const byDay = new Map<string, DayRow>()
  for (const row of report.data ?? []) {
    const key = String(row.key).slice(0, 10)
    byDay.set(key, { key, total: String(row.total ?? '0'), count: Number(row.sales_count ?? 0) })
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((key) => byDay.get(key) ?? { key, total: '0', count: 0 })
  return { canReports, report, days, today: days[6], yesterday: days[5] }
}

function KeyFigures({ open }: { open: SessionSummary | null | undefined }) {
  const { canReports, today, yesterday } = useDailySales()
  const canTransfers = useCan('PAYMENTS_CONFIRM_TRANSFER')
  const transfers = useSalePendingTransfers({ query: { enabled: canTransfers, refetchInterval: REFRESH } })
  const list = transfers.data ?? []
  const pendingSum = list.reduce((a, t) => a.plus(dec(t.amount)), dec(0))
  const avg = today.count ? dec(today.total).div(today.count) : dec(0)
  const cashSales = dec(open?.cashPayments).minus(dec(open?.refunds))

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
      {canReports && (
        <StatCard
          hero
          label="Ventas de hoy"
          value={today.total}
          to="/ventas"
          linkLabel="Ver las ventas"
          note={`${plural(today.count, 'venta', 'ventas')} · ayer ${money(yesterday.total)}`}
        />
      )}
      <StatCard
        hero={!canReports}
        label="Efectivo en el cajón"
        value={open ? open.expectedNow : '0'}
        to="/caja"
        linkLabel="Abrir caja y corte"
        note={open ? `Fondo ${money(open.openingAmount)} y efectivo ${money(cashSales.toFixed(2))}` : 'No hay caja abierta'}
      />
      {canTransfers && (
        <StatCard
          label="Por confirmar"
          value={pendingSum.toFixed(2)}
          tone={list.length ? 'amber' : undefined}
          to="/transferencias"
          linkLabel="Ir a transferencias"
          note={list.length ? `${plural(list.length, 'transferencia esperando', 'transferencias esperando')} el banco` : 'Sin transferencias pendientes'}
        />
      )}
      {canReports && (
        <StatCard label="Ticket promedio" value={avg.toFixed(2)} to="/reportes" linkLabel="Ver reportes" note="Lo vendido hoy entre el número de ventas, sin canceladas" />
      )}
    </div>
  )
}

function SalesByDay() {
  const { canReports, report, days } = useDailySales()
  if (!canReports) return null
  const shown = days.slice(1)
  const max = shown.reduce((m, d) => (dec(d.total).greaterThan(m) ? dec(d.total) : m), dec(0))
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-white p-[18px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[15px] font-bold">Ventas por día</h2>
        <span className="rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-muted">Últimos 6 días</span>
      </div>
      {report.isPending ? (
        <Skeleton className="min-h-[190px] flex-1" />
      ) : (
        <div
          role="img"
          aria-label={`Ventas de los últimos 6 días, sin canceladas. ${shown.map((d) => `${weekdayLabel(d.key)}: ${money(d.total)}`).join('; ')}.`}
          className="flex min-h-[190px] flex-1 items-stretch gap-2.5"
        >
          {shown.map((d, i) => {
            const isToday = i === shown.length - 1
            const pct = max.greaterThan(0) ? Math.max(dec(d.total).div(max).times(100).toNumber(), 6) : 6
            return (
              <div key={d.key} className="flex flex-1 flex-col items-center gap-1.5">
                <span className={cx('rounded-full px-1.5 py-0.5 text-[10.5px] font-bold whitespace-nowrap', isToday ? 'bg-pine-deep text-white' : 'text-faint')}>{compact(d.total)}</span>
                <div className="hatch relative flex w-full max-w-14 flex-1 items-end overflow-hidden rounded-full border border-line">
                  {dec(d.total).greaterThan(0) && <div className={cx('w-full rounded-full', isToday ? 'bg-pine' : 'bg-pine/45')} style={{ height: `${pct}%` }} />}
                </div>
                <span className="text-[10.5px] font-semibold text-muted">{isToday ? 'HOY' : weekdayLabel(d.key)}</span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function compact(total: string) {
  const d = dec(total)
  return d.greaterThanOrEqualTo(1000) ? `$${d.div(1000).toDecimalPlaces(1).toString()}k` : `$${d.toDecimalPlaces(0).toString()}`
}

/** La transferencia más antigua de la cola, con su confirmación ahí mismo. */
function NextTransfer() {
  const canTransfers = useCan('PAYMENTS_CONFIRM_TRANSFER')
  const queryClient = useQueryClient()
  const transfers = useSalePendingTransfers({ query: { enabled: canTransfers, refetchInterval: REFRESH } })
  const manageDevices = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const devices = useDeviceList({ query: { enabled: manageDevices || closeCash } })
  const confirm = useSaleConfirm()
  const [done, setDone] = useState<string | null>(null)
  if (!canTransfers) return null

  const queue = [...(transfers.data ?? [])].sort((a, b) => String(a.paidAt).localeCompare(String(b.paidAt)))
  const next = queue[0]
  const device = devices.data?.find((d) => d.id === next?.deviceId)?.folioPrefix

  return (
    <section className="flex flex-col gap-2 rounded-3xl bg-white p-[18px]">
      <h2 className="m-0 text-[15px] font-bold">Siguiente transferencia</h2>
      {transfers.isPending ? (
        <Skeleton className="h-[180px]" />
      ) : !next ? (
        <div className="flex flex-1 flex-col justify-center gap-1 rounded-2xl bg-pine-wash p-4">
          <span className="text-sm font-bold text-pine-dark">{done ? `${done} confirmada.` : 'Todo al día'}</span>
          <span className="text-[12.5px] text-muted">No hay transferencias esperando confirmación.</span>
        </div>
      ) : (
        <>
          <span className="tabular text-[28px] leading-tight font-extrabold text-pine">{money(next.amount)}</span>
          <span className="text-[12.5px] font-semibold">{[next.folio, next.bankName, next.reference && `REF ${next.reference}`].filter(Boolean).join(' · ')}</span>
          <span className="text-xs text-muted">
            {next.sellerName}
            {device ? ` · celular ${device}` : ''} · el cliente espera {ago(next.paidAt)}
          </span>
          {confirm.error && <Notice>{errorMessage(confirm.error)}</Notice>}
          <Button
            variant="dark"
            className="mt-auto h-11 w-full text-[13px]"
            busy={confirm.isPending}
            onClick={() =>
              confirm.mutate(
                { id: next.paymentId!, data: {} },
                {
                  onSuccess: () => {
                    setDone(next.folio ?? 'La transferencia')
                    void queryClient.invalidateQueries({ queryKey: getSalePendingTransfersQueryKey() })
                  },
                },
              )
            }
          >
            <Icon name="check" size={16} strokeWidth={2.5} />
            Confirmar: el dinero llegó
          </Button>
          <div className="flex items-center justify-between text-xs">
            <Link to="/transferencias" className="font-bold text-red hover:underline">
              No llegó: rechazar
            </Link>
            {queue.length > 1 && <span className="text-muted">+{queue.length - 1} en la cola</span>}
          </div>
        </>
      )}
    </section>
  )
}

type PendingItem = { key: string; icon: IconName; tone: 'amber' | 'red' | 'pine' | 'gold' | 'neutral'; title: string; detail: string; to: '/transferencias' | '/dispositivos' | '/compras' | '/revision' | '/usuarios' }

const itemTones: Record<PendingItem['tone'], string> = {
  amber: 'bg-amber-soft text-amber-ink',
  red: 'bg-red-soft text-red',
  pine: 'bg-pine-wash text-pine',
  gold: 'bg-gold-soft text-amber-ink',
  neutral: 'bg-soft text-ink-2',
}

/** Lo que alguien tiene que atender: cada renglón lleva a la pantalla donde se resuelve. */
function Pending() {
  const canTransfers = useCan('PAYMENTS_CONFIRM_TRANSFER')
  const canDevices = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const canPurchases = useCan('PURCHASES_MANAGE')
  const resolveReviews = useCan('REVIEWS_RESOLVE')
  const viewReports = useCan('REPORTS_VIEW')
  const canReviews = resolveReviews || viewReports
  const canUsers = useCan('USERS_MANAGE')
  const transfers = useSalePendingTransfers({ query: { enabled: canTransfers, refetchInterval: REFRESH } })
  const devices = useDeviceList({ query: { enabled: canDevices || closeCash, refetchInterval: REFRESH } })
  const drafts = usePurchaseList({ status: 'DRAFT', size: 5 }, { query: { enabled: canPurchases, refetchInterval: 60_000 } })
  const reviews = useReviewSummary({ query: { enabled: canReviews, refetchInterval: 60_000 } })
  const users = useUserAdminList({ query: { enabled: canUsers, staleTime: 60_000 } })

  const active = (devices.data ?? []).filter((d) => d.status === 'ACTIVE' || d.status === 'RETIRING')
  const items: PendingItem[] = []
  const t = transfers.data ?? []
  if (t.length) {
    const sum = t.reduce((a, x) => a.plus(dec(x.amount)), dec(0))
    items.push({ key: 't', icon: 'swap', tone: 'amber', title: `${plural(t.length, 'transferencia', 'transferencias')} por confirmar`, detail: `${money(sum.toFixed(2))} · la mercancía espera`, to: '/transferencias' })
  }
  for (const d of (devices.data ?? []).filter((x) => x.status === 'ACTIVE' && x.health === 'RED')) {
    items.push({ key: `d${d.id}`, icon: 'alert', tone: 'red', title: `${d.folioPrefix ?? d.deviceName} sin contacto`, detail: `${ago(d.lastHeartbeatAt)} · revisa antes del corte`, to: '/dispositivos' })
  }
  for (const p of drafts.data?.content ?? []) {
    items.push({ key: `p${p.id}`, icon: 'truck', tone: 'pine', title: `Compra ${p.folio ?? ''} en borrador`, detail: `${money(p.total)} · aún no entra al inventario`, to: '/compras' })
  }
  const openReviews = Object.values(reviews.data ?? {}).reduce((a, b) => a + Number(b), 0)
  if (openReviews) items.push({ key: 'r', icon: 'bell', tone: 'gold', title: `${plural(openReviews, 'caso', 'casos')} en revisión`, detail: 'Conflictos de sincronización por resolver', to: '/revision' })
  for (const u of (users.data ?? []).filter((x) => x.active && !x.hasPin && x.roles?.some((r) => r !== 'ADMIN'))) {
    items.push({ key: `u${u.id}`, icon: 'user', tone: 'neutral', title: `${u.fullName ?? u.username} sin PIN`, detail: 'No podrá desbloquear la app sin internet', to: '/usuarios' })
  }

  return (
    <section className="flex flex-col gap-2.5 rounded-3xl bg-white p-[18px]">
      <h2 className="m-0 text-[15px] font-bold">Pendientes</h2>
      {items.length === 0 ? (
        <p className="m-0 rounded-2xl bg-pine-wash p-4 text-[13px] text-pine-dark">Nada pendiente por ahora.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {items.slice(0, 4).map((it) => (
            <li key={it.key}>
              <Link to={it.to} className="flex items-start gap-2.5 rounded-xl p-1 hover:bg-soft">
                <span className={cx('flex size-7 flex-none items-center justify-center rounded-lg', itemTones[it.tone])}>
                  <Icon name={it.icon} size={14} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-[12.5px] leading-tight font-bold">{it.title}</span>
                  <span className="text-[11px] leading-snug text-muted">{it.detail}</span>
                </span>
              </Link>
            </li>
          ))}
          {items.length > 4 && <li className="pl-10 text-[11px] text-muted">y {items.length - 4} más</li>}
        </ul>
      )}
      {active.length > 0 && (
        <div className="mt-auto flex items-center gap-2 border-t border-line pt-2.5">
          <span className="text-[11px] font-semibold text-muted">Celulares</span>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {active.map((d) => (
              <DeviceRing key={d.id} device={d} size={30} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function LatestSales() {
  const viewAll = useCan('SALES_VIEW_ALL')
  const viewReports = useCan('REPORTS_VIEW')
  const canSales = viewAll || viewReports
  const sales = useSaleSearch({ page: 0, size: 5 }, { query: { enabled: canSales, refetchInterval: REFRESH } })
  if (!canSales) return null
  const rows = sales.data?.content ?? []
  return (
    <section className="flex flex-col gap-2 rounded-3xl bg-white p-[18px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[15px] font-bold">Últimas ventas</h2>
        <Link to="/ventas" className="rounded-full border border-pine px-3 py-0.5 text-xs font-bold text-pine hover:bg-pine-wash">
          Ver todas
        </Link>
      </div>
      {sales.isPending ? (
        <Skeleton className="h-52" />
      ) : rows.length === 0 ? (
        <p className="m-0 rounded-2xl bg-frame p-4 text-[13px] text-muted">Todavía no hay ventas registradas.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {rows.map((s) => {
            const state = saleState(s)
            return (
              <li key={s.id}>
                <Link to="/ventas/$saleId" params={{ saleId: s.id! }} className="flex items-center gap-2.5 rounded-xl px-1 py-1.5 hover:bg-soft">
                  <span className="flex size-8 flex-none items-center justify-center rounded-full bg-pine-wash text-[11px] font-extrabold text-pine-dark">{initialsOf(s.userName)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[13px] leading-tight font-bold">{s.folio}</span>
                    <span className="truncate text-[11px] text-muted">
                      {s.userName} · {clock(s.createdAt)}
                    </span>
                  </span>
                  <Tag tone={state.tone}>{state.tone === 'warn' ? 'Por confirmar' : state.label}</Tag>
                  <span className="tabular w-24 text-right text-[13px] font-bold">{money(s.total)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Medio anillo: qué parte de lo cobrado en la caja abierta ya es dinero seguro. */
function Collection({ open }: { open: SessionSummary | null | undefined }) {
  const cash = dec(open?.cashPayments)
  const confirmed = dec(open?.transfersConfirmed)
  const pending = dec(open?.transfersPending)
  const total = cash.plus(confirmed).plus(pending)
  const pct = total.greaterThan(0) ? cash.plus(confirmed).div(total).times(100).toDecimalPlaces(0).toNumber() : 0
  const share = (v: typeof cash) => (total.greaterThan(0) ? v.div(total).toNumber() : 0)
  const arc = Math.PI * 80
  const cashLen = share(cash) * arc
  const confLen = share(confirmed) * arc

  return (
    <section className="flex flex-col gap-2 rounded-3xl bg-white p-[18px]">
      <h2 className="m-0 text-[15px] font-bold">Cobro del día</h2>
      {!open ? (
        <p className="m-0 rounded-2xl bg-frame p-4 text-[13px] text-muted">Se muestra cuando hay una caja abierta.</p>
      ) : (
        <>
          <div className="relative mx-auto w-full max-w-[220px]">
            <svg viewBox="0 0 200 110" className="w-full" role="img" aria-label={`${pct}% cobrado: efectivo ${money(cash.toFixed(2))}, transferencias confirmadas ${money(confirmed.toFixed(2))}, por confirmar ${money(pending.toFixed(2))}`}>
              <defs>
                <pattern id="gauge-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill="#f8f4ec" />
                  <rect width="3" height="6" fill="#e3dccb" />
                </pattern>
              </defs>
              <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="url(#gauge-hatch)" strokeWidth="26" />
              {total.greaterThan(0) && (
                <>
                  <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--color-pine)" strokeWidth="26" strokeDasharray={`${cashLen} ${arc}`} />
                  <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--color-pine-deep)" strokeWidth="26" strokeDasharray={`0 ${cashLen} ${confLen} ${arc}`} />
                </>
              )}
            </svg>
            <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
              <span className="tabular text-[26px] leading-none font-extrabold">{pct}%</span>
              <span className="text-[11px] text-muted">ya cobrado</span>
            </div>
          </div>
          <ul className="m-0 flex list-none flex-wrap justify-center gap-x-3 gap-y-1 p-0 text-[11px] text-ink-2">
            <li className="flex items-center gap-1">
              <span className="size-2 rounded-full bg-pine" />
              Efectivo
            </li>
            <li className="flex items-center gap-1">
              <span className="size-2 rounded-full bg-pine-deep" />
              Transf. confirmada
            </li>
            <li className="flex items-center gap-1">
              <span className="hatch size-2 rounded-full border border-line" />
              Por confirmar
            </li>
          </ul>
        </>
      )}
    </section>
  )
}

/** Tarjeta oscura con el tiempo que lleva abierta la caja, en vivo. */
function OpenCash({ open, closed }: { open: SessionSummary | null | undefined; closed: boolean }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!open) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [open])

  return (
    <section className="card-deep flex flex-col gap-1 rounded-3xl p-[18px]">
      <h2 className="m-0 text-[14px] font-bold text-white/90">{open ? 'Caja abierta' : 'Caja'}</h2>
      {open ? (
        <>
          <span className="tabular text-[38px] leading-tight font-extrabold tracking-tight" aria-label={`Abierta hace ${elapsedClock(open.openedAt, now)}`}>
            {elapsedClock(open.openedAt, now)}
          </span>
          <span className="text-[12px] text-white/75">
            desde las {clock(open.openedAt)} · {money(open.expectedNow)} en el cajón
          </span>
        </>
      ) : (
        <span className="text-[13px] text-white/75">{closed ? 'No hay caja abierta. Ábrela con el fondo inicial para que los celulares cobren en efectivo.' : 'Cargando…'}</span>
      )}
      <div className="mt-auto flex items-center gap-2 pt-4">
        <Link to="/caja" className="flex h-11 flex-1 items-center justify-center rounded-full bg-frame text-[13px] font-bold text-pine-deep hover:bg-white">
          {open ? 'Hacer corte' : 'Abrir caja'}
        </Link>
        {open && (
          <Link to="/caja" aria-label="Registrar entrada, retiro o gasto" title="Registrar entrada, retiro o gasto" className="flex size-11 items-center justify-center rounded-full bg-red text-white hover:bg-red-ink">
            <Icon name="plus" size={18} strokeWidth={2.5} />
          </Link>
        )}
      </div>
    </section>
  )
}
