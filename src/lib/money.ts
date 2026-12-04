import Decimal from 'decimal.js'

/** El API manda importes como texto ("150.00"); nunca se pasan por number para sumar. */
export type Amount = string | number | null | undefined

export function dec(value: Amount): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0)
  return new Decimal(value)
}

const mxn = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** "$31,940.00"; con `signed`, "+$500.00" o "−$5,000.00". */
export function money(value: Amount, opts: { signed?: boolean } = {}): string {
  const d = dec(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  const text = `$${mxn.format(d.abs().toNumber())}`
  if (d.isNegative()) return `−${text}`
  return opts.signed && d.greaterThan(0) ? `+${text}` : text
}

/** Separa pesos y centavos para mostrar los centavos en gris: ["$31,940", ".00"]. */
export function moneyParts(value: Amount): [string, string] {
  const text = money(value)
  const i = text.lastIndexOf('.')
  return [text.slice(0, i), text.slice(i)]
}

/** Convierte lo que se escribe en un campo ("$1,240.5") al texto que espera el API ("1240.50"). */
export function parseAmount(input: string): string | null {
  const clean = input.replace(/[$,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  return new Decimal(clean).toFixed(2)
}
