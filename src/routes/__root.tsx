import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Outlet,
  notFoundComponent: () => (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="m-0 text-2xl font-bold">No encontramos esta página</h1>
      <Link to="/" className="font-bold text-pine">
        Volver al tablero
      </Link>
    </main>
  ),
})
