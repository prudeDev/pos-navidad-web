import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { session } from '@/auth/session'
import { usePurchaseCreate } from '@/api/generated/purchase-controller/purchase-controller'
import { Page } from '@/components/Page'
import { PurchaseEditor } from '@/components/PurchaseEditor'

export const Route = createFileRoute('/_app/compras/nueva')({
  beforeLoad: () => {
    if (!session.can('PURCHASES_MANAGE')) throw redirect({ to: '/' })
  },
  component: NewPurchasePage,
})

function NewPurchasePage() {
  const navigate = useNavigate()
  const create = usePurchaseCreate()
  return (
    <Page
      title="Nueva compra"
      subtitle="Registra lo que llegó del proveedor"
      actions={
        <Link to="/compras" className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft">
          ← Compras
        </Link>
      }
    >
      <PurchaseEditor
        busy={create.isPending}
        error={create.error}
        submitLabel="Guardar borrador"
        onSubmit={(data) => create.mutate({ data }, { onSuccess: (p) => void navigate({ to: '/compras/$purchaseId', params: { purchaseId: p.id! } }) })}
      />
    </Page>
  )
}
