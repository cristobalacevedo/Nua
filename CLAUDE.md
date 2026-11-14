# CLAUDE.md — Nua

Nua es una plataforma SaaS PropTech para corredoras de propiedades PYME en Chile: gestión del ciclo de arriendo (propietarios, arrendatarios, propiedades, contratos, pagos y gastos) más un **scoring de morosidad con ML supervisado** (LightGBM entrenado con datos sintéticos). Es el proyecto de título de Ingeniería Civil Informática (UNAB) de Cristóbal Acevedo; ver "Contexto académico" al final.

Monorepo con Docker Compose: `backend/` (Django 6 + DRF + PostgreSQL 16) y `frontend/` (React 18 + TypeScript + Vite 5).

## Comandos

Todo corre con Docker desde la raíz (`nua_db`, `nua_backend`, `nua_frontend`). **El Python del host no funciona: usa siempre `docker compose exec backend ...`.**

```bash
docker compose up --build                                   # levanta db:5432, backend:8000, frontend:5173 y consola:5175
docker compose exec backend python seed_core_data.py        # catálogos, admin, tres corredoras de ejemplo y el staff de desarrollo
docker compose exec backend python seed_api.py              # datos de prueba vía API (opcional; después de seed_core_data)
docker compose exec backend python manage.py makemigrations
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py test --noinput # 299 tests, deben pasar
docker compose exec backend python manage.py subscription <id o RUT> show|suspend|reactivate|…  # suscripción de una corredora
docker compose exec backend python manage.py refresh_organization_usage  # uso de cada corredora (OrganizationUsage)
docker compose exec backend python manage.py create_staff --email … --role OWNER|OPERATOR|VIEWER  # staff de la consola
docker compose exec backend python manage.py reset_staff_mfa --email … --reason "…"  # vuelve a enrolar el MFA
docker compose exec backend python manage.py activation_link --email … --reason "…" --verification "…"  # enlace /activar
```

Frontend: los tests se corren **en el host** (Node 24). En el contenedor (Node 20) vitest 4 / jsdom 30 no arrancan.

```bash
cd frontend && npx vitest run          # 229 tests (18 de la consola)
cd frontend && npx tsc --noEmit        # type-check (vite build NO hace type-check)
cd frontend && npx playwright test     # 26 e2e (4 de la consola), requiere el stack levantado (los de arriendos, propiedades, gastos y configuración crean y borran sus datos)
```

- Los e2e incluyen accesibilidad (`e2e/accesibilidad.spec.ts`: axe WCAG 2.1 A/AA en claro y oscuro, teclado y movimiento reducido) y móvil a 375 px (`e2e/movil.spec.ts`: sin desborde, panel a pantalla completa, la barra muestra la página activa, formulario de propiedad a 320 px y controles de 44 px con el dedo; `hasTouch` basta para `pointer: coarse`). Para otro entorno: `E2E_BASE_URL`, `E2E_API_URL`, `E2E_EMAIL` (por defecto el del titular de `seed_core_data.py`; si cambiaste el correo de esa cuenta en Mi cuenta, pásalo aquí), `E2E_PASSWORD`. Se ingresa con el correo. En Playwright el movimiento reducido va en `contextOptions: { reducedMotion }` (como opción directa de `test.use` se ignora).
- `e2e/consola.spec.ts` prueba la consola en `E2E_CONSOLE_URL` (por defecto `http://localhost:5175`) con las cuentas `consola-e2e@nua.cl` (Owner) y `lectura-e2e@nua.cl` (Lectura) que crea `seed_core_data.py` solo con `DEBUG`, con el MFA ya enrolado: el spec calcula el código TOTP con el secreto fijo de desarrollo (`E2E_OWNER_TOTP`, `E2E_VIEWER_TOTP` para otras cuentas). Corre en serie e ingresa por la API para no gastar códigos; repetirlo en menos de un minuto puede chocar con el límite de 5 ingresos por minuto (429).
- Producción: `SECRET_KEY=... docker compose -f docker-compose.prod.yml up -d --build` (nginx en el puerto `PROD_HTTP_PORT`, 80 por defecto). El build del frontend usa Node 24 y `VITE_API_URL=/`; nginx reenvía `/api/` y `/admin/` y sirve `/media/` y `/static/` desde los volúmenes (con `DEBUG=False` Django no los sirve; el entrypoint corre `collectstatic`).

- Vitest usa `testTimeout: 15000` (`vite.config.js`): los flujos largos de los paneles pasaban los 5 s por defecto con todos los archivos en paralelo.
- `configuracion.spec.ts` corre en un solo worker (`test.describe.configure({ mode: "default" })`): con `fullyParallel`, cada worker creaba sus usuarios y la corredora de prueba llegaba al cupo de su plan.
- Swagger en `http://localhost:8000/api/docs/`. Django admin en `/admin/`.
- Logs del backend: `backend/nua_debug.log`. Lee solo las últimas líneas, no el archivo entero.
- Los scripts sueltos en `backend/` (`e2e_test.py`, `test_predict.py`, `verify_schema.py`) **no** entran en `manage.py test`. `e2e_test.py` se corre aparte con `manage.py test e2e_test`.
- ML: `generate_rental_dataset.py` genera el CSV sintético y `train_delinquency_model.py` reentrena. Ambos escriben en `backend/ml/{data,models}/`.

## Arquitectura backend (`backend/`)

