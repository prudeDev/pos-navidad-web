import type { IScannerControls } from '@zxing/browser'
import { useEffect, useRef, useState } from 'react'
import { Modal, Notice } from '@/components/ui'

/**
 * Lee un código de barras o QR con la cámara de la computadora o del celular. Los lectores USB
 * no necesitan esto: escriben el código en el campo como si fuera el teclado.
 */
export function BarcodeScanner({ open, onClose, onScan }: { open: boolean; onClose: () => void; onScan: (code: string) => void }) {
  return (
    <Modal open={open} title="Escanear código" onClose={onClose}>
      <ScannerView
        onScan={(code) => {
          onScan(code)
          onClose()
        }}
      />
    </Modal>
  )
}

function ScannerView({ onScan }: { onScan: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const done = useRef(false)
  const latest = useRef(onScan)
  useEffect(() => {
    latest.current = onScan
  })

  useEffect(() => {
    let controls: IScannerControls | undefined
    let cancelled = false
    // La librería del lector pesa; se descarga solo cuando alguien abre la cámara.
    import('@zxing/browser')
      .then(({ BrowserMultiFormatReader }) =>
        new BrowserMultiFormatReader().decodeFromVideoDevice(undefined, video.current!, (result, _err, c) => {
        if (result && !done.current) {
          done.current = true
          c.stop()
          latest.current(result.getText().trim())
        }
      }),
      )
      .then((c) => (cancelled ? c.stop() : (controls = c)))
      .catch((e: unknown) => {
        const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
        setError(denied ? 'El navegador no dio permiso para usar la cámara.' : 'No se encontró una cámara. Puedes escribir el código o usar un lector USB.')
      })
    return () => {
      cancelled = true
      controls?.stop()
    }
  }, [])

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <Notice>{error}</Notice>
      ) : (
        <>
          <div className="relative overflow-hidden rounded-[18px] bg-ink">
            <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red/80" />
          </div>
          <p className="m-0 text-sm text-muted">Acerca el código de barras o el QR a la cámara.</p>
        </>
      )}
    </div>
  )
}
