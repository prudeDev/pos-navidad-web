import { cx } from '@/lib/cx'

/** Grupo de botones excluyentes en forma de píldora (filtros). */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-none p-0">
      <legend className="mb-1.5 text-[13px] font-bold text-ink-2">{label}</legend>
      <div className="flex gap-1 rounded-full bg-soft p-1">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={cx('h-9 cursor-pointer rounded-full px-3.5 text-sm font-bold whitespace-nowrap', value === v ? 'bg-pine-deep text-white' : 'text-ink-2 hover:bg-line')}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
