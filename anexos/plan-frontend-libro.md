# Plan de implementación: frontend "Libro"

Plan para llevar la propuesta de [`anexos/mockup/libro/`](mockup/libro/resumen.html) al frontend real de Nua (`frontend/`). Redactado el 8 de noviembre de 2026, a partir del código de `main` (commit `916a2bb`).

> **Estado (10 de noviembre de 2026):** fases 0 a 8 terminadas, con el backend B1 a B9. Quedan fuera B10 (organización, "Datos de la empresa" va detrás de `VITE_FEATURE_COMPANY`) y B11 (ingreso con correo). El despliegue con `docker-compose.prod.yml` se probó en local (puerto 8088) con los 18 e2e; falta hacerlo en el entorno de UAT. Ver [`frontend/README.md`](../frontend/README.md).

---

## 1. Resumen

- **Qué se construye:** las nueve pantallas del mockup (Login, Resumen, Arriendos, Pagos, Propiedades, Personas, Gastos, Riesgo y Configuración) sobre la app React actual, con los tokens, la tipografía y los patrones del "Libro".
- **Enfoque:** reescritura incremental dentro de la misma app. Se conserva la capa de datos (axios, TanStack Query, zod, Zustand), se cambia el sistema visual y se rehace cada página detrás de sus rutas.
- **Orden:** primero la base (tokens, kit UI, cabecera), después las páginas en el orden en que dependen unas de otras, y al final la limpieza.
- **Backend:** la mayoría de las páginas funciona con la API actual. Hacen falta ajustes concretos (filtros, campos calculados, resumen del mes) y dos piezas más grandes que se pueden dejar para después: el riesgo guardado por contrato y el modelo de organización.
- **Duración estimada:** unas 9 a 10 semanas de trabajo, en nueve fases (sección 5). Cabe en el Proyecto de Título dejando margen para la UAT con corredores.

---

## 2. Punto de partida

### 2.1 Lo que se conserva

| Pieza | Dónde | Qué se hace |
| :--- | :--- | :--- |
| Cliente HTTP | `utils/api.ts` | Se mantiene (Bearer, logout ante 401). |
| Fetching | TanStack Query | Se extiende a **todas** las vistas; hoy solo lo usan Dashboard, PropertyList, RentalList y `useCoreData`. |
| Formularios | react-hook-form + zod (`utils/schemas.ts`) | Se mantienen; los formularios pasan al panel lateral. |
| Sesión y preferencias | `store/useAuthStore.ts`, `store/useUIStore.ts` | Se mantienen; `showCollectionAlert` pasa a controlar los pendientes del Resumen. |
| Formatos | `utils/formatters.ts`, `utils/RUTValidator.ts`, `utils/dates.ts` | Se mantienen y se completan (plazos, fecha corta). |
| Tema oscuro | `theme/AppThemeProvider.tsx` + clase `dark` | Se mantiene y suma la opción "sistema". |
| Rutas en español y lazy-load | `App.tsx` | Se mantienen, con algunos cambios de nombre y redirecciones (sección 3.6). |
| Tests | 49 de Vitest, 1 e2e (`e2e/login.spec.ts`) | Se mantienen verdes y se amplían. |

### 2.2 Lo que cambia

| Hoy | Con "Libro" |
| :--- | :--- |
| Barra lateral (`MainLayout`) con secciones e íconos | Cabecera con navegación de texto y menú de cuenta |
| Inter, azul `brand`, sombras `glow-*` | Reddit Sans + Reddit Mono, tokens papel / tinta / línea / ladrillo |
| Tarjetas, bento grid, "Copilot IA", gráficos de Recharts | Frase del mes, tablas con totales a doble raya, regla del mes, barras simples en CSS |
| Diálogos y páginas aparte para crear (`CreateLandlord`, `CreateRenter`, `CreateProperty`, `EditPropertyDialog`, `QuickCreateTenantDialog`) | Panel lateral único para fichas y formularios |
| Propietarios y Arrendatarios en dos páginas | Una página "Personas" con filtro |
| Pagos solo por contrato (`arriendos/:id/pagos`) | Vista de pagos del mes de toda la cartera, más la vista por contrato |
| "Scoring IA" | "Riesgo", con factores y aviso de que el modelo apoya la decisión |
| Configuración con 3 pestañas | Configuración con "Tu cuenta" (las mismas 3) y "Empresa" (datos, equipo, catálogos) |
| Login con panel de marketing ("Cifrado TLS 1.3 / AES-256", "Conciliación y monedas dinámicas"), campo "Usuario o correo" y diálogo con un correo de soporte ficticio | Login en dos columnas: qué es Nua (solo módulos que existen) y el formulario; campo "Usuario", ayuda real para recuperar la contraseña, aviso de mayúsculas y de sesión expirada |

