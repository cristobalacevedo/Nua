# Nua · frontend

Interfaz web de Nua, el libro de arriendos para corredoras de propiedades PYME. React 18 + TypeScript + Vite 5, con Tailwind y un kit de componentes propio. El diseño es el **"Libro"**: papel cálido, tinta y un solo color de señal (mockup en [`anexos/mockup/libro/`](../anexos/mockup/libro/resumen.html), plan en [`anexos/plan-frontend-libro.md`](../anexos/plan-frontend-libro.md)).

Hay dos aplicaciones en el mismo proyecto, cada una en su origen:

- **La app de la corredora** (`index.html`, `src/`), para titulares, administradores, supervisores, corredores e invitados.
- **La consola de plataforma** (`consola/index.html`, `src/backoffice/`), para el staff de Nua: corredoras, suscripciones, planes, auditoría y staff. Plan en [`anexos/plan-consola-plataforma.md`](../anexos/plan-consola-plataforma.md) y mockup en [`anexos/mockup/consola/`](../anexos/mockup/consola/login.html).

Comparten el kit, los tokens, las fuentes y las utilidades. Van en orígenes distintos para que el almacenamiento del navegador de una no alcance al de la otra.

## Cómo correrlo

El stack completo se levanta con Docker desde la raíz del repositorio (`docker compose up --build`): la app queda en `http://localhost:5173`, la consola en `http://localhost:5175` y la API en `http://localhost:8000`. `docker compose exec backend python seed_core_data.py` crea las corredoras de ejemplo, sus usuarios y el staff de desarrollo.

Los tests se corren **en el host** con Node 24 (en el contenedor, con Node 20, vitest 4 y jsdom no arrancan):

```bash
npm install
npx vitest run          # unitarios, componentes y páginas (app y consola)
npx tsc --noEmit        # tipos (vite build no los revisa)
npx playwright test     # e2e: requiere el stack levantado
npm run lint            # ESLint (la primera vez: npm ci --prefix lint)
npm run dev:consola     # la consola fuera de Docker (puerto 5175)
npm run build && npm run build:consola   # dist/ y dist-consola/
```

Variables (`.env`, ver `.env.example`):

| Variable | Para qué |
| :--- | :--- |
| `VITE_API_URL` | Base de la API, terminada en `/` (`http://localhost:8000/` en desarrollo, `/` en producción). La usan las dos entradas. |

## Estructura (`src/`)

| Carpeta | Contenido |
| :--- | :--- |
| `pages/` | Una página por ruta, con lazy-load: `Dashboard` (Resumen), `rental/` (Arriendos y Pagos), `property/`, `person/`, `expense/`, `scoring/` (Riesgo), `settings/` (Configuración), `ActivatePage` (`/activar`) y `dev/KitPage` (guía del kit, solo en desarrollo). |
| `components/ui/` | Kit propio (se importa desde `components/ui`): botones, campos, `SidePanel`, `Toast`, tabla y las piezas del Libro (`PageIntro`, `SectionHeader`, `FilterTabs`, `Leaders`, `Money`/`Cifra`, `MonthRuler`, `InstallmentGrid`, `RiskMeter`, `RutField`, `MoneyField`, `GuardedActions`). Sin librerías de componentes. |
| `components/<recurso>/` | Fichas y formularios de cada página (`RentalSheet`, `NewRentalPanel`, `PropertyFormPanel`, `TeamSection`, `PlanSection`…) y el aviso de la suscripción (`layout/SubscriptionBanner`). |
| `hooks/` | Un hook de TanStack Query por recurso (`useRentals`, `useProperties`, `usePeople`, `useUsers`, `useMe`…) y el estado en la URL (`useUrlState`, `useUrlPanel`). |
| `utils/` | Formatos (CLP, UF, RUT, fechas con "hoy" de la zona del usuario), esquemas zod, errores de la API, frases (`countWords`), roles, plan y uso, reglas de contraseña. |
| `backoffice/` | La consola: su cliente de la API y su sesión (`api.ts`, `session.ts`), rutas (`ConsoleApp.tsx`), páginas (ingreso con MFA, Resumen, Corredoras, Planes, Auditoría, Staff y Mi cuenta), componentes (`ConsoleLayout`, `ActionPanel`, `OrganizationSheet`, `NewOrganizationPanel`…), textos (`labels.ts`) y consultas (`hooks.ts`). |
| `types/api.ts` | Tipos de las respuestas de la API de la app (los de la consola están en `backoffice/types.ts`). |
| `store/` | Zustand: sesión de la app (`useAuthStore`) y preferencias (`useUIStore`). |
| `theme/` | Tema `system` / `light` / `dark` (clase `dark` en `<html>`). Antes del primer render lo aplica `public/tema.js`, en ambos orígenes. El botón de la cabecera y del ingreso es `ThemeToggle` del kit: luna para pasar a oscuro y sol para pasar a claro (antes eran los textos "Oscuro" y "Claro"; cambiado el 2026-11-25). |

