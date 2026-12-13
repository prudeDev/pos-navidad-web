import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { catalogCreate, catalogUploadImage, useCatalogCategories, useCatalogUnits } from '@/api/generated/catalog-controller/catalog-controller'
import { errorMessage } from '@/api/http'
import { session } from '@/auth/session'
import { BarcodeScanner } from '@/components/BarcodeScanner'
import { Icon } from '@/components/icons'
import { ImagePicker } from '@/components/ImagePicker'
import { Page } from '@/components/Page'
import { Button, Card, Field, inputClass, Notice, selectClass } from '@/components/ui'
import { cx } from '@/lib/cx'
import { prepareImage } from '@/lib/image'
import { parseAmount } from '@/lib/money'

export const Route = createFileRoute('/_app/catalogo/nuevo')({
  beforeLoad: () => {
    if (!session.can('CATALOG_MANAGE')) throw redirect({ to: '/catalogo' })
  },
  component: NewProductPage,
})

const BARCODE = /^[A-Za-z0-9-]*$/
const CODE = /^[A-Za-z0-9._-]*$/

/**
 * Alta de producto en un solo formulario: lo que se vende por pieza queda listo al guardar. Las
 * presentaciones adicionales (docena, caja…) se agregan después, desde el producto, si hacen falta.
 */
function NewProductPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const categories = useCatalogCategories()
  const units = useCatalogUnits({ query: { staleTime: Infinity } })
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [barcode, setBarcode] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [unit, setUnit] = useState('PIECE')
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [controls, setControls] = useState(true)
  const [minimum, setMinimum] = useState('1')
  const [image, setImage] = useState<File | null>(null)
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [savedName, setSavedName] = useState<string | null>(null)

  const parsedPrice = parseAmount(price)
  const minimumValid = !controls || /^\d+(\.\d+)?$/.test(minimum)
  const valid = !!name.trim() && !!parsedPrice && BARCODE.test(barcode) && CODE.test(code) && minimumValid

  const reset = () => {
    setName('')
    setPrice('')
    setBarcode('')
    setCode('')
    setDescription('')
    setMinimum('1')
    setImage(null)
  }

  const save = async (another: boolean) => {
    if (!valid || saving) return
    setSaving(true)
    setError(null)
    try {
      const product = await catalogCreate({
        name: name.trim(),
        basePrice: parsedPrice!,
        barcode: barcode.trim() || undefined,
        categoryId: categoryId || undefined,
        baseUnitCode: unit,
        internalCode: code.trim() || undefined,
        description: description.trim() || undefined,
        controlsInventory: controls,
        minimumStock: controls ? minimum : undefined,
      })
      if (image) {
        try {
          await catalogUploadImage(product.id!, { file: await prepareImage(image) })
        } catch (e) {
          // El producto ya quedó; la foto se puede volver a subir desde su ficha.
          await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('/products') })
          setError(new Error(`Se guardó «${product.name}», pero no la foto: ${errorMessage(e)}`))
          return
        }
      }
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('/products') })
      if (another) {
        setSavedName(product.name ?? name)
        reset()
        document.getElementById('n-name')?.focus()
      } else {
        await navigate({ to: '/catalogo' })
      }
    } catch (e) {
      setError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Page
      title="Nuevo producto"
      subtitle="Llena lo básico y guarda; los celulares lo reciben en su próxima sincronización"
      actions={
        <Link to="/catalogo" className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
          ← Catálogo
        </Link>
      }
    >
      <form
        className="flex flex-wrap items-start gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save(false)
        }}
      >
        <Card className="flex min-w-0 flex-[3_1_520px] flex-col gap-4">
          <Field label="Nombre" htmlFor="n-name">
            <input id="n-name" maxLength={180} value={name} onChange={(e) => (setSavedName(null), setName(e.target.value))} className={inputClass} autoFocus placeholder="Por ejemplo: Esfera roja 8 cm" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Precio" htmlFor="n-price" error={price && !parsedPrice ? 'Importe no válido' : undefined}>
              <input id="n-price" inputMode="decimal" placeholder="$0.00" value={price} onChange={(e) => setPrice(e.target.value)} className={cx(inputClass, 'tabular')} />
            </Field>
            <Field label="Código de barras" htmlFor="n-barcode" hint="Escanéalo con el lector o con la cámara" error={BARCODE.test(barcode) ? undefined : 'Solo letras, números y guion'}>
              <div className="flex gap-2">
                <input
                  id="n-barcode"
                  maxLength={100}
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value.trim())}
                  // El lector USB termina con Enter: no debe guardar el formulario a medias.
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), document.getElementById('n-cat')?.focus())}
                  className={cx(inputClass, 'font-mono')}
                />
                <Button type="button" variant="soft" className="h-11 shrink-0 px-4" onClick={() => setScanning(true)} aria-label="Escanear con la cámara">
                  <Icon name="scan" size={18} />
                </Button>
              </div>
            </Field>
            <Field label="Categoría" htmlFor="n-cat">
              <select id="n-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={selectClass}>
                <option value="">Sin categoría</option>
                {categories.data
                  ?.filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Se vende por" htmlFor="n-unit" hint="No se puede cambiar después">
              <select id="n-unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={selectClass}>
                {(units.data ?? [{ code: 'PIECE', name: 'Pieza' }]).map((u) => (
                  <option key={u.code} value={u.code}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Descripción (opcional)" htmlFor="n-desc">
            <input id="n-desc" value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={controls} onChange={(e) => setControls(e.target.checked)} className="size-4 accent-[var(--color-pine)]" />
              Llevar inventario
            </label>
            {controls && (
              <div className="w-48">
                <Field label="Avisar cuando queden" htmlFor="n-min" error={minimumValid ? undefined : 'Escribe una cantidad'}>
                  <input id="n-min" inputMode="decimal" value={minimum} onChange={(e) => setMinimum(e.target.value)} className={cx(inputClass, 'tabular')} />
                </Field>
              </div>
            )}
          </div>
          <Field label="Código interno (opcional)" htmlFor="n-code" hint="Vacío: se asigna NAV-000123" error={CODE.test(code) ? undefined : 'Solo letras, números, punto, guion y guion bajo'}>
            <input id="n-code" maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} className={cx(inputClass, 'max-w-60')} />
          </Field>
        </Card>
        <Card className="flex flex-[2_1_300px] flex-col gap-4">
          <h2 className="m-0 text-base font-bold">Foto</h2>
          <ImagePicker file={image} onChange={setImage} />
          {!!error && <Notice>{errorMessage(error) === 'Ocurrió un error inesperado.' && error instanceof Error ? error.message : errorMessage(error)}</Notice>}
          {savedName && <Notice tone="ok">Se guardó «{savedName}». Ya puedes capturar el siguiente.</Notice>}
          <Button type="submit" busy={saving} disabled={!valid}>
            Guardar producto
          </Button>
          <Button type="button" variant="soft" disabled={!valid || saving} onClick={() => void save(true)}>
            Guardar y agregar otro
          </Button>
        </Card>
      </form>
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onScan={setBarcode} />
    </Page>
  )
}