### 2.3 Correspondencia de páginas

| Página del mockup | Página actual | Nivel de cambio | Depende del backend |
| :--- | :--- | :--- | :--- |
| Login | `components/LoginForm.tsx` | Rehacer, conservando la lógica de sesión | No (opcional: B11) |
| Resumen | `Dashboard.tsx` (y `DashboardV1.tsx`, que se elimina) | Rehacer | Sí: B2 |
| Arriendos | `RentalList.tsx`, `CreateRental.tsx` | Rehacer | Recomendado: B3 |
| Pagos | `PaymentList.tsx` | Rehacer y ampliar | Sí: B1 |
| Propiedades | `PropertyList.tsx`, `CreateProperty.tsx` + pasos, `EditPropertyDialog.tsx` | Rehacer, reutilizando la lógica de los pasos | Recomendado: B4 |
| Personas | `Landlord.tsx`, `Renter.tsx`, `CreateLandlord.tsx`, `CreateRenter.tsx` | Unificar | Recomendado: B5 |
| Gastos | `ExpenseList.tsx` | Rehacer | No (opcional: B6) |
| Riesgo | `ScoringSimulator.tsx` | Rehacer | No (opcional: B7) |
| Configuración | `Settings.tsx` | Ampliar | Para Equipo: B8. Para Empresa: B10 |

---

## 3. Decisiones de arquitectura

### 3.1 Misma app, reescritura por partes

No se crea un proyecto nuevo. Cada fase deja la app funcionando: primero se cambia el sistema visual (tokens y kit), con lo que las páginas antiguas toman el estilo nuevo aunque conserven su estructura, y luego se reemplaza cada página por su versión "Libro". Así nunca hay una semana con la app rota.

### 3.2 Tokens y tipografía

- Variables CSS en canales RGB en `src/index.css` (`--papel`, `--hoja`, `--tinta`, `--tinta-2`, `--tinta-3`, `--linea`, `--linea-2`, `--ladrillo`), redefinidas bajo `.dark`. Son las mismas de `anexos/mockup/libro/base.js`.
- En `tailwind.config.js`: colores `papel`, `hoja`, `tinta.{DEFAULT,2,3}`, `linea.{DEFAULT,2}` y `ladrillo` con `<alpha-value>`; `fontFamily.sans` = Reddit Sans y `fontFamily.mono` = Reddit Mono; `maxWidth.libro`. Se eliminan `brand` y `glow-*`.
- Fuentes autoalojadas (paquetes de Fontsource o archivos woff2 en `public/`), no desde Google Fonts: evita una dependencia externa en producción y el parpadeo de carga.
- Clases de componente en `@layer components`: `.cifra`, `.titulo-pagina`, `.frase`, `.titulo-seccion`, `.renglon` / `.puntos`, `.enlace`, `.filtro`, `.entrada`, `.casilla`, `.tabla`.
- Regla de la mono: `.cifra` solo en números puros (montos, fechas en tabla, RUT, conteos). El texto mixto va en la sans.

### 3.3 Kit UI

El kit de `components/ui/` se conserva como API (los nombres no cambian) y se le cambia el estilo. Se suman los componentes propios del Libro:

