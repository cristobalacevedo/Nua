# Plan de implementación: pruebas automatizadas

Plan para llevar las pruebas de Nua a cinco niveles explícitos (unitario, integración, humo, regresión y E2E) y para medir qué tan buenas son. Redactado el 8 de diciembre de 2026 a partir de `main` (commit `29c8852`) y de las mediciones de la iteración I6 (2026-11-25).

> **Estado (8 de diciembre de 2026): P0 terminada.**
> - Cobertura en el CI con piso: backend 90 % (`.coveragerc`, medida 90,4 %) y frontend con los umbrales de `vite.config.js` (83 % de líneas, 81 % de sentencias, 77 % de funciones y 70 % de ramas).
> - `backend/requirements-dev.txt` con `coverage` y `@vitest/coverage-v8` en el frontend. Las demás dependencias de la sección 3.3 se agregan en la fase que las empieza a usar.
> - `manage.py e2e_setup` (6 pruebas) y `e2e/global-setup.mjs`: una corredora propia por corrida con una cuenta y una sesión guardada por rol (cierra DEF-23). `movil.spec.ts` ya usa las sesiones.
> - Etiquetas `@smoke` y `@critical`: 8 e2e críticos corren en cada push y PR.
> - `e2e_test.py` eliminado (DEF-21).
>
> **P1 terminada (8 de diciembre de 2026).**
> - Backend: 50 pruebas unitarias nuevas (389 en total) en `tests_unit.py` de cinco apps. Incluyen RUT, cuotas y meses con `hypothesis`, la matriz de rangos (6 actores × 5 roles), la de suscripciones (5 estados × 7 acciones), los límites efectivos, las reglas del scoring con un modelo falso y `status_on` contra `with_status` en SQL con datos generados. Cobertura 92,0 % (piso 91,5).
> - Frontend: 169 pruebas nuevas (420 en total). Cubren los utils que no tenían prueba, los interceptores de `utils/api.ts`, propiedades con `fast-check`, los stores, `useDebounce` y el kit (teclado, ARIA y axe). Cobertura: 87,8 % de líneas y 75,5 % de ramas (pisos 87 y 75).
> - Tablas compartidas en `backend/testdata/`. `build_installments` quedó extraído a `properties/installments.py`.
> - Defectos que encontraron las pruebas:
>   - **RUT con cero a la izquierda:** el frontend mostraba `01.234.567-4` y el backend guardaba `1.234.567-4`. Se corrigió `formatRUT`.
>   - **Diálogos anidados:** con un `Dialog` abierto dentro de otro, Escape cerraba los dos. Hoy solo afecta a `/dev/kit`. Se corrigió con el mismo apilado de `SidePanel`.
> - Ajustes al plan: el backend no convierte UF ↔ CLP al guardar una propiedad (solo el frontend al mostrarla), así que esa fila de 4.1 se quitó. El estado de la cuota y la tasa del Resumen no tienen función pura en el backend: siguen probados por integración.
>
> **P2 terminada (8 de diciembre de 2026).**
> - **Matriz de acceso** (`organizations/tests_access_matrix.py`): unas 900 peticiones contra la tabla `RULES`, en tres cortes.
>   - Siete actores × 59 endpoints y métodos.
>   - Siete estados de la suscripción.
>   - El plan sin Riesgo.
>   - Además, la mutación de la tabla (Invitado que escribe) da 33 fallas: la matriz sí prueba.
> - **La RLS sola aísla:** con el filtro de la app apagado y la conexión como `nua_app`, no se ve, ni se cambia, ni se referencia nada de otra corredora (`tests_rls_only.py`).
> - **Otras pruebas de integración:**
>   - Concurrencia real con hilos.
>   - Tokens malos y archivos subidos.
>   - Cuerpos generados por `hypothesis`: ningún 500 en unas 400 peticiones.
>   - N+1 de las 12 listas.
>   - Comandos y migraciones de ida y vuelta (la RLS y los permisos siguen en su lugar).
>   - La siembra dos veces.
>   - Fuentes de la UF con `responses`.
> - **Contrato:** `backend/openapi.json` versionado, con prueba de que está al día, y `src/types/contract.test.ts` valida los datos de prueba del frontend.
> - **MSW** en Personas y Pagos: errores de campo del backend, invalidaciones, solo lectura, 404 y 500 con reintentos.
> - **Defectos que encontraron las pruebas (corregidos):**
>   - Dos altas simultáneas con el mismo RUT daban 500 (ahora 400, `save_reporting_duplicates`).
>   - N+1 en `/api/people/` (una consulta por persona), en las fotos y en `created_by`/`updated_by` de cinco listas.
>   - Una fuente de la UF que responde "NaN" o "Infinity" se aceptaba.
>   - El comando `subscription` mostraba un límite de 0 como "sin límite".
>   - DEF-24: las fichas invitaban a reintentar ante un 404.
> - **Ajustes al plan:**
>   - La comparación de tipos con `openapi-typescript` (5.2.2) no aporta mientras 40 campos calculados del backend salgan como texto en el esquema; en su lugar, los datos de prueba se validan contra el esquema.
>   - MSW cubre dos páginas; las demás se migran cuando se toquen.
> - Backend: 442 pruebas, cobertura 94,2 % (piso 93,5). Vitest: 431 (pisos de 88 % de líneas y 76 % de ramas).
>
> **P3 terminada (8 de diciembre de 2026).**
> - **Humo de API e infraestructura** (`backend/smoke/smoke.py`, solo biblioteca estándar): 13 chequeos de la app en unos 2 s contra el stack de producción (sección 6.1).
>   - El Resumen tarda unos 130 ms (tope de 1 s).
>   - Además de lo planeado, prueba el modelo con un cálculo real (`/api/scoring/predict/`, no solo las opciones). También revisa las cabeceras en la API, en un enlace directo y en un recurso con hash (nginx no hereda los `add_header` del `server`).
>   - Con `SMOKE_MANAGE`, corre `check --deploy` y `migrate --check`. Falla con una `SECRET_KEY` débil (W009); las advertencias de TLS se esperan porque el TLS lo pone el balanceador.
>   - **DEF-19** queda como defecto conocido ("xfail"): la foto de la corredora de humo se descarga sin sesión. Cuando se arregle, el humo falla ("xpass") hasta quitar la marca.
> - **Humo de interfaz** (`e2e/humo.spec.ts`, proyecto `smoke`): ingresa, recorre las siete páginas de la cabecera sin errores en la consola del navegador ni `ErrorBoundary`, abre y cierra la ficha de un contrato y cierra la sesión.
>   - Tarda 3 s contra producción y unos 30 s contra Vite.
>   - Es dependencia del proyecto `chromium`: corre primero con cualquier filtro (`--grep`, un archivo) y, si falla, los demás no corren.
> - **`manage.py seed_smoke`:** crea la "Corredora de humo" (`humo@nua.cl`) con una propiedad arrendada, su contrato de 60 meses, una cuota pagada y una foto. Volver a correrlo solo cambia la clave.
>   - Sin `DEBUG` pide `--allow-prod` y una clave que pase los validadores de Django.
> - **CI:** trabajo `smoke` con `docker-compose.prod.yml` (proyecto `nua-smoke`): siembra, `smoke.py` (también la consola) y el proyecto `smoke`.
> - **Ajustes al plan:**
>   - El humo corre en cada PR, no solo en `main`, como pedía el conjunto rápido de 7.1.
>   - `docker-compose.prod.yml` ya no fija los nombres de los contenedores, que impedían dos proyectos `-p` a la vez.
>   - `smoke.py` tiene sus propias pruebas (`core/tests_smoke_script.py`): sus chequeos de la API contra el servidor de pruebas de Django, y las cabeceras, xfail y xpass sin red.
> - Backend: 457 pruebas (15 nuevas). e2e: 27.
>
> **P4 terminada (8 de diciembre de 2026).**
> - **Una prueba por defecto** (7.2): los DEF tienen sus pruebas etiquetadas y `tools/verificar_defectos.py` vuelve a introducir cada uno. Sin el arreglo, fallan sus pruebas en los 22 casos revisados de 15 defectos (más DEF-09 en los e2e). El único hueco fue la fecha futura de un gasto (DEF-05): la prueba existía, pero sin etiqueta.
> - **Regresión del modelo** (7.4, `ml/tests_regression.py`): 23 pruebas en unos 5 s.
>   - El generador reproduce el CSV y el entrenamiento reproduce el `.pkl` byte a byte: el modelo es auditable.
>   - Pisos de métricas, 20 perfiles de referencia, latencia y equidad (falsas alarmas parejas por edad y región).
>   - Nueve `expectedFailure` documentan DEF-15 a DEF-17 con sus valores: monotonía, comuna (72 % de los perfiles cambia de nivel con las 345 comunas), edad, calibración y entradas incoherentes.
>   - DEF-14 (RNF05) se mide sin exigirse: una prueba muestra que ni la fórmula exacta del generador lo alcanza.
> - **Regresión visual** (7.3): 44 capturas en la imagen de Playwright, con la API grabada y el reloj fijo (sin backend ni máscaras). Corren en cada PR en menos de un minuto.
> - **Rendimiento** (7.6): `perf/check_regression.py` cada noche (`nightly.yml`, con todos los e2e). La medición local dio p95 de 210 ms con 50 usuarios (en I6, 229) y 31 ms en el riesgo (en I6, 43).
> - **Pruebas nuevas:** DEF-20 (token de 7 días) como `expectedFailure` y `RiskPanel.test.tsx` (DEF-07).
> - **Arreglos de paso:** `perf/load_test.py` documentaba un `docker run` que se quedaba esperando la base de datos (el `entrypoint` de la imagen); ahora usa `--entrypoint python`.
> - Backend: 486 pruebas. Vitest: 434. e2e: 27, más 44 capturas.
>
> **P5 terminada (9 de diciembre de 2026).**
> - **44 e2e nuevos** (71 en total, 67 sin la consola) en diez archivos: ingreso y sesión, activación, Resumen, suscripción, roles, propiedades, personas, contratos y pagos, gastos y riesgo, Configuración y navegación. Más los paneles con errores de validación en axe (claro y oscuro). Cubren el catálogo de 8.2, salvo "anular el registro" de un pago, que no tiene interfaz (solo la API).
> - **`e2e_setup` crea una corredora por situación**, para que las pruebas que cambian algo no se pisen:
>   - Resumen con cifras conocidas.
>   - Suscripción suspendida, prueba vencida, morosa y cancelada.
>   - Persona natural con un plan sin Riesgo y el cupo lleno.
>   - Modo "solo las propias" con dos corredores.
>   - Una corredora para transferir la titularidad.
>   - Cuentas para cambiar la clave y el correo, una por activar con su enlace, y una del staff.
>   - Usa planes propios (`e2e-corredora`, `e2e-independiente`): en desarrollo, los de Nua se editan desde la consola, y el Independiente local tenía Riesgo.
> - **Lo comparten los specs** por `E2E_DATA` (`e2e/support/data.ts`). `E2E_SETUP=reuse` repite un spec sin volver a crear todo.
> - **Navegadores:** `E2E_NAVEGADOR=firefox|webkit|movil`, un navegador por corrida y con su propia corredora. En el teléfono (Pixel 7) corren los `@movil` y `@critical`; los 12 pasan. Se agregaron video y traza al fallar.
> - **Casos CP:** usan `e2e_setup` y la etiqueta `@cp`, y corren de noche con sus capturas como artefacto.
>   - Nuevos: CP-04 (la API responde 400 en el campo, no 403 como dice el informe) y CP-13 (por la API: el formulario solo ofrece las comunas del modelo).
>   - CP-06 sale de `organizations/tests_rls.py`.
> - **Noche** (`nightly.yml`): una matriz de cuatro navegadores, los casos CP y ZAP baseline contra el stack de producción. La medición local de ZAP: ningún FAIL, 66 chequeos bien y 2 avisos informativos.
> - **Defectos que encontraron las pruebas (corregidos):**
>   - **DEF-25:** el aviso de sesión expirada decía "Vuelve a ingresar para seguir donde estabas", pero el ingreso llevaba al Resumen. Ahora `?volver=` lleva a la página, también desde un enlace sin sesión. Solo acepta rutas de `/dashboard`, así que no sirve de redirección abierta. "Cerrar sesión" no recuerda la página.
>   - **DEF-26:** Riesgo ofrecía "Guardar evaluación" en solo lectura (Invitado o cuenta suspendida), y la API respondía 403. Ahora explica la razón, como las demás páginas.
>   - **DEF-27:** dos filtros cambiados seguidos (la categoría y enseguida la propiedad en Gastos) se pisaban: `setSearchParams` parte de los parámetros del último render, y react-router 7 navega dentro de una transición. Lo destapó un e2e que fallaba a ratos con un worker. `useUrlState` parte ahora del cambio que aún no llega al render.
> - Backend: 489 pruebas. Vitest: 452 (cobertura: 89 % de líneas y 76,5 % de ramas). e2e: 71 y 14 casos CP; las 44 capturas no cambiaron.
>
> **P6 terminada (9 de diciembre de 2026).** El plan está completo.
> - **Cobertura por módulo crítico** (`backend/quality/coverage_floors.py`, en el CI): cada uno de los nueve módulos de la sección 9 con al menos 95 % de líneas y ramas.
>   - Faltaban `properties/views.py` (89,7 %), `organizations/rls.py` (90,5 %) y `organizations/plans.py` (94,0 %).
>   - Se agregaron pruebas de lo que no se recorría: el aviso de cobranza informativo, archivar dos veces, reasignar una archivada, el filtro de tipo inválido, `scan_for_notifications` (desactivado hasta tener Celery) y la RLS fuera de PostgreSQL.
>   - En `plans.py` se quitó código muerto (`check_risk_feature` y `PlanFeatureMissing`, que repetían `RiskFeaturePolicy`).
>   - En el frontend, `utils/` tiene su propio piso en `vite.config.js` (98 % de líneas, 100 % de funciones y 95 % de ramas; medido: 99,2, 100 y 95,4 %).
> - **Mutación:**
>   - Backend, con mutmut (`backend/quality/mutation.py`, en una copia desechable): `core/utils.py` 92,6 %, `properties/installments.py` 100 %, `accounts/permissions.py` 82,7 %, `organizations/subscriptions.py` 86,2 % y `organizations/plans.py` 91,6 %.
>   - Frontend, con Stryker (`npm run mutation` y `quality/mutation-floors.mjs`): los siete archivos de `utils/` entre 83,6 % (`RUTValidator.ts`) y 100 % (`installments.ts`), 88 % en conjunto.
>   - La primera medición dejó tres archivos del frontend y dos módulos del backend bajo el 80 %. Los sobrevivientes eran casos sin probar: el 90 % de uso exacto, el límite cero, 1024 MB, los textos de los estados, los motivos por defecto, la fecha de término de la prueba y los mensajes de los límites. Las pruebas nuevas están en `utils/bordes.test.ts` y en `SubscriptionRuleTests` y `PlanQuotaRuleTests`.
> - **Trazabilidad** (`backend/quality/traceability.py`, en el CI): lee las etiquetas RF de las pruebas y escribe `anexos/matriz-trazabilidad.md`. Todos los RF implementados tienen pruebas en al menos dos niveles: diez en cuatro o cinco, y RF11 en tres.
>   - Backend: `@tag('RFxx')` por clase.
>   - Vitest: el RF en el título de los `describe`.
>   - Playwright: `@RFxx` por prueba.
> - **Semanal** (`semanal.yml`): la mutación de los dos lados, con los informes como artefactos.
> - **Inestabilidad:** de noche, una prueba que pasa al reintentar hace fallar la corrida (`--fail-on-flaky-tests`). Se registra su DEF y se etiqueta `@cuarentena`: sale de los PR y de la corrida principal, y corre aparte sin bloquear.
> - **Ajustes al plan:**
>   - La mutación del backend se mide en los módulos de reglas (RUT, cuotas, rangos de rol, suscripciones y límites). En las vistas, el aislamiento y la RLS, cada mutante pediría correr la matriz de acceso o la de la RLS, de minutos cada una: días por semana. Esos módulos quedan cubiertos por su cobertura de 95 % y por las matrices.
>   - mutmut 2 se eligió en vez de mutmut 3, que solo corre con pytest.
>   - Stryker 10 no reescribe el tsconfig con TypeScript 6 (se le apaga). Las pruebas leen `backend/` con el alias `@backend`, para que también funcionen desde la copia de Stryker.
> - Backend: 515 pruebas, cobertura 95,4 % (el piso global sube de 93,5 a 95 %; los módulos críticos quedan entre 99,2 y 100 %). Vitest: 460. e2e: 71.

