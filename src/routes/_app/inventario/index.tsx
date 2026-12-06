import { keepPreviousData } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { useInventoryStock } from '@/api/generated/inventory-controller/inventory-controller'
import type { InventoryStockFilter } from '@/api/generated/model'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Button, Card, inputClass, Notice, Pill, Skeleton, Status } from '@/components/ui'
import { cx } from '@/lib/cx'
import { dec } from '@/lib/money'

const search = z.object({
  q: z.string().optional(),
  filtro: z.enum(['ALL', 'BELOW_MINIMUM', 'NEGATIVE']).optional(),
  pagina: z.number().int().min(0).optional(),
})

export const Route = createFileRoute('/_app/inventario/')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('INVENTORY_VIEW')) throw redirect({ to: '/' })
  },
  component: InventoryPage,
})

const PAGE_SIZE = 30

function InventoryPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const filtro = s.filtro ?? 'ALL'
  const page = s.pagina ?? 0
  const [q, setQ] = useState(s.q ?? '')

  useEffect(() => {
    const t = setTimeout(() => {
      if ((s.q ?? '') !== q.trim()) void navigate({ search: (p) => ({ ...p, pagina: undefined, q: q.trim() || undefined }), replace: true })
    }, 300)
    return () => clearTimeout(t)
  })

  const stock = useInventoryStock(
    { q: s.q || undefined, filter: filtro as InventoryStockFilter, page, size: PAGE_SIZE },
    { query: { placeholderData: keepPreviousData, refetchInterval: 60_000 } },
  )
  const below = useInventoryStock({ filter: 'BELOW_MINIMUM', size: 1 }, { query: { staleTime: 60_000 } })
  const negative = useInventoryStock({ filter: 'NEGATIVE', size: 1 }, { query: { staleTime: 60_000 } })
  const rows = stock.data?.content ?? []
  const pages = stock.data?.totalPages ?? 0
  const go = (pagina: number) => navigate({ search: (p) => ({ ...p, pagina: pagina || undefined }), replace: true })

  return (
    <Page title="Inventario" subtitle="Existencias de los productos que llevan inventario">
      <Card as="div" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[220px] flex-[1_1_220px] flex-col gap-1.5">
          <label htmlFor="q" className="text-[13px] font-bold text-ink-2">
            Buscar
          </label>
          <input id="q" type="search" placeholder="Nombre o código" value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputClass, 'h-11')} />
        </div>
        <Segmented
          label="Mostrar"
          value={filtro}
          onChange={(v) => navigate({ search: (p) => ({ ...p, pagina: undefined, filtro: v === 'ALL' ? undefined : v }), replace: true })}
          options={[
            ['ALL', 'Todo'],
            ['BELOW_MINIMUM', `Bajo mínimo${below.data ? ` (${below.data.totalElements})` : ''}`],
            ['NEGATIVE', `Negativos${negative.data ? ` (${negative.data.totalElements})` : ''}`],
          ]}
        />
      </Card>

      {(negative.data?.totalElements ?? 0) > 0 && filtro !== 'NEGATIVE' && (
        <Notice tone="warn">Hay productos con existencia negativa: se vendió más de lo registrado. Cuenta lo que hay y haz un ajuste.</Notice>
      )}

      <Card className="flex min-w-0 flex-col gap-2.5" aria-label="Existencias">
        <h2 className="m-0 text-base font-bold">{stock.isPending ? 'Buscando…' : `${stock.data?.totalElements ?? 0} productos`}</h2>
        {stock.isPending ? (
          <Skeleton className="h-72" />
        ) : stock.error ? (
          <Notice>{errorMessage(stock.error)}</Notice>
        ) : rows.length === 0 ? (
          <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">
            {filtro === 'ALL' ? 'No hay productos con inventario que coincidan.' : 'Nada por aquí: todo está en orden.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Producto</th>
                  <th className="p-2 font-semibold">Estado</th>
                  <th className="p-2 text-right font-semibold">Mínimo</th>
                  <th className="py-2 pl-2 text-right font-semibold">Existencia</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.productId} className="border-t border-[#eef0ee] hover:bg-frame">
                    <td className="py-2.5 pr-2">
                      <Link to="/inventario/$productId" params={{ productId: r.productId! }} className="flex flex-col text-ink">
                        <span className="font-bold underline-offset-2 hover:underline">
                          {r.name} {!r.active && <Pill tone="neutral">Inactivo</Pill>}
                        </span>
                        <span className="text-xs text-muted">{r.internalCode}</span>
                      </Link>
                    </td>
                    <td className="p-2">
                      {r.negative ? <Status tone="bad">Negativo</Status> : r.belowMinimum ? <Status tone="warn">Bajo mínimo</Status> : <Status tone="ok">Suficiente</Status>}
                    </td>
                    <td className="tabular p-2 text-right text-ink-2">{r.minimumStock ? `${dec(r.minimumStock).toString()} ${r.unit}` : '—'}</td>
                    <td className={cx('tabular py-2.5 pl-2 text-right font-bold', r.negative && 'text-red-ink')}>
                      {dec(r.quantityBase).toString()} <span className="font-normal text-muted">{r.unit}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav aria-label="Páginas" className="flex items-center justify-end gap-2 pt-2">
            <span className="mr-2 text-sm text-muted">
              Página {page + 1} de {pages}
            </span>
            <Button variant="soft" className="h-9" disabled={page === 0} onClick={() => go(page - 1)}>
              Anterior
            </Button>
            <Button variant="soft" className="h-9" disabled={page + 1 >= pages} onClick={() => go(page + 1)}>
              Siguiente
            </Button>
          </nav>
        )}
      </Card>
    </Page>
  )
}