| Componente | Reemplaza o se basa en | Notas |
| :--- | :--- | :--- |
| `AppHeader` | `MainLayout` | Navegación de texto, botón de tema, UF del día, `AccountMenu`. Navegación con scroll horizontal en móvil. |
| `AccountMenu` | `Menu` | Patrón de menú con teclado (flechas, `Esc`, foco de vuelta). Enlaces a `/dashboard/configuracion/:seccion`. |
| `PageHead` | `PageHeader` | Antetítulo, título Light, frase y acciones. |
| `SectionTitle` | — | Raya de tinta, título y contenido a la derecha (filtros, enlaces). |
| `FilterTabs` | `Tabs` | Botones con `aria-pressed` y conteo en mono; sincronizados con la URL. |
| `LedgerTable` | `Table`, `TH`, `TD`… | Estilo del Libro; filas clicables; columnas que se ocultan por ancho. |
| `TotalLine` | — | Etiqueta y total con doble raya. |
| `Leaders` / `Renglon` | — | Renglones con puntos guía. |
| `MonthRuler` | — | Regla recaudado / atrasado / por vencer. |
| `Money`, `Cifra` | `formatters.ts` | Formato CLP y mono; evita formatear a mano en cada página. |
| `RiskMeter`, `RiskScale` | — | Barras de nivel y escala 0–100. |
| `InstallmentGrid` | — | Grilla de cuotas (a tiempo, con atraso, impaga, por vencer) con su leyenda. |
| `SidePanel` | `Dialog` | Panel lateral con foco atrapado, `Esc`, overlay, ancho normal o ancho, pie de acciones y confirmaciones en línea. |
| `Toast` | `Snackbar` | Aviso breve centrado abajo, `aria-live`. |
| `Switch`, `TextField`, `Select`, `Checkbox`, `Stepper` | los actuales | Solo cambia el estilo. |
| `RutField` | `RUTValidator` | Valida mientras se escribe y formatea al salir del campo. |
| `MoneyField` | — | Entrada CLP que se formatea al salir del campo. |

Se recomienda una ruta solo de desarrollo (`/dev/kit`) que muestre todos los componentes en claro y oscuro, como guía de estilo.

### 3.4 Panel lateral y estado en la URL

- Las fichas y los formularios se abren en `SidePanel`. Ya no hay páginas aparte para crear.
- El estado que se puede compartir va en la URL, igual que en el mockup: `?filtro=atrasados`, `?mes=2026-10`, `?arriendo=123`, `?nuevo=1`. Un enlace abre la página con la ficha ya abierta y el botón "atrás" del navegador la cierra.
- Las rutas antiguas de creación (`propiedades/nuevo`, `personas/propietarios/nuevo`) redirigen a la lista con `?nuevo=1`.

### 3.5 Datos

- Un hook por recurso en `src/hooks/` (`useDashboard`, `useRentals`, `useRental`, `usePayments`, `useProperties`, `usePeople`, `useExpenses`, `useScoring`, `useMe`, `useUsers`, `useCatalogs`) con claves de consulta estables.
- Mutaciones con `useMutation` e invalidación de las consultas afectadas. Por ejemplo, registrar un pago invalida `payments`, `rentals` y `dashboard`.
- Tipos de la API en `src/types/api.ts`, en vez de interfaces sueltas en cada página.
- La UF se obtiene del backend (B2), no llamando a mindicador.cl desde el navegador como hacen hoy `CreateProperty` y `EditPropertyDialog`.
- "Hoy" se calcula con `toLocalISODate(new Date(), user.timezone)`, nunca con `toISOString()`.

### 3.6 Rutas

| Ruta nueva | Antes | Nota |
| :--- | :--- | :--- |
| `/login` | igual | `?motivo=expirada` muestra el aviso de sesión expirada |
| `/dashboard` | `/dashboard` | Resumen |
| `/dashboard/arriendos` | igual | `?arriendo=` abre la ficha y `?nuevo=` el formulario |
| `/dashboard/pagos` | — | Nueva: pagos del mes |
| `/dashboard/arriendos/:id/pagos` | igual | Se conserva, con el diseño nuevo |
| `/dashboard/propiedades` | `/dashboard/propiedades/lista` | La ruta antigua redirige |
| `/dashboard/personas` | `/dashboard/personas/propietarios`, `/arrendatarios` | Las antiguas redirigen a `?tipo=` |
| `/dashboard/gastos` | igual | |
| `/dashboard/riesgo` | `/dashboard/scoring-ia` | La antigua redirige |
| `/dashboard/configuracion/:seccion` | `/dashboard/configuracion` | Secciones: `cuenta`, `seguridad`, `preferencias`, `empresa`, `equipo`, `catalogos` |

### 3.7 Lo que se elimina al final

`DashboardV1.tsx`, Recharts (hoy solo lo usan `Dashboard.tsx` y `DashboardV1.tsx`; el gráfico de 12 meses del Libro son barras en CSS), `MainLayout.tsx`, los diálogos y páginas de creación reemplazados por el panel, los íconos sin uso y los tokens `brand` / `glow-*`.

---

## 4. Cambios de backend

Ordenados por prioridad. Cada uno lleva sus tests en `manage.py test`.

