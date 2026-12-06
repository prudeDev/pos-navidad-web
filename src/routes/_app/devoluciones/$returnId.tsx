import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import type { ReturnResolveRequestAction, ReturnView } from '@/api/generated/model'
import { returnCancel, returnResolve, useReturnGet } from '@/api/generated/return-controller/return-controller'
import { useSaleSearch } from '@/api/generated/sale-controller/sale-controller'
import { errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { SupervisorAuth } from '@/components/SupervisorAuth'
import { BigAmount, Button, Card, CardTitle, Field, inputClass, Notice, Pill, Skeleton, Status } from '@/components/ui'
import { businessDay, clock } from '@/lib/dates'
import { returnStatus, voucherStatus } from '@/lib/labels'
import { dec, money } from '@/lib/money'

export const Route = createFileRoute('/_app/devoluciones/$returnId')({ component: ReturnDetailPage })

function ReturnDetailPage() {
  const { returnId } = Route.useParams()
  const queryClient = useQueryClient()
  const detail = useReturnGet(returnId)
  const canCancel = useCan('RETURNS_CANCEL')
  const canCreate = useCan('RETURNS_CREATE')
  const canResolve = useCan('REVIEWS_RESOLVE')
  const [action, setAction] = useState<'cancel' | 'resolve' | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const r = detail.data

  const refresh = (message: string) => {
    setDone(message)
    return queryClient.invalidateQueries({
      predicate: (q) => ['/returns', '/vouchers', '/reviews', '/cash-sessions', '/sales'].some((k) => String(q.queryKey[0]).includes(k)),
    })
  }

  if (detail.isPending) return <Page title="Devolución">{<Skeleton className="h-96 rounded-3xl" />}</Page>
  if (detail.error || !r) return <Page title="Devolución">{<Notice>{errorMessage(detail.error)}</Notice>}</Page>

  const st = returnStatus[r.status ?? ''] ?? { label: r.status, tone: 'neutral' as const }
  const voucherUsed = !!r.voucher && dec(r.voucher.availableAmount).lessThan(dec(r.voucher.initialAmount))

  return (
    <Page
      title={
        <>
          Devolución <span className="font-normal text-[#6b736e]">{r.folio}</span>
        </>
      }
      subtitle={`${businessDay(new Date(r.createdAt!))} a las ${clock(r.createdAt)} · ${r.userName ?? ''}${r.deviceName ? ` · ${r.deviceName}` : ''}`}
      actions={
        <>
          <Link to="/devoluciones" className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
            ← Devoluciones
          </Link>
          {r.status === 'IN_REVIEW' && canResolve && <Button onClick={() => setAction('resolve')}>Resolver revisión</Button>}
          {r.status === 'COMPLETED' && (canCancel || canCreate) && (
            <Button variant="danger" onClick={() => setAction('cancel')} disabled={voucherUsed} title={voucherUsed ? 'El vale ya se usó' : undefined}>
              Cancelar devolución
            </Button>
          )}
        </>
      }
    >
      {done && r.status !== 'CANCELLED' && <Notice tone="ok">{done}</Notice>}
      {r.status === 'IN_REVIEW' && (
        <Notice tone="warn">Esta devolución se hizo sin conexión y excede lo que quedaba por devolver de la venta. Su vale está retenido hasta que un supervisor la resuelva.</Notice>
      )}
      {r.status === 'CANCELLED' && <Notice tone="warn">Devolución cancelada a las {clock(r.cancelledAt)}: se revirtió el inventario y el vale quedó anulado.</Notice>}
      {r.status === 'COMPLETED' && voucherUsed && <Notice tone="warn">El vale ya se usó en otra compra, así que esta devolución ya no se puede cancelar.</Notice>}

      <div className="flex flex-wrap items-start gap-5">
        <Card className="flex min-w-0 flex-[3_1_480px] flex-col gap-3">
          <CardTitle
            title="Productos devueltos"
            subtitle={
              <>
                De la venta{' '}
                <Link to="/ventas/$saleId" params={{ saleId: r.originalSaleId! }} className="font-bold text-pine underline-offset-2 hover:underline">
                  {r.saleFolio}
                </Link>
              </>
            }
            action={<Status tone={st.tone}>{st.label}</Status>}
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Producto</th>
                  <th className="p-2 text-right font-semibold">Cantidad</th>
                  <th className="p-2 font-semibold">Inventario</th>
                  <th className="py-2 pl-2 text-right font-semibold">Importe</th>
                </tr>
              </thead>
              <tbody>
                {r.items?.map((i) => (
                  <tr key={i.id} className="border-t border-[#eef0ee] align-top">
                    <td className="py-2.5 pr-2">
                      <span className="flex flex-col">
                        <span className="font-bold">{i.productName}</span>
                        {i.conditionNotes && <span className="text-xs text-muted">{i.conditionNotes}</span>}
                      </span>
                    </td>
                    <td className="tabular p-2 text-right">{dec(i.quantity).toString()}</td>
                    <td className="p-2">{i.restock ? <Pill tone="ok">Regresó al inventario</Pill> : <Pill tone="neutral">Merma</Pill>}</td>
                    <td className="tabular py-2.5 pl-2 text-right font-bold">{money(i.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.reason && (
            <p className="m-0 border-t border-line pt-3 text-sm text-ink-2">
              <strong>Motivo:</strong> {r.reason}
            </p>
          )}
        </Card>

        <div className="flex flex-[2_1_320px] flex-col gap-5">
          <Card className="flex flex-col gap-3">
            <CardTitle title="Reembolso" />
            <div className="flex flex-col gap-1 rounded-[18px] bg-pine p-[18px] text-white">
              <span className="text-[13px] font-semibold opacity-90">Total devuelto</span>
              <BigAmount value={r.totalAmount} className="text-[32px]" centsClass="font-medium opacity-80" />
            </div>
            <dl className="m-0 grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-0.5 rounded-[18px] bg-frame px-3.5 py-3">
                <dt className="text-xs text-muted">En efectivo</dt>
                <dd className="tabular m-0 text-lg font-extrabold">{money(r.cashAmount)}</dd>
              </div>
              <div className="flex flex-col gap-0.5 rounded-[18px] bg-frame px-3.5 py-3">
                <dt className="text-xs text-muted">En vale</dt>
                <dd className="tabular m-0 text-lg font-extrabold">{money(r.creditAmount)}</dd>
              </div>
            </dl>
          </Card>
          {r.voucher && (
            <Card className="flex flex-col gap-2">
              <CardTitle
                title={`Vale ${r.voucher.folio}`}
                action={<Status tone={voucherStatus[r.voucher.status ?? '']?.tone ?? 'neutral'}>{voucherStatus[r.voucher.status ?? '']?.label ?? r.voucher.status}</Status>}
              />
              <p className="m-0 text-sm text-ink-2">
                Disponible <strong className="tabular">{money(r.voucher.availableAmount)}</strong> de {money(r.voucher.initialAmount)}
                {r.voucher.expiresAt ? ` · vence el ${businessDay(new Date(r.voucher.expiresAt))}` : ''}
              </p>
              <Link to="/vales/$voucherId" params={{ voucherId: r.voucher.id! }} className="text-sm font-bold text-pine underline-offset-2 hover:underline">
                Ver movimientos del vale
              </Link>
            </Card>
          )}
        </div>
      </div>

      <SupervisorAuth
        open={action === 'cancel'}
        title={`Cancelar ${r.folio}`}
        description={
          <>
            Se revierte el inventario, se anula el vale y, si hubo efectivo, el cliente lo regresa y entra a la caja abierta. <strong>No se puede deshacer.</strong>
          </>
        }
        requestType="RETURN_CANCEL"
        entityType="RETURN"
        entityId={returnId}
        amount={r.totalAmount}
        confirmLabel="Autorizar y cancelar la devolución"
        danger
        onClose={() => setAction(null)}
        onAuthorized={async (authorizationId, reason) => {
          await returnCancel(returnId, { authorizationId, reason })
          await refresh(`Devolución ${r.folio} cancelada.`)
        }}
      />
      <ResolveReview open={action === 'resolve'} ret={r} onClose={() => setAction(null)} onDone={refresh} />
    </Page>
  )
}

const resolveOptions: { value: ReturnResolveRequestAction; label: string; help: string }[] = [
  { value: 'ACCEPT_LOSS', label: 'Aceptar como pérdida', help: 'Se respeta lo que se devolvió al cliente y el vale se libera.' },
  { value: 'REASSIGN', label: 'Reasignar a otra venta', help: 'La devolución era de otra venta: se descuenta de esa y el vale se libera.' },
  { value: 'CANCEL', label: 'Cancelar la devolución', help: 'No procedía: se revierte el inventario y el vale se anula.' },
]

function ResolveReview({ open, ret, onClose, onDone }: { open: boolean; ret: ReturnView; onClose: () => void; onDone: (m: string) => Promise<unknown> }) {
  const [choice, setChoice] = useState<ReturnResolveRequestAction>('ACCEPT_LOSS')
  const [targetFolio, setTargetFolio] = useState('')
  const folio = targetFolio.trim().toUpperCase()
  const lookup = useSaleSearch({ folio, size: 5 }, { query: { enabled: open && choice === 'REASSIGN' && folio.length >= 5 } })
  const target = lookup.data?.content?.find((s) => s.folio === folio && s.id !== ret.originalSaleId)
  const extraReady = choice !== 'REASSIGN' || (!!target && target.status === 'COMPLETED')

  return (
    <SupervisorAuth
      open={open}
      title={`Resolver ${ret.folio}`}
      description="Elige cómo se resuelve. La decisión requiere el PIN de un supervisor y queda en la auditoría."
      requestType="REVIEW_RESOLUTION"
      entityType="RETURN"
      entityId={ret.id!}
      amount={ret.totalAmount}
      confirmLabel="Autorizar y resolver"
      extraReady={extraReady}
      extra={
        <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
          <legend className="mb-1 text-[13px] font-bold text-ink-2">Resolución</legend>
          {resolveOptions.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="radio" name="return-resolution" checked={choice === o.value} onChange={() => setChoice(o.value)} className="mt-0.5 size-4 accent-[var(--color-pine)]" />
              <span className="flex flex-col">
                <span className="font-semibold">{o.label}</span>
                <span className="text-xs text-muted">{o.help}</span>
              </span>
            </label>
          ))}
          {choice === 'REASSIGN' && (
            <Field
              label="Folio de la venta correcta"
              htmlFor="target-folio"
              hint={target ? `${target.userName} · ${money(target.total)}` : undefined}
              error={folio.length >= 5 && lookup.isSuccess && !target ? 'No se encontró esa venta (o es la misma)' : target && target.status !== 'COMPLETED' ? 'La venta está cancelada' : undefined}
            >
              <input id="target-folio" placeholder="A01-V000123" value={targetFolio} onChange={(e) => setTargetFolio(e.target.value)} className={inputClass} />
            </Field>
          )}
        </fieldset>
      }
      onClose={() => {
        setTargetFolio('')
        setChoice('ACCEPT_LOSS')
        onClose()
      }}
      onAuthorized={async (authorizationId, reason) => {
        await returnResolve(ret.id!, { action: choice, targetSaleId: choice === 'REASSIGN' ? target?.id : undefined, authorizationId, notes: reason })
        await onDone(`Devolución ${ret.folio} resuelta.`)
      }}
    />
  )
}
