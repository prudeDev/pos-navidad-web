import { ADMIN_PASSWORD } from './support/env'
import { expect, signIn, test } from './support/fixtures'

test('tras el tiempo sin uso el panel se bloquea y se sigue con la contraseña', async ({ page }) => {
  await page.clock.install()
  await signIn(page)
  await page.goto('/reportes?vista=cobranza')
  await expect(page.getByRole('heading', { name: 'Formas de pago' })).toBeVisible()

  // El reloj avanza en pasos pequeños para que corran las revisiones de cada 5 s (20 min por omisión).
  for (let i = 0; i < 21 * 4; i++) await page.clock.runFor(15_000)
  await expect(page.getByRole('heading', { name: 'Panel bloqueado' })).toBeVisible()
  await expect(page.getByText('Formas de pago')).toHaveCount(0)

  await page.getByLabel('Contraseña').fill('equivocada-e2e')
  await page.getByRole('button', { name: 'Desbloquear' }).click()
  await expect(page.getByText('Contraseña incorrecta.')).toBeVisible()

  await page.getByLabel('Contraseña').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Desbloquear' }).click()
  await expect(page.getByRole('heading', { name: 'Formas de pago' })).toBeVisible()
  await expect(page).toHaveURL(/\/reportes\?vista=cobranza/)
})