| Id | Cambio | Para | Tamaño | Fase |
| :--- | :--- | :--- | :--- | :--- |
| **B1** | **Pagos del mes.** Filtro por rango de vencimiento (`due_date__gte` / `due_date__lt`, o `month=AAAA-MM`) y por estado (pagado, impago, atrasado). Datos del contrato, la propiedad y el arrendatario en la respuesta. Sin paginación para un mes, o con `page_size` mayor. | Pagos, Resumen | M | 4 |
| **B2** | **Resumen del mes.** Que `dashboard-stats` devuelva las cuotas impagas del mes, los pendientes (contratos que terminan en 30 días o menos, propiedades disponibles con días sin arrendar, cuotas atrasadas, contratos por comenzar) y los movimientos del mes (pagos, gastos, contratos firmados). Y la **UF real** con caché diaria (hoy `uf_value = 0`). | Resumen, cabecera | M | 3 |
| **B3** | **Estado del contrato.** Campos calculados en `RentalSerializer`: `end_date`, `status` (vigente, por terminar, por comenzar, finalizado), resumen de cuotas (pagadas, con atraso, impagas) y próxima cuota, con `annotate` para evitar N+1. Filtro por estado. | Arriendos, fichas | M | 4 |
| **B4** | **Disponibilidad.** `available_since` en la propiedad (se actualiza al finalizar o borrar un contrato; si nunca tuvo contrato, la fecha de creación). Cantidad de contratos para saber si se puede eliminar. | Propiedades, Resumen | S | 5 |
| **B5** | **Resúmenes de personas.** Para propietarios: cantidad de propiedades, cuántas están arrendadas y la suma mensual de arriendos vigentes. Para arrendatarios: contrato vigente (propiedad y monto). `next_payment_date` ya existe. | Personas | S | 5 |
| **B6** | Gastos: filtro por rango de fechas. Los agregados por categoría y por propiedad se pueden calcular en el cliente mientras el volumen sea bajo. | Gastos | S | 6 |
| **B7** | **Riesgo guardado.** Modelo `RiskAssessment` (persona, contrato opcional, entradas, puntaje, nivel, factores, versión del modelo, fecha). Se guarda al evaluar desde Riesgo o al crear un contrato, y aparece en las fichas. De paso, cerrar la brecha de `/api/scoring/*`, que hoy es `AllowAny`. | Riesgo, fichas | M | 6 (opcional) |
| **B8** | Equipo: agregar `last_login` al serializer de usuarios. Las reglas de rango ya existen en `accounts/permissions.py`. | Configuración | S | 7 |
| **B9** | Catálogos: mensajes en español cuando se intenta borrar un tipo de propiedad que está en uso (`ProtectedError` → 400). Cambiar `LANGUAGE_CODE` a `es-cl`, que también es una brecha conocida. | Configuración, errores | S | 7 |
| **B11** | **Ingreso con correo** (opcional). Hoy `api/auth/login/` solo acepta el usuario, aunque el login actual dice "Usuario o correo". Si se quiere ingresar con correo, se agrega un backend de autenticación que busque por `email`; si no, el campo queda como "Usuario", como en el mockup. Los mensajes de simplejwt en español dependen de B9. | Login | S | 2 (opcional) |
| **B10** | **Organización (multi-tenancy).** Modelo `Organization`, FK en los modelos, filtro por organización en los querysets y datos de la empresa. Es el objetivo general del informe, pero es una línea de trabajo de backend propia. | Datos de la empresa | L | En paralelo, fuera de este plan |

Mientras B10 no exista, "Datos de la empresa" se muestra con una nota de que es una propuesta, o se oculta detrás de una bandera.

---

## 5. Fases

Cada fase va en su propia rama (`feat/libro-fN-...`) con commits convencionales en español. Se integra a `main` solo con `npx tsc --noEmit`, `npx vitest run` y `manage.py test` en verde.

### Fase 0: preparación (2–3 días)

- Tokens en `index.css` y `tailwind.config.js`; fuentes autoalojadas; quitar `brand` y `glow-*`.
- `AppThemeProvider` con preferencia "sistema" / "claro" / "oscuro", aplicada antes del primer render (ya ocurre en `index.html`).
- Utilidades nuevas, con tests: `plazo()` ("6 días de atraso", "mañana", "en 3 días"), `fechaCorta()` ("03 nov"), `fechaMedia()` ("3 abr 2026"), `hace()` ("hace 23 días").
- `src/types/api.ts` con los tipos de las respuestas actuales.

