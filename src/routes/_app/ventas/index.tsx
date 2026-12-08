import { keepPreviousData } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import { getReportExportUrl, useReportPaymentMethods, useReportSales } from '@/api/generated/report-controller/report-controller'
import { useSalePendingTransfers, useSaleSearch } from '@/api/generated/sale-controller/sale-controller'
import { downloadFile, errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { Button, Notice, Skeleton, StatCard, Tag } from '@/components/ui'
import { cx } from '@/lib/cx'
import { addDays, BUSINESS_OFFSET, businessDay, clock } from '@/lib/dates'
import { initialsOf, paymentMethods, saleState } from '@/lib/labels'
import { dec, money } from '@/lib/money'

const search = z.object({
  folio: z.string().optional(),
  estado: z.enum(['todas', 'por-confirmar', 'completadas', 'por-cobrar', 'canceladas']).optional(),
  periodo: z.enum(['hoy', 'semana', 'todo']).optional(),
  pagina: z.number().int().min(0).optional(),
})
type Search = z.infer<typeof search>

export const Route = createFileRoute('/_app/ventas/')({ validateSearch: search, component: SalesPage })

const PAGE_SIZE = 20
const periods = { hoy: 'Hoy', semana: 'Últimos 7 días', todo: 'Todo' } as const

/** Primer día del periodo (fecha de negocio); "todo" mira un año hacia atrás para los totales. */
function periodStart(periodo: keyof typeof periods, today: string) {
  return periodo === 'hoy' ? today : periodo === 'semana' ? addDays(today, -6) : addDays(today, -365)
}

function SalesPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const estado = s.estado ?? 'todas'
  const periodo = s.periodo ?? 'hoy'
  const page = s.pagina ?? 0
  const [text, setText] = useState(s.folio ?? '')
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const canReports = useCan('REPORTS_VIEW')
  const devices = useDeviceList({ query: { enabled: manage || closeCash, staleTime: 60_000 } })
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<unknown>(null)

  const set = (patch: Partial<Search>) => navigate({ search: (prev) => ({ ...prev, pagina: undefined, ...patch }), replace: true })

  // Busca mientras se escribe, sin disparar una petición por cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((s.folio ?? '') !== text.trim()) void set({ folio: text.trim() || undefined })
    }, 300)
    return () => clearTimeout(t)
  })

  const today = businessDay()
  const from = periodStart(periodo, today)
  const fromInstant = periodo === 'todo' ? undefined : `${from}T00:00:00${BUSINESS_OFFSET}`
  const sales = useSaleSearch(
    {
      q: s.folio || undefined,
      status: estado === 'completadas' || estado === 'por-cobrar' || estado === 'por-confirmar' ? 'COMPLETED' : estado === 'canceladas' ? 'CANCELLED' : undefined,
      balanceDue: estado === 'por-cobrar' || undefined,
      pendingTransfer: estado === 'por-confirmar' || undefined,
      from: fromInstant,
      page,
      size: PAGE_SIZE,
    },
    { query: { placeholderData: keepPreviousData, refetchInterval: 30_000 } },
  )
  const rows = sales.data?.content ?? []
  const total = sales.data?.totalElements ?? 0
  const pages = sales.data?.totalPages ?? 0
  const deviceName = (id?: string) => devices.data?.find((d) => d.id === id)?.folioPrefix

  const exportExcel = async () => {
    setExporting(true)
    setExportError(null)
    try {
      await downloadFile(getReportExportUrl({ report: 'SALES', from, to: today }), `ventas_${from}_${today}.xlsx`)
    } catch (e) {
      setExportError(e)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Page
      title="Ventas"
      subtitle="Todas las ventas que llegaron de los celulares"
      actions={
        <>
          <label htmlFor="periodo" className="sr-only">
            Periodo
          </label>
          <select
            id="periodo"
            value={periodo}
            onChange={(e) => set({ periodo: e.target.value === 'hoy' ? undefined : (e.target.value as Search['periodo']) })}
            className="h-10 cursor-pointer rounded-full border border-pine bg-transparent pr-8 pl-4 text-[13px] font-bold text-ink"
          >
            {Object.entries(periods).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          {canReports && (
            <Button className="h-10 px-4 text-[13px]" busy={exporting} onClick={() => void exportExcel()}>
              Exportar a Excel
            </Button>
          )}
        </>
      }
    >
      {!!exportError && <Notice>{errorMessage(exportError)}</Notice>}
      {canReports && <PeriodFigures from={from} to={today} fromInstant={fromInstant} periodo={periodo} />}

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_260px]">
        <section aria-label="Resultados" className="flex min-w-0 flex-col gap-3 rounded-3xl bg-white p-[18px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="m-0 text-[15px] font-bold">{sales.isPending ? 'Buscando…' : plural(total, 'venta', 'ventas')}</h2>
            <div className="flex items-center gap-2">
              {sales.isFetching && !sales.isPending && <span className="text-xs text-muted">Actualizando…</span>}
              <label htmlFor="folio" className="sr-only">
                Buscar folio
              </label>
              <input
                id="folio"
                type="search"
                placeholder="Folio, vendedor o importe"
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="h-9 w-[220px] rounded-full border border-transparent bg-soft px-4 text-[13px] text-ink placeholder:text-faint focus:border-pine focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <Tabs
            label="Estado"
            value={estado}
            onChange={(v) => set({ estado: v === 'todas' ? undefined : v })}
            options={[
              ['todas', 'Todas'],
              ['por-confirmar', 'Por confirmar'],
              ['completadas', 'Completadas'],
              ['por-cobrar', 'Por cobrar'],
              ['canceladas', 'Canceladas'],
            ]}
          />
          {sales.isPending ? (
            <Skeleton className="h-72" />
          ) : sales.error ? (
            <Notice>{errorMessage(sales.error)}</Notice>
          ) : rows.length === 0 ? (
            <p className="m-0 rounded-2xl bg-frame p-5 text-sm text-muted">No hay ventas con estos filtros.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-[13px]">
                <thead>
                  <tr className="text-left text-[11px] text-ink-2">
                    <th className="py-2 pr-2 font-semibold">Venta</th>
                    <th className="p-2 font-semibold">Hora</th>
                    <th className="p-2 font-semibold">Celular</th>
                    <th className="p-2 font-semibold">Pago</th>
                    <th className="p-2 font-semibold">Estado</th>
                    <th className="py-2 pl-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((sale) => {
                    const state = saleState(sale)
                    const due = sale.status === 'COMPLETED' ? dec(sale.settlement?.balanceDue) : dec(0)
                    const day = businessDay(new Date(sale.createdAt!))
                    return (
                      <tr key={sale.id} className="border-t border-line hover:bg-frame">
                        <td className="py-2 pr-2">
                          <Link to="/ventas/$saleId" params={{ saleId: sale.id! }} className="flex items-center gap-2.5 text-ink">
                            <span className="hidden size-8 flex-none items-center justify-center rounded-full bg-pine-wash text-[11px] font-extrabold text-pine-dark xl:flex">{initialsOf(sale.userName)}</span>
                            <span className="flex flex-col">
                              <span className="font-bold underline-offset-2 hover:underline">{sale.folio}</span>
                              <span className="max-w-[140px] truncate text-[11px] text-muted">{sale.userName}</span>
                            </span>
                          </Link>
                        </td>
                        <td className="tabular p-2 whitespace-nowrap text-ink-2">
                          {day === today ? 'Hoy' : day} {clock(sale.createdAt)}
                        </td>
                        <td className="p-2 text-ink-2">{deviceName(sale.deviceId) ?? '—'}</td>
                        <td className="p-2 text-ink-2">{(sale.paymentMethods ?? []).map((m) => paymentMethods[m] ?? m).join(' + ') || '—'}</td>
                        <td className="p-2">
                          <Tag tone={state.tone}>{state.tone === 'warn' ? 'Por confirmar' : state.label}</Tag>
                        </td>
                        <td className="tabular py-2 pl-2 text-right">
                          <span className="font-bold">{money(sale.total)}</span>
                          {due.greaterThan(0) && <span className="block text-[11px] font-bold text-red-ink">{money(due.toFixed(2))} por cobrar</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Páginas" className="flex items-center justify-end gap-2 pt-2">
              <span className="mr-2 text-sm text-muted">
                Página {page + 1} de {pages}
              </span>
              <Button variant="soft" className="h-9" disabled={page === 0} onClick={() => set({ pagina: page - 1 || undefined })}>
                Anterior
              </Button>
              <Button variant="soft" className="h-9" disabled={page + 1 >= pages} onClick={() => set({ pagina: page + 1 })}>
                Siguiente
              </Button>
            </nav>
          )}
        </section>

        {canReports && (
          <div className="flex flex-col gap-4">
            <ByDevice from={from} to={today} />
            <ByPaymentMethod from={from} to={today} />
          </div>
        )}
      </div>
    </Page>
  )
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex w-fit max-w-full flex-wrap gap-1 rounded-full bg-soft p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cx('h-8 cursor-pointer rounded-full px-3.5 text-[12.5px] font-bold whitespace-nowrap', value === v ? 'bg-pine-deep text-white' : 'text-ink-2 hover:bg-line')}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

/** Cuatro cifras del periodo elegido; vienen del reporte de ventas y de la cola de transferencias. */
function PeriodFigures({ from, to, fromInstant, periodo }: { from: string; to: string; fromInstant?: string; periodo: keyof typeof periods }) {
  const canTransfers = useCan('PAYMENTS_CONFIRM_TRANSFER')
  const report = useReportSales({ from, to, groupBy: 'DAY' }, { query: { refetchInterval: 30_000 } })
  const pendingSales = useSaleSearch({ pendingTransfer: true, status: 'COMPLETED', from: fromInstant, size: 1 }, { query: { refetchInterval: 30_000 } })
  const transfers = useSalePendingTransfers({ query: { enabled: canTransfers, refetchInterval: 30_000 } })

  const rows = report.data ?? []
  const sum = (field: string) => rows.reduce((a, r) => a.plus(dec(String(r[field] ?? '0'))), dec(0))
  const sold = sum('total')
  const count = sum('sales_count').toNumber()
  const cancelled = sum('cancelled_count').toNumber()
  const discounts = sum('discounts')
  const pendingCount = Number(pendingSales.data?.totalElements ?? 0)
  const inPeriod = (transfers.data ?? []).filter((t) => periodo === 'todo' || businessDay(new Date(t.paidAt!)) >= from)
  const pendingSum = inPeriod.reduce((a, t) => a.plus(dec(t.amount)), dec(0))
  const avg = count ? sold.div(count) : dec(0)
  const soldLabel = periodo === 'hoy' ? 'Vendido hoy' : periodo === 'semana' ? 'Vendido en 7 días' : 'Vendido en el año'

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
      <StatCard hero label={soldLabel} value={sold.toFixed(2)} note={cancelled ? `Sin las ${plural(cancelled, 'cancelada', 'canceladas')}` : 'Sin canceladas'} />
      <StatCard label="Ventas" value={count} money={false} note={`${plural(count - pendingCount, 'completada', 'completadas')} · ${pendingCount} por confirmar`} />
      {canTransfers && (
        <StatCard label="Por confirmar" value={pendingSum.toFixed(2)} tone={inPeriod.length ? 'amber' : undefined} to="/transferencias" linkLabel="Ir a transferencias" note={plural(inPeriod.length, 'transferencia', 'transferencias')} />
      )}
      <StatCard label="Ticket promedio" value={avg.toFixed(2)} note={`Descuentos ${money(discounts.toFixed(2))}`} />
    </div>
  )
}

/** Lo vendido por cada celular en el periodo; los celulares activos sin ventas también aparecen. */
function ByDevice({ from, to }: { from: string; to: string }) {
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const report = useReportSales({ from, to, groupBy: 'DEVICE' }, { query: { refetchInterval: 30_000 } })
  const devices = useDeviceList({ query: { enabled: manage || closeCash, staleTime: 60_000 } })
  const prefixOf = new Map((devices.data ?? []).map((d) => [d.deviceName ?? '', d.folioPrefix ?? '']))
  const rows = (report.data ?? []).map((r) => ({ name: String(r.key ?? 'Sin celular'), total: dec(String(r.total ?? '0')), count: Number(r.sales_count ?? 0) }))
  for (const d of devices.data ?? []) {
    if (d.status === 'ACTIVE' && !rows.some((r) => r.name === d.deviceName)) rows.push({ name: d.deviceName ?? '', total: dec(0), count: 0 })
  }
  rows.sort((a, b) => b.total.comparedTo(a.total))
  const max = rows[0]?.total ?? dec(0)

  return (
    <section className="flex flex-col gap-2.5 rounded-3xl bg-white p-[18px]">
      <h2 className="m-0 text-[15px] font-bold">Por celular</h2>
      {report.isPending ? (
        <Skeleton className="h-24" />
      ) : rows.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">Sin ventas en este periodo.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {rows.slice(0, 6).map((r) => {
            const label = prefixOf.get(r.name) || r.name
            return (
              <li key={r.name} className="flex flex-col gap-1">
                <span className="flex justify-between gap-2 text-[12px]">
                  <span className="font-semibold">
                    {label} · {r.count ? plural(r.count, 'venta', 'ventas') : 'sin ventas'}
                  </span>
                  <span className="tabular font-bold">{money(r.total.toFixed(2))}</span>
                </span>
                <span className={cx('block h-2 overflow-hidden rounded-full', r.count ? 'bg-soft' : 'hatch')}>
                  {r.total.greaterThan(0) && <span className="block h-full rounded-full bg-pine" style={{ width: `${Math.max(r.total.div(max).times(100).toNumber(), 4)}%` }} />}
                </span>
              </li>
            )
          })}
          {rows.length > 6 && <li className="text-[11px] text-muted">y {plural(rows.length - 6, 'celular más', 'celulares más')}</li>}
        </ul>
      )}
    </section>
  )
}

