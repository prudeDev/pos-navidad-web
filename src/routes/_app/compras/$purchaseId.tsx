import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { useState } from 'react'
import type { PurchaseView } from '@/api/generated/model'
import { usePurchaseCancel, usePurchaseGet, usePurchaseReceive, usePurchaseUpdate } from '@/api/generated/purchase-controller/purchase-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { PurchaseEditor } from '@/components/PurchaseEditor'
import { Button, Card, CardTitle, Field, inputClass, Modal, Notice, Skeleton, Status } from '@/components/ui'
import { businessDay, clock } from '@/lib/dates'
import { purchaseStatus } from '@/lib/labels'
import { dec, money } from '@/lib/money'

export const Route = createFileRoute('/_app/compras/$purchaseId')({
  beforeLoad: () => {
    if (!session.can('PURCHASES_MANAGE')) throw redirect({ to: '/' })
  },
  component: PurchasePage,
})

function PurchasePage() {
  const { purchaseId } = Route.useParams()
  const queryClient = useQueryClient()
  const purchase = usePurchaseGet(purchaseId)
  const update = usePurchaseUpdate()
  const receive = usePurchaseReceive()
  const [confirming, setConfirming] = useState<'receive' | 'cancel' | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const p = purchase.data
  const refresh = () => queryClient.invalidateQueries({ predicate: (q) => ['/purchases', '/inventory', '/products'].some((k) => String(q.queryKey[0]).includes(k)) })

  if (purchase.isPending) return <Page title="Compra">{<Skeleton className="h-96 rounded-3xl" />}</Page>
  if (purchase.error || !p) return <Page title="Compra">{<Notice>{errorMessage(purchase.error)}</Notice>}</Page>

  const st = purchaseStatus[p.status ?? ''] ?? { label: p.status, tone: 'neutral' as const }
  const draft = p.status === 'DRAFT'

  return (
    <Page
      title={
        <>
          Compra <span className="font-normal text-[#6b736e]">{p.folio}</span>
        </>
      }
      subtitle={`${p.supplierName ?? 'Sin proveedor'} · ${p.purchasedAt ? businessDay(new Date(p.purchasedAt)) : ''}`}
      actions={
        <>
          <Link to="/compras" className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
            ← Compras
          </Link>
          {draft && (
            <Button onClick={() => setConfirming('receive')} disabled={!p.items?.length}>
              Confirmar recepción
            </Button>
          )}
          {p.status !== 'CANCELLED' && (
            <Button variant="danger" onClick={() => setConfirming('cancel')}>
              Cancelar compra
            </Button>
          )}
        </>
      }
    >
      {done && <Notice tone="ok">{done}</Notice>}
      {p.status === 'RECEIVED' && <Notice tone="ok">Recibida el {businessDay(new Date(p.receivedAt!))} a las {clock(p.receivedAt)}: la mercancía entró al inventario y se actualizó el costo de cada producto.</Notice>}
      {p.status === 'CANCELLED' && <Notice tone="warn">Compra cancelada. Si ya se había recibido, sus entradas de inventario se revirtieron.</Notice>}

      {draft ? (
        <>
          <div className="flex items-center gap-2">
            <Status tone={st.tone}>{st.label}</Status>
            <span className="text-sm text-muted">Puedes corregir las partidas hasta confirmar la recepción.</span>
          </div>
          <PurchaseEditor
            key={p.id}
            initial={p}
            busy={update.isPending}
            error={update.error}
            submitLabel="Guardar cambios"
            onSubmit={(data) => update.mutate({ id: p.id!, data }, { onSuccess: async () => (await refresh(), setDone('Borrador guardado.')) })}
          />
        </>
      ) : (
        <ReadOnly purchase={p} />
      )}

      <Modal open={confirming === 'receive'} title={`Recibir ${p.folio}`} onClose={() => (receive.reset(), setConfirming(null))}>
        <div className="flex flex-col gap-4">
          <p className="m-0 text-sm leading-relaxed text-ink-2">
            Confirma que llegó todo lo de la compra por <strong>{money(p.total)}</strong>. Las cantidades entran al inventario y el costo de cada producto se actualiza. Después ya no se puede editar; si algo
            está mal, se cancela y se captura de nuevo.
          </p>
          {!!receive.error && <Notice>{errorMessage(receive.error)}</Notice>}
          <Button
            busy={receive.isPending}
            onClick={() =>
              receive.mutate(
                { id: p.id! },
                {
                  onSuccess: async () => {
                    setConfirming(null)
                    setDone(null)
                    await refresh()
                  },
                },
              )
            }
          >
            Sí, llegó todo
          </Button>
        </div>
      </Modal>
      <CancelModal open={confirming === 'cancel'} purchase={p} onClose={() => setConfirming(null)} onDone={refresh} />
    </Page>
  )
}

