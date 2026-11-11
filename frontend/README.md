# Nua · frontend

Interfaz web de Nua, el libro de arriendos para corredoras de propiedades PYME. React 18 + TypeScript + Vite 5, con Tailwind y un kit de componentes propio. El diseño es el **"Libro"**: papel cálido, tinta y un solo color de señal (mockup en [`anexos/mockup/libro/`](../anexos/mockup/libro/resumen.html), plan en [`anexos/plan-frontend-libro.md`](../anexos/plan-frontend-libro.md)).

## Cómo correrlo

El stack completo se levanta con Docker desde la raíz del repositorio (`docker compose up --build`): el frontend queda en `http://localhost:5173` y la API en `http://localhost:8000`. El usuario de prueba lo crea `docker compose exec backend python seed_core_data.py`.

Los tests se corren **en el host** con Node 24 (en el contenedor, con Node 20, vitest 4 y jsdom no arrancan):

```bash
npm install
npx vitest run          # unitarios, componentes y páginas
npx tsc --noEmit        # tipos (vite build no los revisa)
npx playwright test     # e2e: requiere el stack levantado
```

Variables (`.env`, ver `.env.example`):

| Variable | Para qué |
| :--- | :--- |
| `VITE_API_URL` | Base de la API, terminada en `/` (`http://localhost:8000/` en desarrollo, `/` en producción). |
| `VITE_FEATURE_COMPANY` | `1` muestra "Datos de la empresa" en Configuración, una vista previa que espera el modelo de organización (B10). |

## Estructura (`src/`)

| Carpeta | Contenido |
| :--- | :--- |
| `pages/` | Una página por ruta, con lazy-load: `Dashboard` (Resumen), `rental/` (Arriendos y Pagos), `property/`, `person/`, `expense/`, `scoring/` (Riesgo), `settings/` (Configuración) y `dev/KitPage` (guía del kit, solo en desarrollo). |
| `components/ui/` | Kit propio (se importa desde `components/ui`): botones, campos, `SidePanel`, `Toast`, tabla y las piezas del Libro (`PageIntro`, `SectionHeader`, `FilterTabs`, `Leaders`, `Money`/`Cifra`, `MonthRuler`, `InstallmentGrid`, `RiskMeter`, `RutField`, `MoneyField`). Sin librerías de componentes. |
| `components/<recurso>/` | Fichas y formularios de cada página (`RentalSheet`, `NewRentalPanel`, `PropertyFormPanel`, `TeamSection`…). |
| `hooks/` | Un hook de TanStack Query por recurso (`useRentals`, `useProperties`, `usePeople`, `useUsers`…) y el estado en la URL (`useUrlState`, `useUrlPanel`). |
| `utils/` | Formatos (CLP, UF, RUT, fechas con "hoy" de la zona del usuario), esquemas zod, errores de la API, frases (`countWords`), roles, reglas de contraseña. |
| `types/api.ts` | Tipos de las respuestas de la API. |
| `store/` | Zustand: sesión (`useAuthStore`) y preferencias (`useUIStore`). |
| `theme/` | Tema `system` / `light` / `dark` (clase `dark` en `<html>`). |

Rutas bajo `/dashboard/*` en español (`arriendos`, `pagos`, `propiedades`, `personas`, `gastos`, `riesgo`, `configuracion/:seccion`). Los filtros y la ficha abierta viven en la URL (`?filtro=`, `?arriendo=ID`, `?nuevo=1`…), así un enlace abre la página igual y "atrás" cierra el panel.

## Reglas del diseño

- **Colores**: solo los tokens `papel`, `hoja`, `tinta`/`tinta-2`/`tinta-3`, `linea`/`linea-2`, `ladrillo` y `acento`/`acento-vivo` (variables CSS en `src/index.css`, redefinidas en modo oscuro). Nada de `slate-*`, `blue-*` u otros colores de Tailwind. Cada color tiene un solo trabajo:
  - **Tinta**: leer y actuar (texto, cifras clave, botones, `Highlight`).
  - **Acento**: la estructura y lo cobrado. Es azul de libro en claro y tinta dorada en oscuro, y va en la raya de `SectionHeader`, lo elegido (navegación, `FilterTabs`, `Tabs`, `Stepper`), la doble raya de `TotalLine`, el foco (`ring-acento`), las casillas, el `Switch`, lo recaudado (`MonthRuler`, `CashflowBars`) y el punto de `Wordmark`. `acento` es para texto, foco y casillas; `acento-vivo`, para rayas y rellenos.
  - **Ladrillo**: solo lo que requiere atención; es el único color de señal.

  La decisión y sus contrastes están en `anexos/mockup/README.md`.
- **Tipografía**: Reddit Sans para el texto y Reddit Mono (clase `.cifra`) solo para números puros.
- **Patrón de página**: frase que resume el estado, filtros de texto subrayado, tabla con totales y una ficha lateral (`SidePanel`) para el detalle y los formularios.
- **Lenguaje**: español de Chile, sin jerga técnica; cantidades hasta diez en palabras ("dos arriendos").
- **Accesibilidad**: contraste AA de todos los tokens en claro y oscuro, foco visible, "Saltar al contenido", panel con foco atrapado y Escape, y sin animaciones con `prefers-reduced-motion`.
- **Diseño adaptable**: se auditó de 320 px a 4K (HD, Full HD y 4K al 100, 150 y 200 %) sin desborde horizontal.
  - Bajo 1024 px la navegación se desplaza hasta la página activa.
  - El panel ocupa la pantalla en un teléfono y sus formularios apilan las filas bajo `sm`.
  - Con el dedo, los controles de texto miden 44 px de alto con las clases `tactil`, `tactil-hijos` y `tactil-sobre` de `src/index.css`, sin cambiar cómo se ven con el mouse.
  - El contenido queda en una columna de 1160 px (`max-w-libro`).

## Tests

- **Vitest + Testing Library**: utilidades, componentes del kit y cada página con la API simulada.
- **Playwright** (`e2e/`): login y navegación; contrato → pago → Resumen; propiedades y personas; gastos y riesgo; Configuración (equipo, usuario Admin, catálogos, tema y zona horaria); accesibilidad con axe (WCAG 2.1 A/AA en claro y oscuro, teclado y movimiento reducido) y móvil a 375 px (sin desborde, barra con la página activa, formulario de propiedad a 320 px y controles de 44 px con el dedo). Los que escriben datos crean los suyos y los borran.
- Para probar otro entorno: `E2E_BASE_URL` (la app), `E2E_API_URL` (la API), `E2E_USERNAME` y `E2E_PASSWORD`.

## Producción

`Dockerfile.prod` construye con Node 24 y sirve `dist/` con nginx (`nginx.conf`), que además reenvía `/api/` y `/admin/` al backend y sirve `/media/` y `/static/` desde los volúmenes compartidos. El build usa `VITE_API_URL=/` (misma origen) y no copia los `.env` locales. Se levanta desde la raíz con:

```bash
SECRET_KEY=... docker compose -f docker-compose.prod.yml up -d --build
```

El bundle inicial pesa unos 135 kB con gzip (dependencias en un chunk `vendor` aparte, que queda en caché entre versiones).
