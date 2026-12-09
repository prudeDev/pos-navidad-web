import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import type { ReviewView } from '@/api/generated/model'
import { useReviewList, useReviewResolve, useReviewSummary } from '@/api/generated/review-controller/review-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Button, Card, Field, inputClass, Modal, Notice, Pill, Skeleton } from '@/components/ui'
import { cx } from '@/lib/cx'
import { ago, clock, shortDate } from '@/lib/dates'
import { reviewResolutions, reviewTypes } from '@/lib/labels'
import { dec, money } from '@/lib/money'

const search = z.object({ estado: z.enum(['abiertos', 'resueltos']).optional() })

export const Route = createFileRoute('/_app/revision')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('REVIEWS_RESOLVE') && !session.can('REPORTS_VIEW')) throw redirect({ to: '/' })
  },
  component: ReviewPage,
})

/** Detalle que guarda el API en cada elemento, con nombres legibles y en este orden. */
const detailLabels: Record<string, string> = {
  productName: 'Producto',
  folio: 'Folio',
  saleFolio: 'Venta',
  deviceName: 'Celular',
  balance: 'Existencia',
  amount: 'Importe',
  total: 'Total',
  reason: 'Motivo',
  reportedPendingCount: 'Ventas sin enviar',
  oldestPendingAt: 'Pendiente desde',
  lastHeartbeatAt: 'Último contacto',
  skewSeconds: 'Desfase (s)',
  offlineMinutes: 'Minutos sin conexión',
  offlineElapsedMinutes: 'Minutos sin conexión',
  code: 'Código',
  message: 'Mensaje',
  deviceSequence: 'Secuencia del celular',
}
const order = Object.keys(detailLabels)

function detailValue(key: string, v: unknown): string {
  const text = String(v)
  if (key === 'amount' || key === 'total') return money(text)
  if (key === 'balance') return dec(text).toString()
  if (key === 'lastHeartbeatAt') return ago(text)
  if (key === 'oldestPendingAt') return `${shortDate(text)} ${clock(text)}`
  return text
}

function details(r: ReviewView): [string, string][] {
  const raw = (r.details ?? {}) as Record<string, unknown>
  return Object.entries(raw)
    .filter(([k, v]) => v !== null && v !== '' && typeof v !== 'object' && !/Id$/.test(k))
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([k, v]) => [detailLabels[k] ?? k, detailValue(k, v)])
}

/** Adónde ir para atender el elemento. */
function EntityLink({ r }: { r: ReviewView }) {
  const cls = 'inline-flex h-11 items-center rounded-full bg-soft px-5 text-sm font-bold text-ink hover:bg-line'
  if (!r.entityId) return null
  if (r.entityType === 'SALE')
    return (
      <Link to="/ventas/$saleId" params={{ saleId: r.entityId }} className={cls}>
        Ver venta
      </Link>
    )
  if (r.entityType === 'PRODUCT')
    return (
      <Link to="/inventario/$productId" params={{ productId: r.entityId }} className={cls}>
        Ver inventario
      </Link>
    )
  if (r.entityType === 'RETURN')
    return (
      <Link to="/devoluciones/$returnId" params={{ returnId: r.entityId }} className={cls}>
        Ver devolución
      </Link>
    )
  if (r.entityType === 'DEVICE')
    return (
      <Link to="/dispositivos" className={cls}>
        Ver dispositivos
      </Link>
    )
  return null
}

