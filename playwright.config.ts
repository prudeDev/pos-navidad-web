import { defineConfig, devices } from '@playwright/test'

/**
 * Pruebas de punta a punta del panel contra el API real (ver e2e/README.md).
 * El API debe estar corriendo en el 8080 con una base de datos de prueba; Vite se levanta solo.
 */
const port = Number(process.env.E2E_PORT ?? 5173)

export default defineConfig({
  testDir: './e2e',
  // Comparten la base de datos y la configuración de la tienda: una prueba a la vez.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // En una máquina sin los navegadores de Playwright se puede usar Edge o Chrome: E2E_CHANNEL=msedge.
    channel: process.env.E2E_CHANNEL || undefined,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.E2E_CHANNEL || undefined } }],
  webServer: {
    command: `npx vite --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