**Listo cuando:** la app actual se ve con la paleta y las fuentes nuevas, sin romper nada, y los tests siguen en verde.

### Fase 1: kit UI (1 semana)

- Cambiar el estilo de los componentes de `components/ui/` y crear los nuevos de la sección 3.3.
- `SidePanel` con foco atrapado y devolución del foco (tomado de `fichas.js` y de la lógica de `Dialog`).
- Ruta `/dev/kit`, solo en desarrollo.
- Tests de componentes: `FilterTabs` (cambia la URL y `aria-pressed`), `SidePanel` (`Esc`, foco atrapado, foco devuelto), `RutField`, `MoneyField`, `InstallmentGrid`.

**Listo cuando:** todos los componentes se ven como en el mockup en claro y oscuro, y pasan sus tests.

### Fase 2: login, cabecera y navegación (3–4 días)

- **Login** según [`login.html`](mockup/libro/login.html), rehaciendo la vista de `LoginForm.tsx` y conservando su lógica (`POST api/auth/login/`, decodificación del token, `setSession` con "recordar", redirección si ya hay sesión):
  - dos columnas en escritorio (qué es Nua y el formulario) y una en móvil, con el formulario primero;
  - campo "Usuario" (o "Usuario o correo" si se hace B11), contraseña con "Mostrar / Ocultar", aviso de mayúsculas y las reglas del `loginSchema` mostradas bajo cada campo;
  - estado del servidor con `apiStatus()` (`api/health/`), "Reintentar" y aviso cuando no responde;
  - mensajes por caso (datos incorrectos, sin conexión, error inesperado) y botón "Ingresando…" mientras espera;
  - aviso de **sesión expirada**: el interceptor de `utils/api.ts`, que hoy hace logout y redirige ante un 401, pasa a redirigir a `/login?motivo=expirada`;
  - "¿La olvidaste?" explica que un Master o Admin la restablece desde Equipo, en vez del diálogo con un correo de soporte;
  - se quitan las promesas que el sistema no cumple (cifrado AES-256, conciliación).
- `AppHeader` y `AccountMenu` reemplazan a `MainLayout`; "Cerrar sesión" del menú llama al logout y vuelve al login. Pie con datos de la versión.
- Rutas nuevas y redirecciones de la sección 3.6.
- Rediseño de `NotFound` con los mismos patrones (el mockup no lo incluye).
- Tests: reescribir `components/__tests__/LoginForm.test.tsx` (validación, mostrar contraseña, error 401, sin conexión, sesión expirada) y ampliar `e2e/login.spec.ts` para que ingrese y llegue al Resumen.

**Listo cuando:** se ingresa y se cierra sesión con el login nuevo, se navega por toda la app con la cabecera nueva, las rutas antiguas redirigen, el menú se usa con teclado y el login se ve como el mockup en escritorio, móvil y oscuro.

### Fase 3: Resumen (1 semana) · backend B2

- Frase del mes, `MonthRuler`, tabla "Por cobrar" con filtros, Cartera, Pendientes (se ocultan si la preferencia está apagada), Movimientos y barras de 12 meses (`cashflow_chart` ya existe).
- UF real en la cabecera.
- Ficha de arriendo en `SidePanel` desde la tabla.

**Listo cuando:** las cifras coinciden con la API, la página se ve como `resumen.html` en escritorio, móvil y oscuro, y se reescribe `Dashboard.test.tsx`.

### Fase 4: Arriendos y Pagos (2 semanas) · backend B1 y B3

- **Arriendos:** lista con filtros (vigentes, por terminar, finalizados, todos), búsqueda (el `search_fields` de la API ya existe), grilla de cuotas por fila y total mensual.
- **Ficha de arriendo:** datos del contrato, cuotas y riesgo (si existe B7). Acciones con las reglas reales: finalizar o reactivar (`PATCH active`), y eliminar solo si no hay pagos registrados.
- **Nuevo contrato** en el panel: propiedad disponible, arrendatario sin contrato vigente, monto, duración, inicio, prorrateo y método de pago, con la **vista previa de las cuotas**, calculada igual que en `perform_create`.
- **Pagos:** vista del mes con navegación entre meses, regla del mes y filtros. Registrar pago (fecha y método; el monto no se edita). Vista de un contrato en `arriendos/:id/pagos` y enlace al comprobante cuando exista.