| App | Contenido |
|---|---|
| `accounts` | `User` custom (`AUTH_USER_MODEL`) con `role` (MASTER/ADMIN/SUPERUSER/USER/GUEST, rol dentro de la corredora), `organization` (una sola), `platform_role` (staff de Nua, excluye tener corredora; para la futura consola), `rut` (único en la corredora; Equipo lo pide) y `timezone` (IANA, por defecto `America/Santiago`); login JWT con **correo** y contraseña en `/api/auth/login/` (`accounts/backends.py`, `EmailBackend`; el correo es obligatorio y único en Nua sin importar mayúsculas, y `username` es interno, lo arma el backend; fija `last_login`: `UPDATE_LAST_LOGIN`). Un solo titular (MASTER) por corredora (constraint), que no se asigna: lo transfiere él mismo en `POST /api/organization/transfer-ownership/` (`new_titular`, `password`) y pasa a ADMIN. Una persona natural tiene un solo usuario (`User.save()` y la API lo impiden). En la interfaz: Titular, Administrador, Supervisor (SUPERUSER), Corredor (USER) e Invitado (GUEST, solo lectura de la cartera). La zona del usuario se activa en cada petición (`accounts/authentication.py`), así `timezone.localdate()` es "hoy" para ese usuario. Reglas de rango en `accounts/permissions.py`, solo dentro de la misma corredora (el superusuario de Django cuenta como MASTER de la suya) |
| `organizations` | La corredora (`Organization`, el "tenant" del SaaS; en el código nunca se llama tenant porque eso es el arrendatario): persona natural o jurídica (`kind`), RUT único, domicilio obligatorio y campos por tipo (`CheckConstraint`). `GET/PATCH /api/organization/` (la del usuario; editan titular y administradores; tipo, RUT y nombre legal de solo lectura, se corrigen en el admin de Django). El aislamiento vive en `organizations/scoping.py` (ver abajo). Planes, suscripción y uso (fase 3, ver abajo): `Plan`, `Subscription`, `OrganizationUsage`, `plans.py`, `subscriptions.py`, `policies.py` y `usage.py`. Ayudantes de tests en `organizations/testing.py` (`make_plan`, `subscribe`) |
| `core` | Country/Region/Town, Bank, BankAccountType, Notification; validador de RUT y `format_rut` (formato canónico "12.345.678-5") en `core/utils.py` y `core/validators.py`; `uf_utils.get_cached_uf_value()` (UF de mindicador.cl con caché diaria; `GET /api/uf/`); meses en español en `core/dates.py` |
| `people` | `Person` único, diferenciado por `type` (`PersonType`: `landlord`, `tenant`, `broker` = corredor externo, `doorman`, `admin`); el RUT se guarda en formato canónico y es único por tipo dentro de la corredora (constraint en BD). `/api/landlords/` y `/api/tenants/` fijan su tipo y no aceptan otro |
| `properties` | Property, Rental, Payment, Expense, PropertyImage; `DashboardViewSet` (`/api/dashboard-stats/`) con los KPIs, 12 meses de flujo, UF y el resumen del mes de `properties/dashboard.py` (cuotas por cobrar, pendientes y movimientos) |
| `ml` | `ScoringService` (singleton, carga `ml/models/*.pkl`), endpoints `/api/scoring/predict/` y `/options/` (requieren sesión) y `RiskAssessmentViewSet` |
| `backoffice` | Consola de plataforma: MFA del staff (`StaffMFA`, `RecoveryCode`, `mfa.py`), tokens propios (`tokens.py`), `BackofficeJWTAuthentication`, roles del staff (`permissions.py`), auditoría (`AuditEntry`, `audit.py`) y la API de la consola (`api.py` con las vistas, `services.py` con las operaciones y su auditoría, `serializers.py`). Todo en `api/backoffice/`, con su propio router y autenticación (ver abajo); comandos `create_staff`, `reset_staff_mfa` y `activation_link` |

- Todos los modelos heredan `core.models_base.TimeStampedModel`: `created_at`, `updated_at` y auditoría con `django-simple-history`.
- **Multi-tenant (fase 1 de `anexos/plan-consola-plataforma.md`)**: toda la cartera (`Person`, `Property`, `Rental`, `Payment`, `Expense`, `PropertyImage`, `RiskAssessment`) tiene `organization` NOT NULL, desnormalizada en cada tabla.
  - Los hijos la heredan del padre en `save()` (`inherit_organization`: cuota ← contrato ← propiedad ← propietario) y mezclar corredoras lanza `ValueError`. **`bulk_create` no pasa por `save()`: fija `organization_id` a mano** (lo hace `RentalViewSet`).
  - En la API, `IsOrganizationMember` va en los permisos por defecto (sin corredora, 403) y los ViewSets de la cartera usan `OrganizationScopedMixin` (queryset y altas de la corredora del usuario; acciones propias con `self.scope(qs)`). Los serializers heredan `OrganizationScopedSerializer` (`organization` de solo lectura y FK limitadas a la corredora: un id ajeno da `does_not_exist`, igual que uno inexistente) y los filtros, `OrganizationFilterSet`/`OrganizationFilterBackend`.
  - Un ViewSet nuevo debe usar el mixin, ser `GlobalCatalogViewSet` o declararse en `NOT_ORGANIZATION_DATA` de `organizations/tests_isolation.py`; si no, el test guardia falla. La matriz de ese archivo prueba lista, detalle, edición, borrado, FK y filtros de todos los ViewSets registrados.
  - Unicidad por corredora: RUT de persona (por tipo), `rol_sii` y RUT de usuario. Los mensajes no revelan otras corredoras.
  - Catálogos: país, región, comuna, banco y tipo de cuenta son globales y de solo lectura en la API (`GlobalCatalogViewSet`; se editan en el admin de Django). `PropertyType` sin corredora es global; con corredora, propio (lo crean y borran titular y administradores; `is_global`, y `properties_count` cuenta solo la corredora).
  - La migración `organizations/0002_corredora_inicial` pasó los datos existentes a una "Corredora inicial" (RUT de relleno 76.000.000-0: corrígelo en el admin). `seed_core_data.py` crea "Corredora demo" (titular `admin`), "Corredora B" (`corredora_b`) y "Marcela Tapia Propiedades" (persona natural, `independiente`), con la misma clave de desarrollo que `admin`.
