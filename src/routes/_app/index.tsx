import { createFileRoute, Link } from '@tanstack/react-router'
import { useCashCurrent } from '@/api/generated/cash-controller/cash-controller'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import type { SaleSummary } from '@/api/generated/model'
import { useReportSales } from '@/api/generated/report-controller/report-controller'
import { useSalePendingTransfers, useSaleSearch } from '@/api/generated/sale-controller/sale-controller'
import { ApiError } from '@/api/http'
import { useCan, useSession } from '@/auth/useSession'
import { Icon } from '@/components/icons'
import { Page } from '@/components/Page'
import { BigAmount, Card, CardTitle, Pill, Skeleton, Status } from '@/components/ui'
import { addDays, businessDay, clock, greeting, weekdayLabel } from '@/lib/dates'
import { dec, money } from '@/lib/money'
import { DeviceRing } from '@/components/DeviceRing'
import { initialsOf } from '@/lib/labels'

export const Route = createFileRoute('/_app/')({ component: Dashboard })

const REFRESH = 30_000

function Dashboard() {
  const { user } = useSession()
  const cash = useCashCurrent({ query: { refetchInterval: REFRESH } })
  const noSession = cash.error instanceof ApiError && cash.error.status === 404
  const open = noSession ? undefined : cash.data
  const firstName = (user?.fullName ?? user?.username ?? '').split(/\s+/)[0]

  return (
    <Page
      title={
        <>
          {greeting()}, <span className="font-normal text-[#6b736e]">{firstName}</span>
        </>
      }
      actions={
        <>
          <span className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-[18px] text-sm font-semibold">
            <span className={noSession ? 'size-2 rounded-full bg-faint' : 'size-2 rounded-full bg-pine'} />
            {open ? `Caja abierta desde las ${clock(open.openedAt)}` : noSession ? 'Caja cerrada' : 'Caja…'}
          </span>
          <Link to="/caja" className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-bold text-white hover:bg-black">
            {noSession ? 'Abrir caja' : 'Hacer corte'}
          </Link>
        </>
      }
    >
      <div className="flex flex-wrap gap-5">
        <div className="flex flex-[1_1_260px] flex-col gap-5">
          <CashCard />
          <AverageTicket />
        </div>
        <SalesByDay />
        <TodayCard />
      </div>
      <div className="flex flex-wrap gap-5">
        <LatestSales />
        <TransfersAndDevices />
      </div>
    </Page>
  )
}