function ReadOnly({ purchase: p }: { purchase: PurchaseView }) {
  const st = purchaseStatus[p.status ?? ''] ?? { label: p.status, tone: 'neutral' as const }
  return (
    <Card className="flex min-w-0 flex-col gap-3">
      <CardTitle title="Partidas" subtitle={p.notes ?? undefined} action={<Status tone={st.tone}>{st.label}</Status>} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-2 pr-2 font-semibold">Producto</th>
              <th className="p-2 text-right font-semibold">Cantidad</th>
              <th className="p-2 text-right font-semibold">Costo unitario</th>
              <th className="py-2 pl-2 text-right font-semibold">Importe</th>
            </tr>
          </thead>
          <tbody>
            {p.items?.map((i) => (
              <tr key={i.id} className="border-t border-[#eef0ee]">
                <td className="py-2.5 pr-2">
                  <Link to="/inventario/$productId" params={{ productId: i.productId! }} className="flex flex-col text-ink">
                    <span className="font-bold underline-offset-2 hover:underline">{i.productName}</span>
                    <span className="text-xs text-muted">
                      {i.presentationName}
                      {dec(i.factor).greaterThan(1) ? ` · ${dec(i.quantityBase).toString()} en unidad base` : ''}
                    </span>
                  </Link>
                </td>
                <td className="tabular p-2 text-right">{dec(i.quantity).toString()}</td>
                <td className="tabular p-2 text-right text-ink-2">{money(i.unitCost)}</td>
                <td className="tabular py-2.5 pl-2 text-right font-bold">{money(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between border-t border-line pt-3 text-base font-extrabold">
        <span>Total</span>
        <span className="tabular">{money(p.total)}</span>
      </div>
    </Card>
  )
}

function CancelModal({ open, purchase, onClose, onDone }: { open: boolean; purchase: PurchaseView; onClose: () => void; onDone: () => Promise<unknown> }) {
  const cancel = usePurchaseCancel()
  const [reason, setReason] = useState('')
  const close = () => {
    setReason('')
    cancel.reset()
    onClose()
  }
  return (
    <Modal open={open} title={`Cancelar ${purchase.folio}`} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (reason.trim()) cancel.mutate({ id: purchase.id!, data: { reason: reason.trim() } }, { onSuccess: async () => (await onDone(), close()) })
        }}
      >
        <p className="m-0 text-sm leading-relaxed text-ink-2">
          {purchase.status === 'RECEIVED' ? (
            <>
              La mercancía ya entró al inventario: al cancelar <strong>se restan esas cantidades</strong>. El costo de los productos no regresa al anterior.
            </>
          ) : (
            'El borrador se descarta; no afecta el inventario.'
          )}
        </p>
        <Field label="Motivo" htmlFor="pc-reason">
          <input id="pc-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} autoFocus />
        </Field>
        {!!cancel.error && <Notice>{errorMessage(cancel.error)}</Notice>}
        <Button type="submit" variant="danger" busy={cancel.isPending} disabled={!reason.trim()}>
          Cancelar compra
        </Button>
      </form>
    </Modal>
  )
}
