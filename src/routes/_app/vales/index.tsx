import { keepPreviousData } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import type { VoucherSearchStatus } from '@/api/generated/model'
import { useVoucherSearch } from '@/api/generated/voucher-controller/voucher-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Card, inputClass, Notice, Pill, Skeleton, Status } from '@/components/ui'
import { cx } from '@/lib/cx'
import { businessDay } from '@/lib/dates'
import { voucherStatus } from '@/lib/labels'
import { dec, money } from '@/lib/money'

const search = z.object({
  folio: z.string().optional(),
  estado: z.enum(['todos', 'ACTIVE', 'ON_HOLD', 'EXHAUSTED', 'EXPIRED', 'CANCELLED']).optional(),
})

export const Route = createFileRoute('/_app/vales/')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('VOUCHERS_MANAGE') && !session.can('REPORTS_VIEW')) throw redirect({ to: '/' })
  },
  component: VouchersPage,
})

function VouchersPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const estado = s.estado ?? 'todos'
  const [folio, setFolio] = useState(s.folio ?? '')

  useEffect(() => {
    const t = setTimeout(() => {
      if ((s.folio ?? '') !== folio.trim()) void navigate({ search: (p) => ({ ...p, folio: folio.trim() || undefined }), replace: true })
    }, 300)
    return () => clearTimeout(t)
  })

  const vouchers = useVoucherSearch(
    { folio: s.folio || undefined, status: estado === 'todos' ? undefined : (estado as VoucherSearchStatus), limit: 500 },
    { query: { placeholderData: keepPreviousData, refetchInterval: 60_000 } },
  )
  const rows = vouchers.data ?? []
  const outstanding = rows.filter((v) => v.status === 'ACTIVE' || v.status === 'ON_HOLD').reduce((sum, v) => sum.plus(dec(v.availableAmount)), dec(0))
  const today = businessDay()

  return (
    <Page title="Vales" subtitle="Saldo a favor que se dio en devoluciones y se puede usar en otra compra">
      <Card as="div" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[200px] flex-[1_1_200px] flex-col gap-1.5">
          <label htmlFor="folio" className="text-[13px] font-bold text-ink-2">
            Buscar folio de vale
          </label>
          <input id="folio" type="search" placeholder="A01-Q000004" value={folio} onChange={(e) => setFolio(e.target.value)} className={cx(inputClass, 'h-11')} />
        </div>
        <Segmented
          label="Estado"
          value={estado}
          onChange={(v) => navigate({ search: (p) => ({ ...p, estado: v === 'todos' ? undefined : v }), replace: true })}
          options={[
            ['todos', 'Todos'],
            ['ACTIVE', 'Vigentes'],
            ['ON_HOLD', 'Retenidos'],
            ['EXHAUSTED', 'Agotados'],
            ['EXPIRED', 'Vencidos'],
            ['CANCELLED', 'Anulados'],
          ]}
        />
        {!outstanding.isZero() && (
          <div className="ml-auto">
            <Pill tone="warn">Saldo vigente en esta lista: {money(outstanding.toFixed(2))}</Pill>
          </div>
        )}
      </Card>

      <Card className="flex min-w-0 flex-col gap-2.5" aria-label="Resultados">
        <h2 className="m-0 text-base font-bold">{vouchers.isPending ? 'Buscando…' : rows.length === 1 ? '1 vale' : `${rows.length} vales`}</h2>
        {vouchers.isPending ? (
          <Skeleton className="h-72" />
        ) : vouchers.error ? (
          <Notice>{errorMessage(vouchers.error)}</Notice>
        ) : rows.length === 0 ? (
          <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">No hay vales con estos filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Vale</th>
                  <th className="p-2 font-semibold">Emitido</th>
                  <th className="p-2 font-semibold">Vence</th>
                  <th className="p-2 font-semibold">Estado</th>
                  <th className="p-2 text-right font-semibold">Inicial</th>
                  <th className="py-2 pl-2 text-right font-semibold">Disponible</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => {
                  const st = voucherStatus[v.status ?? ''] ?? { label: v.status, tone: 'neutral' as const }
                  return (
                    <tr key={v.id} className="border-t border-[#eef0ee] hover:bg-frame">
                      <td className="py-2.5 pr-2">
                        <Link to="/vales/$voucherId" params={{ voucherId: v.id! }} className="font-bold text-ink underline-offset-2 hover:underline">
                          {v.folio}
                        </Link>
                      </td>
                      <td className="tabular p-2 text-ink-2">{v.issuedAt ? (businessDay(new Date(v.issuedAt)) === today ? 'Hoy' : businessDay(new Date(v.issuedAt))) : '—'}</td>
                      <td className="tabular p-2 text-ink-2">{v.expiresAt ? businessDay(new Date(v.expiresAt)) : '—'}</td>
                      <td className="p-2">
                        <Status tone={st.tone}>{st.label}</Status>
                      </td>
                      <td className="tabular p-2 text-right text-ink-2">{money(v.initialAmount)}</td>
                      <td className="tabular py-2.5 pl-2 text-right font-bold">{money(v.availableAmount)}</td>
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