- Crear un `Rental` genera, en una transacción atómica, un `Payment` por mes (el primero puede ir prorrateado) y marca la propiedad como `available=False` (`properties/views.py`). Desactivar o borrar el arriendo la libera.
  - Crear, reactivar y borrar bloquean la fila de la propiedad (`select_for_update`); un contrato nuevo siempre parte activo y no se reactiva si la propiedad tiene otro contrato activo.
  - Las condiciones (propiedad, arrendatario, precio, duración, inicio, prorrateo) son inmutables tras crear el contrato: para cambiarlas se finaliza y se crea uno nuevo.
  - Un `Payment` con `payment_date` no se puede borrar, ni en cascada (`properties/signals.py` lanza `ProtectedError`; la API responde 400). Sí se puede anular el registro (`PATCH payment_date: null`).
  - `Rental.end_date` (inicio + duración, se calcula en `save()`) y `Rental.ended_on` (se fija al finalizar y se borra al reactivar). Las cuotas sin pagar que vencen desde `ended_on` quedan **sin efecto**: no se borran, pero `Payment.objects.in_force()` las excluye de lo esperado y lo por cobrar. Usa `in_force()` en todo cálculo de cobranza.
  - Estado del contrato (`current`, `ending` = termina en 30 días o menos o ya pasó su término, `upcoming`, `ended`): `Rental.status_on(today)` y `Rental.objects.with_status(...)`. El serializer agrega `status`, `installments` (resumen), `next_installment` y `schedule`, con las cuotas precargadas (sin N+1).
  - Filtros: `/api/rentals/?status=&active=&search=&ordering=` y `/api/rentals/summary/` (cantidad y suma mensual por estado); `/api/payments/?month=AAAA-MM&state=paid|unpaid|overdue|pending&in_force=true` con `number` y `rental_detail`; `/api/tenants/?has_active_rental=false`.
- Propiedades (B4): `Property.available_since` (lo mantienen `mark_available()` y `RentalViewSet` al crear, finalizar, reactivar o borrar contratos; una propiedad nueva parte disponible hoy). La API agrega `current_rental` y `rentals_count` (con contratos no se puede eliminar) y `/api/properties/summary/?search=&property_type=&agent=` (cantidad y valor en UF por estado, sin corredor a cargo, `unassigned`, y archivadas, `archived`, que no entran en las demás cifras). Las fotos se suben a `/api/property-images/` (multipart con `property`).
- **`Property.price_clp` / `price_uf` son el valor de la propiedad, no el arriendo** (`is_uf` dice cuál se ingresó; el otro se calcula con la UF del día al guardar).
- Configuración (B8, B9): `api/users/` (Equipo, solo la corredora del usuario) trae `last_login`, `is_superuser`, `rut` y `manageable` (si quien consulta puede editar o eliminar la cuenta; nunca la propia); `api/users/me/` trae `last_login`, `rut`, `organization` (id, tipo, nombre y `property_access`) y `permissions` (`manage_users`, `manage_catalogs`, `manage_organization`, `assignable_roles`, `transfer_ownership`, `assign_agents`, `write_portfolio`, `see_all_properties`), así la interfaz no repite las reglas de rango. `api/users/` agrega `assigned_properties` (con propiedades a cargo la cuenta no se elimina) y `api/users/agents/` lista a quienes pueden tener propiedades a cargo (activos y no invitados). Catálogos: `/api/property-types/` trae `properties_count` (con propiedades no se borra) y no acepta nombres repetidos sin importar mayúsculas; `/api/regions/` trae `towns_count`. `LANGUAGE_CODE = 'es-cl'`: los mensajes de Django, DRF y simplejwt llegan en español.
- Personas (B5): `/api/landlords/` y `/api/tenants/` aceptan `?search=` y traen `summary` (propietario: propiedades, arrendadas y suma mensual; arrendatario: contrato vigente con próxima cuota y cantidad de contratos), anotado o precargado sin N+1. `/api/people/summary/` cuenta propietarios, arrendatarios, con contrato y con cuotas atrasadas.
- Gastos (B6): `/api/expenses/?date__gte=&date__lte=&property=&category=` con `property_detail` (dirección y propietario); la fecha no puede ser futura y la boleta (`invoice_image`) se sube como multipart. Al eliminar un gasto o una foto se borra su archivo (`properties/signals.py`). Los archivos viven en el volumen `media_data`, no en el repo.
- Riesgo guardado (B7): `RiskAssessment` (en `properties/models.py`, porque `ml/models/` es la carpeta de los `.pkl`) guarda entradas, puntaje, nivel, factores, recomendación y versión del modelo (tipo + hash del `.pkl`, `ScoringService.model_version`). `/api/risk-assessments/?person=&rental=` (crear, listar y eliminar; no se edita): al crearla el backend vuelve a calcular el resultado. Al crear un contrato se le asocia la última evaluación sin contrato del arrendatario (180 días). El Resumen trae `risk_level` por cuota. `/api/scoring/*` ya requiere sesión.
- Roles y visibilidad (fase 2 de `anexos/plan-consola-plataforma.md`):
  - `OrganizationRolePolicy` (en `OrganizationScopedMixin`): el Invitado solo lee la cartera (403 al escribir).
  - `Organization.property_access`: `all` (todo el equipo ve todo) o `assigned` (cada Corredor ve solo sus propiedades y lo que cuelga de ellas: propietarios, arrendatarios, contratos, cuotas, gastos, fotos y evaluaciones). Titular, administradores, supervisores e invitados ven todo (`sees_all_properties`). El filtro está en `scope_for_user`/`filter_by_agent` de `organizations/scoping.py` y lo aplica el mixin; una acción propia usa `self.scope(qs)`.
  - `Property.agent` (corredor a cargo, `PROTECT`): al crear queda quien la crea; solo titular, administradores y supervisores lo cambian (`PATCH agent` o `POST /api/properties/assign-agent/` con `properties` y `agent`). Filtros `?agent=` y `?agent__isnull=true`; `/api/dashboard-stats/?agent=`. Las anteriores a la fase 2 quedan sin corredor (`unassigned_properties` en `api/organization/`).
  - `created_by` se fija al crear en toda la cartera; un Corredor en `assigned` ve las personas y evaluaciones que creó aunque aún no tengan propiedad o contrato.