Rutas de la app bajo `/dashboard/*` en español (`arriendos`, `pagos`, `propiedades`, `personas`, `gastos`, `riesgo`, `configuracion/:seccion`). Rutas de la consola en su origen: `/` (Resumen), `/corredoras`, `/planes`, `/auditoria`, `/staff`, `/cuenta`, `/login` y `/activar`. En las dos, los filtros y la ficha abierta viven en la URL (`?filtro=`, `?arriendo=ID`, `?corredora=ID`, `?nuevo=1`…), así un enlace abre la página igual y "atrás" cierra el panel.

### Sesión y archivos de la app

- **Sesión**: el token de acceso dura 15 minutos y `utils/api.ts` lo renueva solo ante un 401, una vez para todas las peticiones que fallen a la vez. La sesión termina a los 7 días sin uso o con "Cerrar sesión".
- **Archivos**: fotos, boletas y documentos piden la sesión. Una imagen se muestra con `PrivateImage` o `PrivateImageLink` (`components/PrivateFile.tsx`) y un PDF se baja con `DownloadLink`; un `<img src>` directo no funciona.

### La consola

- **Sesión**: tokens propios de la consola en `sessionStorage` (sin "recordarme"); se cierra a los 15 minutos sin actividad. Ante un 401, `backoffice/api.ts` renueva el token una sola vez para todas las peticiones que fallen a la vez.
- **Ingreso**: correo y clave, y después el código de la app de autenticación (o uno de recuperación). La primera vez, enrolamiento con QR y diez códigos de recuperación que se muestran una sola vez.
- **Roles del staff**: Owner (todo), Operador (corredoras y suscripciones, sin planes ni staff) y Lectura (solo lee, con el RUT de las personas naturales enmascarado). Las acciones piden un motivo y quedan en la auditoría. Las que dan acceso a una cuenta piden además cómo se verificó la identidad.
- **No ve la cartera**: la consola trabaja con conteos de uso, no con las propiedades, personas o contratos de las corredoras.

## Reglas del diseño

- **Colores**: solo los tokens `papel`, `hoja`, `tinta`/`tinta-2`/`tinta-3`, `linea`/`linea-2`, `ladrillo` y `acento`/`acento-vivo` (variables CSS en `src/index.css`, redefinidas en modo oscuro). Nada de `slate-*`, `blue-*` u otros colores de Tailwind. Cada color tiene un solo trabajo:
  - **Tinta**: leer y actuar (texto, cifras clave, botones, `Highlight`).
  - **Acento**: la estructura y lo cobrado. Es azul de libro en claro y tinta dorada en oscuro, y va en la raya de `SectionHeader`, lo elegido (navegación, `FilterTabs`, `Tabs`, `Stepper`), la doble raya de `TotalLine`, el foco (`ring-acento`), las casillas, el `Switch`, lo recaudado (`MonthRuler`, `CashflowBars`) y el punto de `Wordmark`. `acento` es para texto, foco y casillas; `acento-vivo`, para rayas y rellenos.
  - **Ladrillo**: solo lo que requiere atención; es el único color de señal.

  La decisión y sus contrastes están en `anexos/mockup/README.md`. La consola usa los mismos tokens con la cabecera invertida (tinta de fondo) y la marca "nua. consola".
