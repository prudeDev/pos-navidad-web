import type { DeviceView } from '@/api/generated/model'
import { deviceTone } from '@/lib/labels'

/** Círculo con el prefijo de folio del celular y un aro del color de su estado. */
export function DeviceRing({ device, size = 40 }: { device: DeviceView; size?: number }) {
  const tone = deviceTone(device)
  return (
    <li
      title={`${device.deviceName} · ${tone.label}`}
      aria-label={`${device.deviceName}: ${tone.label}`}
      className="flex flex-none items-center justify-center rounded-full border-[3px] bg-white text-xs font-extrabold"
      style={{ borderColor: tone.ring, width: size, height: size }}
    >
      {device.folioPrefix}
    </li>
  )
}