- Planes, límites y suscripciones (fase 3 de `anexos/plan-consola-plataforma.md`, sección 4.6):
  - `Plan` por tipo de corredora (precio en UF, `max_properties`, `max_users`, `max_storage_mb`, `includes_risk`, `is_offered`; nulo es sin límite). Los iniciales están en `organizations/initial_plans.py` (los del mockup; precios pendientes de decisión). Las corredoras que existían al migrar quedaron al día en Corredora Pro o Independiente Plus.
  - Límite efectivo: el ajuste de Nua en la corredora (`Organization.max_*`, en el admin de Django) o el del plan (`property_limit`, `user_limit`, `storage_limit_mb`; en persona natural, siempre 1 usuario). Se revisa en vivo al crear (`organizations/plans.py`), con la corredora bloqueada: propiedades no archivadas, usuarios activos y almacenamiento (`file_size` de fotos y boletas más `Organization.logo_size`). Pasarse responde 403 con `{detail, code: "plan_limit"}`.
  - Archivar: `POST /api/properties/{id}/archive/` (`reason` opcional) y `unarchive/` (revisa el cupo). Sin contrato activo. Una archivada sale de la lista (`?archived=true` la muestra), del Resumen y del límite, y no admite edición, contratos ni fotos.
  - `Subscription` (una por corredora; sin ella, acceso completo y sin límites): `trial`, `active`, `past_due`, `suspended`, `cancelled`; una prueba vencida se informa como `trial_expired`. Las transiciones están en `organizations/subscriptions.py` (`InvalidTransition`); mientras no haya consola, `manage.py subscription`.
  - `SubscriptionAccessPolicy` (permiso por defecto y en `ORGANIZATION_PERMISSIONS` para las vistas con permisos propios): suspendida o con la prueba vencida, solo lectura (403 `organization_suspended`), salvo lo que la vista declara en `allowed_when_read_only` (Mi cuenta, cambio de contraseña y calcular el riesgo). Cancelada: no entrega token al ingresar y responde 403 `organization_cancelled`.
  - Sin `includes_risk`, `/api/scoring/*` y crear evaluaciones responden 403 `plan_feature` (`RiskFeaturePolicy`); leer las guardadas sigue igual.
  - `api/users/me/` trae en `organization`: `access`, `read_only_reason`, `subscription` (estado, prueba, próximo cobro, plan; el precio solo para titular y administradores), `features`, `limits` y `usage`; y en `permissions`, `view_plan`. En solo lectura, los permisos de escritura vuelven en `false`.
- Staff, MFA, activación y auditoría (fase 4 de `anexos/plan-consola-plataforma.md`, secciones 4.7 a 4.9):
  - El staff de Nua (`User.platform_role`: OWNER, OPERATOR, VIEWER; sin corredora) ingresa a la consola en dos pasos: `POST api/backoffice/auth/login/` (correo y clave) da un `mfa_token` firmado de 5 minutos y el paso siguiente (`mfa` o `enroll`); `auth/mfa/` (código TOTP o de recuperación) o `auth/mfa/enroll/` (sin código: secreto, URI y QR en SVG; con el primer código: 10 códigos de recuperación, una sola vez) entregan los tokens. `auth/refresh/` rota y `auth/logout/` deja el refresh en la lista negra (`token_blacklist`). `me/` trae el perfil y `permissions` (`write`, `manage_plans`, `manage_staff`).
  - Tokens con `token_type` propio (`backoffice_access` de 15 min, `backoffice_refresh` de 8 h como máximo; al rotar se conserva el vencimiento): no se cruzan con los de la app. El login de la app rechaza al staff (403 `staff_account`).
  - MFA: TOTP con `pyotp`, secreto cifrado con Fernet (`BACKOFFICE_MFA_KEY`; sin ella se deriva de `SECRET_KEY` y `backoffice.W001` avisa en producción), un código no se usa dos veces (`last_used_step`) y los de recuperación se guardan con hash.
  - Throttling: login, MFA y enrolamiento comparten el scope `backoffice_auth` (5 por minuto por IP: el sexto da 429); la activación usa `activation`. En los tests, `cache.clear()` y, si hace falta, `mock.patch.dict(SimpleRateThrottle.THROTTLE_RATES, …)` (la clase guarda las tasas al importarse).
  - Auditoría: `audit.record(acción, actor=, request=, organization=, target=, changes=, reason=, verification=)`; las acciones de `REASON_REQUIRED` y `VERIFICATION_REQUIRED` sin motivo o verificación lanzan `MissingJustification` antes de actuar. `AuditEntry` solo agrega (save, delete y el queryset rechazan cambios); actor nulo = comando de `manage.py`.
  - Activación por enlace: `/activar#<uid>.<token>` (`accounts/activation.py`, `PasswordResetTokenGenerator`, vence a las 72 h y sirve una vez). `POST api/auth/activate/check/` (a quién corresponde) y `api/auth/activate/` (fija la clave con los validadores de Django). Mientras no haya consola ni correo saliente, el enlace lo emite `manage.py activation_link`, con motivo y verificación de identidad, y se envía solo al correo registrado.
  - API de la consola (fase 5, sección 4.11 del plan), con etiqueta `backoffice` en Swagger:
    - `summary/` (corredoras por tipo y estado, ingreso mensual en UF al día, morosas y en prueba, altas del mes, totales de propiedades y usuarios, suscripciones por plan, "Requieren atención" ordenado por prioridad (prueba vencida, morosa o suspendida; prueba por vencer; al límite; sin actividad en 30 días) y la actividad reciente).
    - `organizations/` (`?search=` también por RUT sin puntos, `?kind=`, `?status=` con `trial_expired`, `?plan=`, `?ordering=`), la ficha y `PATCH` (incluidos RUT y domicilio). `POST` es el alta atómica: corredora, suscripción (prueba de 30 días por defecto, `trial_days` 0 a 90) y titular sin clave, y responde `titular_link` (el enlace de activación) esa única vez.
    - Acciones de una corredora: `limits/` (`PATCH`, con motivo; avisa si queda bajo el uso), `convert-to-legal/`, `transfer-ownership/` (con verificación de identidad), `subscription/{change-plan|extend-trial|mark-past-due|mark-paid|suspend|reactivate|cancel}/` (todas con `reason`; cancelar exige `confirmation` con el nombre; una transición inválida da 409 `invalid_transition`), `refresh-usage/`, `users/` y `users/{id}/{reset-link|deactivate|activate}/`.
    - `plans/` (sin borrar: se retira con `is_offered`), `audit/` (solo lectura, con `?organization=&actor=&action=&action__startswith=&date__gte=&date__lte=`), `staff/` (Owner; la cuenta nueva recibe un enlace a `CONSOLE_URL/activar`, que se activa en `auth/activate/`) y `staff/{id}/reset-mfa/`.
    - `regions/` (regiones con sus comunas, para el domicilio: los catálogos de la app no aceptan el token de la consola), `me/change-password/` y `me/recovery-codes/` (códigos nuevos con un código de la app; `me/` trae `recovery_codes_left`).
    - Permisos (sección 5.2): todo el staff lee; Operador y Owner escriben; planes y staff, solo Owner. Lectura ve el RUT de las personas naturales enmascarado (`13.•••.•••-9`). `me/` agrega `view_full_rut`.
    - Ningún endpoint lee la cartera: el uso sale de `OrganizationUsage` (`tests_api.py` lo revisa con las consultas SQL). Cada mutación deja una entrada de auditoría en su misma transacción; si falla, ninguna.
  - CORS cerrado: `CORS_ALLOWED_ORIGINS` (en desarrollo, Vite en 5173 y 5175; en producción, vacío porque nginx sirve todo desde un origen). `FRONTEND_URL` es la base de los enlaces de la app y `CONSOLE_URL`, la de los del staff.
