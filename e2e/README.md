# Pruebas de punta a punta

Recorren el panel en un navegador real contra el API real. Cada prueba crea sus propios datos
(usuarios, celular, producto, caja, ventas) llamando al API, así que no dependen de lo que haya en
la base, pero sí la modifican: úsalas con una base de desarrollo o de prueba, nunca con la de la tienda.

## Correrlas en tu máquina

1. Levanta el API (`./mvnw spring-boot:run -Dspring-boot.run.profiles=dev` en `pos-navidad-api`).
2. Desde esta carpeta:

   ```sh
   # La contraseña del administrador de tu base de desarrollo (no se guarda en ningún archivo).
   E2E_ADMIN_PASSWORD=... npx playwright test
   ```

   - Si no tienes el Chromium de Playwright, usa Edge o Chrome con `E2E_CHANNEL=msedge` (o `chrome`),
     o instálalo con `npx playwright install chromium`.
   - Si ya tienes Vite corriendo en otro puerto, indícalo con `E2E_PORT=5174`.
   - `npx playwright test --ui` las abre paso a paso; `npx playwright show-report` muestra el último reporte.

## En GitHub Actions

- **pos-navidad-api:** el trabajo `e2e` descarga este repositorio (es público) y corre estas pruebas
  contra el API del commit, con un PostgreSQL 18 limpio y un administrador con contraseña aleatoria.
- **pos-navidad-web:** el mismo trabajo necesita descargar el API, que es privado. Para activarlo,
  agrega en *Settings → Secrets and variables → Actions* el secreto `API_REPO_TOKEN`: un token
  *fine-grained* con permiso de solo lectura de **Contents** sobre `pos-navidad-api`. Sin él, el trabajo se omite.

Los pasos compartidos están en `.github/actions/e2e/action.yml`.