function ReviewPage() {
  const { estado = 'abiertos' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const canResolve = useCan('REVIEWS_RESOLVE')
  const summary = useReviewSummary({ query: { refetchInterval: 30_000 } })
  const list = useReviewList({ status: estado === 'abiertos' ? 'OPEN' : 'RESOLVED', limit: 200 }, { query: { refetchInterval: 30_000 } })
  const [resolving, setResolving] = useState<ReviewView | null>(null)
  const items = list.data ?? []
  const counts = Object.entries(summary.data ?? {}).filter(([, n]) => Number(n) > 0)

  return (
    <Page title="Revisión" subtitle="Lo que el sistema registró pero necesita que alguien lo vea">
      <Card as="div" className="flex flex-wrap items-end justify-between gap-4">
        <Segmented
          label="Mostrar"
          value={estado}
          onChange={(v) => navigate({ search: { estado: v === 'abiertos' ? undefined : v }, replace: true })}
          options={[
            ['abiertos', 'Pendientes'],
            ['resueltos', 'Resueltos'],
          ]}
        />
        <div className="flex flex-wrap gap-2" aria-label="Pendientes por tipo">
          {counts.length === 0 ? (
            <Pill tone="ok">Nada pendiente</Pill>
          ) : (
            counts.map(([type, n]) => (
              <Pill key={type} tone="warn">
                {reviewTypes[type]?.label ?? type}: {String(n)}
              </Pill>
            ))
          )}
        </div>
      </Card>

      {list.isPending ? (
        <Skeleton className="h-64 rounded-3xl" />
      ) : list.error ? (
        <Notice>{errorMessage(list.error)}</Notice>
      ) : items.length === 0 ? (
        <Card>
          <h2 className="m-0 text-base font-bold">{estado === 'abiertos' ? 'La bandeja está al día' : 'Todavía no hay elementos resueltos'}</h2>
          <p className="m-0 mt-1 text-sm text-muted">Aquí aparecen ventas tardías, transferencias rechazadas, existencias negativas y operaciones que el servidor no pudo aplicar.</p>
        </Card>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((r) => {
            const type = reviewTypes[r.type ?? ''] ?? { label: r.type ?? '', help: '' }
            const open = r.status === 'OPEN'
            return (
              <li key={r.id}>
                <Card className={cx('flex flex-wrap items-start justify-between gap-4', open && 'ring-1 ring-amber-ring/40')}>
                  <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="m-0 text-base font-bold">{type.label}</h2>
                      <Pill tone={open ? 'warn' : 'ok'}>{open ? 'Pendiente' : 'Resuelto'}</Pill>
                      <span className="text-xs text-muted">
                        {shortDate(r.createdAt!)} {clock(r.createdAt)} · {ago(r.createdAt)}
                      </span>
                    </div>
                    <p className="m-0 text-sm text-ink-2">{type.help}</p>
                    {details(r).length > 0 && (
                      <dl className="m-0 flex flex-wrap gap-2">
                        {details(r).map(([k, v]) => (
                          <div key={k} className="rounded-xl bg-frame px-3 py-1.5 text-xs">
                            <dt className="inline text-muted">{k}: </dt>
                            <dd className="inline font-bold">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {!open && (
                      <p className="m-0 text-xs text-muted">
                        Resuelto {r.resolvedAt ? `a las ${clock(r.resolvedAt)} ` : ''}como “{reviewResolutions[r.resolution ?? ''] ?? r.resolution}”{r.resolutionNotes ? `: ${r.resolutionNotes}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <EntityLink r={r} />
                    {open && canResolve && r.type !== 'TRANSFER_REJECTED' && r.type !== 'RETURN_EXCEEDED' && (
                      <Button variant="dark" onClick={() => setResolving(r)}>
                        Marcar como revisado
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      <ResolveModal item={resolving} onClose={() => setResolving(null)} />
    </Page>
  )
}

const resolutions = [
  ['ACKNOWLEDGED', 'Revisado, no requiere cambios'],
  ['CORRECTED', 'Corregido (ajuste o aviso al vendedor)'],
] as const

function ResolveModal({ item, onClose }: { item: ReviewView | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const resolve = useReviewResolve()
  const [resolution, setResolution] = useState<string>('ACKNOWLEDGED')
  const [notes, setNotes] = useState('')
  const close = () => {
    setNotes('')
    resolve.reset()
    onClose()
  }
  return (
    <Modal open={!!item} title={`Resolver: ${reviewTypes[item?.type ?? '']?.label ?? ''}`} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!item || !notes.trim()) return
          resolve.mutate(
            { id: item.id!, data: { resolution, notes: notes.trim() } },
            {
              onSuccess: async () => {
                await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('/reviews') })
                close()
              },
            },
          )
        }}
      >
        <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
          <legend className="mb-1 text-[13px] font-bold text-ink-2">Resultado</legend>
          {resolutions.map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="radio" name="resolution" value={value} checked={resolution === value} onChange={() => setResolution(value)} className="size-4 accent-[var(--color-pine)]" />
              {label}
            </label>
          ))}
        </fieldset>
        <Field label="Notas" htmlFor="r-notes" hint="Qué se revisó o qué se hizo; queda en la auditoría.">
          <input id="r-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} autoFocus />
        </Field>
        {!!resolve.error && <Notice>{errorMessage(resolve.error)}</Notice>}
        <Button type="submit" busy={resolve.isPending} disabled={!notes.trim()}>
          Guardar
        </Button>
      </form>
    </Modal>
  )
}