- **Tipografía**: Reddit Sans para el texto y Reddit Mono (clase `.cifra`) solo para números puros.
- **Patrón de página**: frase que resume el estado, filtros de texto subrayado, tabla con totales y una ficha lateral (`SidePanel`) para el detalle y los formularios.
- **Lenguaje**: español de Chile, sin jerga técnica; cantidades hasta diez en palabras ("dos arriendos").
- **Accesibilidad**: contraste AA de todos los tokens en claro y oscuro, foco visible, "Saltar al contenido", panel con foco atrapado y Escape, y sin animaciones con `prefers-reduced-motion`.
- **Diseño adaptable**: se auditó de 320 px a 4K (HD, Full HD y 4K al 100, 150 y 200 %) sin desborde horizontal.
  - Bajo 1024 px la navegación se desplaza hasta la página activa.
  - El panel ocupa la pantalla en un teléfono y sus formularios apilan las filas bajo `sm`.
  - Con el dedo, los controles de texto miden 44 px de alto con las clases `tactil`, `tactil-hijos` y `tactil-sobre` de `src/index.css`, sin cambiar cómo se ven con el mouse.
  - El contenido queda en una columna de 1160 px (`max-w-libro`).
- **Sin código en línea**: la CSP de producción prohíbe scripts, estilos y `eval` en línea. El tema inicial va en `public/tema.js`, React aplica los `style` desde JavaScript (la CSP no los bloquea) y zod corre sin JIT (`src/zodConfig.ts`, importado antes que todo en `main.tsx`).

## Tests

- **Vitest + Testing Library**: utilidades, componentes del kit y cada página con la API simulada, también en la consola (`src/backoffice/`: sesión, renovación del token, ingreso con MFA, filtros, ficha, acciones con motivo, alta, auditoría y staff).
- **Playwright** (`e2e/`): login y navegación; contrato → pago → Resumen; cobranza (multa, comprobante, liquidación e historial); propiedades y personas; gastos y riesgo; Configuración (equipo, roles, catálogos, tema y zona horaria); accesibilidad con axe (WCAG 2.1 A/AA en claro y oscuro, teclado y movimiento reducido); móvil a 375 px; y la consola (`consola.spec.ts`: Lectura ingresa con su código y ve el RUT enmascarado, axe en claro y oscuro y 375 px). Los que escriben datos crean los suyos y los borran.
- Para probar otro entorno: `E2E_BASE_URL` (la app), `E2E_API_URL` (la API), `E2E_EMAIL` y `E2E_PASSWORD`; para la consola, `E2E_CONSOLE_URL` y las cuentas y secretos TOTP de `E2E_OWNER_*` y `E2E_VIEWER_*`.

## Producción

`Dockerfile.prod` construye las dos entradas con Node 24 (`VITE_API_URL=/`, sin copiar los `.env` locales) y las sirve con nginx desde el template `nginx/default.conf.template`:

- **La app** en `APP_HOST` (por defecto `localhost`): reenvía `/api/`, `/admin/` y `/media/` al backend y sirve `/static/` desde su volumen. Las fotos y boletas las autoriza Django con la sesión y las entrega nginx desde una ubicación interna (`/_media/`). `/api/backoffice/` responde 404.
- **La consola** en `CONSOLE_HOST` (por defecto `consola.localhost`): solo reenvía `/api/backoffice/`; el resto de la API y los archivos no existen ahí. `CONSOLE_ALLOWED_IPS` la restringe por IP.
- **Cabeceras** (`nginx/snippets/`): CSP sin código en línea, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, COEP, CORP y HSTS. El escaneo base de OWASP ZAP no deja alertas altas, medias ni bajas.

Se levanta desde la raíz con:

```bash
SECRET_KEY=... DB_APP_PASSWORD=... docker compose -f docker-compose.prod.yml up -d --build
```

El bundle inicial de la app pesa unos 135 kB con gzip (dependencias en un chunk `vendor` aparte, que queda en caché entre versiones).