- Al borrar landlords o tenants se valida que no tengan propiedades o contratos activos; las FK usan `PROTECT`.
- Montos en CLP como `IntegerField`; UF como `DecimalField(10,2)`.
- DRF por defecto: JWT + `IsAuthenticated` + `IsOrganizationMember`, `OrganizationFilterBackend`, paginación de 10. Los catálogos (regiones, bancos…) desactivan la paginación.
- Todas las rutas van bajo `/api/` vía `DefaultRouter` en `nua_backend/urls.py` (más `api/organization/`, `api/scoring/` y los de auth).

## Arquitectura frontend (`frontend/src/`)

- `utils/api.ts`: instancia axios con `baseURL = VITE_API_URL` (termina en `/`), así que las rutas se escriben **sin** slash inicial (`api.get("api/properties/")`). Los interceptores agregan el Bearer y, ante un 401, hacen logout y redirigen a `/login`.
- Estado:
  - Zustand: `store/useAuthStore.ts` guarda token y usuario (en localStorage o sessionStorage según "recordarme"); `store/useUIStore.ts` guarda las notificaciones y preferencias.
  - Fetching: TanStack Query con un hook por recurso en `hooks/` (`useDashboard`/`useUf`, `useRentals`/`useRentalSummary`/`useRental`/`useRentalActions`, `useMonthPayments`/`useRentalPayments`/`useRegisterPayment`, `useProperties`/`usePropertySummary`/`useProperty`/`usePropertyActions`, `usePeople`/`usePeopleSummary`/`usePerson`/`usePersonActions`, `useExpenses`/`useExpense`/`useExpenseActions`, `useScoringOptions`/`usePredict`/`useRiskAssessments`/`useSaveAssessment`, `useMe`/`useToday`, `useUsers`/`useUserActions`/`useProfileActions`, `useOrganization`/`useOrganizationActions`, `useCoreData` para catálogos, con `usePropertyTypeActions`); las mutaciones invalidan las consultas afectadas (`rentals`, `payments`, `properties`, `people`, `expenses`, `risk`, `dashboard`) y, al eliminar, sacan la ficha del caché. Las consultas no reintentan errores 4xx (`utils/queryRetry.ts`).
  - Errores de la API para mostrar: `apiErrorMessage(error, fallback)` de `utils/apiErrors.ts`; `apiFieldErrors(error)` da el primer mensaje de cada campo para `setError`.
