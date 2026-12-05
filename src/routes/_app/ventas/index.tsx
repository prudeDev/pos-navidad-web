import { keepPreviousData } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import { useSaleSearch } from '@/api/generated/sale-controller/sale-controller'
import { errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Button, Card, inputClass, Notice, Skeleton, Status } from '@/components/ui'
import { cx } from '@/lib/cx'
import { addDays, BUSINESS_OFFSET, businessDay, clock } from '@/lib/dates'
import { initialsOf, saleState } from '@/lib/labels'
import { dec, money } from '@/lib/money'

const search = z.object({
  folio: z.string().optional(),
  estado: z.enum(['todas', 'completadas', 'canceladas', 'por-cobrar']).optional(),
  periodo: z.enum(['hoy', 'semana', 'todo']).optional(),
  pagina: z.number().int().min(0).optional(),
})
type Search = z.infer<typeof search>

export const Route = createFileRoute('/_app/ventas/')({ validateSearch: search, component: SalesPage })

const PAGE_SIZE = 20

function SalesPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const estado = s.estado ?? 'todas'
  const periodo = s.periodo ?? 'hoy'
  const page = s.pagina ?? 0
  const [folio, setFolio] = useState(s.folio ?? '')
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const devices = useDeviceList({ query: { enabled: manage || closeCash, staleTime: 60_000 } })

  const set = (patch: Partial<Search>) => navigate({ search: (prev) => ({ ...prev, pagina: undefined, ...patch }), replace: true })

  // Busca mientras se escribe, sin disparar una petición por cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((s.folio ?? '') !== folio.trim()) void set({ folio: folio.trim() || undefined })
    }, 300)
    return () => clearTimeout(t)
  })

  const today = businessDay()
  const from = periodo === 'hoy' ? today : periodo === 'semana' ? addDays(today, -6) : undefined
  const sales = useSaleSearch(
    {
      folio: s.folio || undefined,
      status: estado === 'completadas' || estado === 'por-cobrar' ? 'COMPLETED' : estado === 'canceladas' ? 'CANCELLED' : undefined,
      balanceDue: estado === 'por-cobrar' || undefined,
      from: from ? `${from}T00:00:00${BUSINESS_OFFSET}` : undefined,
      page,
      size: PAGE_SIZE,
    },
    { query: { placeholderData: keepPreviousData, refetchInterval: 30_000 } },
  )
  const rows = sales.data?.content ?? []
  const total = sales.data?.totalElements ?? 0
  const pages = sales.data?.totalPages ?? 0
  const deviceName = (id?: string) => devices.data?.find((d) => d.id === id)?.folioPrefix

  return (
    <Page title="Ventas" subtitle="Todas las ventas que llegaron de los celulares">
      <Card as="div" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[220px] flex-[1_1_220px] flex-col gap-1.5">
          <label htmlFor="folio" className="text-[13px] font-bold text-ink-2">
            Buscar folio
          </label>
          <input id="folio" type="search" placeholder="A01-V000123" value={folio} onChange={(e) => setFolio(e.target.value)} className={cx(inputClass, 'h-11')} />
        </div>
        <Segmented
          label="Estado"
          value={estado}
          onChange={(v) => set({ estado: v === 'todas' ? undefined : v })}
          options={[
            ['todas', 'Todas'],
            ['completadas', 'Completadas'],
            ['por-cobrar', 'Por cobrar'],
            ['canceladas', 'Canceladas'],
          ]}
        />
        <Segmented
          label="Periodo"
          value={periodo}
          onChange={(v) => set({ periodo: v === 'hoy' ? undefined : v })}
          options={[
            ['hoy', 'Hoy'],
            ['semana', '7 días'],
            ['todo', 'Todo'],
          ]}
        />
      </Card>

      <Card className="flex min-w-0 flex-col gap-2.5" aria-label="Resultados">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-base font-bold">{sales.isPending ? 'Buscando…' : total === 1 ? '1 venta' : `${total} ventas`}</h2>
          {sales.isFetching && !sales.isPending && <span className="text-xs text-muted">Actualizando…</span>}
        </div>
        {sales.isPending ? (
          <Skeleton className="h-72" />
        ) : sales.error ? (
          <Notice>{errorMessage(sales.error)}</Notice>
        ) : rows.length === 0 ? (
          <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">No hay ventas con estos filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Venta</th>
                  <th className="p-2 font-semibold">Fecha</th>
                  <th className="p-2 font-semibold">Celular</th>
                  <th className="p-2 font-semibold">Estado</th>
                  <th className="p-2 text-right font-semibold">Por cobrar</th>
                  <th className="py-2 pl-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((sale) => {
                  const state = saleState(sale)
                  const due = sale.status === 'COMPLETED' ? dec(sale.settlement?.balanceDue) : dec(0)
                  return (
                    <tr key={sale.id} className="border-t border-[#eef0ee] hover:bg-frame">
                      <td className="py-2.5 pr-2">
                        <Link to="/ventas/$saleId" params={{ saleId: sale.id! }} className="flex items-center gap-2.5 text-ink">
                          <span className="flex size-[34px] flex-none items-center justify-center rounded-full bg-pine-wash text-xs font-extrabold text-pine-dark">{initialsOf(sale.userName)}</span>
                          <span className="flex flex-col">
                            <span className="font-bold underline-offset-2 hover:underline">{sale.folio}</span>
                            <span className="text-xs text-muted">{sale.userName}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="tabular p-2 text-ink-2">
                        {businessDay(new Date(sale.createdAt!)) === today ? 'Hoy' : businessDay(new Date(sale.createdAt!))} {clock(sale.createdAt)}
                      </td>
                      <td className="p-2 text-ink-2">{deviceName(sale.deviceId) ?? '—'}</td>
                      <td className="p-2">
                        <Status tone={state.tone}>{state.label}</Status>
                      </td>
                      <td className={cx('tabular p-2 text-right', due.greaterThan(0) ? 'font-bold text-red-ink' : 'text-faint')}>{due.greaterThan(0) ? money(due.toFixed(2)) : '—'}</td>
                      <td className="tabular py-2.5 pl-2 text-right font-bold">{money(sale.total)}</td>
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
      </Card>
    </Page>
  )
}
