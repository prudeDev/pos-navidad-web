# pos-navidad-web

Panel web de supervisión del sistema POS de Navidad: tablero del día, caja y cortes, y confirmación de transferencias. Habla con `pos-navidad-api` por `/api/v1`.

## Stack

React 19 · TypeScript · Vite 8 · TanStack Router y Query · Tailwind CSS 4 · React Hook Form + Zod · Orval · Vitest

## Errores (Sentry)

El panel manda sus errores a Sentry solo en builds de producción con `VITE_SENTRY_DSN` (opcional:
`VITE_SENTRY_ENVIRONMENT`, `VITE_RELEASE`). No se envían datos personales (§17.6): ni usuario (solo su id),
cookies, encabezados, cuerpos, parámetros de URL, breadcrumbs de consola o de clics; además se filtran
tokens, contraseñas, PIN y referencias en cualquier dato.

## Comandos

```bash
npm install
npm run dev        # http://localhost:5173 (con --port 5174 si el 5173 está ocupado)
npm run build      # revisa tipos y genera dist/
npm run test       # pruebas unitarias
npm run lint
npm run api        # regenera el cliente del API desde openapi.json
```

El API debe estar corriendo en `localhost:8080` con el perfil `dev` (ver el README del API). Vite reenvía `/api` al API, así que el panel y el API se ven como un mismo origen.

## Cliente del API

`src/api/generated/` lo genera Orval desde `openapi.json`; no se edita a mano. Cuando cambie el API:

```bash
curl -s http://localhost:8080/v3/api-docs | python -m json.tool > openapi.json
npm run api
```

Las peticiones pasan por `src/api/http.ts`, que agrega el token y, si expiró, lo renueva una vez y repite la petición. Los errores llegan como `ApiError` con el `code` y el `detail` (en español) de Problem Details.

## Sesión

- El access token vive solo en memoria (`src/auth/session.ts`); se renueva un minuto antes de expirar.
- El refresh token está en la cookie `HttpOnly` `pos_refresh`, que JavaScript no puede leer. Al recargar, la sesión se recupera con ella.
- Cada pantalla y acción se muestra según los permisos del usuario (`useCan('CASH_CLOSE')`, etc.). El API vuelve a validar todo.

## Reglas

- Los importes llegan como texto (`"150.00"`) y se suman con `decimal.js`, nunca con `number` (`src/lib/money.ts`).
- Fechas y horas en la zona del negocio, `America/Mexico_City` (`src/lib/dates.ts`).
- Estados con color siempre llevan texto: el color nunca es la única señal.

## Pantallas

| Ruta | Pantalla |
| --- | --- |
| `/login` | Inicio de sesión |
| `/` | Tablero: efectivo en caja, ventas por día, últimas ventas, transferencias y celulares |
| `/caja` | Efectivo esperado, movimientos, cierre provisional, cierre definitivo y apertura |
| `/transferencias` | Confirmar o rechazar transferencias pendientes |

Las demás secciones del menú aparecen atenuadas hasta que se construyan.
