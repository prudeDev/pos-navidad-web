/** Todo el negocio opera en la hora del centro de México, igual que el API. */
export const BUSINESS_ZONE = 'America/Mexico_City'
/** Desfase fijo de la zona del negocio (México no usa horario de verano desde 2022). */
export const BUSINESS_OFFSET = '-06:00'

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const timeFormat = new Intl.DateTimeFormat('es-MX', { timeZone: BUSINESS_ZONE, hour: '2-digit', minute: '2-digit', hour12: false })
const weekday = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'short' })

/** Fecha de negocio "2026-12-04" de un instante. */
export function businessDay(at: Date = new Date()): string {
  return dayFormat.format(at)
}

/** Suma días a una fecha "AAAA-MM-DD" sin pasar por zonas horarias. */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** "VIE" para "2026-12-04". */
export function weekdayLabel(day: string): string {
  return weekday.format(new Date(`${day}T12:00:00Z`)).replace('.', '').toUpperCase()
}

export function clock(iso: string | null | undefined): string {
  return iso ? timeFormat.format(new Date(iso)) : '—'
}

/** "hace 3 min", "hace 2 h 41 min". */
export function ago(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return 'sin registro'
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (minutes < 1) return 'hace un momento'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `hace ${hours} h ${minutes % 60} min` : `hace ${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'hace 1 día' : `hace ${days} días`
}

export function greeting(at: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: BUSINESS_ZONE, hour: 'numeric', hour12: false }).format(at))
  if (hour < 12) return 'Buenos días'
  if (hour < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Días que faltan para Nochebuena (24 de diciembre) desde una fecha de negocio; 0 ese mismo día. */
export function daysToChristmasEve(day: string = businessDay()): number {
  const year = Number(day.slice(0, 4))
  let target = `${year}-12-24`
  if (day > target) target = `${year + 1}-12-24`
  return Math.round((Date.parse(`${target}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000)
}

const longDay = new Intl.DateTimeFormat('es-MX', { timeZone: BUSINESS_ZONE, weekday: 'long', day: 'numeric', month: 'long' })

/** "Martes 8 de diciembre", en la hora del negocio. */
export function longDate(at: Date = new Date()): string {
  const text = longDay.format(at).replace(',', '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Tiempo transcurrido como reloj "13:31:47" (las horas pueden pasar de 24). */
export function elapsedClock(fromIso: string | null | undefined, now: number = Date.now()): string {
  if (!fromIso) return '—'
  const total = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
}

const shortDay = new Intl.DateTimeFormat('es-MX', { timeZone: BUSINESS_ZONE, day: 'numeric', month: 'short', year: 'numeric' })

/** "8 dic 2026" para mostrar en pantalla; para comparar o mandar al API usa businessDay. */
export function shortDate(iso: string | null | undefined): string {
  return iso ? shortDay.format(new Date(iso)).replace(/\./g, '') : '—'
}
