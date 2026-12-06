import { keepPreviousData } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { useReturnSearch } from '@/api/generated/return-controller/return-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Card, inputClass, Notice, Skeleton, Status } from '@/components/ui'
import { cx } from '@/lib/cx'
import { businessDay, clock } from '@/lib/dates'
import { initialsOf, returnStatus } from '@/lib/labels'
import { dec, money } from '@/lib/money'

const search = z.object({
  folio: z.string().optional(),
  estado: z.enum(['todas', 'completadas', 'en-revision', 'canceladas']).optional(),
})

export const Route = createFileRoute('/_app/devoluciones/')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('RETURNS_CREATE') && !session.can('REPORTS_VIEW')) throw redirect({ to: '/' })
  },
  component: ReturnsPage,
})

const statusParam = { completadas: 'COMPLETED', 'en-revision': 'IN_REVIEW', canceladas: 'CANCELLED' } as const

function ReturnsPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const estado = s.estado ?? 'todas'
  const [folio, setFolio] = useState(s.folio ?? '')

  useEffect(() => {
    const t = setTimeout(() => {
      if ((s.folio ?? '') !== folio.trim()) void navigate({ search: (p) => ({ ...p, folio: folio.trim() || undefined }), replace: true })
    }, 300)
    return () => clearTimeout(t)
  })

  const returns = useReturnSearch(
    { folio: s.folio || undefined, status: estado === 'todas' ? undefined : statusParam[estado], limit: 200 },
    { query: { placeholderData: keepPreviousData, refetchInterval: 60_000 } },
  )
  const rows = returns.data ?? []
  const today = businessDay()

  return (
    <Page title="Devoluciones" subtitle="Lo que los clientes regresaron y cómo se les devolvió">
      <Card as="div" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[220px] flex-[1_1_220px] flex-col gap-1.5">
          <label htmlFor="folio" className="text-[13px] font-bold text-ink-2">
            Buscar folio de devolución
          </label>
          <input id="folio" type="search" placeholder="A01-D000012" value={folio} onChange={(e) => setFolio(e.target.value)} className={cx(inputClass, 'h-11')} />
        </div>
        <Segmented
          label="Estado"
          value={estado}
          onChange={(v) => navigate({ search: (p) => ({ ...p, estado: v === 'todas' ? undefined : v }), replace: true })}
          options={[
            ['todas', 'Todas'],
            ['completadas', 'Completadas'],
            ['en-revision', 'En revisión'],
            ['canceladas', 'Canceladas'],
          ]}
        />
      </Card>

      <Card className="flex min-w-0 flex-col gap-2.5" aria-label="Resultados">
        <h2 className="m-0 text-base font-bold">{returns.isPending ? 'Buscando…' : rows.length === 1 ? '1 devolución' : `${rows.length} devoluciones`}</h2>
        {returns.isPending ? (
          <Skeleton className="h-72" />
        ) : returns.error ? (
          <Notice>{errorMessage(returns.error)}</Notice>
        ) : rows.length === 0 ? (
          <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">No hay devoluciones con estos filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Devolución</th>
                  <th className="p-2 font-semibold">Fecha</th>
                  <th className="p-2 font-semibold">Venta</th>
                  <th className="p-2 font-semibold">Estado</th>
                  <th className="p-2 text-right font-semibold">Efectivo</th>
                  <th className="p-2 text-right font-semibold">Vale</th>
                  <th className="py-2 pl-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = returnStatus[r.status ?? ''] ?? { label: r.status, tone: 'neutral' as const }
                  return (
                    <tr key={r.id} className="border-t border-[#eef0ee] hover:bg-frame">
                      <td className="py-2.5 pr-2">
                        <Link to="/devoluciones/$returnId" params={{ returnId: r.id! }} className="flex items-center gap-2.5 text-ink">
                          <span className="flex size-[34px] flex-none items-center justify-center rounded-full bg-pine-wash text-xs font-extrabold text-pine-dark">{initialsOf(r.userName)}</span>
                          <span className="flex flex-col">
                            <span className="font-bold underline-offset-2 hover:underline">{r.folio}</span>
                            <span className="text-xs text-muted">
                              {r.userName}
                              {r.deviceName ? ` · ${r.deviceName}` : ''}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="tabular p-2 whitespace-nowrap text-ink-2">
                        {businessDay(new Date(r.createdAt!)) === today ? 'Hoy' : businessDay(new Date(r.createdAt!))} {clock(r.createdAt)}
                      </td>
                      <td className="p-2">
                        <Link to="/ventas/$saleId" params={{ saleId: r.originalSaleId! }} className="font-semibold text-pine underline-offset-2 hover:underline">
                          {r.saleFolio}
                        </Link>
                      </td>
                      <td className="p-2">
                        <Status tone={st.tone}>{st.label}</Status>
                      </td>
                      <td className="tabular p-2 text-right text-ink-2">{dec(r.cashAmount).isZero() ? '—' : money(r.cashAmount)}</td>
                      <td className="tabular p-2 text-right text-ink-2">{dec(r.creditAmount).isZero() ? '—' : money(r.creditAmount)}</td>
                      <td className="tabular py-2.5 pl-2 text-right font-bold">{money(r.totalAmount)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Page>
  )
}