- Formularios: react-hook-form + zod (`utils/schemas.ts`). Formato CLP/RUT en `utils/formatters.ts` y `utils/RUTValidator.ts`.
- Ruta pública `/activar` (`pages/ActivatePage.tsx`): lee el fragmento con `parseActivationFragment` (`utils/activation.ts`), lo quita de la URL, saluda a la persona y fija su contraseña con las reglas en vivo de `utils/passwordRules.ts`.
- Rutas en español bajo `/dashboard/*` (`AppRoutes` en `App.tsx`, exportado para tests): `arriendos` (`?filtro=`, `?q=`, `?arriendo=ID` abre la ficha, `?nuevo=1` el formulario; `arriendos/nuevo` redirige), `pagos` (`?mes=AAAA-MM`) y `arriendos/:id/pagos` (la misma página con las cuotas de un contrato), `propiedades` (`?filtro=` con `sin-corredor` y `archivadas`, `?q=`, `?tipo=`, `?corredor=ID`, `?propiedad=ID`, `?nueva=1`, `?editar=ID`), `personas` (`?tipo=propietarios|arrendatarios`, `?q=`, `?persona=ID`, `?nuevo=propietario|arrendatario`, `?editar=ID`), `gastos` (`?periodo=3m|12m|anio|todo`, `?categoria=`, `?propiedad=`, `?gasto=ID`, `?nuevo=1`), `riesgo` (`?arrendatario=ID` lo deja elegido para guardar) y `configuracion/:seccion` (`cuenta`, `seguridad`, `preferencias`, `corredora` (la antigua `empresa` redirige), `equipo` con `?usuario=ID|nuevo`, solo con permiso para administrar usuarios, `plan` (Plan y uso, titular y administradores) y `catalogos`; una sección que el rol no ve lleva a `cuenta`). Las antiguas (`propiedades/lista`, `propiedades/nuevo`, `personas/propietarios`, `personas/arrendatarios` y sus `/nuevo`, `arriendos/nuevo`, `scoring-ia`) redirigen. Las páginas usan lazy-load.
- Layout: `MainLayout` = `components/layout/AppHeader` (navegación de texto, avisos, tema, `AccountMenu`) + `SubscriptionBanner` (prueba, pago pendiente, suspendida o prueba terminada, según el rol) + `AppFooter`. Ante un 401, `utils/api.ts` cierra la sesión y manda a `/login?motivo=expirada`; ante un 403 `organization_cancelled`, a `/login?motivo=cancelada`. El login muestra el aviso.
- Gráficos: CSS (`components/dashboard/CashflowBars.tsx`), sin librería de gráficos (Recharts y el resumen anterior se quitaron en la fase 8; `/dashboard/v1` redirige al Resumen).
- **Consola de plataforma (fase 6 del plan)**: otro origen con su propia entrada (`consola/index.html` y `consola/main.ts`, que importa `src/backoffice/main.tsx` porque en desarrollo Vite no resuelve un `<script>` fuera de su raíz; `vite.consola.config.js`, puerto 5175; `npm run dev:consola` y `build:consola` a `dist-consola/`; en compose, el servicio `consola`) y su código en `src/backoffice/`, que reusa el kit, los tokens y las fuentes del Libro.
  - `api.ts`: axios propio con base `api/backoffice/`; ante un 401 renueva una sola vez para todas las peticiones que fallen a la vez y, si no puede, cierra la sesión y va a `/login?motivo=expirada`. `session.ts`: tokens en sessionStorage (`nua-consola-sesion`, sin "recordarme") y cierre a los 15 minutos sin actividad (`useIdleLogout` en `ConsoleLayout`).
  - Rutas (`ConsoleRoutes` en `ConsoleApp.tsx`): `/login` (clave, código o código de recuperación, y enrolamiento con QR y códigos de recuperación una vez), `/activar` (cuentas nuevas del staff), `/` Resumen, `/corredoras` (`?estado=`, `?tipo=natural|juridica`, `?plan=`, `?q=`, `?pagina=`, `?corredora=ID` la ficha, `?nueva=1` el alta), `/planes` (`?plan=ID|nuevo`, Owner), `/auditoria` (`?corredora=`, `?accion=` prefijo o acción, `?actor=`, `?desde=`, `?hasta=`, `?entrada=ID`), `/staff` (`?persona=ID|nueva`, Owner) y `/cuenta`.
  - Piezas en `backoffice/components/`: `ConsoleLayout` (cabecera invertida "nua. consola"), `ActionPanel` (confirmación con motivo, verificación de identidad o el nombre para cancelar), `OrganizationSheet` (ficha con las acciones según el estado y el rol), `NewOrganizationPanel` (alta en cinco pasos), `EditOrganizationPanel`/`OrganizationFields` (datos según el tipo) y `Shared` (`OneTimeLinkView`, `CopyCodes`, `UsageBar`, `when`). Textos de estados, roles y acciones en `labels.ts`; consultas en `hooks.ts` (claves `["console", …]`); "hoy" con `useConsoleToday` (zona del staff).
  - Tests: `backoffice/session.test.ts` (sesión, textos y la renovación única) y `ConsoleApp.test.tsx` (ingreso, Resumen, filtros, ficha, acciones, alta, auditoría y staff, con `consoleApi` simulado); datos en `backoffice/test/fixtures.ts`.
- Bundle: ~135 kB gzip al entrar; las dependencias van en el chunk `vendor` (`vite.config.js`). Separarlas más no achica la carga inicial porque el login ya usa react-hook-form y zod.

### UI: 100% Tailwind (sin MUI)

