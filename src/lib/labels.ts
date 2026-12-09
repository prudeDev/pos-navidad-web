import type { DeviceView, SaleSummary } from '@/api/generated/model'
import { ago } from './dates'
import { dec } from './money'

export function initialsOf(name: string | null | undefined): string {
  return (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

/** Semáforo del celular (§11.8): verde al día, ámbar con ventas sin enviar, rojo sin contacto. */
export function deviceTone(d: DeviceView): { ring: string; label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' } {
  const pending = d.reportedPendingCount ?? 0
  // Si no ha mandado señal de vida pero sí sincronizó, ese es su último contacto.
  const seen = d.lastHeartbeatAt ?? d.lastSyncAt
  switch (d.health) {
    case 'GREEN':
      return { ring: 'var(--color-pine)', tone: 'ok', label: 'Sin pendientes' }
    case 'YELLOW':
      return {
        ring: 'var(--color-amber-ring)',
        tone: 'warn',
        label: pending ? `${pending === 1 ? '1 operación' : `${pending} operaciones`} sin enviar · ${ago(d.oldestPendingAt)}` : seen ? `Último contacto ${ago(seen)}` : 'Todavía no se ha conectado',
      }
    case 'RED':
      return { ring: 'var(--color-red)', tone: 'bad', label: seen ? `Sin contacto ${ago(seen)}` : 'Nunca se ha conectado' }
    default:
      return { ring: 'var(--color-faint)', tone: 'neutral', label: 'Inactivo' }
  }
}

type Tone = 'ok' | 'warn' | 'bad' | 'neutral'

export const paymentMethods: Record<string, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  STORE_CREDIT: 'Vale',
}

export const paymentStatus: Record<string, { label: string; tone: Tone }> = {
  CONFIRMED: { label: 'Confirmado', tone: 'ok' },
  PENDING: { label: 'Por confirmar', tone: 'warn' },
  REJECTED: { label: 'Rechazado', tone: 'bad' },
  REVERSED: { label: 'Revertido', tone: 'neutral' },
}

export const reviewTypes: Record<string, { label: string; help: string }> = {
  NEGATIVE_STOCK: { label: 'Existencia negativa', help: 'Se vendió más de lo que había en inventario. Revisa el conteo y haz un ajuste si hace falta.' },
  RETURN_EXCEEDED: { label: 'Devolución que excede la venta', help: 'Una devolución sin conexión pasó lo vendido. Se resuelve desde la devolución.' },
  LATE_SALE: { label: 'Venta tardía', help: 'La venta llegó después del cierre de su caja. Ya se sumó a ese corte como venta tardía.' },
  REJECTED_OPERATION: { label: 'Operación rechazada', help: 'El servidor rechazó una operación del celular. Revisa el detalle con el vendedor.' },
  REVOKED_DEVICE: { label: 'Celular dado de baja', help: 'Llegaron operaciones de un celular retirado o bloqueado. Se registraron para que el corte cuadre.' },
  CLOCK_SKEW: { label: 'Reloj desfasado', help: 'El reloj del celular no coincide con el del servidor. Corrige la hora del celular.' },
  OFFLINE_LIMIT_EXCEEDED: { label: 'Más de 3 h sin conexión', help: 'El celular vendió más tiempo del permitido sin conexión.' },
  TRANSFER_REJECTED: { label: 'Transferencia rechazada', help: 'La venta quedó con saldo por cobrar. Se resuelve cobrando el saldo o dándolo por incobrable en la venta.' },
  LOST_DEVICE_PENDING: { label: 'Celular perdido con pendientes', help: 'El celular se bloqueó con operaciones sin enviar.' },
}

export const deviceStatus: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Activo', tone: 'ok' },
  RETIRING: { label: 'En retiro', tone: 'warn' },
  RETIRED: { label: 'Retirado', tone: 'neutral' },
  BLOCKED: { label: 'Bloqueado', tone: 'bad' },
}

export function saleState(s: SaleSummary): { tone: Tone; label: string } {
  if (s.status === 'CANCELLED') return { tone: 'neutral', label: 'Cancelada' }
  if (dec(s.settlement?.pending).greaterThan(0)) return { tone: 'warn', label: 'Transferencia por confirmar' }
  if (dec(s.settlement?.balanceDue).greaterThan(0)) return { tone: 'bad', label: 'Saldo por cobrar' }
  if (dec(s.settlement?.writtenOff).greaterThan(0)) return { tone: 'neutral', label: 'Saldo incobrable' }
  return { tone: 'ok', label: s.late ? 'Completada (tardía)' : 'Completada' }
}

