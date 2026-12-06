import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useCatalogGet } from '@/api/generated/catalog-controller/catalog-controller'
import { useInventoryAdjust, useInventoryMovements, useInventoryStock } from '@/api/generated/inventory-controller/inventory-controller'
import type { ProductView } from '@/api/generated/model'
import { errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Button, Card, CardTitle, Field, inputClass, Notice, Skeleton } from '@/components/ui'
import { cx } from '@/lib/cx'
import { businessDay, clock } from '@/lib/dates'
import { inventoryMovements } from '@/lib/labels'
import { dec } from '@/lib/money'

export const Route = createFileRoute('/_app/inventario/$productId')({ component: ProductStockPage })

function ProductStockPage() {
  const { productId } = Route.useParams()
  const product = useCatalogGet(productId)
  const movements = useInventoryMovements(productId, { limit: 200 })
  const canAdjust = useCan('INVENTORY_ADJUST')
  const p = product.data
  const rows = movements.data ?? []
  // La existencia viene del saldo, no de los movimientos: es la misma que ven ventas y compras.
  const stock = useInventoryStock({ q: p?.internalCode, size: 10 }, { query: { enabled: !!p?.internalCode } })
  const current = dec(stock.data?.content?.find((x) => x.productId === productId)?.quantityBase ?? 0)
  const unit = p?.baseUnit?.abbreviation ?? ''

  if (product.isPending || (p?.controlsInventory && stock.isPending)) return <Page title="Inventario">{<Skeleton className="h-96 rounded-3xl" />}</Page>
  if (product.error || !p) return <Page title="Inventario">{<Notice>{errorMessage(product.error)}</Notice>}</Page>

  const below = p.minimumStock && current.lessThan(dec(p.minimumStock))
  return (
    <Page
      title={p.name}
      subtitle={`${p.internalCode} · inventario en ${p.baseUnit?.name?.toLowerCase()}`}
      actions={
        <>
          <Link to="/inventario" className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
            ← Inventario
          </Link>
          <Link to="/catalogo/$productId" params={{ productId }} className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
            Ver en catálogo
          </Link>
        </>
      }
    >
      {!p.controlsInventory && <Notice tone="warn">Este producto no lleva inventario. Actívalo en el catálogo para registrar existencias.</Notice>}
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex flex-[2_1_300px] flex-col gap-5">
          <Card className="flex flex-col gap-3">
            <CardTitle title="Existencia" subtitle={p.minimumStock ? `Mínimo: ${dec(p.minimumStock).toString()} ${unit}` : 'Sin mínimo definido'} />
            <div className={cx('flex items-baseline gap-2 rounded-[18px] p-[18px]', current.isNegative() ? 'bg-red-soft text-red-ink' : below ? 'bg-amber-soft text-amber-ink' : 'bg-pine text-white')}>
              <span className="tabular text-[40px] leading-none font-extrabold">{current.toString()}</span>
              <span className="text-base font-semibold opacity-90">{unit}</span>
            </div>
            {current.isNegative() && <p className="m-0 text-sm text-red-ink">Se vendió más de lo registrado. Cuenta lo que hay y ajusta la diferencia.</p>}
          </Card>
          {canAdjust && p.controlsInventory && <AdjustForm product={p} current={current.toString()} />}
        </div>
        <Card className="flex min-w-0 flex-[3_1_480px] flex-col gap-2.5">
          <CardTitle title="Movimientos" subtitle="Los últimos 200, del más reciente al más antiguo" />
          {movements.isPending ? (
            <Skeleton className="h-64" />
          ) : movements.error ? (
            <Notice>{errorMessage(movements.error)}</Notice>
          ) : rows.length === 0 ? (
            <p className="m-0 text-sm text-muted">Todavía no hay movimientos.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-2 pr-2 font-semibold">Fecha</th>
                    <th className="p-2 font-semibold">Movimiento</th>
                    <th className="p-2 text-right font-semibold">Cantidad</th>
                    <th className="py-2 pl-2 text-right font-semibold">Existencia</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => {
                    const q = dec(m.quantityBase)
                    return (
                      <tr key={m.id} className="border-t border-[#eef0ee] align-top">
                        <td className="tabular py-2.5 pr-2 whitespace-nowrap text-ink-2">
                          {businessDay(new Date(m.createdAt!))} {clock(m.createdAt)}
                        </td>
                        <td className="p-2">
                          <span className="flex flex-col">
                            <span className="font-semibold">{inventoryMovements[m.movementType ?? ''] ?? m.movementType}</span>
                            {m.notes && <span className="max-w-[340px] text-xs text-muted">{m.notes}</span>}
                            {m.sourceType === 'PURCHASE' && m.sourceId && (
                              <Link to="/compras/$purchaseId" params={{ purchaseId: m.sourceId }} className="text-xs font-bold text-pine underline-offset-2 hover:underline">
                                Ver compra
                              </Link>
                            )}
                          </span>
                        </td>
                        <td className={cx('tabular p-2 text-right font-bold', q.isNegative() ? 'text-red-ink' : 'text-pine')}>
                          {q.isNegative() ? '−' : '+'}
                          {q.abs().toString()}
                        </td>
                        <td className="tabular py-2.5 pl-2 text-right text-ink-2">{dec(m.balanceAfter).toString()}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </Page>
  )
}

type Kind = 'count' | 'in' | 'out'

function AdjustForm({ product, current }: { product: ProductView; current: string }) {
  const queryClient = useQueryClient()
  const adjust = useInventoryAdjust()
  const [kind, setKind] = useState<Kind>('count')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [key, setKey] = useState(() => crypto.randomUUID())
  const [done, setDone] = useState<string | null>(null)
  const unit = product.baseUnit?.abbreviation ?? ''
  const precision = product.baseUnit?.decimalPrecision ?? 0
  const valid = new RegExp(precision > 0 ? `^\\d+(\\.\\d{1,${precision}})?$` : '^\\d+$').test(amount.trim())
  // "Conteo" pide lo que hay físicamente y calcula la diferencia contra el sistema.
  const delta = !valid ? null : kind === 'count' ? dec(amount).minus(dec(current)) : kind === 'in' ? dec(amount) : dec(amount).negated()
  const ready = delta && !delta.isZero() && reason.trim()

  return (
    <Card className="flex flex-col gap-3.5">
      <CardTitle title="Ajustar existencia" subtitle="Queda registrado con tu usuario y el motivo" />
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready) return
          adjust.mutate(
            { data: { productId: product.id!, quantityBase: delta.toString(), initial: false, reason: reason.trim(), idempotencyKey: key } },
            {
              onSuccess: async (r) => {
                setDone(`Ajuste registrado. Existencia: ${dec(r.balanceAfter).toString()} ${unit}.`)
                setAmount('')
                setReason('')
                setKey(crypto.randomUUID())
                await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('/inventory') })
              },
            },
          )
        }}
      >
        <Segmented
          label="Tipo"
          value={kind}
          onChange={(v) => {
            setKind(v)
            setDone(null)
          }}
          options={[
            ['count', 'Conteo físico'],
            ['in', 'Entrada'],
            ['out', 'Salida'],
          ]}
        />
        <Field
          label={kind === 'count' ? `¿Cuánto hay? (${unit})` : `Cantidad (${unit})`}
          htmlFor="adj-qty"
          hint={delta && !delta.isZero() ? `${delta.isNegative() ? 'Se restan' : 'Se suman'} ${delta.abs().toString()} ${unit}` : kind === 'count' ? `El sistema dice ${current} ${unit}` : undefined}
          error={amount && !valid ? (precision > 0 ? `Hasta ${precision} decimales` : 'Solo números enteros') : delta?.isZero() && kind === 'count' ? 'Coincide con el sistema: no hay nada que ajustar' : undefined}
        >
          <input id="adj-qty" inputMode="decimal" value={amount} onChange={(e) => (setAmount(e.target.value), setDone(null))} className={cx(inputClass, 'tabular')} />
        </Field>
        <Field label="Motivo" htmlFor="adj-reason" hint="Por ejemplo: conteo del 5 de diciembre, piezas rotas, regalo a cliente.">
          <input id="adj-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} />
        </Field>
        {!!adjust.error && <Notice>{errorMessage(adjust.error)}</Notice>}
        {done && <Notice tone="ok">{done}</Notice>}
        <Button type="submit" busy={adjust.isPending} disabled={!ready}>
          Registrar ajuste
        </Button>
      </form>
    </Card>
  )
}