- La migración desde MUI terminó el 2026-11-06: no hay `@mui/*` ni `@emotion/*`, y `preflight` de Tailwind está activo. **No volver a agregar librerías de componentes.**
- Kit propio en `components/ui/` (importar desde `components/ui`): `Button`/`IconButton` (+ `buttonClasses()` para `<Link>`), `TextField`, `Select` (nativo), `Autocomplete`, `Checkbox`, `Switch`, `Dialog*`, `Alert`, `Snackbar`, `Chip`, `Menu`, `Tabs`, `Stepper`, `Tooltip`, `Slider`, `LinearProgress`, `Skeleton`, tabla (`TableContainer`, `Table`, `THead`, `TH`, `TR`, `TD`, `Pagination`) y `PageHeader`.
- Íconos: `components/ui/icons.tsx`, SVG en línea con los trazados de Material Icons (Apache 2.0); solo quedan los que se usan. Para uno nuevo, copiar su `d` y usar `createIcon`.
- No hay `tailwind-merge`: para sobrescribir una clase base del kit usa el modificador `!` (p. ej. `!p-0`).
- Dark mode: Tailwind `darkMode: "class"`; `theme/AppThemeProvider.tsx` maneja la preferencia `system` / `light` / `dark` (con `system` sigue al sistema operativo; se guarda en `localStorage.themeMode`, sin valor = `system`), pone la clase `dark` en `<html>` y `index.html` la aplica antes del primer render.
- Rediseño "Libro" terminado el 2026-11-10 (plan en `anexos/plan-frontend-libro.md`, mockup en `anexos/mockup/libro/`, resumen en `frontend/README.md`). Fases 0 a 8:
  - Tokens como variables CSS en `src/index.css` (`papel`, `hoja`, `tinta`/`tinta-2`/`tinta-3`, `linea`/`linea-2`, `ladrillo`, `acento`/`acento-vivo`), redefinidas bajo `html.dark`. En Tailwind: `bg-papel`, `text-tinta-2`, `border-linea`, etc. El ladrillo es el único color de señal (atrasos, riesgo alto). **No usar `slate-*`, `blue-*` ni otros colores de Tailwind en código nuevo.**
  - Color secundario (2026-11-11): el acento es azul de libro en claro y tinta dorada en oscuro.
    - Va en la estructura y lo cobrado: raya de `SectionHeader`, lo elegido (nav, `FilterTabs`, `Tabs`, `Stepper`, sección de Configuración), doble raya de `TotalLine`, foco (`ring-acento`), casillas, `Switch`, lo recaudado (`MonthRuler`, `CashflowBars`) y el punto de `Wordmark`.
    - La tinta sigue en el texto, las cifras de `Highlight` y los botones. Los campos de texto enfocan en tinta.
    - `acento` es para texto, foco y casillas; `acento-vivo`, para rayas y rellenos.
    - Decisión y contrastes en `anexos/mockup/README.md`.
  - Fuentes autoalojadas: Reddit Sans (`font-sans`) y Reddit Mono (`font-mono`), importadas en `main.tsx`. La clase `.cifra` (mono + cifras tabulares) va solo en números puros.
  - Fechas del Libro en `utils/dates.ts` (`formatShortDate`, `formatMediumDate`, `addMonths` igual a relativedelta, `dueLabel`, `daysAgoLabel`; reciben "hoy" como parámetro), `formatMoney` en `utils/formatters.ts` y `paymentStatus` en `utils/installments.ts`.
  - Tipos de las respuestas de la API en `src/types/api.ts`.
  - El kit existente tiene el estilo del Libro con la misma API: los colores `primary`/`secondary`/`neutral`/`success` se ven en tinta y `danger`/`warning` en ladrillo. `Alert` es una nota con raya a la izquierda; `TableContainer` ya no dibuja caja.
  - Componentes nuevos (también en `components/ui`): `Wordmark` (la marca "nua." de la cabecera, el login y el kit), `PageIntro` + `Highlight`, `SectionHeader`, `FilterTabs`, `TotalLine`, `Leaders`/`LeaderRow`, `MonthRuler`, `Money`/`Cifra`, `RiskMeter`/`RiskScale`, `InstallmentGrid`/`InstallmentLegend`, `SidePanel` (fichas y formularios, con foco atrapado), `RutField`, `MoneyField` y `ToastProvider`/`useToast` (ya montado en `main.tsx`). Estado en la URL con `hooks/useUrlState.ts`.
  - Guía de estilo en `/dev/kit` (`pages/dev/KitPage.tsx`), solo en desarrollo.
  - Resumen (`pages/Dashboard.tsx`, fase 3): secciones en `components/dashboard/`, ficha de arriendo en `components/rental/RentalSheet.tsx` (se abre con `?arriendo=ID`; "atrás" la cierra). Enlaces con `linkClasses`/`signalLinkClasses` del kit y frases con `utils/text.ts` (`countWords`: "dos arriendos", "una cuota").
  - Arriendos y Pagos (fase 4): `pages/rental/RentalsPage.tsx` y `PaymentsPage.tsx`; la ficha (`RentalSheet`) finaliza, reactiva y elimina con las reglas del backend; `NewRentalPanel` crea el contrato con la vista previa de las cuotas (misma regla que `perform_create`); `components/payment/RegisterPaymentPanel.tsx` registra fecha y método. Paneles en la URL con `useUrlPanel` (`hooks/useUrlState.ts`). Datos de prueba de contratos y pagos en `src/test/fixtures.ts`.
  - Propiedades y Personas (fase 5): `pages/property/PropertiesPage.tsx` y `pages/person/PeoplePage.tsx`; fichas en `components/property/PropertySheet.tsx` (contratos, gastos y fotos) y `components/person/PersonSheet.tsx`; formularios en el panel: `PropertyFormPanel` (cuatro pasos, también para editar) y `PersonFormPanel` (con `RutField`). Valor y características de la propiedad en `utils/property.ts`.
  - Gastos y Riesgo (fase 6): `pages/expense/ExpensesPage.tsx` (registro por mes, filtros y agregados en el cliente; ficha y formulario en `components/expense/`) y `pages/scoring/RiskPage.tsx` (evaluar y guardar en una ficha). `components/risk/RiskSection.tsx` muestra el riesgo guardado en las fichas de arriendo y de arrendatario. Categorías y períodos en `utils/expenses.ts`.
  - Configuración (fase 7): `pages/settings/SettingsPage.tsx` con una sección por ruta (`components/settings/`): Mi cuenta, Seguridad (reglas de contraseña en vivo con `utils/passwordRules.ts`; duración de la sesión leída del token con `utils/jwt.ts`), Preferencias (tema, pendientes del resumen y zona horaria), Datos de la corredora (`OrganizationSection`: campos según el tipo, domicilio con región y comuna, cuenta bancaria y logo; tipo, RUT y nombre legal de solo lectura), Equipo (`TeamSection` + `UserFormPanel`: correo, RUT, rol, propiedades a cargo y transferencia de la titularidad; lo que se puede editar lo dicen `manageable` y `permissions` del backend) y Catálogos (los de Nua en solo lectura; tipos de propiedad propios). El modo de acceso va en Datos de la corredora (solo persona jurídica). Roles y rangos en `utils/roles.ts` (`accountRoleLabel` agrega "(superusuario)" al rol del superusuario de Django). El menú de cuenta muestra la corredora y sus secciones.
  - Roles en la cartera (fase 2 de la consola): `useCanWrite()`/`writeAccess(me)` (`hooks/useMe.ts`) dicen si se puede escribir y por qué no (cuenta en solo lectura primero, luego Invitado). Los botones de crear quedan deshabilitados con la razón a la vista (`GuardedActions` del kit) y las fichas muestran la razón en el pie.
  - Planes (fase 3 de la consola): Configuración > Plan y uso (`PlanSection`, barras de uso con `utils/plan.ts`), pestaña "Archivadas" y archivar en la ficha de la propiedad, paneles de límite al crear una propiedad o un usuario con el cupo lleno, "Riesgo" oculto si el plan no lo incluye (`useHasRisk`) y `apiErrorCode(error)` en `utils/apiErrors.ts`. Perfil de prueba completo: `makeOrganizationSummary` en `src/test/fixtures.ts`. En persona jurídica, quien ve todo tiene la columna, el filtro y la ficha del corredor a cargo en Propiedades (`useAgents`, reasignación en lote con casillas) y el selector "Ver el resumen de" en el Resumen (`?corredor=ID`). Una persona natural no ve Equipo, modo de acceso ni corredor a cargo. Perfil de prueba: `makeProfile` en `src/test/fixtures.ts`.
  - Cierre (fase 8): sin `DashboardV1`, Recharts ni íconos sin uso; `ErrorBoundary` con el estilo del Libro. Accesibilidad: todos los tokens pasan AA (4,5:1) en claro y oscuro; `index.css` anula animaciones y transiciones con `prefers-reduced-motion` y `utils/motion.ts` (`scrollToSection`) evita el desplazamiento suave; "Saltar al contenido" enfoca `<main>` sin agregar `#contenido` a la URL (con el fragmento, cerrar un panel le quitaba el foco al botón que lo abrió). Tailwind no escanea los tests (`tailwind.config.js`).
  - Diseño adaptable, auditado el 2026-11-11 de 320 px a 4K: no hay desborde horizontal.
    - Bajo 1024 px la navegación se desplaza a lo ancho: `AppHeader` la lleva hasta el ítem activo y difumina el lado con ítems ocultos.
    - Los formularios del panel apilan sus filas bajo `sm` (el panel ocupa la pantalla en un teléfono).
    - Con el dedo (`pointer: coarse`), la clase `tactil` (`index.css`) da 44 px de alto a los controles de texto con relleno vertical. La usan los filtros, pestañas, "Cerrar", avisos, casillas y enlaces de acción.
    - `tactil-hijos` hace lo mismo con los hijos directos de las acciones de `PageIntro` y `SectionHeader`. Excluye los botones del kit, marcados con `nua-btn`.
    - `tactil-sobre` usa una capa invisible y no mueve el diseño; sirve para un enlace dentro de una frase o un botón dentro de un campo.
