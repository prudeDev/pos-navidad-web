import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { useAuthorizationHistory } from '@/api/generated/authorization-controller/authorization-controller'
import type { AuthorizationHistoryType, View } from '@/api/generated/model'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Card, Notice, Pill, selectClass, Skeleton, Status } from '@/components/ui'
import { addDays, BUSINESS_OFFSET, businessDay, clock } from '@/lib/dates'
import { authorizationTypes } from '@/lib/labels'
import { dec, money } from '@/lib/money'

const search = z.object({
  tipo: z.string().optional(),
  periodo: z.enum(['hoy', 'semana', 'mes']).optional(),
})

export const Route = createFileRoute('/_app/autorizaciones')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('AUTHORIZE') && !session.can('REPORTS_VIEW')) throw redirect({ to: '/' })
  },
  component: AuthorizationsPage,
})

type Tone = 'ok' | 'warn' | 'bad' | 'neutral'

/** Estado legible: una autorización aprobada puede estar usada o seguir esperando su operación. */
function state(a: View): { tone: Tone; label: string } {
  if (a.status === 'APPROVED') return a.consumedAt ? { tone: 'ok', label: 'Usada' } : { tone: 'warn', label: 'Aprobada, sin usar' }
  if (a.status === 'REJECTED') return { tone: 'bad', label: 'Rechazada' }
  if (a.status === 'EXPIRED') return { tone: 'neutral', label: 'Vencida' }
  return { tone: 'warn', label: 'Pendiente' }
}

/** Qué se autorizó, en importes: precio rebajado, descuento sobre el total o el monto de la operación. */
function amount(a: View): string {
  if (a.type === 'ITEM_DISCOUNT' && a.originalAmount && a.requestedAmount) {
    const pct = dec(a.originalAmount).isZero() ? null : dec(a.originalAmount).minus(dec(a.requestedAmount)).div(dec(a.originalAmount)).times(100)
    return `${money(a.originalAmount)} → ${money(a.requestedAmount)}${pct ? ` (−${pct.toFixed(0)}%)` : ''}`
  }
  if (a.type === 'SALE_DISCOUNT' && a.originalAmount && a.requestedAmount) return `−${money(a.requestedAmount)} de ${money(a.originalAmount)}`
  const value = a.requestedAmount ?? a.originalAmount
  return value ? money(value) : '—'
}

function AuthorizationsPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const periodo = s.periodo ?? 'semana'
  const today = businessDay()
  const from = addDays(today, periodo === 'hoy' ? 0 : periodo === 'semana' ? -6 : -29)
  const history = useAuthorizationHistory(
    { from: `${from}T00:00:00${BUSINESS_OFFSET}`, type: (s.tipo || undefined) as AuthorizationHistoryType | undefined, limit: 500 },
    { query: { refetchInterval: 60_000 } },
  )
  const rows = history.data ?? []
  const counts = rows.reduce<Record<string, number>>((acc, a) => ({ ...acc, [a.type ?? '']: (acc[a.type ?? ''] ?? 0) + 1 }), {})
  const unused = rows.filter((a) => a.status === 'APPROVED' && !a.consumedAt).length

  return (
    <Page title="Autorizaciones" subtitle="Descuentos, cancelaciones y ajustes que autorizó un supervisor">
      <Card as="div" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[220px] flex-col gap-1.5">
          <label htmlFor="tipo" className="text-[13px] font-bold text-ink-2">
            Tipo
          </label>
          <select id="tipo" value={s.tipo ?? ''} onChange={(e) => navigate({ search: (p) => ({ ...p, tipo: e.target.value || undefined }), replace: true })} className={selectClass}>
            <option value="">Todos</option>
            {Object.entries(authorizationTypes).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Segmented
          label="Periodo"
          value={periodo}
          onChange={(v) => navigate({ search: (p) => ({ ...p, periodo: v === 'semana' ? undefined : v }), replace: true })}
          options={[
            ['hoy', 'Hoy'],
            ['semana', '7 días'],
            ['mes', '30 días'],
          ]}
        />
        <div className="ml-auto flex flex-wrap gap-2" aria-label="Resumen">
          {Object.entries(counts).map(([type, n]) => (
            <Pill key={type} tone="neutral">
              {authorizationTypes[type] ?? type}: {n}
            </Pill>
          ))}
          {unused > 0 && <Pill tone="warn">Sin usar: {unused}</Pill>}
        </div>
      </Card>

      <Card className="flex min-w-0 flex-col gap-2.5" aria-label="Historial">
        <h2 className="m-0 text-base font-bold">{history.isPending ? 'Buscando…' : rows.length === 1 ? '1 autorización' : `${rows.length} autorizaciones`}</h2>
        {history.isPending ? (
          <Skeleton className="h-72" />
        ) : history.error ? (
          <Notice>{errorMessage(history.error)}</Notice>
        ) : rows.length === 0 ? (
          <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">No hubo autorizaciones en este periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Fecha</th>
                  <th className="p-2 font-semibold">Operación</th>
                  <th className="p-2 font-semibold">Pidió</th>
                  <th className="p-2 font-semibold">Autorizó</th>
                  <th className="p-2 font-semibold">Estado</th>
                  <th className="py-2 pl-2 text-right font-semibold">Importe</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const st = state(a)
                  return (
                    <tr key={a.id} className="border-t border-[#eef0ee] align-top">
                      <td className="tabular py-2.5 pr-2 whitespace-nowrap text-ink-2">
                        {businessDay(new Date(a.createdAt!)) === today ? 'Hoy' : businessDay(new Date(a.createdAt!))} {clock(a.createdAt)}
                      </td>
                      <td className="p-2">
                        <span className="flex flex-col gap-0.5">
                          <span className="font-bold">{authorizationTypes[a.type ?? ''] ?? a.type}</span>
                          <span className="max-w-[320px] text-xs text-muted">{a.reason}</span>
                          {a.entityType === 'SALE' && a.entityId && (
                            <Link to="/ventas/$saleId" params={{ saleId: a.entityId }} className="text-xs font-bold text-pine underline-offset-2 hover:underline">
                              Ver venta
                            </Link>
                          )}
                        </span>
                      </td>
                      <td className="p-2">
                        <span className="flex flex-col">
                          <span className="font-semibold">{a.requestedByName ?? '—'}</span>
                          <span className="text-xs text-muted">{a.deviceName ?? 'Panel web'}</span>
                        </span>
                      </td>
                      <td className="p-2">
                        <span className="flex flex-col">
                          <span className="font-semibold">{a.resolvedByName ?? '—'}</span>
                          <span className="text-xs text-muted">{a.method === 'SUPERVISOR_PIN' ? 'PIN en persona' : a.method === 'REMOTE' ? 'A distancia' : ''}</span>
                        </span>
                      </td>
                      <td className="p-2">
                        <Status tone={st.tone}>{st.label}</Status>
                      </td>
                      <td className="tabular py-2.5 pl-2 text-right font-bold whitespace-nowrap">{amount(a)}</td>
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