export const reviewResolutions: Record<string, string> = {
  ACKNOWLEDGED: 'revisado sin cambios',
  CORRECTED: 'corregido',
  COLLECTED: 'saldo cobrado',
  WRITTEN_OFF: 'incobrable',
  SALE_CANCELLED: 'venta cancelada',
}

export const authorizationTypes: Record<string, string> = {
  ITEM_DISCOUNT: 'Descuento en producto',
  SALE_DISCOUNT: 'Descuento general',
  SALE_CANCEL: 'Cancelación de venta',
  CASH_REFUND: 'Reembolso en efectivo',
  RETURN_CANCEL: 'Cancelación de devolución',
  CASH_ADJUSTMENT: 'Ajuste de caja',
  RECEIVABLE_WRITE_OFF: 'Saldo incobrable',
  REVIEW_RESOLUTION: 'Resolución de revisión',
  INVENTORY_ADJUSTMENT: 'Ajuste de inventario',
}

export const returnStatus: Record<string, { label: string; tone: Tone }> = {
  COMPLETED: { label: 'Completada', tone: 'ok' },
  IN_REVIEW: { label: 'En revisión', tone: 'warn' },
  CANCELLED: { label: 'Cancelada', tone: 'neutral' },
}

export const voucherStatus: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Vigente', tone: 'ok' },
  ON_HOLD: { label: 'Retenido', tone: 'warn' },
  EXHAUSTED: { label: 'Agotado', tone: 'neutral' },
  EXPIRED: { label: 'Vencido', tone: 'neutral' },
  CANCELLED: { label: 'Anulado', tone: 'bad' },
}

/** Movimientos de un vale: el signo dice si suma o resta saldo; ref, a qué lleva su referencia. */
export const voucherMovements: Record<string, { label: string; sign: 1 | -1; ref: 'sale' | 'return' | null }> = {
  ISSUED: { label: 'Emitido por la devolución', sign: 1, ref: 'return' },
  REDEEMED: { label: 'Usado en una compra', sign: -1, ref: 'sale' },
  RESTORED: { label: 'Saldo restituido (venta cancelada)', sign: 1, ref: 'sale' },
  CANCELLED: { label: 'Anulado', sign: -1, ref: 'return' },
}

export const inventoryMovements: Record<string, string> = {
  INITIAL: 'Carga inicial',
  PURCHASE_IN: 'Entrada por compra',
  SALE_OUT: 'Salida por venta',
  RETURN_IN: 'Entrada por devolución',
  ADJUSTMENT_IN: 'Ajuste de entrada',
  ADJUSTMENT_OUT: 'Ajuste de salida',
  REVERSAL: 'Reverso',
}

export const purchaseStatus: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Borrador', tone: 'warn' },
  RECEIVED: { label: 'Recibida', tone: 'ok' },
  CANCELLED: { label: 'Cancelada', tone: 'neutral' },
}

/** Permisos agrupados por área para mostrarlos en la pantalla de roles. */
export const permissionGroups: { title: string; codes: string[] }[] = [
  { title: 'Ventas y caja', codes: ['SALES_CREATE', 'SALES_VIEW_ALL', 'SALES_CANCEL', 'PAYMENTS_CONFIRM_TRANSFER', 'CASH_OPERATE', 'CASH_CLOSE'] },
  { title: 'Devoluciones y vales', codes: ['RETURNS_CREATE', 'RETURNS_CANCEL', 'VOUCHERS_REDEEM', 'VOUCHERS_MANAGE'] },
  { title: 'Catálogo, inventario y compras', codes: ['CATALOG_MANAGE', 'INVENTORY_VIEW', 'INVENTORY_ADJUST', 'PURCHASES_MANAGE'] },
  { title: 'Supervisión', codes: ['AUTHORIZE', 'REVIEWS_RESOLVE', 'REPORTS_VIEW', 'AUDIT_VIEW'] },
  { title: 'Administración', codes: ['USERS_MANAGE', 'DEVICES_MANAGE', 'SETTINGS_MANAGE', 'SYNC'] },
]
