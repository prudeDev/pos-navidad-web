import { useState } from 'react'
import { useCatalogSearch } from '@/api/generated/catalog-controller/catalog-controller'
import type { PurchaseRequest, PurchaseView } from '@/api/generated/model'
import { usePurchaseSuppliers } from '@/api/generated/purchase-controller/purchase-controller'
import { errorMessage } from '@/api/http'
import { cx } from '@/lib/cx'
import { BUSINESS_OFFSET, businessDay } from '@/lib/dates'
import { dec, money, parseAmount } from '@/lib/money'
import { Button, Card, CardTitle, Field, inputClass, Notice, selectClass } from './ui'

type Line = {
  key: string
  presentationId: string
  productName: string
  presentationName: string
  unit: string
  factor: string
  quantity: string
  unitCost: string
}

type Props = {
  initial?: PurchaseView
  busy: boolean
  error: unknown
  submitLabel: string
  onSubmit: (data: PurchaseRequest) => void
}

/** Captura de una compra: proveedor, fecha y partidas por presentación con su costo. */
export function PurchaseEditor({ initial, busy, error, submitLabel, onSubmit }: Props) {
  const suppliers = usePurchaseSuppliers()
  const [supplierId, setSupplierId] = useState(initial?.supplierId ?? '')
  const [date, setDate] = useState(initial?.purchasedAt ? businessDay(new Date(initial.purchasedAt)) : businessDay())
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [lines, setLines] = useState<Line[]>(
    () =>
      initial?.items?.map((i) => ({
        key: i.id ?? crypto.randomUUID(),
        presentationId: i.presentationId!,
        productName: i.productName ?? '',
        presentationName: i.presentationName ?? '',
        unit: '',
        factor: i.factor ?? '1',
        quantity: dec(i.quantity).toString(),
        unitCost: i.unitCost ?? '',
      })) ?? [],
  )

  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const lineValid = (l: Line) => /^\d+(\.\d+)?$/.test(l.quantity) && dec(l.quantity).greaterThan(0) && !!parseAmount(l.unitCost)
  const total = lines.reduce((sum, l) => (lineValid(l) ? sum.plus(dec(l.quantity).times(dec(parseAmount(l.unitCost)!))) : sum), dec(0))
  const valid = lines.length > 0 && lines.every(lineValid)

  return (
    <form
      className="flex flex-wrap items-start gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        onSubmit({
          supplierId: supplierId || undefined,
          purchasedAt: `${date}T12:00:00${BUSINESS_OFFSET}`,
          notes: notes.trim() || undefined,
          items: lines.map((l) => ({ presentationId: l.presentationId, quantity: l.quantity, unitCost: parseAmount(l.unitCost)! })),
        })
      }}
    >
      <Card className="flex min-w-0 flex-[3_1_560px] flex-col gap-3">
        <CardTitle title="Partidas" subtitle="Lo que llegó, en la presentación en que se compró" />
        <ProductPicker
          onPick={(line) =>
            setLines((ls) => (ls.some((l) => l.presentationId === line.presentationId) ? ls : [...ls, { ...line, key: crypto.randomUUID(), quantity: '', unitCost: line.unitCost }]))
          }
        />
        {lines.length === 0 ? (
          <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">Busca un producto para agregar la primera partida.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-semibold">Producto</th>
                  <th className="w-28 p-2 font-semibold">Cantidad</th>
                  <th className="w-36 p-2 font-semibold">Costo unitario</th>
                  <th className="p-2 text-right font-semibold">Importe</th>
                  <th className="w-10 py-2 pl-2" />
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const cost = parseAmount(l.unitCost)
                  const amount = lineValid(l) ? dec(l.quantity).times(dec(cost!)) : null
                  return (
                    <tr key={l.key} className="border-t border-[#eef0ee] align-top">
                      <td className="py-2.5 pr-2">
                        <span className="flex flex-col">
                          <span className="font-bold">{l.productName}</span>
                          <span className="text-xs text-muted">
                            {l.presentationName}
                            {dec(l.factor).greaterThan(1) ? ` · ${dec(l.factor).toString()} por presentación` : ''}
                          </span>
                        </span>
                      </td>
                      <td className="p-2">
                        <label className="sr-only" htmlFor={`q-${l.key}`}>
                          Cantidad de {l.productName}
                        </label>
                        <input id={`q-${l.key}`} inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} className={cx(inputClass, 'tabular h-10 px-3')} />
                      </td>
                      <td className="p-2">
                        <label className="sr-only" htmlFor={`c-${l.key}`}>
                          Costo de {l.productName}
                        </label>
                        <input id={`c-${l.key}`} inputMode="decimal" placeholder="$0.00" value={l.unitCost} onChange={(e) => update(l.key, { unitCost: e.target.value })} className={cx(inputClass, 'tabular h-10 px-3')} />
                      </td>
                      <td className="tabular p-2 pt-4 text-right font-bold">{amount ? money(amount.toFixed(2)) : '—'}</td>
                      <td className="py-2 pl-2">
                        <button
                          type="button"
                          aria-label={`Quitar ${l.productName}`}
                          onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                          className="mt-1.5 flex size-8 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-red-soft hover:text-red-ink"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-between border-t border-line pt-3 text-base font-extrabold">
          <span>Total</span>
          <span className="tabular">{money(total.toFixed(2))}</span>
        </div>
      </Card>

      <Card className="flex flex-[2_1_300px] flex-col gap-3.5">
        <CardTitle title="Datos de la compra" />
        <Field label="Proveedor" htmlFor="pu-supplier">
          <select id="pu-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={selectClass}>
            <option value="">Sin proveedor</option>
            {suppliers.data
              ?.filter((s) => s.active || s.id === supplierId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Fecha de compra" htmlFor="pu-date">
          <input id="pu-date" type="date" max={businessDay()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Notas" htmlFor="pu-notes" hint="Número de factura o remisión, condiciones, etc.">
          <input id="pu-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        {!!error && <Notice>{errorMessage(error)}</Notice>}
        <Button type="submit" busy={busy} disabled={!valid}>
          {submitLabel}
        </Button>
        <p className="m-0 text-xs text-muted">Se guarda como borrador. El inventario y el costo cambian hasta que confirmes la recepción.</p>
      </Card>
    </form>
  )
}

function ProductPicker({ onPick }: { onPick: (line: Omit<Line, 'key' | 'quantity'>) => void }) {
  const [q, setQ] = useState('')
  const term = q.trim()
  const results = useCatalogSearch({ q: term, active: true, size: 8 }, { query: { enabled: term.length >= 2 } })
  const options = (results.data?.content ?? []).flatMap((p) =>
    (p.presentations ?? [])
      .filter((x) => x.active && x.purchaseEnabled)
      .map((x) => ({
        presentationId: x.id!,
        productName: p.name ?? '',
        presentationName: x.name ?? '',
        unit: p.baseUnit?.abbreviation ?? '',
        factor: x.factorToBase ?? '1',
        // Propone el último costo conocido, convertido a la presentación.
        unitCost: p.currentCostBase ? dec(p.currentCostBase).times(dec(x.factorToBase ?? '1')).toFixed(2) : '',
      })),
  )
  return (
    <div className="relative">
      <label htmlFor="pu-search" className="sr-only">
        Buscar producto para agregar
      </label>
      <input id="pu-search" type="search" autoComplete="off" placeholder="Buscar producto por nombre o código…" value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputClass, 'h-11')} />
      {term.length >= 2 && (
        <ul role="listbox" aria-label="Resultados" className="absolute top-12 right-0 left-0 z-10 m-0 max-h-72 list-none overflow-y-auto rounded-2xl bg-white p-1.5 shadow-lg ring-1 ring-line">
          {results.isFetching && options.length === 0 ? (
            <li className="p-3 text-sm text-muted">Buscando…</li>
          ) : options.length === 0 ? (
            <li className="p-3 text-sm text-muted">Sin productos que se compren con ese nombre.</li>
          ) : (
            options.map((o) => (
              <li key={o.presentationId} role="option" aria-selected="false">
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-frame"
                  onClick={() => {
                    onPick(o)
                    setQ('')
                  }}
                >
                  <span className="flex flex-col">
                    <span className="font-semibold">{o.productName}</span>
                    <span className="text-xs text-muted">
                      {o.presentationName}
                      {dec(o.factor).greaterThan(1) ? ` · ${dec(o.factor).toString()} ${o.unit}` : ''}
                    </span>
                  </span>
                  {o.unitCost && <span className="tabular text-xs text-muted">último costo {money(o.unitCost)}</span>}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
