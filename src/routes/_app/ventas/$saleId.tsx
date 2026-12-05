import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useDeviceList } from '@/api/generated/device-controller/device-controller'
import type { SaleDetail } from '@/api/generated/model'
import { saleCancel, saleWriteOff, useSaleCollect, useSaleGet } from '@/api/generated/sale-controller/sale-controller'
import { errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { SupervisorAuth } from '@/components/SupervisorAuth'
import { BigAmount, Button, Card, CardTitle, Field, inputClass, Modal, Notice, Pill, Skeleton, Status } from '@/components/ui'
import { cx } from '@/lib/cx'
import { businessDay, clock } from '@/lib/dates'
import { paymentMethods, paymentStatus, saleState } from '@/lib/labels'
import { dec, money, parseAmount } from '@/lib/money'

export const Route = createFileRoute('/_app/ventas/$saleId')({ component: SaleDetailPage })

type Action = 'collect' | 'cancel' | 'write-off' | null

function SaleDetailPage() {
  const { saleId } = Route.useParams()
  const queryClient = useQueryClient()
  const detail = useSaleGet(saleId)
  const manage = useCan('DEVICES_MANAGE')
  const closeCash = useCan('CASH_CLOSE')
  const devices = useDeviceList({ query: { enabled: manage || closeCash, staleTime: 60_000 } })
  const canCollect = useCan('SALES_CREATE')
  const canResolve = useCan('REVIEWS_RESOLVE')
  const canCancelPerm = useCan('SALES_CANCEL')
  const [action, setAction] = useState<Action>(null)
  const [done, setDone] = useState<string | null>(null)

  const d = detail.data
  const s = d?.sale
  const refresh = (message: string) => {
    setDone(message)
    return queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('/sales') || String(q.queryKey[0]).includes('/cash-sessions') || String(q.queryKey[0]).includes('/reviews') })
  }

  if (detail.isPending) return <Page title="Venta">{<Skeleton className="h-96 rounded-3xl" />}</Page>
  if (detail.error || !d || !s) return <Page title="Venta">{<Notice>{errorMessage(detail.error)}</Notice>}</Page>

  const state = saleState(s)
  const due = dec(s.settlement?.balanceDue)
  const completed = s.status === 'COMPLETED'
  const device = devices.data?.find((x) => x.id === s.deviceId)

  return (
    <Page
      title={
        <>
          Venta <span className="font-normal text-[#6b736e]">{s.folio}</span>
        </>
      }
      subtitle={`${businessDay(new Date(s.createdAt!))} a las ${clock(s.createdAt)} · ${s.userName}${device ? ` · ${device.deviceName}` : ''}`}
      actions={
        <>
          <Link to="/ventas" className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
            ← Ventas
          </Link>
          {completed && due.greaterThan(0) && canCollect && <Button onClick={() => setAction('collect')}>Cobrar saldo</Button>}
          {completed && due.greaterThan(0) && canResolve && (
            <Button variant="white" onClick={() => setAction('write-off')}>
              Dar por incobrable
            </Button>
          )}
          {completed && (canCancelPerm || canCollect) && (
            <Button variant="danger" onClick={() => setAction('cancel')}>
              Cancelar venta
            </Button>
          )}
        </>
      }
    >
      {done && s.status !== 'CANCELLED' && <Notice tone="ok">{done}</Notice>}
      {s.status === 'CANCELLED' && <Notice tone="warn">Venta cancelada a las {clock(d.cancelledAt)}. El efectivo se reembolsó en la caja abierta y el inventario se repuso.</Notice>}

      <div className="flex flex-wrap items-start gap-5">
        <Card className="flex min-w-0 flex-[3_1_480px] flex-col gap-3">
          <CardTitle title="Productos" subtitle={`${d.items?.length ?? 0} partidas`} action={<Status tone={state.tone}>{state.label}</Status>} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Producto</th>
                  <th className="p-2 font-semibold">Presentación</th>
                  <th className="p-2 text-right font-semibold">Cantidad</th>
                  <th className="py-2 pl-2 text-right font-semibold">Importe</th>
                </tr>
              </thead>
              <tbody>
                {d.items?.map((i) => (
                  <tr key={i.id} className="border-t border-[#eef0ee]">
                    <td className="py-2.5 pr-2">
                      <span className="flex flex-col">
                        <span className="font-bold">{i.productName}</span>
                        <span className="text-xs text-muted">{i.productCode}</span>
                      </span>
                    </td>
                    <td className="p-2 text-ink-2">{i.presentationName}</td>
                    <td className="tabular p-2 text-right">{dec(i.quantity).toString()}</td>
                    <td className="tabular py-2.5 pl-2 text-right font-bold">{money(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Totals d={d} />
        </Card>

        <div className="flex flex-[2_1_320px] flex-col gap-5">
          <Card className="flex flex-col gap-3">
            <CardTitle title="Cobro" subtitle="Lo pagado contra el total" />
            <div className={cx('flex flex-col gap-1 rounded-[18px] p-[18px]', due.greaterThan(0) && completed ? 'bg-red-soft text-red-ink' : 'bg-pine text-white')}>
              <span className="text-[13px] font-semibold opacity-90">{due.greaterThan(0) && completed ? 'Saldo por cobrar' : 'Total de la venta'}</span>
              <BigAmount value={due.greaterThan(0) && completed ? due.toFixed(2) : s.total} className="text-[32px]" centsClass="font-medium opacity-80" />
            </div>
            <dl className="m-0 grid grid-cols-2 gap-2.5">
              <Stat label="Confirmado" value={money(s.settlement?.confirmed)} />
              <Stat label="Por confirmar" value={money(s.settlement?.pending)} />
            </dl>
            {dec(s.settlement?.writtenOff).greaterThan(0) && (
              <Notice tone="warn">Se dieron por incobrables {money(s.settlement?.writtenOff)}; cuentan como pérdida en el reporte de cuentas por cobrar.</Notice>
            )}
          </Card>
          <Card className="flex flex-col gap-2">
            <CardTitle title="Pagos" />
            <ul className="m-0 flex list-none flex-col p-0">
              {d.payments?.map((p) => {
                const st = paymentStatus[p.status ?? ''] ?? { label: p.status, tone: 'neutral' as const }
                return (
                  <li key={p.id} className="flex items-start justify-between gap-3 border-t border-[#eef0ee] py-2.5 first:border-t-0">
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-bold">{paymentMethods[p.method ?? ''] ?? p.method}</span>
                      <span className="text-xs text-muted">
                        {p.method === 'TRANSFER' ? `${p.bankName ?? 'Banco'} · ref. ${p.reference ?? '—'}` : p.method === 'CASH' && p.tenderedAmount ? `Recibió ${money(p.tenderedAmount)} · cambio ${money(p.changeAmount)}` : clock(p.paidAt)}
                      </span>
                      <Status tone={st.tone}>{st.label}</Status>
                    </span>
                    <span className="tabular font-bold">{money(p.amount)}</span>
                  </li>
                )
              })}
            </ul>
          </Card>
        </div>
      </div>

      <CollectModal open={action === 'collect'} sale={d} onClose={() => setAction(null)} onDone={() => refresh('Saldo cobrado. Si fue por transferencia, confírmala en Transferencias.')} />
      <SupervisorAuth
        open={action === 'cancel'}
        title={`Cancelar ${s.folio}`}
        description={
          <>
            Se reembolsa el efectivo en la caja abierta, se revierten transferencias y vales, y se repone el inventario. <strong>No se puede deshacer.</strong> Si la venta tiene
            devoluciones, primero se cancelan esas.
          </>
        }
        requestType="SALE_CANCEL"
        entityType="SALE"
        entityId={saleId}
        amount={s.total}
        confirmLabel="Autorizar y cancelar la venta"
        danger
        onClose={() => setAction(null)}
        onAuthorized={async (authorizationId, reason) => {
          await saleCancel(saleId, { authorizationId, reason })
          await refresh(`Venta ${s.folio} cancelada.`)
        }}
      />
      <SupervisorAuth
        open={action === 'write-off'}
        title={`Dar por incobrable ${s.folio}`}
        description={<>El saldo de {money(due.toFixed(2))} se registra como pérdida y la venta sale de la bandeja de revisión.</>}
        requestType="RECEIVABLE_WRITE_OFF"
        entityType="SALE"
        entityId={saleId}
        amount={due.toFixed(2)}
        confirmLabel="Autorizar y dar por incobrable"
        onClose={() => setAction(null)}
        onAuthorized={async (authorizationId, reason) => {
          await saleWriteOff(saleId, { authorizationId, reason })
          await refresh('Saldo registrado como incobrable.')
        }}
      />
    </Page>
  )
}

function Totals({ d }: { d: SaleDetail }) {
  const itemDisc = dec(d.itemDiscountTotal)
  const saleDisc = dec(d.saleDiscountTotal)
  return (
    <dl className="m-0 flex flex-col gap-1 border-t border-line pt-3 text-sm">
      <Row label="Subtotal" value={money(d.subtotal)} />
      {!itemDisc.isZero() && <Row label="Descuentos por producto" value={money(itemDisc.negated().toFixed(2))} />}
      {!saleDisc.isZero() && <Row label={`Descuento general${d.discount?.reason ? ` (${d.discount.reason})` : ''}`} value={money(saleDisc.negated().toFixed(2))} />}
      <div className="flex justify-between pt-1 text-base font-extrabold">
        <dt>Total</dt>
        <dd className="tabular m-0">{money(d.sale?.total)}</dd>
      </div>
      {d.discount?.authorizationId && (
        <p className="m-0 pt-1">
          <Pill tone="neutral">Descuento autorizado con PIN de supervisor</Pill>
        </p>
      )}
    </dl>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-ink-2">
      <dt>{label}</dt>
      <dd className="tabular m-0">{value}</dd>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[18px] bg-frame px-3.5 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular m-0 text-lg font-extrabold">{value}</dd>
    </div>
  )
}

function CollectModal({ open, sale, onClose, onDone }: { open: boolean; sale: SaleDetail; onClose: () => void; onDone: () => void }) {
  const due = dec(sale.sale?.settlement?.balanceDue)
  const collect = useSaleCollect()
  const [method, setMethod] = useState<'CASH' | 'TRANSFER'>('CASH')
  const [amountText, setAmountText] = useState('')
  const [tenderedText, setTenderedText] = useState('')
  const [bank, setBank] = useState('')
  const [reference, setReference] = useState('')
  const [paymentId, setPaymentId] = useState(() => crypto.randomUUID())
  const amount = parseAmount(amountText || due.toFixed(2))
  const tendered = method === 'CASH' ? parseAmount(tenderedText || amount || '') : null
  const change = amount && tendered ? dec(tendered).minus(dec(amount)) : null
  const valid = amount && dec(amount).greaterThan(0) && !dec(amount).greaterThan(due) && (method === 'TRANSFER' ? bank.trim() && reference.trim() : change && !change.isNegative())

  const close = () => {
    setAmountText('')
    setTenderedText('')
    setBank('')
    setReference('')
    setPaymentId(crypto.randomUUID())
    collect.reset()
    onClose()
  }

  return (
    <Modal open={open} title={`Cobrar saldo de ${sale.sale?.folio}`} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          collect.mutate(
            {
              id: sale.sale!.id!,
              data:
                method === 'CASH'
                  ? { id: paymentId, method, amount: amount!, tenderedAmount: tendered!, changeAmount: change!.toFixed(2) }
                  : { id: paymentId, method, amount: amount!, bankName: bank.trim(), reference: reference.trim() },
            },
            {
              onSuccess: () => {
                close()
                onDone()
              },
            },
          )
        }}
      >
        <p className="m-0 text-sm text-ink-2">Saldo pendiente: {money(due.toFixed(2))}. El efectivo entra a la caja abierta.</p>
        <Segmented
          label="Forma de pago"
          value={method}
          onChange={setMethod}
          options={[
            ['CASH', 'Efectivo'],
            ['TRANSFER', 'Transferencia'],
          ]}
        />
        <Field label="Importe" htmlFor="c-amount" error={amountText && !amount ? 'Importe no válido' : amount && dec(amount).greaterThan(due) ? 'No puede ser mayor que el saldo' : undefined}>
          <input id="c-amount" inputMode="decimal" placeholder={due.toFixed(2)} value={amountText} onChange={(e) => setAmountText(e.target.value)} className={cx(inputClass, 'tabular font-bold')} />
        </Field>
        {method === 'CASH' ? (
          <Field label="Recibido" htmlFor="c-tendered" hint={change && !change.isNegative() ? `Cambio: ${money(change.toFixed(2))}` : undefined} error={change?.isNegative() ? 'Lo recibido no alcanza' : undefined}>
            <input id="c-tendered" inputMode="decimal" placeholder={amount ?? ''} value={tenderedText} onChange={(e) => setTenderedText(e.target.value)} className={cx(inputClass, 'tabular')} />
          </Field>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Banco" htmlFor="c-bank">
              <input id="c-bank" value={bank} onChange={(e) => setBank(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Referencia" htmlFor="c-ref">
              <input id="c-ref" value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} />
            </Field>
          </div>
        )}
        {!!collect.error && <Notice>{errorMessage(collect.error)}</Notice>}
        <Button type="submit" busy={collect.isPending} disabled={!valid}>
          Registrar cobro de {money(amount)}
        </Button>
      </form>
    </Modal>
  )
}
