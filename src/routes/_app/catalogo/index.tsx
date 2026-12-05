import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import {
  getCatalogCategoriesQueryKey,
  useCatalogCategories,
  useCatalogCreate,
  useCatalogCreateCategory,
  useCatalogSearch,
  useCatalogUnits,
  useCatalogUpdateCategory,
} from '@/api/generated/catalog-controller/catalog-controller'
import type { CategoryView } from '@/api/generated/model'
import { errorMessage } from '@/api/http'
import { useCan } from '@/auth/useSession'
import { Page } from '@/components/Page'
import { Segmented } from '@/components/Segmented'
import { Button, Card, CardTitle, Field, inputClass, Modal, Notice, Pill, selectClass, Skeleton } from '@/components/ui'
import { cx } from '@/lib/cx'
import { money, parseAmount } from '@/lib/money'

const search = z.object({
  q: z.string().optional(),
  categoria: z.string().optional(),
  estado: z.enum(['activos', 'inactivos', 'todos']).optional(),
  pagina: z.number().int().min(0).optional(),
})
type Search = z.infer<typeof search>

export const Route = createFileRoute('/_app/catalogo/')({ validateSearch: search, component: CatalogPage })

const PAGE_SIZE = 25

function CatalogPage() {
  const s = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const canManage = useCan('CATALOG_MANAGE')
  const estado = s.estado ?? 'activos'
  const page = s.pagina ?? 0
  const [q, setQ] = useState(s.q ?? '')
  const [creating, setCreating] = useState(false)
  const categories = useCatalogCategories()
  const set = (patch: Partial<Search>) => navigate({ search: (prev) => ({ ...prev, pagina: undefined, ...patch }), replace: true })

  useEffect(() => {
    const t = setTimeout(() => {
      if ((s.q ?? '') !== q.trim()) void set({ q: q.trim() || undefined })
    }, 300)
    return () => clearTimeout(t)
  })

  const products = useCatalogSearch(
    { q: s.q || undefined, categoryId: s.categoria || undefined, active: estado === 'todos' ? undefined : estado === 'activos', page, size: PAGE_SIZE },
    { query: { placeholderData: keepPreviousData } },
  )
  const rows = products.data?.content ?? []
  const pages = products.data?.totalPages ?? 0
  const categoryName = (id?: string) => categories.data?.find((c) => c.id === id)?.name

  return (
    <Page
      title="Catálogo"
      subtitle="Productos, presentaciones y precios que ven los celulares"
      actions={canManage && <Button onClick={() => setCreating(true)}>+ Nuevo producto</Button>}
    >
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-5">
          <Card as="div" className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-[220px] flex-[1_1_220px] flex-col gap-1.5">
              <label htmlFor="q" className="text-[13px] font-bold text-ink-2">
                Buscar
              </label>
              <input id="q" type="search" placeholder="Nombre o código" value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputClass, 'h-11')} />
            </div>
            <div className="flex min-w-[180px] flex-col gap-1.5">
              <label htmlFor="cat" className="text-[13px] font-bold text-ink-2">
                Categoría
              </label>
              <select id="cat" value={s.categoria ?? ''} onChange={(e) => set({ categoria: e.target.value || undefined })} className={selectClass}>
                <option value="">Todas</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Segmented
              label="Estado"
              value={estado}
              onChange={(v) => set({ estado: v === 'activos' ? undefined : v })}
              options={[
                ['activos', 'Activos'],
                ['inactivos', 'Inactivos'],
                ['todos', 'Todos'],
              ]}
            />
          </Card>

          <Card className="flex min-w-0 flex-col gap-2.5" aria-label="Productos">
            <h2 className="m-0 text-base font-bold">{products.isPending ? 'Buscando…' : `${products.data?.totalElements ?? 0} productos`}</h2>
            {products.isPending ? (
              <Skeleton className="h-72" />
            ) : products.error ? (
              <Notice>{errorMessage(products.error)}</Notice>
            ) : rows.length === 0 ? (
              <p className="m-0 rounded-[18px] bg-frame p-5 text-sm text-muted">{s.q || s.categoria ? 'No hay productos con estos filtros.' : 'Todavía no hay productos. Da de alta el primero.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="py-2 pr-2 font-semibold">Producto</th>
                      <th className="p-2 font-semibold">Categoría</th>
                      <th className="p-2 font-semibold">Presentaciones</th>
                      <th className="py-2 pl-2 text-right font-semibold">Precio base</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => {
                      const base = p.presentations?.find((x) => x.base)
                      return (
                        <tr key={p.id} className="border-t border-[#eef0ee] hover:bg-frame">
                          <td className="py-2.5 pr-2">
                            <Link to="/catalogo/$productId" params={{ productId: p.id! }} className="flex flex-col text-ink">
                              <span className="font-bold underline-offset-2 hover:underline">
                                {p.name} {!p.active && <Pill tone="neutral">Inactivo</Pill>}
                              </span>
                              <span className="text-xs text-muted">{p.internalCode}</span>
                            </Link>
                          </td>
                          <td className="p-2 text-ink-2">{categoryName(p.categoryId) ?? '—'}</td>
                          <td className="p-2 text-ink-2">
                            {(p.presentations ?? [])
                              .filter((x) => x.active)
                              .map((x) => x.name)
                              .join(', ')}
                          </td>
                          <td className="tabular py-2.5 pl-2 text-right font-bold">
                            {base?.salePrice ? money(base.salePrice) : '—'}
                            <span className="font-normal text-muted"> / {p.baseUnit?.abbreviation}</span>
                          </td>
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
                <Button variant="soft" className="h-9" disabled={page === 0} onClick={() => set({ pagina: page - 1 || undefined })}>
                  Anterior
                </Button>
                <Button variant="soft" className="h-9" disabled={page + 1 >= pages} onClick={() => set({ pagina: page + 1 })}>
                  Siguiente
                </Button>
              </nav>
            )}
          </Card>
        </div>
        <Categories categories={categories.data ?? []} canManage={canManage} />
      </div>
      <CreateProduct open={creating} categories={categories.data ?? []} onClose={() => setCreating(false)} />
    </Page>
  )
}

function Categories({ categories, canManage }: { categories: CategoryView[]; canManage: boolean }) {
  const queryClient = useQueryClient()
  const create = useCatalogCreateCategory()
  const update = useCatalogUpdateCategory()
  const [name, setName] = useState('')
  const refresh = () => queryClient.invalidateQueries({ queryKey: getCatalogCategoriesQueryKey() })
  return (
    <Card className="flex flex-[1_1_260px] flex-col gap-3">
      <CardTitle title="Categorías" subtitle="Para agrupar y filtrar" />
      {canManage && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) create.mutate({ data: { name: name.trim() } }, { onSuccess: async () => (setName(''), await refresh()) })
          }}
        >
          <label htmlFor="new-cat" className="sr-only">
            Nueva categoría
          </label>
          <input id="new-cat" placeholder="Nueva categoría" value={name} onChange={(e) => setName(e.target.value)} className={cx(inputClass, 'h-10 text-sm')} />
          <Button type="submit" className="h-10 px-4" busy={create.isPending} disabled={!name.trim()}>
            Agregar
          </Button>
        </form>
      )}
      {!!(create.error || update.error) && <Notice>{errorMessage(create.error ?? update.error)}</Notice>}
      {categories.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">Sin categorías todavía.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 border-t border-[#eef0ee] py-2 text-sm first:border-t-0">
              <span className={c.active ? 'font-semibold' : 'text-muted line-through'}>{c.name}</span>
              {canManage && (
                <button
                  type="button"
                  className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-bold text-ink-2 hover:bg-soft"
                  onClick={() => update.mutate({ id: c.id!, data: { name: c.name!, parentId: c.parentId, active: !c.active } }, { onSuccess: () => refresh() })}
                >
                  {c.active ? 'Desactivar' : 'Activar'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function CreateProduct({ open, categories, onClose }: { open: boolean; categories: CategoryView[]; onClose: () => void }) {
  const navigate = useNavigate()
  const units = useCatalogUnits({ query: { enabled: open, staleTime: Infinity } })
  const create = useCatalogCreate()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [unit, setUnit] = useState('PIECE')
  const [price, setPrice] = useState('')
  const [controls, setControls] = useState(true)
  const parsedPrice = parseAmount(price)
  const codeValid = /^[A-Za-z0-9._-]*$/.test(code)
  const valid = name.trim() && parsedPrice && codeValid

  const close = () => {
    setName('')
    setCode('')
    setPrice('')
    create.reset()
    onClose()
  }

  return (
    <Modal open={open} title="Nuevo producto" onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          create.mutate(
            {
              data: {
                name: name.trim(),
                internalCode: code.trim() || undefined,
                categoryId: categoryId || undefined,
                baseUnitCode: unit,
                basePrice: parsedPrice!,
                controlsInventory: controls,
              },
            },
            {
              onSuccess: (p) => {
                close()
                void navigate({ to: '/catalogo/$productId', params: { productId: p.id! } })
              },
            },
          )
        }}
      >
        <Field label="Nombre" htmlFor="p-name">
          <input id="p-name" maxLength={180} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Código interno" htmlFor="p-code" hint="Vacío: se asigna NAV-000123" error={codeValid ? undefined : 'Solo letras, números, punto, guion y guion bajo'}>
            <input id="p-code" maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Categoría" htmlFor="p-cat">
            <select id="p-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={selectClass}>
              <option value="">Sin categoría</option>
              {categories
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Unidad base" htmlFor="p-unit" hint="No se puede cambiar después.">
            <select id="p-unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={selectClass}>
              {(units.data ?? [{ code: 'PIECE', name: 'Pieza' }]).map((u) => (
                <option key={u.code} value={u.code}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Precio por unidad base" htmlFor="p-price" error={price && !parsedPrice ? 'Importe no válido' : undefined}>
            <input id="p-price" inputMode="decimal" placeholder="$0.00" value={price} onChange={(e) => setPrice(e.target.value)} className={cx(inputClass, 'tabular')} />
          </Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={controls} onChange={(e) => setControls(e.target.checked)} className="size-4 accent-[var(--color-pine)]" />
          Llevar inventario de este producto
        </label>
        {!!create.error && <Notice>{errorMessage(create.error)}</Notice>}
        <Button type="submit" busy={create.isPending} disabled={!valid}>
          Crear y agregar presentaciones
        </Button>
      </form>
    </Modal>
  )
}