- `npx tsc --noEmit` pasa sin errores.

## Convenciones

- UI y mensajes al usuario en español de Chile. Identificadores de modelos y código en inglés. Las features del modelo ML están en español (`monto_arriendo_clp`, `sueldo_liquido_clp`, …) y deben coincidir entre `ml/serializers.py`, `ml/services.py` y `frontend/src/services/scoringService.ts`. Los valores de `comuna` y `region` se validan contra `ml/models/modelo_metadata.joblib`, que se regenera al reentrenar.
- Fechas: "hoy" depende de la zona del usuario. Backend: `timezone.localdate()`, nunca `date.today()`. Frontend: `toLocalISODate(new Date(), user.timezone)` de `utils/dates.ts`, nunca `toISOString()` (da el día UTC). Meses con las tablas de `core/dates.py` y `utils/dates.ts` ("Ene"… "Dic"), no con `strftime('%b')` ni `Intl`.
- Commits estilo conventional en español: `feat(ui): ...`, `fix(auth): ...`.
- Secretos: `.env` no se lee ni se commitea; usa `.env.example`.

## Brechas conocidas (a 2026-11-10; actualizar al resolver)

Están comprometidas en el informe académico, pero aún no existen en el código:

- **Multi-tenancy aislado (objetivo general), en parte:** desde el 2026-11-11 la corredora existe y la API aísla por ORM (fase 1 del plan de la consola). Desde la fase 2 hay roles en la cartera y visibilidad por corredor, y desde la fase 3, planes, límites y suscripciones (se gestionan con `manage.py subscription` y el admin de Django). Desde la fase 4 existen el staff con MFA, la auditoría y la activación por enlace. Desde la fase 5 existe la API de la consola y desde la fase 6, su frontend (`frontend/src/backoffice/`, puerto 5175). Faltan la RLS de PostgreSQL y el despliegue de la consola en `docker-compose.prod.yml` (fase 7).
- **Celery:** no está instalado (ni Redis en compose). Quedaron desactivados la generación de comprobantes PDF (`PaymentViewSet.perform_update`) y `scan_for_notifications` (`DashboardViewSet`).
- **Funcionalidades pendientes:**
  - Conciliación bancaria / carga de cartolas.
  - Generación de contratos PDF.
  - Modelo de sugerencia de precio de arriendo (objetivo 3).
- **Seguridad y normativa (Ley 21.719):**
  - El access token JWT de la app dura 7 días (Seguridad lo muestra tal cual, leído del token). Los de la consola duran 15 minutos.
- **Métrica ML:** medido el 2026-11-05 sobre el test set (split 80/20 con `random_state=42`; tasa base de morosidad 9,54%).
  - ROC-AUC 0.919.
  - Con el umbral 0.5 que usa la API: precision 0.488, recall 0.809, F1 0.609 y accuracy 0.901, por debajo del baseline trivial de 0.905.
  - Con el umbral de mejor F1 (0.805): precision 0.68, recall 0.68, F1 0.679.
  - "Precisión ≥ 80%" y "F1 ≥ 0.75" (RNF05 del informe) **no se cumplen**.
  - Inferencia del modelo: ~2 ms por fila.
  - No hay SHAP: los factores de riesgo de `ml/services.py` son reglas fijas.
- **`e2e_test.py` falla:** el POST a `/api/rentals/` devuelve 400 porque el payload está desactualizado.

## Contexto académico

Hay tres asignaturas de 12–13 semanas. Los avances del Gantt son acumulativos: Seminario ≈25%, Anteproyecto ≈50%, Proyecto de Título 100%.

1. **Seminario de Licenciatura** (terminado, sept 2026). Informe final de fase 3: problemática, objetivos, marco teórico y metodología XP adaptada a un desarrollador.
2. **Anteproyecto** (en curso, 9° trimestre). Según el Gantt: arquitectura Cloud y modelo de BD (S13–16), selección de ML y setup (S17–20), prototipo UI/UX (S21–24), defensa en S24.
3. **Proyecto de Título**: codificación iterativa, ajuste del modelo, UAT con corredores reales, despliegue cloud y defensa.

Objetivos específicos:

1. Arquitectura y datos auditables (UF, RUT).
2. Módulos transaccionales: contratos, cobro y conciliación.
3. ML de morosidad (≥80%) y sugerencia de precios.
4. UAT con corredores PYME.

Los documentos académicos viven fuera del repo, en OneDrive UNAB (`8° Trimestre/S. Licen. Inge`, `9° Trimestre/Anteproyecto`).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
