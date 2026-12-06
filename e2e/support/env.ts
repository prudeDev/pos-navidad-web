/** Credenciales del administrador de la base de prueba; nunca van en el repositorio. */
export const ADMIN_USER = process.env.E2E_ADMIN_USER ?? 'admin'

export const ADMIN_PASSWORD = (() => {
  const value = process.env.E2E_ADMIN_PASSWORD
  if (!value) throw new Error('Falta E2E_ADMIN_PASSWORD: la contraseña del administrador del API de prueba.')
  return value
})()

/** Contraseña de los usuarios que crean las pruebas. */
export const TEST_PASSWORD = 'Prueba-e2e-2026!'

export const unique = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
