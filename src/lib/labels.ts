import type { DeviceView } from '@/api/generated/model'
import { ago } from './dates'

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
  switch (d.health) {
    case 'GREEN':
      return { ring: 'var(--color-pine)', tone: 'ok', label: 'Sin pendientes' }
    case 'YELLOW':
      return {
        ring: 'var(--color-amber-ring)',
        tone: 'warn',
        label: pending ? `${pending === 1 ? '1 operación' : `${pending} operaciones`} sin enviar · ${ago(d.oldestPendingAt)}` : `Último contacto ${ago(d.lastHeartbeatAt)}`,
      }
    case 'RED':
      return { ring: 'var(--color-red)', tone: 'bad', label: `Sin contacto ${ago(d.lastHeartbeatAt)}` }
    default:
      return { ring: 'var(--color-faint)', tone: 'neutral', label: 'Inactivo' }
  }
}