> **Después del plan (24 de diciembre de 2026).** Canon en UF (RF05), multas, comprobantes y liquidaciones (RF08), historial inmutable (RF11), avisos de pago (RF12) y cifrado en reposo (RNF01), con DEF-17, DEF-19 y DEF-20 cerrados.
> - Pruebas nuevas: `documents/tests.py`, `notices/tests.py`, `core/tests_encryption.py`, `organizations/tests_history_guard.py`, la tabla compartida `testdata/multas.json`, `e2e/cobranza.spec.ts` y los casos CP-18 a CP-21.
> - El piso de 95 % por módulo crítico suma cifrado, archivos, historial, multas, documentos y avisos.
> - Regresión visual: la tolerancia baja de 1 % a 0,05 %. Con 1 %, un campo nuevo en un formulario pasaba sin aviso.
>
> **Alcance académico.** El cuerpo del plan cubre solo la app de las corredoras. La consola de plataforma queda en el [anexo A](#anexo-a-consola-de-plataforma-fuera-del-alcance-académico) y no se cuenta en informes ni cifras del proyecto de título.

---

## 1. Resumen

- **Punto de partida:** la base es sólida en integración de la API: 287 pruebas de backend sobre PostgreSQL real, con la matriz de aislamiento entre corredoras y la RLS. La cobertura del backend es de 90,4 % en líneas y ramas. Hay 233 pruebas de Vitest, 22 e2e y 12 casos CP.
- **Vacíos principales:**
  1. El frontend se prueba con los hooks simulados (`vi.mock`): ninguna prueba une la página, TanStack Query, axios y la forma real de las respuestas.
  2. No hay contrato entre frontend y backend. `types/api.ts` (686 líneas) se escribe a mano, y la regla de las cuotas está duplicada en Python y TypeScript sin una prueba que las compare.
  3. No hay suite de humo contra el stack de producción.
  4. La regresión es implícita: ninguna prueba está etiquetada por defecto, y no hay regresión visual ni del modelo.
  5. Los e2e cubren el camino feliz de seis flujos, corren solo en Chromium y se lanzan a mano. Dependen además de la cuenta titular de la semilla (DEF-23).
  6. La concurrencia se simula con `mock`, no con transacciones simultáneas.
  7. No se mide la calidad de las pruebas (mutación) ni la cobertura del frontend.
- **Qué significa "al extremo"** (criterios de salida, sección 9):
  - Cada requerimiento implementado tiene pruebas en al menos dos niveles.
  - Cada defecto del registro (DEF-01 a DEF-24) tiene una prueba que falla sin su arreglo.
  - La autorización se prueba con una matriz completa de rol, endpoint, método y estado de suscripción.
  - Los módulos críticos tienen umbrales de cobertura de ramas y de mutación que el CI hace cumplir.
- **Duración estimada:** 8 a 9 semanas en siete fases (sección 11). Cabe en el Proyecto de Título antes de la UAT.

---

## 2. Punto de partida

### 2.1 Inventario (solo la app)

| Nivel actual | Herramienta | Cantidad | Dónde | CI |
| :--- | :--- | ---: | :--- | :--- |
| Backend (API + modelos) | `manage.py test` (unittest de Django) + PostgreSQL 16 | 287 | `*/tests*.py` | Cada push y PR |
| Frontend (componentes y utils) | Vitest 4 + Testing Library + jsdom | 233 | `src/**/*.test.ts(x)` | Cada push y PR |
| E2E | Playwright (Chromium) + axe | 22 | `frontend/e2e/` | A mano (Run workflow) |
| Casos de prueba con captura | Playwright | 12 (CP-01 a CP-15) | `frontend/e2e-cp/casos.spec.ts` | No |
| Carga | `perf/load_test.py` | — | backend | No |
| Seguridad | `pip-audit`, `npm audit`, ZAP baseline (a mano) | — | CI / local | Las auditorías sí |

Se restan las de la consola: 46 del backend, 18 de Vitest y 4 e2e.

### 2.2 Cobertura del backend (I6, módulos de la app bajo 90 %)

| Módulo | Cobertura | Qué falta |
| :--- | ---: | :--- |
| `properties/utils.py` | 25,6 % | Comprobante PDF, desactivado (requiere Celery) |
| `organizations/management/commands/db_app_role.py` | 0 % | El comando que da ingreso a `nua_app` |
| `organizations/management/commands/subscription.py` | 52,4 % | Subcomandos y errores |
| `core/pagination.py` | 69,2 % | Bordes de la paginación |
| `ml/views.py` | 74,0 % | Errores del endpoint de scoring |
| `people/views.py` | 75,6 % | Borrado y búsquedas |
| `ml/services.py` | 78,4 % | Factores de riesgo y ramas de validación |
| `core/utils.py` | 79,6 % | **Validador de RUT** (5 ramas parciales) |
| `core/public_ids.py` | 83,8 % | Errores de `parse_public_id` |
| `organizations/serializers.py` | 88,4 % | Validaciones por tipo de corredora |
| `properties/views.py` | 88,9 % | Ramas de crear, finalizar y reactivar contratos |

El frontend no mide cobertura: `@vitest/coverage-v8` no está instalado.

### 2.3 Vacíos detectados

| Id | Vacío | Nivel afectado |
| :--- | :--- | :--- |
| V1 | No hay `SimpleTestCase`: toda prueba de backend crea BD, incluso las de funciones puras | Unitario |
| V2 | Sin pruebas basadas en propiedades para RUT, cuotas, prorrateo, UF y fechas | Unitario |
| V3 | Sin prueba propia: 8 utils (`activation`, `api`, `apiErrors`, `expenses`, `jwt`, `motion`, `passwordRules`, `roles`), 12 hooks, `useUIStore`, `scoringService` y los componentes del kit de `Autocomplete`, `Dialog`, `Menu`, `Misc`, `Ledger`, `Risk`, `Toast`, `Toggle`, `GuardedActions`, `Button`, `Chip` y `Alert` | Unitario |
| V4 | Las páginas se prueban con `vi.mock` de hooks y de `utils/api`: no se ejercen las invalidaciones, los interceptores (401, 403 `organization_cancelled`) ni los errores de campo | Integración |
| V5 | La matriz de permisos cubre el aislamiento, pero no la combinación de rol, modo de acceso y estado de suscripción para cada endpoint y método | Integración |
| V6 | La RLS se prueba en 9 casos; la matriz de la API corre como superusuario (sin RLS) | Integración |
| V7 | Concurrencia simulada (`test_create_rechecks_availability_with_property_locked` usa `mock`): sin `TransactionTestCase` con hilos | Integración |
| V8 | Sin contrato con el esquema OpenAPI; `types/api.ts`, `scoringService.ts` y `passwordRules.ts` pueden divergir del backend sin que nada falle | Integración |
| V9 | Sin suite de humo; `e2e_test.py` está roto (DEF-21) | Humo |
| V10 | Pruebas sin etiquetas: no se sabe qué prueba protege qué defecto | Regresión |
| V11 | Sin regresión visual ni del modelo ML; el `.pkl` puede cambiar sin que ninguna prueba lo note | Regresión |
| V12 | Los e2e no corren en los PR, solo en Chromium, y comparten la semilla, así que se pisan entre corridas | E2E |
| V13 | Sin e2e para editar, archivar, fotos, reasignar, finalizar y reactivar desde la ficha, anular pagos, suscripción en solo lectura, modo `assigned`, activación y transferencia de titularidad | E2E |
| V14 | No se mide la calidad de las pruebas (mutación) ni se exige un umbral de cobertura | Todos |

---

## 3. Estrategia

### 3.1 Qué va en cada nivel

| Nivel | Qué prueba en Nua | Herramientas | Cuándo corre | Tiempo objetivo |
| :--- | :--- | :--- | :--- | :--- |
| **Unitario** | Una función o clase sin BD ni red: RUT, fechas, cuotas, límites, transiciones, rangos de rol, utils y componentes del kit aislados | `SimpleTestCase`, `hypothesis` · Vitest, `fast-check` | Cada push | < 30 s por lado |
| **Integración** | Varias piezas reales juntas: API + PostgreSQL + RLS + permisos; página + hooks + TanStack Query + axios con la red simulada en la frontera HTTP; contrato con el esquema | `TestCase`/`TransactionTestCase` · Vitest + MSW · `drf-spectacular` + `openapi-typescript` | Cada push | < 6 min backend, < 3 min frontend |
| **Humo** | Si el build desplegado vive: servicios, login, páginas principales, cabeceras de nginx, admin y docs apagados | Script de API + proyecto `smoke` de Playwright | Tras cada despliegue y como primera puerta de los e2e | < 2 min |
| **Regresión** | Que lo que funcionaba siga funcionando: la suite completa, más las pruebas etiquetadas por defecto, la regresión visual, la del modelo y la del esquema de la API | Etiquetas `@tag`/`@DEF-xx`, `toHaveScreenshot`, pruebas de métricas del modelo | Subconjunto rápido en cada PR; todo, cada noche | < 25 min de noche |
| **E2E** | Flujos completos de usuario por rol en el navegador contra el stack real | Playwright (Chromium en PR; Firefox y WebKit de noche), axe | `@critical` en PR; todos en `main` y de noche | < 8 min en PR |

La regresión no es otro tipo de prueba: es un conjunto que se arma con las de los demás niveles y se ejecuta con una frecuencia definida.

### 3.2 Reglas comunes

- **Pruebas como especificación:** el nombre describe la regla de negocio, como en las actuales (`test_collected_payment_cannot_be_deleted_directly`).
- **"Hoy" fijo:** en el backend con `time-machine` (en lugar de parches a `timezone.localdate`). En el frontend con `vi.setSystemTime` y "hoy" como parámetro, como ya hacen `utils/dates.ts`. Toda prueba de bordes de mes corre al menos con `America/Santiago`, `Pacific/Easter` y `UTC`.
- **Datos:** fábricas en `organizations/testing.py`, que se extiende con `make_rental`, `make_payment` y `make_member(role=…)`. Nada depende de `seed_core_data.py`, salvo el humo local.
- **Etiquetas:** Django `@tag("unit"|"integration"|"regresion"|"DEF-03"|"RF05")`; Vitest y Playwright `{ tag: ["@critical", "@DEF-03", "@RF05"] }`. Las etiquetas RF alimentan la matriz de trazabilidad (anexo B).
- **Defecto encontrado = prueba primero:** se escribe la prueba que lo reproduce, se ve fallar, se arregla y se registra el DEF.

### 3.3 Dependencias nuevas

| Lado | Paquete | Para qué |
| :--- | :--- | :--- |
| Backend (`requirements-dev.txt`, nuevo) | `coverage`, `hypothesis`, `time-machine`, `responses`, `mutmut` | Cobertura en CI, propiedades, fechas, HTTP de las fuentes de la UF y mutación |
| Frontend (dev) | `@vitest/coverage-v8`, `msw`, `fast-check`, `vitest-axe`, `openapi-typescript`, `@stryker-mutator/core` + `@stryker-mutator/vitest-runner` | Cobertura, red simulada, propiedades, accesibilidad por componente, tipos del esquema y mutación |

No se agrega ninguna librería de componentes ni de producción.

---

## 4. Pruebas unitarias

### 4.1 Backend

Las funciones puras se prueban con `SimpleTestCase` (sin BD, milisegundos). Donde la lógica vive dentro de una vista se extrae primero a una función. El caso principal es la generación de cuotas, hoy dentro de `RentalViewSet.perform_create`: pasa a `properties/installments.py` (`build_installments(start, months, price, prorated)`), sin cambiar su comportamiento.

| Módulo | Casos | Técnica |
| :--- | :--- | :--- |
| `core/utils.py`, `core/validators.py` (RUT) | Para todo RUT válido generado: `validate_rut(format_rut(x))`; `clean_rut` idempotente; cambiar un dígito o el verificador lo invalida; verificador `K`/`k`; formatos con y sin puntos, guion o espacios; vacíos, letras y largos extremos | `hypothesis` + casos de la tabla compartida (4.3) |
| `properties/installments.py` (nuevo) | Cantidad = duración; vencimientos estrictamente crecientes con `relativedelta` (31 de enero → 28 o 29 de febrero, años bisiestos); primera cuota prorrateada ≤ canon; suma = canon × meses − ajuste del prorrateo; duración de 1 y de 120 meses | `hypothesis` + tabla compartida |
| `Rental.status_on`, `Rental.end_date` | Bordes de `ending` (exactamente 30 días, el día del término, el día después); `upcoming` el día antes del inicio; `ended_on` igual a hoy | Tabla de casos |
| Estado de una cuota | `paid`, `unpaid`, `overdue` y `pending` con vencimiento ayer, hoy y mañana; sin efecto desde `ended_on` | Tabla de casos |
| `properties/dashboard.py` | Tasa de recaudación siempre en [0, 100]; meses sin cuotas; pagos atrasados de meses anteriores; 12 meses con cambio de año | `hypothesis` sobre listas de cuotas |
| `accounts/permissions.py` | Matriz exhaustiva de actor × objetivo (5 roles + superusuario de Django) × acción (ver, crear, editar, borrar, asignar rol, reiniciar clave) contra una tabla declarativa del resultado esperado | `subTest` por celda |
| `organizations/plans.py` | Límite efectivo para cada combinación de ajuste de Nua (nulo, menor y mayor que el plan), plan sin límite y persona natural (siempre 1 usuario) | Tabla de casos |
| `organizations/subscriptions.py` | Las 5 × 7 combinaciones de estado y transición: válida (estado final) o `InvalidTransition`; `trial_expired` derivado de la fecha | Tabla exhaustiva |
| `organizations/scoping.py` | `filter_by_agent` y `sees_all_properties` por rol y modo de acceso | Tabla de casos |
| `core/public_ids.py` | `parse_public_id` con UUID válido, entero, UUID v1, texto, vacío y `None` | Tabla de casos |
| `core/pagination.py`, `core/dates.py` | Página fuera de rango y tamaño máximo; tablas de meses | Casos directos |
| `ml/services.py` | Preparación de las variables; factores de riesgo (cada regla se activa y no se activa); umbrales de nivel; comuna o región desconocida; `model_version` estable para el mismo `.pkl` | Casos directos |
| Serializers | `is_valid()` sin HTTP para cada validación: montos ≤ 0, fecha futura, tipo de persona, prorrateo > canon, campos por tipo de corredora | Tabla de casos |

`properties/utils.py` (comprobante PDF) queda excluido de la cobertura con `# pragma: no cover` mientras Celery no exista: no hay camino que lo ejecute.

### 4.2 Frontend

| Pieza | Casos |
| :--- | :--- |
| `utils/apiErrors.ts` | `apiErrorMessage`, `apiFieldErrors` y `apiErrorCode` con errores de DRF: `detail`, campo, `non_field_errors`, lista, error de red, timeout y respuesta HTML de nginx |
| `utils/installments.ts` | `paymentStatus` (hoy probado dentro de `Installments.test.tsx`) se amplía con la misma tabla de bordes que el backend |
| `utils/passwordRules.ts` | Cada regla por separado y combinadas, con los mismos casos que los validadores de Django (4.3) |
| `utils/roles.ts`, `utils/jwt.ts`, `utils/activation.ts`, `utils/expenses.ts`, `utils/motion.ts` | Etiquetas por rol (incluido "(superusuario)"); token malformado, sin `exp` o vencido; fragmento de activación válido, alterado o vacío; períodos `3m`, `12m`, `anio` y `todo` en cambios de año; `scrollToSection` con movimiento reducido |
| `utils/api.ts` | Bearer agregado; 401 cierra la sesión y lleva a `/login?motivo=expirada`; 403 `organization_cancelled` lleva a `?motivo=cancelada`; otras respuestas no redirigen (con MSW) |
| `utils/RUTValidator.ts`, `utils/formatters.ts`, `utils/dates.ts` | Propiedades con `fast-check`: formatear y validar RUT; `formatMoney` con negativos, cero y miles de millones; `addMonths` igual a `relativedelta`; `toLocalISODate` en zonas a ambos lados de la medianoche UTC |
| `store/useUIStore.ts`, `store/useAuthStore.ts` | Persistencia según "recordarme" (localStorage o sessionStorage); limpiar al cerrar la sesión |
| `hooks/useDebounce.ts` | Con temporizadores falsos |
| Kit (`components/ui`) | Cada componente sin prueba propia: interacción con el teclado (flechas, Enter, Escape, Tab), roles y atributos ARIA, estado deshabilitado y `vitest-axe` sin fallas. Autocomplete abierto durante la animación del panel (DEF-08); `GuardedActions` con la razón visible. Las de `RutField` y `MoneyField` (en `Fields.test.tsx`) se amplían con pegado y borrado |

### 4.3 Tablas compartidas entre Python y TypeScript

Las reglas que existen en los dos lados se prueban con los mismos casos, desde archivos JSON en `testdata/` en la raíz:

- `testdata/rut.json`: RUT válidos e inválidos con su forma canónica.
- `testdata/cuotas.json`: inicio, duración, canon y prorrateo, con el calendario esperado. El backend lo usa en `build_installments` y el frontend en la vista previa de `NewRentalPanel`.
- `testdata/meses.json`: `addMonths` frente a `relativedelta`.
- `testdata/claves.json`: contraseñas con el resultado de los validadores de Django y de `passwordRules.ts`.

Si alguien cambia la regla en un solo lado, falla la prueba del otro.

---

## 5. Pruebas de integración

### 5.1 Backend: API, base de datos y RLS

Las pruebas de API actuales ya son de integración (PostgreSQL real, autenticación real). Se agregan:

1. **Matriz de acceso completa** (`organizations/tests_access_matrix.py`). Se genera desde el router, igual que la de aislamiento, contra una tabla declarativa del resultado esperado. Para no multiplicar todo por todo, va en dos cortes:
   - Rol (titular, administrador, supervisor, corredor en `all` y en `assigned`, invitado y superusuario de Django) × endpoint × método, con la suscripción activa (unas 600 peticiones).
   - Estado de suscripción (sin suscripción, `trial`, `active`, `past_due`, `suspended`, `trial_expired`, `cancelled`) × endpoint × clase de método (lectura, escritura y `allowed_when_read_only`), con un solo rol (unas 500 peticiones).
   - Plan sin `includes_risk` × los endpoints de riesgo.
   - Un endpoint nuevo sin fila en la tabla hace fallar la prueba, como el guardia de aislamiento.
2. **La RLS sola aísla.** La matriz de aislamiento se corre otra vez como `nua_app`, con un token real y con el filtro de la app desactivado (`scope_for_user` parcheado para devolver todo). Así se prueba que la segunda capa basta por sí misma. Hoy solo `test_api_sees_only_its_organization` lo hace, para un caso.
3. **Concurrencia real** (`TransactionTestCase` con dos hilos y una conexión cada uno, sincronizados con `threading.Barrier`):
   - Dos contratos a la vez sobre la misma propiedad: exactamente un 201.
   - Dos propiedades a la vez con el cupo del plan en N − 1: exactamente una se crea.
   - Reactivar un contrato mientras se crea otro sobre la misma propiedad.
   - Registrar y anular el mismo pago a la vez: queda un estado coherente.
   - Dos altas con el mismo RUT de persona: una sola pasa, y la otra recibe 400 (no 500).
4. **Comandos de `manage.py`** con `call_command`: `subscription` (cada subcomando y sus errores), `db_app_role` (crea el ingreso; repetirlo es idempotente), `purge_organization` (sin `--confirm` no cambia nada), `sync_uf` y `refresh_organization_usage`. También `seed_core_data.py` dos veces seguidas sin errores ni duplicados.
5. **Migraciones:** además de `makemigrations --check`, se migra hacia atrás y adelante la última migración de cada app (con `MigrationExecutor`) y se revisa que las políticas de la RLS siguen activas al final.
6. **Fuentes de la UF** con `responses`: timeout, 500, JSON malformado, valor de otra fecha y fuente lenta. Se verifica el orden mindicador.cl → findic.cl → boostr y el respaldo guardado.
7. **Archivos:** tipo de contenido falso (un PDF renombrado `.jpg`), imagen que excede el límite de píxeles de Pillow, nombre con `../`, tamaño justo en el límite del plan y un byte más.
8. **Autenticación:** token vencido, firma alterada, `alg: none`, token de la consola usado en la app, token de un usuario desactivado y token con el `user_id` entero anterior.
9. **N+1 sistemático:** para cada endpoint de lista, el número de consultas con 1 y con 20 registros es el mismo (`CaptureQueriesContext`). Se genera desde el router.
10. **Errores:** ningún endpoint responde 500 ante un cuerpo malformado (JSON inválido, tipos cambiados, campos de más). Se hace con `hypothesis` para generar cuerpos sobre los serializers principales, y todos los mensajes salen en español.

### 5.2 Contrato entre frontend y backend

1. `manage.py spectacular --file schema.yml --validate` en el CI, con `schema.yml` versionado. Un cambio en la API se ve en el diff del PR, y si no se actualizó el archivo el CI falla.
2. `openapi-typescript schema.yml -o src/types/schema.gen.ts`. Una prueba de tipos (`src/types/contract.test-d.ts`, que revisa `tsc`) comprueba que cada tipo de `types/api.ts` es asignable desde el generado para los recursos principales: contratos, cuotas, propiedades, personas, gastos, evaluaciones, `me` y el resumen. La decisión de reemplazar los tipos escritos a mano por los generados queda pendiente (sección 13).
3. Las variables del modelo (`monto_arriendo_clp`, `sueldo_liquido_clp`, …) de `scoringService.ts` se comparan con las del serializer, leídas del esquema.
4. Los manejadores de MSW (5.3) responden con fixtures que se validan contra el esquema en una prueba aparte, para que un fixture desactualizado no haga pasar una prueba falsa.

### 5.3 Frontend: páginas con la red simulada

Se agrega MSW (`src/test/msw/`) y las pruebas nuevas de página dejan de simular los hooks: usan los hooks reales, un `QueryClient` real, axios con sus interceptores y la red simulada en la frontera HTTP. Las pruebas actuales con `vi.mock` se conservan y se migran cuando se toquen.

Casos por página (Resumen, Arriendos, Pagos, Propiedades, Personas, Gastos, Riesgo y Configuración):

- Lista → filtro → URL actualizada → recargar conserva el filtro → abrir la ficha → "atrás" la cierra.
- Crear o editar → la mutación invalida las consultas correctas. Por ejemplo, crear un contrato vuelve a pedir `rentals`, `payments`, `properties` y `dashboard`, y eliminar saca la ficha del caché.
- Errores 400 de campo → `setError` en el campo correcto; 403 `plan_limit` → panel de límite; 403 `organization_suspended` → solo lectura con la razón; 404 en la ficha → mensaje correcto (DEF-24); error de red → sin reintento ante 4xx y con reintento ante 5xx.
- Permisos de `me` → botones habilitados o deshabilitados con la razón, para cada rol (tabla que reusa `makeProfile`).

---

## 6. Pruebas de humo

Hechas en la fase P3 (ver el estado al inicio); `e2e_test.py` (roto, DEF-21) se eliminó y su intención pasó a esta suite.

### 6.1 Humo de API e infraestructura (`backend/smoke/smoke.py`)

Corre con la biblioteca estándar de Python contra una URL base y una cuenta de humo (variables `SMOKE_BASE_URL`, `SMOKE_CONSOLE_URL`, `SMOKE_EMAIL` y `SMOKE_PASSWORD`).

| Chequeo | Esperado |
| :--- | :--- |
| `GET /api/health/` | 200 |
| `POST /api/auth/login/` con la cuenta de humo | 200 con token |
| `GET /api/users/me/` | 200 con la corredora y `access` |
| `GET /api/dashboard-stats/` | 200 en menos de 1 s |
| `GET /api/uf/` | 200 con valor (o `stale: true` con su fecha) |
| `GET /api/scoring/options/` | 200: el modelo cargó |
| `GET /api/properties/`, `/api/rentals/`, `/api/payments/?month=` | 200 |
| Cabeceras en `/` | CSP exacta (`script-src 'self'; style-src 'self'`), `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, COEP y CORP |
| `/admin/` y `/api/docs/` | 404 |
| `/api/backoffice/` desde el origen de la app | 404 |
| `/dashboard/arriendos` (enlace directo) | 200 con `index.html` |
| Recurso estático con hash | 200 con caché larga |
| `manage.py check --deploy` y `showmigrations --plan` | Sin errores ni migraciones pendientes |

### 6.2 Humo de interfaz (proyecto `smoke` de Playwright, `@smoke`)

Ingresar → el Resumen se ve sin errores en la consola del navegador → visitar cada página de la cabecera sin `ErrorBoundary` → abrir y cerrar una ficha → cerrar la sesión. Toma menos de un minuto.

### 6.3 Dónde corre

- En el CI, un trabajo `smoke` levanta `docker-compose.prod.yml` (proyecto `nua-smoke`), siembra la cuenta de humo con `seed_smoke` (comando nuevo, solo con `DEBUG` o con `--allow-prod` explícito) y corre 6.1 y 6.2. Va en cada push y PR.
- Es la primera puerta del trabajo e2e: si el humo falla, no corren los demás.
- En un entorno real, solo los chequeos de lectura, con una corredora de humo dedicada. Nunca con datos de clientes.

---

## 7. Pruebas de regresión

### 7.1 Composición y frecuencia

| Conjunto | Contenido | Cuándo |
| :--- | :--- | :--- |
| Rápido (PR) | Backend completo (con la regresión del modelo) + Vitest + `tsc` + builds + contrato + humo + visual + e2e `@critical` | Cada PR y push |
| Completo (noche) | Todos los e2e + carga (en P5: tres navegadores, `@cp` y ZAP) | Cron diario sobre `main` (`.github/workflows/nightly.yml`) |
| Mutación | `mutmut` y Stryker sobre los módulos críticos | Semanal (P6) |

Desde P0 los e2e `@critical` corren en los PR (cerró V12). La regresión visual pasó al conjunto rápido: es determinista, tarda menos de un minuto y una diferencia intencional se acepta en el mismo PR.

### 7.2 Una prueba por defecto

Cada DEF tiene al menos una prueba etiquetada `DEF-xx`: `@tag('regression', 'DEF-xx')` en el backend (`manage.py test --tag DEF-03`), el id en el nombre de la prueba en Vitest (`-t DEF-07`) y `@DEF-xx` en Playwright.

Para dar por cubierto un defecto, `tools/verificar_defectos.py` vuelve a introducirlo en el código, corre solo sus pruebas (deben fallar) y deja el archivo como estaba. Antes corre las mismas pruebas sin tocar nada (deben pasar).

| Defecto | Prueba que lo protege | Verificado en P4 |
| :--- | :--- | :--- |
| DEF-01 Escalada de rol en `/api/users/` | `accounts/tests.py` `UserAuthorizationTests`; la matriz de acceso | Cualquiera asigna cualquier rol: falla |
| DEF-02 Catálogos y notificaciones abiertos | `core/tests.py` `CatalogAuthorizationTests`, `NotificationAuthorizationTests` | Catálogos globales escribibles; notificaciones de todos: fallan |
| DEF-03 Doble arriendo, condiciones mutables, pagos borrables | `RentalIntegrityTests`, `properties/tests_concurrency.py` | Sin revisar la disponibilidad con la fila bloqueada; condiciones editables; pagos cobrados borrables: fallan |
| DEF-04 RUT repetido en otro formato | `people/tests.py` `PersonValidationTests` | RUT sin formato canónico: falla |
| DEF-05 Fecha futura, montos ≤ 0, calendario editable | `AmountAndTypeValidationTests`, `tests_risk_expenses.py` (fecha del gasto) | Fecha de pago futura y de gasto futura: fallan. La del gasto no se detectaba hasta etiquetar su prueba |
| DEF-06 Tasa sobre 100 %, meses en inglés, mes en UTC | Tres de `DashboardKpiTests` y dos de `UserTimezoneTests` | Tasa con lo pagado de otros meses; meses en inglés; mes en UTC: fallan |
| DEF-07 "Evaluar con IA" con datos inventados | `RiskPage.test.tsx` y `RiskPanel.test.tsx` (nueva) | Evalúa con datos inventados; no parte con los datos del contrato: fallan |
| DEF-08 Autocomplete fuera de pantalla | `Kit.test.tsx` (la lista va en un portal) | La lista queda dentro del panel animado: falla |
| DEF-09 Controles táctiles a 320 px | `e2e/movil.spec.ts` (`@DEF-09`) | Etiquetado; se verifica con los e2e (no entra en la herramienta, que corre Vitest y el backend) |
| DEF-10 Vulnerabilidades de dependencias | `pip-audit` y `npm audit` en el CI | — |
| DEF-11 Valor en pesos recalculado desde la UF | `utils/property.test.ts` (2) | Pesos recalculados desde la UF guardada: falla |
| DEF-12 "Sin conexión" no se recuperaba | `LoginForm.test.tsx` | Sin conexión no vuelve a revisar: falla |
| DEF-13 Ids correlativos | `core/tests_public_ids.py` | Id entero en la API: falla |
| DEF-14 a DEF-17 Modelo | `ml/tests_regression.py` (7.4) | Nueve `expectedFailure`; sin la marca, cada una falla por su aserción con el valor medido (ninguna por un error) |
| DEF-18 UF sin respaldo | `core/tests_uf.py`, `DashboardKpiTests` | UF sin el respaldo guardado: falla |
| DEF-19 `/media/` público (cerrado el 2026-12-24) | `properties/tests_files.py` y `smoke/smoke.py` | Archivos solo con sesión y solo los que la persona puede ver |
| DEF-20 Token de 7 días (cerrado el 2026-12-24) | `accounts/tests_tokens.py` y `src/utils/api.test.ts` | Access de 15 minutos con renovación; el refresh usado no vuelve a servir |
| DEF-21 `e2e_test.py` roto | — | Se eliminó; lo reemplaza el humo (6) |
| DEF-22 Avisos de react-router 6 | `npm audit` en el CI | Cerrado el 2026-12-08 (react-router 7) |
| DEF-23 e2e dependían de la cuenta titular | `organizations/tests_e2e_setup.py` | `e2e_setup` sin la cuenta de invitado: falla |
| DEF-24 La ficha 404 decía "intenta de nuevo" | `PeoplePage.integration.test.tsx`; `e2e/navegacion.spec.ts` (`@DEF-24`) | La ficha 404 invita a reintentar: falla |
| DEF-25 El ingreso no volvía a la página tras una sesión expirada (P5) | `returnTo.test.ts`, `LoginForm.test.tsx`, `api.test.ts`, `AppLayout.test.tsx`; `e2e/ingreso.spec.ts` (`@DEF-25`) | Ingreso siempre al Resumen; el 401 sin la página: fallan |
| DEF-26 Riesgo ofrecía guardar en solo lectura (P5) | `RiskPage.test.tsx`; `e2e/suscripcion.spec.ts` y `e2e/roles.spec.ts` | Guardar habilitado en solo lectura: falla |
| DEF-27 Dos filtros seguidos se pisaban en la URL (P5) | `useUrlState.test.tsx`; `e2e/gastos-filtros.spec.ts` (`@DEF-27`) | El segundo cambio parte del render anterior: falla |

Un `expectedFailure` que empieza a pasar hace fallar la suite ("unexpected success"). Así, cuando se arregla el defecto, la prueba avisa que hay que quitar la marca.

### 7.3 Regresión visual (`frontend/e2e-visual/`)

- 44 capturas: las nueve pantallas (ingreso, Resumen, Arriendos, Pagos, Propiedades, Personas, Gastos, Riesgo y Configuración) en claro y oscuro, a 1366 px y a 375 px con el dedo (36), más una ficha y un formulario abiertos por módulo en escritorio claro (8).
- **Sin backend y sin depender del día**:
  - Las respuestas de la API se grabaron una vez contra el stack de desarrollo con la cuenta titular de `e2e_setup` (`npm run visual:record`), una grabación HAR por captura.
  - Al comparar, se reproducen con el reloj del navegador fijo en el día de la grabación, sobre el build estático `dist-visual/`. Así no hacen falta máscaras para la UF, "hace N días" ni las fechas.
  - Una petición que no está grabada se corta: la pantalla cambia y la prueba falla.
  - Las grabaciones van sin firma en los tokens, sin cabeceras de autenticación y sin la clave.
- Se generan y comparan **dentro de la imagen oficial de Playwright** (`mcr.microsoft.com/playwright:v<versión>-noble`, la misma versión que la instalada) con `npm run visual`, también en Windows. Las fuentes de Nua están autoalojadas.
- Umbral `maxDiffPixelRatio: 0.01`. Una diferencia intencional se acepta con `npm run visual:update` en el mismo PR. Si la pantalla pide un dato nuevo a la API, primero hay que volver a grabar.
- Verificado: con el título de las páginas un punto más chico, fallan las 24 capturas de escritorio y pasan las de 375 px (el cambio era solo desde `sm`).

### 7.4 Regresión del modelo ML (`ml/tests_regression.py`)

El dataset (`ml/data/dataset_arriendos_morosidad_60k.csv`) y el `.pkl` están versionados, así que esto corre en el CI con el resto del backend: 23 pruebas en unos 5 s. Para variar las entradas en lote, `ScoringService` expone `features()` y `probabilities()`, las mismas que usa `predict`.

| Prueba | Criterio | Medido el 2026-12-08 |
| :--- | :--- | :--- |
| Versión fijada | `model_version` y el hash del CSV iguales a los esperados: reentrenar obliga a actualizar la prueba a propósito | Pasa |
| Generador determinista | `generate_rental_dataset.py` con la semilla reproduce el CSV | Pasa: el mismo hash, en 1,2 s |
| Entrenamiento reproducible | `train_delinquency_model.py` reproduce el `.pkl` versionado byte a byte, con las mismas métricas | Pasa, en 2,1 s: el modelo es auditable |
| Comunas | Las del catálogo (`chile_regions_towns.json`) son las que conoce el modelo | Pasa: 345 y 16 regiones |
| Piso de métricas | Split 80/20, `random_state=42`: ROC-AUC ≥ 0,91 y PR-AUC ≥ 0,70 | Pasa (0,919 y 0,711) |
| Métricas de clasificación (DEF-14) | No bajan: con el umbral 0,5, precisión ≥ 0,47, sensibilidad ≥ 0,79 y F1 ≥ 0,59; mejor F1 ≥ 0,66 | Pasa (0,488; 0,809; 0,609; 0,679) |
| RNF05 fuera de alcance | La fórmula exacta del generador, sin su ruido, no llega a F1 0,75 ni a precisión 0,80 con sensibilidad ≥ 0,5 | Pasa: el requisito no se cumple cambiando el modelo, sino los datos o el requisito |
| Predicciones de referencia | 20 perfiles fijos (presets y bordes): mismo nivel y probabilidad ± 0,01 | Pasa |
| Latencia | Inferencia de una fila < 50 ms (mediana de 20) | Pasa (~5 ms con `predict`) |
| DICOM monótono | Tener DICOM nunca baja el riesgo | Pasa |
| Monotonía (DEF-15) | Más atrasos o días de atraso no bajan el riesgo; más sueldo o antigüedad no lo suben (300 perfiles reales; tolerancia 0,01) | `expectedFailure`: fallan el 10 %, 11 %, 68 % y 39 % de los perfiles |
| Invariancia a la comuna (DEF-15) | El mismo perfil no cambia de nivel en ninguna de las 345 comunas | `expectedFailure`: cambia el 72 %. El preset "medio" va de 2 % (Cobquecura) a 87 % (Ovalle) |
| Edad (DEF-15, Ley 21.719) | 20, 30, 45 y 60 años dan el mismo nivel | `expectedFailure`: cambia el 9 % |
| Calibración (DEF-16) | ECE ≤ 0,05 y probabilidad media ≈ tasa real ± 2 puntos | `expectedFailure`: ECE 0,130; media 22,6 % con tasa real 9,5 % |
| Entradas incoherentes (DEF-17) | Sueldo de $1, o días de atraso sin atrasos: 400 | `expectedFailure`: hoy se evalúan |
| Equidad (agregada en P4) | Falsas alarmas ("Alto" a quien paga) parejas entre tramos de edad y entre regiones: diferencia ≤ 5 puntos | Pasa: 6,4 % a 7,7 % por edad; 6,1 % a 9,0 % por región |

La auditoría del 15 de noviembre midió el cambio de comuna con dos comunas al azar (14 %); con las 345 comunas es mucho mayor. La equidad por grupo pasa aunque la edad cambie el nivel de algunos perfiles: los errores que perjudican al postulante se reparten parejo, pero el puntaje de una persona concreta sí depende de su edad.

### 7.5 Regresión de la API

`backend/openapi.json` versionado (P2) es la línea base: un campo que desaparece o cambia de tipo se ve en el diff del PR, y `core/tests_schema.py` falla si el archivo queda desactualizado.

### 7.6 Regresión de rendimiento (noche)

`perf/load_test.py` contra el stack de producción, con 50 usuarios durante 60 s y la cartera de `perf/seed_load.py`; `perf/check_regression.py` revisa el resultado (con sus pruebas en `core/tests_perf_check.py`):

- RNF03: p95 de la carga < 500 ms (en I6 fue 229 ms).
- RNF04: p95 de la estimación de riesgo sin carga < 250 ms (en I6 fue 43 ms).
- Errores en la carga ≤ 1 %.
- No más de un 30 % peor que la última noche que pasó (con 20 ms de holgura).

La medición de referencia vive en la caché de Actions: cada noche restaura la más reciente y, si pasa, guarda la nueva. Una referencia de un equipo de desarrollo no sirve para el runner del CI.

---

## 8. Pruebas E2E

### 8.1 Base

- **Datos propios por corrida.** Un comando `e2e_setup` (solo con `DEBUG`) crea una corredora nueva con una cuenta por rol (titular, administrador, supervisor, corredor e invitado), una segunda corredora para el aislamiento y una cartera determinista: propiedades, personas, contratos con cuotas pagadas, atrasadas y por vencer, y gastos. Las fechas son relativas a hoy. Devuelve las credenciales en JSON al `globalSetup` de Playwright, y el `globalTeardown` la purga. Esto cierra DEF-23 y elimina el choque con el cupo del plan que obligó a correr `configuracion.spec.ts` en serie.
- **Una sesión por rol.** `storageState` por rol: se ingresa una vez por corrida y no en cada prueba.
- **Etiquetas:** `@smoke`, `@critical`, `@regresion`, `@a11y`, `@movil`, `@cp` y `@RFxx`.
- **Navegadores:** Chromium en los PR; Chromium, Firefox, WebKit y un móvil emulado (Pixel 7) de noche. Se elige con `E2E_NAVEGADOR`, un navegador por corrida (P5). En el móvil corren los `@movil` y `@critical`.
- **Diagnóstico:** `trace: "retain-on-failure"`, video y captura al fallar, subidos como artefactos del CI.
- **Estado de la suscripción (P5):** en vez de cambiar el estado durante la corrida, `e2e_setup` crea una corredora por estado (suspendida, prueba vencida, morosa y cancelada), con un plan propio de los e2e. Así las pruebas corren en paralelo sin pisarse.

### 8.2 Catálogo de flujos

| Módulo | Flujo | Rol | Estado |
| :--- | :--- | :--- | :--- |
| Ingreso | Válido con el correo en mayúsculas; clave incorrecta en español | — | Existe (login, CP-01, CP-02) |
| Ingreso | Sesión expirada → aviso | — | Existe |
| Ingreso | "Recordarme": la sesión sobrevive a cerrar la pestaña solo si se marcó | Titular | Nuevo |
| Ingreso | 401 en medio del uso → `/login?motivo=expirada` y volver a la página tras ingresar | Titular | Nuevo |
| Ingreso | Corredora cancelada → aviso y sin ingreso; cuenta de staff rechazada | — | Nuevo |
| Activación | `/activar#…`: saludo, reglas de la clave en vivo, activa una vez; enlace usado o alterado | — | Nuevo |
| Resumen | Las cifras coinciden exactamente con la cartera sembrada (tasa, por cobrar, atrasos, 12 meses) | Titular | Nuevo (CP-15 revisa solo la tasa) |
| Resumen | "Ver el resumen de" un corredor; pendientes que abren la ficha | Titular | Nuevo |
| Propiedades | Crear con propietario nuevo desde el panel | Corredor | Existe |
| Propiedades | Editar (cuatro pasos), en UF y en CLP (DEF-11) | Corredor | Nuevo |
| Propiedades | Archivar con motivo, verla en "Archivadas", desarchivar; no se archiva con contrato activo | Administrador | Nuevo |
| Propiedades | Subir y eliminar fotos | Corredor | Nuevo |
| Propiedades | Reasignar corredor en lote; filtros por tipo, corredor y "sin corredor"; búsqueda | Supervisor | Nuevo |
| Propiedades | Eliminar sin contratos; con contratos lo impide | Administrador | Nuevo |
| Propiedades | Cupo del plan lleno → panel de límite | Titular | Nuevo |
| Personas | Crear, editar y eliminar arrendatario; eliminar con dependencias lo impide | Corredor | Nuevo |
| Personas | RUT repetido en otro formato | Corredor | Existe (CP-07) |
| Arriendos | Crear con la vista previa de las cuotas, con y sin prorrateo | Corredor | Existe (arriendos-pagos, CP-08) |
| Arriendos | La propiedad arrendada no se ofrece | Corredor | Existe (CP-09) |
| Arriendos | Crear arrendatario y evaluar su riesgo desde el panel sin perder lo escrito; la evaluación queda asociada al contrato | Corredor | Nuevo |
| Arriendos | Finalizar → cuotas sin efecto; reactivar; reactivar bloqueado si la propiedad se volvió a arrendar | Administrador | Parcial (CP-10) |
| Arriendos | Eliminar sin pagos; con un pago lo impide | Administrador | Existe (CP-12) |
| Pagos | Registrar | Corredor | Existe |
| Pagos | Fecha futura rechazada | Corredor | Existe (CP-11) |
| Pagos | Anular el registro; filtros por mes y estado; cuotas de un contrato | Corredor | P5, salvo anular: no tiene interfaz (solo `PATCH payment_date: null`) |
| Gastos | Registrar con boleta y eliminar | Corredor | Existe |
| Gastos | Filtros por período, categoría y propiedad; fecha futura rechazada; Autocomplete en el panel (DEF-08) | Corredor | Nuevo |
| Riesgo | Evaluar y guardar en la ficha | Corredor | Existe (CP-14) |
| Riesgo | Errores de validación del perfil; ver el riesgo en la ficha del contrato; plan sin riesgo → "Riesgo" oculto | Corredor, titular | Nuevo |
| Configuración | Equipo: agregar, cambiar rol y eliminar; Administrador con rangos menores; Preferencias; Catálogos | Titular, administrador | Existe |
| Configuración | Mi cuenta: cambiar nombre y correo e ingresar con el correo nuevo | Corredor | Nuevo |
| Configuración | Seguridad: cambiar la clave, cerrar sesión e ingresar con la nueva; la anterior falla | Corredor | Nuevo |
| Configuración | Datos de la corredora con logo; tipo, RUT y nombre legal de solo lectura | Titular | Nuevo |
| Configuración | Transferir la titularidad (pide la clave) y quedar como Administrador | Titular | Nuevo |
| Configuración | Plan y uso: las barras coinciden con la cartera | Titular | Nuevo |
| Roles | Modo `assigned`: dos contextos a la vez; el corredor A no ve la cartera del B, ni por la lista ni por la URL directa de la ficha | Corredor × 2 | Nuevo |
| Roles | Para cada rol, cada página muestra los botones habilitados o deshabilitados con la razón (parametrizada) | 5 roles | Parcial (invitado) |
| Suscripción | Suspendida y prueba vencida: banner y solo lectura en todas las páginas; Mi cuenta y calcular el riesgo siguen; morosa: banner y acceso completo | Titular, corredor | Nuevo |
| Aislamiento | Un registro de otra corredora por URL directa da la ficha "no encontrado" | Titular | Existe (CP-05) |
| Navegación | Rutas antiguas redirigen (tabla completa); "atrás" cierra la ficha; 404 (DEF-24) | — | Parcial |
| Accesibilidad | axe AA en claro y oscuro en todas las páginas, **con cada panel abierto y con errores de validación a la vista**; teclado; movimiento reducido | — | Parcial (falta paneles con errores) |
| Móvil | 375 px y 320 px, controles de 44 px | — | Existe |

Unas 45 pruebas nuevas, que se suman a las 22 actuales. En P5 se escribieron 44, en `ingreso`, `activacion`, `resumen`, `suscripcion`, `roles`, `propiedades-gestion`, `personas-gestion`, `arriendos-ciclo`, `gastos-filtros`, `cuenta` y `navegacion`, más dos pruebas de axe con errores en `accesibilidad`. Las filas "Nuevo" y "Parcial" quedaron cubiertas, salvo la indicada en Pagos.

### 8.3 Casos CP

`e2e-cp/casos.spec.ts` sigue siendo la suite de evidencia con capturas para los informes. CP-04, CP-06 y CP-13 no tienen prueba propia en el archivo (sus capturas salen de otros casos); se agregan o se documenta de cuál salen. La suite se etiqueta `@cp` y pasa a correr en el CI de noche, con el mismo `e2e_setup`.

En P5:
- CP-04: un Administrador ve solo los rangos menores y la API rechaza el suyo. La API responde 400 con el error en `role`, no 403 como dice el informe: hay que corregir el caso en el informe.
- CP-13: la comuna desconocida da 400. Se prueba por la API, sin captura: el formulario solo ofrece las comunas del modelo.
- CP-06: queda en `organizations/tests_rls.py`, `test_without_variable_no_row_is_visible`.
- La suite usa el `globalSetup` de los e2e y corre de noche; las capturas quedan como artefacto `capturas-cp`.

---

## 9. Calidad de las pruebas: criterios de salida

| Métrica | Umbral | Dónde se hace cumplir |
| :--- | :--- | :--- |
| Cobertura del backend (líneas y ramas) | ≥ 92 % global; ≥ 95 % en `organizations/{scoping,rls,plans,subscriptions}.py`, `accounts/permissions.py`, `core/utils.py`, `properties/{views,dashboard,installments}.py` | `coverage report` (`fail_under` de `.coveragerc`) y `backend/quality/coverage_floors.py` por módulo, en el CI |
| Cobertura del frontend | ≥ 80 % de líneas global; ≥ 95 % en `utils/` | `coverage.thresholds` en `vite.config.js` (global y `src/utils/**`) |
| Mutación (backend) | ≥ 80 % de mutantes muertos en los módulos de reglas: `core/utils.py`, `properties/installments.py`, `accounts/permissions.py`, `organizations/{subscriptions,plans}.py` (P6) | `backend/quality/mutation.py` (mutmut 2), semanal (`semanal.yml`); en local, en un contenedor con una copia |
| Mutación (frontend) | ≥ 80 % en `utils/RUTValidator.ts`, `dates.ts`, `formatters.ts`, `installments.ts`, `passwordRules.ts`, `roles.ts` y `plan.ts` | Stryker (`npm run mutation`, con el piso por archivo de `quality/mutation-floors.mjs`), semanal |
| Trazabilidad | Cada RF implementado tiene pruebas en ≥ 2 niveles (anexo B) | `backend/quality/traceability.py` en el CI; la matriz generada está en `anexos/matriz-trazabilidad.md` |
| Defectos | Cada DEF con prueba verificada al revertir su arreglo (7.2) | `tools/verificar_defectos.py` al cerrar el DEF |
| Inestabilidad | Ninguna prueba falla y pasa al reintentar; la que lo hace va a cuarentena (`@cuarentena`) con un DEF | `--fail-on-flaky-tests` de noche; la cuarentena corre aparte y no bloquea |
| Duración | PR < 12 min de reloj; noche < 45 min | Tiempos del CI |

RNF08 del informe ("cobertura ≥ 80 % en la lógica financiera") queda cubierto y medido por el primer umbral.

---

## 10. CI: cuándo corre cada cosa

| Disparador | Trabajos |
| :--- | :--- |
| PR y push | `backend` (tests con cobertura y umbral global y por módulo crítico, incluida la regresión del modelo, `makemigrations --check`, `openapi.json` al día, la matriz de trazabilidad y `pip-audit`) · `frontend` (`tsc` con el contrato, Vitest con cobertura y umbral, builds, `npm audit`) · `smoke` (stack de producción) · `visual` (44 capturas en la imagen de Playwright) · `e2e` (stack de desarrollo, `e2e_setup`, el proyecto `smoke` + `@critical` en Chromium) |
| Noche (cron, `nightly.yml`) | Todos los e2e en Chromium, Firefox, WebKit y Pixel 7 (`@movil` y `@critical`), cada uno con su stack · casos `@cp` con capturas · ZAP baseline · carga contra el stack de producción |
| Semanal (`semanal.yml`, domingo) | Mutación del backend (mutmut, módulos de reglas) y del frontend (Stryker, `utils/`), con los informes como artefactos |
| Despliegue | Humo 6.1 y 6.2 contra el entorno destino; si falla, se vuelve a la versión anterior |

El backend se puede partir en dos trabajos paralelos (unitarias y matrices) si pasa de 8 minutos. `manage.py test --parallel` queda por probar con la RLS, porque cada clon de la BD debe tener el rol `nua_app` y sus políticas.

---

## 11. Fases y estimación

| Fase | Contenido | Duración |
| :--- | :--- | :--- |
| P0 Base | `requirements-dev.txt` y dependencias del frontend; cobertura en el CI (con el umbral actual como piso); etiquetas; `e2e_setup` y `storageState`; e2e `@critical` en los PR; eliminar `e2e_test.py` | 1 semana |
| P1 Unitarias | Extraer `build_installments`; pruebas de propiedades y tablas compartidas (4.3); módulos de 4.1; utils, stores y kit de 4.2 | 1,5 semanas |
| P2 Integración | Matriz de acceso; la RLS sola; concurrencia; comandos y migraciones; UF con `responses`; archivos; autenticación; N+1; esquema y contrato; MSW en las páginas | 2 semanas |
| P3 Humo | `smoke.py`, proyecto `smoke`, `seed_smoke` y el trabajo del CI con el stack de producción | 0,5 semanas |
| P4 Regresión | Etiquetar y verificar DEF-01 a DEF-24 revirtiendo cada arreglo; regresión visual; regresión del modelo; carga de noche | 1,5 semanas |
| P5 E2E | Flujos nuevos de 8.2, roles, suscripción, `assigned` con dos contextos, tres navegadores, CP completos | 2 semanas |
| P6 Calidad | Mutación, umbrales definitivos, matriz de trazabilidad y limpieza de inestables | 0,5 a 1 semana |

**Orden por riesgo:** después de P0 conviene adelantar la matriz de acceso y la de la RLS sola (P2, puntos 1 y 2), porque protegen el objetivo general (aislamiento entre corredoras) y el OE1.

**Volumen estimado al terminar:** unas 250 pruebas más en el backend (sin contar las celdas de las matrices), unas 200 más en Vitest y unas 45 e2e más.

---

## 12. Riesgos

| Riesgo | Efecto | Mitigación |
| :--- | :--- | :--- |
| Las matrices alargan la suite | PR lentos | `subTest` dentro de una sola transacción por corte; trabajos paralelos; las matrices completas de noche y una muestra en el PR |
| Capturas visuales que dependen del sistema | Falsos positivos | Generarlas y compararlas solo en la imagen de Playwright |
| Vitest no arranca en el host bajo OneDrive | No se puede correr local | Correrlo desde una copia fuera de OneDrive o en el CI (ya documentado en `CLAUDE.md`) |
| Las pruebas destapan defectos reales | Suite en rojo | Se registran como DEF y se marcan `expectedFailure` con el id; nunca se borran ni se debilitan para que pase |
| Minutos de GitHub Actions (e2e en cada PR) | Costo o cupo | Solo `@critical` en el PR; lo demás de noche |
| Fixtures de MSW desactualizados | Pruebas que pasan en falso | Validarlos contra `schema.yml` (5.2.4) |

---

## 13. Decisiones pendientes

1. **Throttling del ingreso de la app.** `/api/auth/login/` no tiene límite de intentos (solo la consola y la activación lo tienen). Una prueba de fuerza bruta fallaría hoy. Se decide si se agrega el límite (y la prueba) o si se registra como DEF.
2. **Tipos generados.** Reemplazar `types/api.ts` por los tipos generados del esquema, o solo comprobar que son compatibles (5.2.2).
3. **E2E en los PR.** Aceptar el costo de unos 8 minutos por PR, o dejarlos solo en `main` y de noche.
4. **Regresión visual.** Mantener 36 o más capturas base cuesta trabajo en cada cambio de diseño. Se puede limitar a claro, a 1366 px y a 375 px.
5. **DEF-19 y DEF-20 con `expectedFailure`** (documentan el defecto en la suite) o solo en el registro de defectos.

---

## Anexo A: Consola de plataforma (fuera del alcance académico)

Ya tiene 46 pruebas de backend, 18 de Vitest y 4 e2e. Se completa con lo mismo de arriba, en trabajos y etiquetas propias (`@consola`) para poder restarlas de las cifras del proyecto:

- **Unitarias:** MFA con la deriva del reloj (±1 paso) y el mismo código usado dos veces; códigos de recuperación con hash; enmascarado del RUT.
- **Integración:**
  - Throttling `backoffice_auth`: el sexto intento da 429.
  - Tokens de la app en la consola y viceversa.
  - Vencimiento del refresh a las 8 h aunque se rote.
  - Cada mutación deja una sola entrada de auditoría, también ante un fallo a mitad de camino.
  - Matriz de los permisos del staff generada desde su router.
- **Humo:** origen `consola.localhost`: la consola carga y su ingreso responde; el resto de la API, `/media/`, `/static/` y `/admin/` dan 404, y `CONSOLE_ALLOWED_IPS` se respeta.
- **E2E:** alta en cinco pasos con el enlace mostrado una vez; cada acción de suscripción desde la ficha; staff y reinicio del MFA; cierre por inactividad a los 15 minutos (con el reloj de Playwright).

---

## Anexo B: Matriz de trazabilidad (requerimiento → niveles)

U = unitario, I = integración, H = humo, R = regresión etiquetada, E = E2E. ✓ existe, + se agrega en este plan. La matriz medida, con la cantidad de pruebas por celda, la genera `backend/quality/traceability.py` en `anexos/matriz-trazabilidad.md` (P6).

| Requerimiento | U | I | H | R | E |
| :--- | :---: | :---: | :---: | :---: | :---: |
| RF01 Acceso y roles | + (rangos) | ✓ + (matriz de acceso) | + (ingreso) | + (DEF-01) | ✓ + |
| RF02 Aislamiento | + (scoping) | ✓ + (la RLS sola) | — | + (DEF-13) | ✓ + |
| RF03 Personas | + (RUT con propiedades) | ✓ + (concurrencia RUT) | — | + (DEF-04) | ✓ + |
| RF04 Propiedades y gastos | ✓ (UF ↔ CLP, frontend) | ✓ + (archivos) | + (lista) | + (DEF-08, DEF-11) | ✓ + |
| RF05 Contratos | + (cuotas, estados) | ✓ + (concurrencia) | + (lista) | + (DEF-03) | ✓ + |
| RF06 UF | + | ✓ + (`responses`) | + (`/api/uf/`) | + (DEF-18) | — |
| RF07 Registro de pagos | + (estado de la cuota) | ✓ + | + (lista) | + (DEF-05) | ✓ + |
| RF09 Scoring | + (factores, niveles) | ✓ | + (opciones) | + (modelo, DEF-07, DEF-14 a 17) | ✓ + |
| RF11 Auditoría (historial y protección) | + (permisos de la base) | ✓ + (migraciones, historial inmutable y eliminación lógica) | — | + (DEF-03) | + (historial del contrato) |
| RF12 Avisos de pago por correo y en la app | + (bordes de 30 días) | ✓ + (recordatorio, atrasadas, una vez por cuota) | — | — | + |
| RF13 Dashboard | + (tasa con propiedades) | ✓ | + (tiempo) | + (DEF-06, visual) | + |
| RNF02 Seguridad | — | + (autenticación, archivos) | + (cabeceras, admin) | + (DEF-10, 19, 20) | — |
| RNF03/RNF04 Rendimiento | + (latencia del modelo) | + (N+1) | + (< 1 s) | + (carga de noche) | — |
| RNF05 Métricas del modelo | — | — | — | + (piso y `expectedFailure`) | — |
| RNF06 UF de respaldo | — | ✓ | — | + (DEF-18) | — |
| RNF07 Accesibilidad y móvil | + (axe por componente) | — | — | + (DEF-09, visual) | ✓ + |
| RNF08 Cobertura financiera | Umbral de la sección 9 | | | | |

RF10 (SHAP) y RF14 (portal) no tienen pruebas porque no están implementados; se agregan con su desarrollo. RF08 (multas, comprobantes y liquidaciones) y RNF01 (cifrado en reposo) se implementaron el 2026-12-24 con sus pruebas: `documents/tests.py`, `core/tests_encryption.py`, `testdata/multas.json`, `Settlements.integration.test.tsx` y `e2e/cobranza.spec.ts`.