**Listo cuando:** se puede crear un contrato, verlo en Arriendos, registrar un pago y ver el cambio en Pagos y en Resumen, todo contra la API real. Incluye pruebas e2e de ese recorrido.

### Fase 5: Propiedades y Personas (1,5 semanas) · backend B4 y B5

- **Propiedades:** lista con búsqueda, filtro por tipo y por estado, y valor total en UF (quitado el 2026-11-25: sumar el valor de las propiedades no le sirve a la corredora). Ficha con características, valor en UF y en pesos, propietario, contratos, gastos y fotos (`PropertyImage` ya existe). Alta en el panel con los cuatro pasos de hoy (`AddressAndTypeStep`, `FeaturesStep`, `AssignLandlordStep`, `ReviewStep`, a los que solo se les cambia el estilo). Edición en el panel.
- **Personas:** una página con filtro Propietarios / Arrendatarios. Ficha con datos bancarios y propiedades o contrato vigente. Formulario de persona con `RutField`. Eliminar bloqueado con la razón real (tiene propiedades o contratos).

**Listo cuando:** se puede dar de alta una propiedad y un propietario desde el panel, las rutas antiguas redirigen y se eliminan `CreateLandlord`, `CreateRenter` y `QuickCreateTenantDialog`.

### Fase 6: Gastos y Riesgo (1 semana) · backend B6 (y B7 si se aprueba)

- **Gastos:** registro agrupado por mes con subtotales, filtros por categoría y propiedad, boleta adjunta (multipart ya existe), ficha con la boleta y eliminar. Resumen por categoría y por propiedad.
- **Riesgo:** formulario con los campos de `ScoringInput`, ejemplos, resultado con nivel, puntaje, probabilidad, carga del arriendo, factores y recomendación de la API. Aviso de que el modelo apoya la decisión. Con B7: guardar la evaluación y mostrarla en las fichas.

**Listo cuando:** ambas páginas funcionan contra la API real y `features` coinciden entre `ml/serializers.py`, `ml/services.py` y `services/scoringService.ts`.

### Fase 7: Configuración (1 semana) · backend B8 y B9

- **Tu cuenta:** Mi cuenta (`PATCH api/users/me/`), Seguridad (`POST api/users/change-password/`, con las reglas de Django mostradas en vivo) y Preferencias (tema, recordatorio de cobranza, zona horaria). Se migra lo que ya hace `Settings.tsx`.
- **Equipo:** lista de usuarios para Master y Admin, alta, edición y eliminación según `can_manage_target` y `can_assign_role`. Los demás roles no ven esta sección.
- **Catálogos:** tipos de propiedad (con alta y baja si no están en uso), bancos, tipos de cuenta, y regiones y comunas en solo lectura. Edición solo para Master y Admin.
- **Datos de la empresa:** detrás de una bandera hasta que exista B10.

**Listo cuando:** se reescribe `Settings.test.tsx` y las reglas de rol se respetan en la interfaz y en la API.

### Fase 8: cierre (1 semana)

- Eliminar lo de la sección 3.7 y revisar el tamaño del bundle.
- Accesibilidad: recorrido con teclado de todas las páginas, contraste en claro y oscuro, `prefers-reduced-motion`, revisión con Lighthouse o axe.
- e2e completos (sección 6) y comparación visual contra las capturas del mockup.
- Documentación: actualizar `CLAUDE.md` (kit, tokens, rutas), el README del frontend y `anexos/mockup/README.md`.
- Desplegar con `docker-compose.prod.yml` y probar en el entorno de UAT.

### Calendario estimado

| Fase | Duración | Acumulado |
| :--- | :--- | :--- |
| 0 · Preparación | 0,5 semanas | 0,5 |
| 1 · Kit UI | 1 | 1,5 |
| 2 · Login, cabecera y navegación | 0,75 | 2,25 |
| 3 · Resumen | 1 | 3,25 |
| 4 · Arriendos y Pagos | 2 | 5,25 |
| 5 · Propiedades y Personas | 1,5 | 6,75 |
| 6 · Gastos y Riesgo | 1 | 7,75 |
| 7 · Configuración | 1 | 8,75 |
| 8 · Cierre | 1 | 9,75 |

Las estimaciones suponen dedicación parcial y una persona. En el Gantt académico, el mockup cubre el **prototipo UI/UX** del Anteproyecto y esta implementación corresponde a la **codificación iterativa** del Proyecto de Título, antes de la UAT con corredores.

