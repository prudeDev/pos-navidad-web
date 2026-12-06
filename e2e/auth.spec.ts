import { expect, test } from '@playwright/test'
import { signIn } from './support/fixtures'
import { ADMIN_USER } from './support/env'

test('sin sesión, el panel manda al inicio de sesión y luego regresa a donde iba', async ({ page }) => {
  await page.goto('/reportes')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await signIn(page)
  await expect(page).toHaveURL(/\/reportes$/)
  await expect(page.getByRole('heading', { name: 'Reportes', level: 1 })).toBeVisible()
})

test('una contraseña equivocada no deja entrar', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Usuario').fill(ADMIN_USER)
  await page.getByLabel('Contraseña').fill('no-es-la-contraseña')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByText('Usuario o contraseña incorrectos')).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
})

test('cerrar sesión no deja volver con el botón de atrás', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goBack()
  await expect(page).toHaveURL(/\/login/)
})