/** Cuánto entró por cada forma de pago (sin pagos rechazados). */
function ByPaymentMethod({ from, to }: { from: string; to: string }) {
  const report = useReportPaymentMethods({ from, to }, { query: { refetchInterval: 30_000 } })
  const totals = new Map<string, { amount: ReturnType<typeof dec>; count: number }>()
  for (const r of report.data ?? []) {
    if (r.status === 'REJECTED') continue
    const key = String(r.method)
    const prev = totals.get(key) ?? { amount: dec(0), count: 0 }
    totals.set(key, { amount: prev.amount.plus(dec(String(r.amount ?? '0'))), count: prev.count + Number(r.payments ?? 0) })
  }
  const order: [string, string][] = [
    ['CASH', 'bg-[#8fd1ad]'],
    ['TRANSFER', 'bg-[repeating-linear-gradient(-45deg,var(--color-gold)_0_3px,#f3d48a_3px_6px)]'],
    ['STORE_CREDIT', 'bg-white/60'],
  ]
  const all = order.reduce((a, [k]) => a.plus(totals.get(k)?.amount ?? dec(0)), dec(0))

  return (
    <section className="card-deep flex flex-col gap-2.5 rounded-3xl p-[18px]">
      <h2 className="m-0 text-[15px] font-bold">Por forma de pago</h2>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
        {all.greaterThan(0) &&
          order.map(([k, color]) => {
            const v = totals.get(k)?.amount ?? dec(0)
            return v.greaterThan(0) ? <span key={k} className={cx('h-full', color)} style={{ width: `${v.div(all).times(100).toNumber()}%` }} /> : null
          })}
      </div>
      <dl className="m-0 flex flex-col gap-1.5 text-[12.5px]">
        {order.map(([k]) => {
          const t = totals.get(k)
          return (
            <div key={k} className={cx('flex justify-between gap-2', !t && 'text-white/60')}>
              <dt>
                {paymentMethods[k]} · {t?.count ?? 0}
              </dt>
              <dd className="tabular m-0 font-bold">{money((t?.amount ?? dec(0)).toFixed(2))}</dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}