---

## 6. Pruebas

| Nivel | Herramienta | Qué cubre |
| :--- | :--- | :--- |
| Unitarias | Vitest | Formatos (CLP, fechas, plazos, RUT), estado del contrato, vista previa de cuotas (mismo cálculo que `perform_create`, incluido el día 31), reglas de rol (`puedeAdministrar`, `puedeAsignar`). |
| Componentes | Vitest + Testing Library | `FilterTabs`, `SidePanel`, `AccountMenu`, `RutField`, `MoneyField`, `InstallmentGrid`, `MonthRuler`, `LoginForm`. |
| Páginas | Vitest, con `api` y `useQuery` simulados como en `Dashboard.test.tsx` | Que cada página muestre los datos y los estados vacíos y de error. Se pueden reutilizar los datos de `anexos/mockup/libro/datos.js` como fixtures. |
| Backend | `manage.py test` | B1 a B9: filtros, campos calculados, permisos y errores 400. |
| End to end | Playwright (con el stack levantado) | Login; crear contrato → registrar pago → verlo en Resumen; registrar y eliminar gasto; evaluar riesgo; cambiar tema y zona horaria; Equipo con un usuario Admin; móvil a 375 px. |

**Siempre:** `npx tsc --noEmit` sin errores (Vite no revisa tipos), los 49 tests actuales en verde o reescritos, y los 116 tests del backend en verde. Se recomienda agregar un workflow de GitHub Actions con estos tres comandos, porque hoy no hay CI.

---

## 7. Cuándo una página está terminada

- [ ] Se ve como el mockup en escritorio, móvil (375 px) y modo oscuro.
- [ ] Usa la API real; no quedan datos de ejemplo.
- [ ] Tiene estados de carga (`Skeleton`), vacío y error.
- [ ] Los filtros y la ficha abierta se reflejan en la URL.
- [ ] Se usa con teclado; foco visible; el panel atrapa y devuelve el foco.
- [ ] Mono solo en números puros; ladrillo solo para lo que requiere atención.
- [ ] Mensajes en español de Chile, sin "IA" ni jerga técnica.
- [ ] Tests nuevos o actualizados; `tsc` y suites en verde.
- [ ] Sin errores en la consola.

---

## 8. Riesgos

| Riesgo | Efecto | Mitigación |
| :--- | :--- | :--- |
| El modelo de organización (B10) crece y bloquea el resto | Se atrasa todo el frontend | Mantenerlo como línea de trabajo aparte; "Datos de la empresa" va detrás de una bandera. |
| Volumen de datos mayor que el del mockup | Listas lentas o totales incompletos con paginación de 10 | Paginación del servidor en Propiedades, Personas y Gastos cuando pasen de unos cientos de filas; totales calculados en el backend. |
| Consultas N+1 en los campos calculados (B3, B5) | La API se pone lenta | `select_related`, `prefetch_related` y `annotate`; un test que cuente consultas. |
| El panel lateral reemplaza flujos que hoy son páginas | Se pierden enlaces directos | Redirecciones y estado en la URL (sección 3.4). |
| Diferencias entre la vista previa de cuotas y lo que crea el backend | El usuario ve un calendario que no coincide | Un mismo test de casos borde (días 29–31, prorrateo) en el frontend y en el backend. |
| Las métricas del modelo de riesgo no cumplen el RNF05 | La página Riesgo da una señal débil | Mostrar el aviso de apoyo a la decisión; no presentar el puntaje como resultado definitivo. |
| Tests actuales que dependen de textos de la interfaz antigua | Fallan al migrar | Reescribir `LoginForm.test.tsx`, `Dashboard.test.tsx` y `Settings.test.tsx` en sus fases. |

---

## 9. Decisiones pendientes

1. **Riesgo guardado por contrato (B7):** ¿se implementa en este ciclo o las fichas muestran el riesgo solo cuando se evalúa a pedido?
2. **Organización (B10):** ¿en qué momento del Proyecto de Título se aborda? Define si "Datos de la empresa" llega a producción.
3. **Ingreso con correo (B11):** el login ya está aprobado en el mockup con el campo "Usuario". ¿Se agrega el ingreso con correo en el backend o se queda solo con el usuario?
4. **Comprobantes en PDF:** dependen de Celery, que no está instalado. ¿Se mantiene el enlace oculto hasta resolverlo?
5. **CI:** ¿se agrega GitHub Actions en la fase 0?
