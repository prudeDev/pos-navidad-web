import { keepPreviousData } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { z } from 'zod'
import type { ReportExportReport } from '@/api/generated/model'
import {
  getReportExportUrl,
  useReportCashSessions,
  useReportDiscounts,
  useReportPaymentMethods,
  useReportProfit,
  useReportPurchases,
  useReportReceivables,
  useReportReturnsAndVouchers,
  useReportSales,
  useReportTopProducts,
} from '@/api/generated/report-controller/report-controller'
import { downloadFile, errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Button, Card, CardTitle, inputClass, Notice, Skeleton } from '@/components/ui'
import { cx } from '@/lib/cx'
import { addDays, businessDay } from '@/lib/dates'
import { paymentMethods, paymentStatus, returnStatus, voucherStatus } from '@/lib/labels'
import { dec, money } from '@/lib/money'

const views = ['ventas', 'productos', 'utilidad', 'cobranza', 'descuentos', 'compras', 'devoluciones', 'cortes'] as const
type View = (typeof views)[number]

const search = z.object({
  vista: z.enum(views).optional(),
  desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  por: z.string().optional(),
})

export const Route = createFileRoute('/_app/reportes')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('REPORTS_VIEW')) throw redirect({ to: '/' })
  },
  component: ReportsPage,
})

const viewLabels: Record<View, [string, ReportExportReport]> = {
  ventas: ['Ventas', 'SALES'],
  productos: ['Productos', 'TOP_PRODUCTS'],
  utilidad: ['Utilidad', 'PROFIT'],
  cobranza: ['Pagos y cobranza', 'RECEIVABLES'],
  descuentos: ['Descuentos', 'DISCOUNTS'],
  compras: ['Compras', 'PURCHASES'],
  devoluciones: ['Devoluciones y vales', 'RETURNS_AND_VOUCHERS'],
  cortes: ['Cortes', 'CASH_SESSIONS'],
}

type Range = { from: string; to: string }

function presets(today: string): [string, string, Range][] {
  const year = today.slice(0, 4)
  const season = today >= `${year}-11-01` ? `${year}-11-01` : `${Number(year) - 1}-11-01`
  return [
    ['hoy', 'Hoy', { from: today, to: today }],
    ['ayer', 'Ayer', { from: addDays(today, -1), to: addDays(today, -1) }],
    ['7', '7 días', { from: addDays(today, -6), to: today }],
    ['mes', 'Este mes', { from: `${today.slice(0, 8)}01`, to: today }],
    ['temporada', 'Temporada', { from: season, to: today }],
  ]
}

function ReportsPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const today = businessDay()
  const range: Range = { from: s.desde ?? addDays(today, -6), to: s.hasta ?? today }
  const view = s.vista ?? 'ventas'
  const valid = range.from <= range.to
  const [exporting, setExporting] = useState<ReportExportReport | null>(null)
  const [exportError, setExportError] = useState<unknown>(null)
  const go = (patch: Partial<z.infer<typeof search>>) => navigate({ search: (p) => ({ ...p, ...patch }), replace: true })
  const active = presets(today).find(([, , r]) => r.from === range.from && r.to === range.to)?.[0] ?? 'otro'

  const download = async (report: ReportExportReport) => {
    setExporting(report)
    setExportError(null)
    try {
      await downloadFile(getReportExportUrl({ report, from: range.from, to: range.to }), `reporte_${range.from}_${range.to}.xlsx`)
    } catch (e) {
      setExportError(e)
    } finally {
      setExporting(null)
    }
  }

  return (
    <Page
      title="Reportes"
      subtitle="Cómo va la temporada, con descarga a Excel"
      actions={
        <Button variant="white" busy={exporting === 'ALL'} disabled={!valid || !!exporting} onClick={() => void download('ALL')}>
          Exportar todo a Excel
        </Button>
      }
    >
      <Card as="div" className="flex flex-wrap items-end gap-3">
        <Segmented
          label="Periodo"
          value={active}
          onChange={(v) => {
            const p = presets(today).find(([k]) => k === v)
            if (p) go({ desde: p[2].from, hasta: p[2].to })
          }}
          options={[...presets(today).map(([k, label]) => [k, label] as [string, string]), ...(active === 'otro' ? [['otro', 'Personalizado'] as [string, string]] : [])]}
        />
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink-2">
            Desde
            <input type="date" value={range.from} max={today} onChange={(e) => e.target.value && go({ desde: e.target.value })} className={cx(inputClass, 'h-11 w-44')} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink-2">
            Hasta
            <input type="date" value={range.to} max={today} onChange={(e) => e.target.value && go({ hasta: e.target.value })} className={cx(inputClass, 'h-11 w-44')} />
          </label>
        </div>
      </Card>
      {!valid && <Notice>La fecha inicial es posterior a la final.</Notice>}
      {!!exportError && <Notice>{errorMessage(exportError)}</Notice>}

      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        <nav aria-label="Reportes" className="flex gap-1 overflow-x-auto rounded-[24px] bg-white p-1.5 md:w-56 md:flex-none md:flex-col">
          {views.map((v) => (
            <button
              key={v}
              type="button"
              aria-current={view === v ? 'page' : undefined}
              onClick={() => go({ vista: v === 'ventas' ? undefined : v, por: undefined })}
              className={cx('cursor-pointer rounded-full px-4 py-2.5 text-left text-sm whitespace-nowrap', view === v ? 'bg-pine font-bold text-white' : 'text-ink-2 hover:bg-soft')}
            >
              {viewLabels[v][0]}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {valid && (
            <ViewBody
              view={view}
              range={range}
              by={s.por}
              setBy={(por) => go({ por })}
              exportButton={
                <Button variant="soft" className="h-9 px-4" busy={exporting === viewLabels[view][1]} disabled={!!exporting} onClick={() => void download(viewLabels[view][1])}>
                  Excel
                </Button>
              }
            />
          )}
        </div>
      </div>
    </Page>
  )
}

type BodyProps = { view: View; range: Range; by?: string; setBy: (by: string | undefined) => void; exportButton: ReactNode }

function ViewBody(props: BodyProps) {
  switch (props.view) {
    case 'ventas':
      return <SalesView {...props} />
    case 'productos':
      return <ProductsView {...props} />
    case 'utilidad':
      return <ProfitView {...props} />
    case 'cobranza':
      return <CollectionView {...props} />
    case 'descuentos':
      return <DiscountsView {...props} />
    case 'compras':
      return <PurchasesView {...props} />
    case 'devoluciones':
      return <ReturnsView {...props} />
    case 'cortes':
      return <CashView {...props} />
  }
}

/* ---------- tabla genérica ---------- */

type Row = Record<string, unknown>
type Col = {
  key: string
  header: string
  type?: 'text' | 'int' | 'money' | 'qty' | 'pct'
  labels?: Record<string, string>
  bar?: boolean
  render?: (row: Row) => ReactNode
}

const num = (v: unknown) => dec(v == null ? 0 : String(v))

function cell(col: Col, row: Row, max: number): ReactNode {
  if (col.render) return col.render(row)
  const v = row[col.key]
  if (v == null || v === '') return <span className="text-faint">—</span>
  switch (col.type) {
    case 'money':
      return (
        <span className="flex items-center justify-end gap-2">
          {col.bar && max > 0 && (
            <span aria-hidden className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-frame sm:block">
              <span className="block h-full rounded-full bg-pine" style={{ width: `${Math.max(2, (num(v).toNumber() / max) * 100)}%` }} />
            </span>
          )}
          {money(String(v))}
        </span>
      )
    case 'int':
      return num(v).toNumber().toLocaleString('es-MX')
    case 'qty':
      return num(v).toString()
    case 'pct':
      return `${num(v).toFixed(1)}%`
    default:
      return col.labels?.[String(v)] ?? String(v).replace(/(\d{4}-\d{2}-\d{2} \d{2}:\d{2}):\d{2}.*/, '$1')
  }
}

function DataTable({ columns, rows, totals = true, empty = 'Sin datos en este periodo.' }: { columns: Col[]; rows: Row[]; totals?: boolean; empty?: string }) {
  if (rows.length === 0) return <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">{empty}</p>
  const max = Math.max(0, ...columns.filter((c) => c.bar).flatMap((c) => rows.map((r) => num(r[c.key]).toNumber())))
  const right = (c: Col) => c.type && c.type !== 'text'
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            {columns.map((c, i) => (
              <th key={c.key} className={cx('p-2 font-semibold', i === 0 && 'pl-0', right(c) && 'text-right')}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-[#eef0ee]">
              {columns.map((c, j) => (
                <td key={c.key} className={cx('p-2', j === 0 && 'pl-0 font-semibold', right(c) && 'tabular text-right')}>
                  {cell(c, r, max)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {totals && rows.length > 1 && (
          <tfoot>
            <tr className="border-t-2 border-line font-extrabold">
              {columns.map((c, j) => (
                <td key={c.key} className={cx('p-2', j === 0 && 'pl-0', right(c) && 'tabular text-right')}>
                  {j === 0
                    ? 'Total'
                    : c.type === 'money'
                      ? money(rows.reduce((s, r) => s.plus(num(r[c.key])), dec(0)).toFixed(2))
                      : c.type === 'int'
                        ? rows.reduce((s, r) => s + num(r[c.key]).toNumber(), 0).toLocaleString('es-MX')
                        : ''}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

function Kpis({ items }: { items: [string, ReactNode, string?][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(([label, value, hint]) => (
        <Card key={label} as="div" className="flex flex-col gap-1 !p-4">
          <span className="text-[13px] text-muted">{label}</span>
          <span className="tabular text-2xl font-extrabold">{value}</span>
          {hint && <span className="text-xs text-muted">{hint}</span>}
        </Card>
      ))}
    </div>
  )
}

function Loading({ q, children }: { q: { isPending: boolean; error: unknown }; children: () => ReactNode }) {
  if (q.isPending) return <Skeleton className="h-72 rounded-3xl" />
  if (q.error) return <Notice>{errorMessage(q.error)}</Notice>
  return <>{children()}</>
}

const opts = { query: { placeholderData: keepPreviousData } }
const rowsOf = (data: unknown) => (Array.isArray(data) ? (data as Row[]) : [])

/* ---------- vistas ---------- */

function SalesView({ range, by, setBy, exportButton }: BodyProps) {
  const group = by === 'USER' || by === 'DEVICE' ? by : 'DAY'
  const sales = useReportSales({ from: range.from, to: range.to, groupBy: group }, opts)
  const rows = rowsOf(sales.data)
  const total = rows.reduce((s, r) => s.plus(num(r.total)), dec(0))
  const count = rows.reduce((s, r) => s + num(r.sales_count).toNumber(), 0)
  const cancelled = rows.reduce((s, r) => s + num(r.cancelled_count).toNumber(), 0)
  return (
    <Loading q={sales}>
      {() => (
        <>
          <Kpis
            items={[
              ['Vendido', money(total.toFixed(2))],
              ['Ventas', count.toLocaleString('es-MX')],
              ['Ticket promedio', count ? money(total.div(count).toFixed(2)) : '—'],
              ['Canceladas', cancelled.toLocaleString('es-MX'), cancelled ? money(rows.reduce((s, r) => s.plus(num(r.cancelled_total)), dec(0)).toFixed(2)) : undefined],
            ]}
          />
          <Card className="flex flex-col gap-3">
            <CardTitle title="Ventas" subtitle="Solo completadas; las canceladas van aparte" action={exportButton} />
            <Segmented
              label="Agrupar por"
              value={group}
              onChange={(v) => setBy(v === 'DAY' ? undefined : v)}
              options={[
                ['DAY', 'Día'],
                ['USER', 'Vendedor'],
                ['DEVICE', 'Celular'],
              ]}
            />
            <DataTable
              rows={rows}
              columns={[
                { key: 'key', header: group === 'DAY' ? 'Día' : group === 'USER' ? 'Vendedor' : 'Celular' },
                { key: 'sales_count', header: 'Ventas', type: 'int' },
                { key: 'total', header: 'Vendido', type: 'money', bar: true },
                { key: 'discounts', header: 'Descuentos', type: 'money' },
                { key: 'cancelled_count', header: 'Canceladas', type: 'int' },
                { key: 'late_count', header: 'Tardías', type: 'int' },
              ]}
            />
          </Card>
        </>
      )}
    </Loading>
  )
}

function ProductsView({ range, exportButton }: BodyProps) {
  const top = useReportTopProducts({ from: range.from, to: range.to, limit: 50 }, opts)
  return (
    <Loading q={top}>
      {() => (
        <Card className="flex flex-col gap-3">
          <CardTitle title="Productos más vendidos" subtitle="Los 50 primeros por importe, ya sin lo devuelto" action={exportButton} />
          <DataTable
            rows={rowsOf(top.data)}
            columns={[
              { key: 'product_name', header: 'Producto', render: (r) => <ProductCell row={r} /> },
              { key: 'presentation', header: 'Presentación' },
              { key: 'quantity', header: 'Cantidad', type: 'qty' },
              { key: 'quantity_base', header: 'En unidad base', type: 'qty', render: (r) => `${num(r.quantity_base).toString()} ${String(r.base_unit ?? '')}` },
              { key: 'net_total', header: 'Vendido', type: 'money', bar: true },
            ]}
          />
        </Card>
      )}
    </Loading>
  )
}

function ProductCell({ row }: { row: Row }) {
  return (
    <Link to="/catalogo/$productId" params={{ productId: String(row.product_id) }} className="flex flex-col text-ink">
      <span className="underline-offset-2 hover:underline">{String(row.product_name)}</span>
      <span className="text-xs font-normal text-muted">{String(row.product_code ?? '')}</span>
    </Link>
  )
}

function ProfitView({ range, by, setBy, exportButton }: BodyProps) {
  const group = by === 'PRODUCT' || by === 'CATEGORY' || by === 'SALE' ? by : 'DAY'
  const profit = useReportProfit({ from: range.from, to: range.to, groupBy: group }, opts)
  const rows: Row[] = rowsOf(profit.data).map((r) => ({ ...r, margin: num(r.revenue).isZero() ? null : num(r.profit).div(num(r.revenue)).times(100).toString() }))
  const revenue = rows.reduce((s, r) => s.plus(num(r.revenue)), dec(0))
  const cost = rows.reduce((s, r) => s.plus(num(r.cost)), dec(0))
  const gain = rows.reduce((s, r) => s.plus(num(r.profit)), dec(0))
  const noCost = rows.reduce((s, r) => s.plus(num(r.revenue_without_cost)), dec(0))
  return (
    <Loading q={profit}>
      {() => (
        <>
          <Kpis
            items={[
              ['Vendido neto', money(revenue.toFixed(2))],
              ['Costo', money(cost.toFixed(2))],
              ['Utilidad', money(gain.toFixed(2))],
              ['Margen', revenue.isZero() ? '—' : `${gain.div(revenue).times(100).toFixed(1)}%`],
            ]}
          />
          {noCost.greaterThan(0) && (
            <Notice tone="warn">
              {money(noCost.toFixed(2))} se vendieron de productos sin costo registrado: esa parte cuenta completa como utilidad. Registra compras o el costo en el catálogo para que el margen sea real.
            </Notice>
          )}
          <Card className="flex flex-col gap-3">
            <CardTitle title="Utilidad" subtitle="Vendido menos el costo que tenía cada producto al venderse" action={exportButton} />
            <Segmented
              label="Agrupar por"
              value={group}
              onChange={(v) => setBy(v === 'DAY' ? undefined : v)}
              options={[
                ['DAY', 'Día'],
                ['PRODUCT', 'Producto'],
                ['CATEGORY', 'Categoría'],
                ['SALE', 'Venta'],
              ]}
            />
            <DataTable
              rows={rows}
              columns={[
                { key: 'key', header: { DAY: 'Día', PRODUCT: 'Producto', CATEGORY: 'Categoría', SALE: 'Venta' }[group] },
                { key: 'revenue', header: 'Vendido', type: 'money' },
                { key: 'cost', header: 'Costo', type: 'money' },
                { key: 'profit', header: 'Utilidad', type: 'money', bar: true },
                { key: 'margin', header: 'Margen', type: 'pct' },
              ]}
            />
          </Card>
        </>
      )}
    </Loading>
  )
}

function CollectionView({ range, exportButton }: BodyProps) {
  const methods = useReportPaymentMethods({ from: range.from, to: range.to }, opts)
  const receivables = useReportReceivables({ from: range.from, to: range.to }, opts)
  const data = (receivables.data ?? {}) as { transfers?: Row[]; salesWithBalance?: Row[] }
  const pending = (data.salesWithBalance ?? []).filter((r) => num(r.balance_due).greaterThan(0))
  const statusLabels = Object.fromEntries(Object.entries(paymentStatus).map(([k, v]) => [k, v.label]))
  return (
    <>
      <Loading q={methods}>
        {() => (
          <Card className="flex flex-col gap-3">
            <CardTitle title="Formas de pago" subtitle="Lo cobrado en las ventas del periodo, por estado" action={exportButton} />
            <DataTable
              rows={rowsOf(methods.data)}
              columns={[
                { key: 'method', header: 'Forma de pago', labels: paymentMethods },
                { key: 'status', header: 'Estado', labels: statusLabels },
                { key: 'payments', header: 'Pagos', type: 'int' },
                { key: 'amount', header: 'Importe', type: 'money', bar: true },
              ]}
            />
          </Card>
        )}
      </Loading>
      <Loading q={receivables}>
        {() => (
          <Card className="flex flex-col gap-3">
            <CardTitle title="Por cobrar" subtitle={pending.length ? `${pending.length} ${pending.length === 1 ? 'venta con saldo' : 'ventas con saldo'}` : 'Ventas que quedaron con saldo'} />
            <DataTable
              rows={data.salesWithBalance ?? []}
              empty="Ninguna venta quedó con saldo en este periodo."
              columns={[
                {
                  key: 'folio',
                  header: 'Venta',
                  render: (r) => (
                    <Link to="/ventas/$saleId" params={{ saleId: String(r.sale_id) }} className="text-ink underline-offset-2 hover:underline">
                      {String(r.folio)}
                    </Link>
                  ),
                },
                { key: 'total', header: 'Total', type: 'money' },
                { key: 'written_off', header: 'Incobrable', type: 'money' },
                { key: 'balance_due', header: 'Por cobrar', type: 'money' },
              ]}
            />
          </Card>
        )}
      </Loading>
    </>
  )
}

function DiscountsView({ range, exportButton }: BodyProps) {
  const discounts = useReportDiscounts({ from: range.from, to: range.to }, opts)
  return (
    <Loading q={discounts}>
      {() => (
        <Card className="flex flex-col gap-3">
          <CardTitle title="Descuentos autorizados" subtitle="Quién lo pidió, quién lo autorizó y por qué" action={exportButton} />
          <DataTable
            rows={rowsOf(discounts.data)}
            empty="No hubo descuentos con autorización en este periodo."
            columns={[
              { key: 'folio', header: 'Venta' },
              { key: 'kind', header: 'Tipo', labels: { ITEM: 'Por producto', SALE: 'General' } },
              { key: 'detail', header: 'Detalle', render: (r) => String(r.detail ?? '').replace(/^PERCENT (.+)$/, '$1 %').replace(/^AMOUNT (.+)$/, '$$$1') },
              { key: 'requested_by', header: 'Lo pidió' },
              { key: 'authorized_by', header: 'Lo autorizó' },
              { key: 'amount', header: 'Descuento', type: 'money' },
            ]}
          />
        </Card>
      )}
    </Loading>
  )
}

function PurchasesView({ range, exportButton }: BodyProps) {
  const purchases = useReportPurchases({ from: range.from, to: range.to }, opts)
  return (
    <Loading q={purchases}>
      {() => (
        <Card className="flex flex-col gap-3">
          <CardTitle title="Compras por proveedor" subtitle="Solo compras recibidas, por fecha de recepción" action={exportButton} />
          <DataTable
            rows={rowsOf(purchases.data)}
            empty="No se recibieron compras en este periodo."
            columns={[
              { key: 'supplier', header: 'Proveedor' },
              { key: 'purchases', header: 'Compras', type: 'int' },
              { key: 'total', header: 'Total', type: 'money', bar: true },
            ]}
          />
        </Card>
      )}
    </Loading>
  )
}

function ReturnsView({ range, exportButton }: BodyProps) {
  const report = useReportReturnsAndVouchers({ from: range.from, to: range.to }, opts)
  const data = (report.data ?? {}) as { returns?: Row[]; vouchers?: Row[]; redeemedNet?: unknown }
  const labelsOf = (m: Record<string, { label: string }>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.label]))
  return (
    <Loading q={report}>
      {() => (
        <>
          <Card className="flex flex-col gap-3">
            <CardTitle title="Devoluciones" subtitle="Por forma de reembolso y estado" action={exportButton} />
            <DataTable
              rows={data.returns ?? []}
              empty="No hubo devoluciones en este periodo."
              columns={[
                { key: 'kind', header: 'Reembolso', labels: { CASH: 'Efectivo', STORE_CREDIT: 'Vale', MIXED: 'Efectivo y vale' } },
                { key: 'status', header: 'Estado', labels: labelsOf(returnStatus) },
                { key: 'returns', header: 'Devoluciones', type: 'int' },
                { key: 'cash', header: 'En efectivo', type: 'money' },
                { key: 'credit', header: 'En vale', type: 'money' },
                { key: 'total', header: 'Total', type: 'money' },
              ]}
            />
          </Card>
          <Card className="flex flex-col gap-3">
            <CardTitle title="Vales emitidos" subtitle={`Usado en compras durante el periodo (neto): ${money(String(data.redeemedNet ?? 0))}`} />
            <DataTable
              rows={data.vouchers ?? []}
              empty="No se emitieron vales en este periodo."
              columns={[
                { key: 'status', header: 'Estado', labels: labelsOf(voucherStatus) },
                { key: 'vouchers', header: 'Vales', type: 'int' },
                { key: 'issued', header: 'Emitido', type: 'money' },
                { key: 'available', header: 'Saldo vivo', type: 'money' },
              ]}
            />
          </Card>
        </>
      )}
    </Loading>
  )
}

function CashView({ range, exportButton }: BodyProps) {
  const sessions = useReportCashSessions({ from: range.from, to: range.to }, opts)
  const rows = rowsOf(sessions.data)
  const off = rows.filter((r) => r.status === 'CLOSED' && !num(r.unexplained_difference).isZero()).length
  return (
    <Loading q={sessions}>
      {() => (
        <>
          {off > 0 && <Notice tone="warn">{off === 1 ? '1 corte cerró' : `${off} cortes cerraron`} con diferencia sin explicar: lo contado no coincide con lo esperado.</Notice>}
          <Card className="flex flex-col gap-3">
            <CardTitle title="Cortes de caja" subtitle="La diferencia sin explicar debería ser cero" action={exportButton} />
            <DataTable
              rows={rows}
              totals={false}
              empty="No hubo cajas abiertas en este periodo."
              columns={[
                { key: 'opened_at', header: 'Apertura' },
                { key: 'status', header: 'Estado', labels: { OPEN: 'Abierta', PROVISIONAL: 'Cierre provisional', CLOSED: 'Cerrada' } },
                { key: 'expected_amount', header: 'Esperado', type: 'money' },
                { key: 'counted_amount', header: 'Contado', type: 'money' },
                { key: 'late_cash', header: 'Tardías', type: 'money' },
                {
                  key: 'unexplained_difference',
                  header: 'Sin explicar',
                  type: 'money',
                  render: (r) =>
                    r.unexplained_difference == null ? (
                      <span className="text-faint">—</span>
                    ) : (
                      <span className={cx(!num(r.unexplained_difference).isZero() && 'font-bold text-red-ink')}>{money(String(r.unexplained_difference), { signed: true })}</span>
                    ),
                },
              ]}
            />
          </Card>
        </>
      )}
    </Loading>
  )
}
