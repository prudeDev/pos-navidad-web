import { test as base, expect, type Page } from '@playwright/test'
import { Api } from './api'
import { ADMIN_PASSWORD, ADMIN_USER } from './env'

export async function signIn(page: Page, username = ADMIN_USER, password = ADMIN_PASSWORD) {
  // Si ya está en el inicio de sesión (p. ej. tras una redirección), se conserva a dónde iba.
  if (!new URL(page.url(), 'http://x').pathname.startsWith('/login')) await page.goto('/login')
  await page.getByLabel('Usuario').fill(username)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

/**
 * Abre una opción del menú lateral, desplegando antes su sección si está cerrada. Con texto, acepta el contador
 * que algunas opciones llevan en su nombre ("Compras, pendientes: 1" cuando hay borradores).
 */
export async function openMenu(page: Page, section: string, item: string | RegExp) {
  const menu = page.getByRole('navigation', { name: 'Menú' })
  const toggle = menu.getByRole('button', { name: new RegExp(`^${section}`) })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  const name = typeof item === 'string' ? new RegExp(`^${item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*,.*)?$`) : item
  await menu.getByRole('link', { name }).click()
}

type Fixtures = {
  /** API como administrador, para preparar datos. */
  api: Api
  /** Página con el administrador ya dentro del panel. */
  admin: Page
}

export const test = base.extend<Fixtures>({
  api: async ({ request }, provide) => {
    await provide(await Api.asAdmin(request))
  },
  admin: async ({ page }, provide) => {
    // Cualquier error de JavaScript o 5xx del API hace fallar la prueba, aunque la pantalla se vea bien.
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('response', (r) => r.status() >= 500 && problems.push(`${r.status()} ${r.url()}`))
    await signIn(page)
    await provide(page)
    expect(problems, 'errores en la página').toEqual([])
  },
})

export { expect }

/** Abre una venta desde la lista buscando su folio (la lista se refresca mientras se escribe). */
export async function openSale(page: Page, folio: string) {
  await openMenu(page, 'Ventas', 'Lista de ventas')
  await page.getByLabel('Buscar folio', { exact: true }).fill(folio)
  // La búsqueda pasa a la URL tras una pausa; si se abre la venta antes, esa navegación tardía regresa a la lista.
  await expect(page).toHaveURL(new RegExp(`folio=${folio}`))
  await expect(async () => {
    await page.getByRole('link', { name: new RegExp(folio) }).click({ timeout: 2_000 })
    await expect(page).toHaveURL(/\/ventas\/[0-9a-f-]{36}/, { timeout: 2_000 })
  }).toPass()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(folio)
}
