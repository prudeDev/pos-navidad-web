import { useEffect, useId, useMemo } from 'react'
import { Icon } from '@/components/icons'

/** Elige una foto (JPG o PNG) y la muestra; el API la reduce al guardarla. */
export function ImagePicker({ file, currentUrl, onChange, onRemove }: { file: File | null; currentUrl?: string | null; onChange: (file: File | null) => void; onRemove?: () => void }) {
  const id = useId()
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])
  const shown = preview ?? currentUrl ?? null

  return (
    <div className="flex items-center gap-4">
      <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-[18px] bg-frame text-muted">
        {shown ? <img src={shown} alt="Foto del producto" className="size-full object-cover" /> : <Icon name="camera" size={28} />}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <label htmlFor={id} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-soft px-4 text-sm font-bold text-ink hover:bg-line">
          <Icon name="upload" size={16} />
          {shown ? 'Cambiar foto' : 'Subir foto'}
        </label>
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null
            e.target.value = ''
            if (f) onChange(f)
          }}
        />
        {file ? (
          <button type="button" className="cursor-pointer text-xs font-bold text-muted hover:text-ink" onClick={() => onChange(null)}>
            Quitar
          </button>
        ) : (
          currentUrl &&
          onRemove && (
            <button type="button" className="cursor-pointer text-xs font-bold text-muted hover:text-red-ink" onClick={onRemove}>
              Quitar foto
            </button>
          )
        )}
        <span className="text-xs text-muted">JPG o PNG, hasta 10 MB. Es la que se ve en los celulares.</span>
      </div>
    </div>
  )
}
