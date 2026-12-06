import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import type { SupplierView } from '@/api/generated/model'
import {
  getPurchaseSuppliersQueryKey,
  usePurchaseCreateSupplier,
  usePurchaseList,
  usePurchaseSuppliers,
  usePurchaseUpdateSupplier,
} from '@/api/generated/purchase-controller/purchase-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Button, Card, CardTitle, Field, inputClass, Modal, Notice, Skeleton, Status } from '@/components/ui'
import { businessDay } from '@/lib/dates'
import { purchaseStatus } from '@/lib/labels'
import { money } from '@/lib/money'

const search = z.object({
  estado: z.enum(['todas', 'DRAFT', 'RECEIVED', 'CANCELLED']).optional(),
  pagina: z.number().int().min(0).optional(),
})

export const Route = createFileRoute('/_app/compras/')({
  validateSearch: search,
  beforeLoad: () => {
    if (!session.can('PURCHASES_MANAGE')) throw redirect({ to: '/' })
  },
  component: PurchasesPage,
})

const PAGE_SIZE = 25

function PurchasesPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const estado = s.estado ?? 'todas'
  const page = s.pagina ?? 0
  const purchases = usePurchaseList({ status: estado === 'todas' ? undefined : estado, page, size: PAGE_SIZE }, { query: { placeholderData: keepPreviousData } })
  const drafts = usePurchaseList({ status: 'DRAFT', size: 1 })
  const rows = purchases.data?.content ?? []
  const pages = purchases.data?.totalPages ?? 0
  const go = (patch: Partial<z.infer<typeof search>>) => navigate({ search: (p) => ({ ...p, ...patch }), replace: true })

  return (
    <Page
      title="Compras"
      subtitle="Mercancía que llega de los proveedores"
      actions={
        <Link to="/compras/nueva" className="inline-flex h-11 items-center rounded-full bg-pine px-5 text-sm font-bold text-white hover:bg-pine-dark">
          + Nueva compra
        </Link>
      }
    >
      {(drafts.data?.totalElements ?? 0) > 0 && estado !== 'DRAFT' && (
        <Notice tone="warn">
          Hay {drafts.data?.totalElements} {drafts.data?.totalElements === 1 ? 'compra en borrador' : 'compras en borrador'}: su mercancía no entra al inventario hasta que confirmes la recepción.
        </Notice>
      )}
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-5">
          <Card as="div">
            <Segmented
              label="Estado"
              value={estado}
              onChange={(v) => go({ estado: v === 'todas' ? undefined : v, pagina: undefined })}
              options={[
                ['todas', 'Todas'],
                ['DRAFT', 'Borradores'],
                ['RECEIVED', 'Recibidas'],
                ['CANCELLED', 'Canceladas'],
              ]}
            />
          </Card>
          <Card className="flex min-w-0 flex-col gap-2.5" aria-label="Compras">
            <h2 className="m-0 text-base font-bold">{purchases.isPending ? 'Buscando…' : `${purchases.data?.totalElements ?? 0} compras`}</h2>
            {purchases.isPending ? (
              <Skeleton className="h-64" />
            ) : purchases.error ? (
              <Notice>{errorMessage(purchases.error)}</Notice>
            ) : rows.length === 0 ? (
              <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">Todavía no hay compras con este estado.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="py-2 pr-2 font-semibold">Compra</th>
                      <th className="p-2 font-semibold">Fecha</th>
                      <th className="p-2 font-semibold">Estado</th>
                      <th className="p-2 text-right font-semibold">Partidas</th>
                      <th className="py-2 pl-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => {
                      const st = purchaseStatus[p.status ?? ''] ?? { label: p.status, tone: 'neutral' as const }
                      return (
                        <tr key={p.id} className="border-t border-[#eef0ee] hover:bg-frame">
                          <td className="py-2.5 pr-2">
                            <Link to="/compras/$purchaseId" params={{ purchaseId: p.id! }} className="flex flex-col text-ink">
                              <span className="font-bold underline-offset-2 hover:underline">{p.folio}</span>
                              <span className="text-xs text-muted">{p.supplierName ?? 'Sin proveedor'}</span>
                            </Link>
                          </td>
                          <td className="tabular p-2 text-ink-2">{p.purchasedAt ? businessDay(new Date(p.purchasedAt)) : '—'}</td>
                          <td className="p-2">
                            <Status tone={st.tone}>{st.label}</Status>
                          </td>
                          <td className="tabular p-2 text-right text-ink-2">{p.items?.length ?? 0}</td>
                          <td className="tabular py-2.5 pl-2 text-right font-bold">{money(p.total)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <nav aria-label="Páginas" className="flex items-center justify-end gap-2 pt-2">
                <span className="mr-2 text-sm text-muted">
                  Página {page + 1} de {pages}
                </span>
                <Button variant="soft" className="h-9" disabled={page === 0} onClick={() => go({ pagina: page - 1 || undefined })}>
                  Anterior
                </Button>
                <Button variant="soft" className="h-9" disabled={page + 1 >= pages} onClick={() => go({ pagina: page + 1 })}>
                  Siguiente
                </Button>
              </nav>
            )}
          </Card>
        </div>
        <Suppliers />
      </div>
    </Page>
  )
}

function Suppliers() {
  const suppliers = usePurchaseSuppliers()
  const [editing, setEditing] = useState<SupplierView | 'new' | null>(null)
  const list = suppliers.data ?? []
  return (
    <Card className="flex flex-[1_1_280px] flex-col gap-3">
      <CardTitle
        title="Proveedores"
        action={
          <Button variant="soft" className="h-9 px-4" onClick={() => setEditing('new')}>
            + Agregar
          </Button>
        }
      />
      {suppliers.isPending ? (
        <Skeleton className="h-32" />
      ) : list.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">Sin proveedores todavía.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {list.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 border-t border-[#eef0ee] py-2 text-sm first:border-t-0">
              <span className="flex flex-col">
                <span className={s.active ? 'font-semibold' : 'text-muted line-through'}>{s.name}</span>
                {(s.phone || s.email) && <span className="text-xs text-muted">{[s.phone, s.email].filter(Boolean).join(' · ')}</span>}
              </span>
              <button type="button" className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-bold text-ink-2 hover:bg-soft" onClick={() => setEditing(s)}>
                Editar
              </button>
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!editing} title={editing === 'new' ? 'Nuevo proveedor' : `Editar ${editing?.name ?? ''}`} onClose={() => setEditing(null)}>
        {editing && <SupplierForm key={editing === 'new' ? 'new' : editing.id} supplier={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  )
}

function SupplierForm({ supplier, onDone }: { supplier: SupplierView | null; onDone: () => void }) {
  const queryClient = useQueryClient()
  const create = usePurchaseCreateSupplier()
  const update = usePurchaseUpdateSupplier()
  const [name, setName] = useState(supplier?.name ?? '')
  const [phone, setPhone] = useState(supplier?.phone ?? '')
  const [email, setEmail] = useState(supplier?.email ?? '')
  const [taxId, setTaxId] = useState(supplier?.taxId ?? '')
  const [active, setActive] = useState(supplier?.active ?? true)
  const mutation = supplier ? update : create
  const emailValid = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim() || !emailValid) return
        const data = { name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined, taxId: taxId.trim().toUpperCase() || undefined, address: supplier?.address, active }
        const done = { onSuccess: async () => (await queryClient.invalidateQueries({ queryKey: getPurchaseSuppliersQueryKey() }), onDone()) }
        if (supplier) update.mutate({ id: supplier.id!, data }, done)
        else create.mutate({ data }, done)
      }}
    >
      <Field label="Nombre" htmlFor="s-name">
        <input id="s-name" maxLength={180} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Teléfono" htmlFor="s-phone">
          <input id="s-phone" type="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
        </Field>
        <Field label="RFC" htmlFor="s-rfc">
          <input id="s-rfc" maxLength={30} value={taxId} onChange={(e) => setTaxId(e.target.value)} className={inputClass} />
        </Field>
      </div>
      <Field label="Correo" htmlFor="s-email" error={emailValid ? undefined : 'Correo no válido'}>
        <input id="s-email" type="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </Field>
      {supplier && (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-[var(--color-pine)]" />
          Activo (aparece al capturar compras)
        </label>
      )}
      {!!mutation.error && <Notice>{errorMessage(mutation.error)}</Notice>}
      <Button type="submit" busy={mutation.isPending} disabled={!name.trim() || !emailValid}>
        {supplier ? 'Guardar' : 'Agregar proveedor'}
      </Button>
    </form>
  )
}