function CashCard() {
  const cash = useCashCurrent({ query: { refetchInterval: REFRESH } })
  const s = cash.error instanceof ApiError && cash.error.status === 404 ? undefined : cash.data
  return (
    <Card className="flex flex-col gap-3.5">
      <CardTitle
        title="Efectivo en caja"
        subtitle="Lo que debe haber en el cajón"
        action={
          <Link to="/caja" aria-label="Abrir caja y cortes" className="flex size-9 items-center justify-center rounded-full border border-line hover:bg-soft">
            <Icon name="arrow" size={16} />
          </Link>
        }
      />
      {cash.isPending ? (
        <Skeleton className="h-[118px] rounded-[18px]" />
      ) : s ? (
        <div className="flex flex-col gap-1.5 rounded-[18px] bg-pine p-[18px] text-white">
          <span className="text-[13px] font-semibold opacity-90">Abierta a las {clock(s.openedAt)} · {s.salesCount === 1 ? '1 venta' : `${s.salesCount ?? 0} ventas`}</span>
          <BigAmount value={s.expectedNow} className="text-[32px]" centsClass="font-medium opacity-80" />
          <span className="text-[13px] opacity-90">
            Fondo {money(s.openingAmount)} · retiros {money(s.cashOut)} · gastos {money(s.expenses)}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-[18px] bg-soft p-[18px]">
          <span className="text-sm font-bold">No hay caja abierta</span>
          <span className="text-[13px] text-muted">Ábrela con el fondo inicial para que los celulares puedan cobrar en efectivo.</span>
        </div>
      )}
    </Card>
  )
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

function AverageTicket() {
  const { canReports, today } = useDailySales()
  if (!canReports) return null
  const avg = today.count ? dec(today.total).div(today.count) : dec(0)
  return (
    <Card className="flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] text-muted">Ticket promedio de hoy</span>
        <span className="tabular text-2xl font-extrabold">{money(avg.toFixed(2))}</span>
      </div>
      <Pill tone="solid">{today.count === 1 ? '1 venta' : `${today.count} ventas`}</Pill>
    </Card>
  )
}

function SalesByDay() {
  const { canReports, report, days } = useDailySales()
  if (!canReports) return null
  const shown = days.slice(1)
  const max = shown.reduce((m, d) => (dec(d.total).greaterThan(m) ? dec(d.total) : m), dec(0))
  const best = shown.find((d) => max.greaterThan(0) && dec(d.total).equals(max))
  return (
    <Card className="flex flex-[2_1_380px] flex-col gap-3.5">
      <CardTitle title="Ventas por día" subtitle="Últimos 6 días, sin canceladas" />
      {report.isPending ? (
        <Skeleton className="h-[230px]" />
      ) : (
        <div
          role="img"
          aria-label={`Ventas de los últimos 6 días. ${shown.map((d) => `${weekdayLabel(d.key)}: ${money(d.total)}`).join('; ')}.`}
          className="flex h-[230px] items-end gap-3 pt-7"
        >
          {shown.map((d, i) => {
            const isToday = i === shown.length - 1
            const pct = max.greaterThan(0) ? Math.max(dec(d.total).div(max).times(78).toNumber(), 3) : 3
            return (
              <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                {d === best && <span className="rounded-full bg-pine px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white">{compact(d.total)}</span>}
                <div
                  className="w-full max-w-16 rounded-full"
                  style={{
                    height: `${pct}%`,
                    background: isToday || d === best ? 'var(--color-pine)' : 'repeating-linear-gradient(135deg, #a9d4ba 0 6px, #97caab 6px 9px)',
                  }}
                />
                <span className="text-xs font-semibold text-muted">{isToday ? 'HOY' : weekdayLabel(d.key)}</span>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

function compact(total: string) {
  const d = dec(total)
  return d.greaterThanOrEqualTo(1000) ? `$${d.div(1000).toDecimalPlaces(1).toString()}k` : money(total)
}

function TodayCard() {
  const { canReports, today, yesterday } = useDailySales()
  if (!canReports) return null
  const y = dec(yesterday.total)
  const change = y.greaterThan(0) ? dec(today.total).minus(y).div(y).times(100) : null
  return (
    <Card className="flex flex-[1_1_280px] flex-col gap-3">
      <CardTitle
        title="Ventas de hoy"
        subtitle="Acumulado del día"
        action={change && <Pill tone={change.isNegative() ? 'warn' : 'ok'}>{`${change.isNegative() ? '' : '+'}${change.toDecimalPlaces(1).toString()}% vs ayer`}</Pill>}
      />
      <BigAmount value={today.total} className="text-[34px]" />
      <dl className="m-0 grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-0.5 rounded-[18px] bg-frame px-3.5 py-3">
          <dt className="text-xs text-muted">Ventas</dt>
          <dd className="tabular m-0 text-lg font-extrabold">{today.count}</dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-[18px] bg-frame px-3.5 py-3">
          <dt className="text-xs text-muted">Ayer</dt>
          <dd className="tabular m-0 text-lg font-extrabold">{money(yesterday.total)}</dd>
        </div>
      </dl>
      <p className="m-0 mt-auto text-[13px] text-muted">Las ventas sin conexión se suman cuando el celular sincroniza.</p>
    </Card>
  )
}

function saleState(s: SaleSummary): { tone: 'ok' | 'warn' | 'bad' | 'neutral'; label: string } {
  if (s.status === 'CANCELLED') return { tone: 'neutral', label: 'Cancelada' }
  if (dec(s.settlement?.pending).greaterThan(0)) return { tone: 'warn', label: 'Transferencia por confirmar' }
  if (dec(s.settlement?.balanceDue).greaterThan(0)) return { tone: 'bad', label: 'Saldo por cobrar' }
  return { tone: 'ok', label: s.late ? 'Completada (tardía)' : 'Completada' }
}

function LatestSales() {
  const viewAll = useCan('SALES_VIEW_ALL')
  const reports = useCan('REPORTS_VIEW')
  const canSales = viewAll || reports
  const sales = useSaleSearch({ page: 0, size: 6 }, { query: { enabled: canSales, refetchInterval: REFRESH } })
  if (!canSales) return null
  const rows = sales.data?.content ?? []
  return (
    <Card className="flex min-w-0 flex-[3_1_560px] flex-col gap-2.5">
      <CardTitle title="Últimas ventas" subtitle="De todos los dispositivos" />
      {sales.isPending ? (
        <Skeleton className="h-60" />
      ) : rows.length === 0 ? (
        <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">Todavía no hay ventas registradas.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 pr-2 font-semibold">Venta</th>
                <th className="p-2 font-semibold">Hora</th>
                <th className="p-2 font-semibold">Estado</th>
                <th className="py-2 pl-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const state = saleState(s)
                return (
                  <tr key={s.id} className={state.tone === 'warn' ? 'bg-frame' : undefined}>
                    <td className="rounded-l-[14px] py-2.5 pr-2 pl-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-[34px] flex-none items-center justify-center rounded-full bg-pine-wash text-xs font-extrabold text-pine-dark">{initialsOf(s.userName)}</span>
                        <span className="flex flex-col">
                          <span className="font-bold">{s.folio}</span>
                          <span className="text-xs text-muted">{s.userName}</span>
                        </span>
                      </div>
                    </td>
                    <td className="tabular p-2 text-ink-2">{clock(s.createdAt)}</td>
                    <td className="p-2">
                      <Status tone={state.tone}>{state.label}</Status>
                    </td>
                    <td className="tabular rounded-r-[14px] py-2.5 pr-2.5 pl-2 text-right font-bold">{money(s.total)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function TransfersAndDevices() {
  const canTransfers = useCan('PAYMENTS_CONFIRM_TRANSFER')
  const manageDevices = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const canDevices = manageDevices || closeCash
  const transfers = useSalePendingTransfers({ query: { enabled: canTransfers, refetchInterval: REFRESH } })
  const devices = useDeviceList({ query: { enabled: canDevices, refetchInterval: REFRESH } })
  if (!canTransfers && !canDevices) return null
  const list = transfers.data ?? []
  const sum = list.reduce((a, t) => a.plus(dec(t.amount)), dec(0))
  const active = (devices.data ?? []).filter((d) => d.status === 'ACTIVE' || d.status === 'RETIRING')
  const unreachable = active.filter((d) => d.health === 'RED').length

  return (
    <Card className="flex flex-[1_1_280px] flex-col gap-3.5">
      {canTransfers && (
        <>
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full border border-line">
              <Icon name="card" size={18} />
            </span>
            <CardTitle title="Transferencias por confirmar" subtitle="La mercancía espera la confirmación" />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <BigAmount value={sum.toFixed(2)} className="text-[32px]" />
            {list.length > 0 ? <Pill tone="warn">{list.length === 1 ? '1 pendiente' : `${list.length} pendientes`}</Pill> : <Pill tone="ok">Al día</Pill>}
          </div>
          <Link to="/transferencias" className="flex h-11 items-center justify-center rounded-full bg-pine text-sm font-bold text-white hover:bg-pine-dark">
            {list.length > 0 ? 'Revisar ahora' : 'Ver transferencias'}
          </Link>
        </>
      )}
      {canDevices && (
        <div className="flex flex-col gap-2.5 rounded-[18px] bg-frame p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Dispositivos</span>
            <span className="text-xs text-muted">{unreachable ? `${unreachable} sin contacto` : `${active.length} activos`}</span>
          </div>
          {active.length === 0 ? (
            <span className="text-[13px] text-muted">Aún no hay celulares registrados.</span>
          ) : (
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {active.map((d) => (
                <DeviceRing key={d.id} device={d} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  )
}
