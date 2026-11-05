# CLAUDE.md — Nua

Nua es una plataforma SaaS PropTech para corredoras de propiedades PYME en Chile: gestión del ciclo de arriendo (propietarios, arrendatarios, propiedades, contratos, pagos y gastos) más un **scoring de morosidad con ML supervisado** (LightGBM entrenado con datos sintéticos). Es el proyecto de título de Ingeniería Civil Informática (UNAB) de Cristóbal Acevedo; ver "Contexto académico" al final.

Monorepo con Docker Compose: `backend/` (Django 6 + DRF + PostgreSQL 16) y `frontend/` (React 18 + TypeScript + Vite 5).

## Comandos

Todo corre con Docker desde la raíz (`nua_db`, `nua_backend`, `nua_frontend`). **El Python del host no funciona: usa siempre `docker compose exec backend ...`.**

```bash
docker compose up --build                                   # levanta db:5432, backend:8000, frontend:5173
docker compose exec backend python seed_core_data.py        # regiones/comunas/bancos + superusuario admin
docker compose exec backend python seed_api.py              # datos de prueba vía API (opcional)
docker compose exec backend python manage.py makemigrations
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py test --noinput # 82 tests, deben pasar
```

Frontend: los tests se corren **en el host** (Node 24). En el contenedor (Node 20) vitest 4 / jsdom 30 no arrancan.

```bash
cd frontend && npx vitest run          # 39 tests
cd frontend && npx tsc --noEmit        # type-check (vite build NO hace type-check)
cd frontend && npx playwright test     # e2e, requiere el stack levantado
```

- Swagger en `http://localhost:8000/api/docs/`. Django admin en `/admin/`.
- Logs del backend: `backend/nua_debug.log`. Lee solo las últimas líneas, no el archivo entero.
- Los scripts sueltos en `backend/` (`e2e_test.py`, `test_predict.py`, `verify_schema.py`) **no** entran en `manage.py test`. `e2e_test.py` se corre aparte con `manage.py test e2e_test`.
- ML: `generate_rental_dataset.py` genera el CSV sintético y `train_delinquency_model.py` reentrena. Ambos escriben en `backend/ml/{data,models}/`.

## Arquitectura backend (`backend/`)

| App | Contenido |
|---|---|
| `accounts` | `User` custom (`AUTH_USER_MODEL`) con `role` (MASTER/ADMIN/SUPERUSER/USER/GUEST); login JWT en `/api/auth/login/` |
| `core` | Country/Region/Town, Bank, BankAccountType, Notification; validador de RUT (`core/utils.py`, `core/validators.py`); `uf_utils.get_uf_value()` (mindicador.cl) |
| `people` | `Person` único, diferenciado por `type` (string: `"landlord"`, `"tenant"`…); `/api/landlords/` y `/api/tenants/` son vistas filtradas |
| `properties` | Property, Rental, Payment, Expense, PropertyImage; `DashboardViewSet` con los KPIs |
| `ml` | `ScoringService` (singleton, carga `ml/models/*.pkl`) y endpoints `/api/scoring/predict/` y `/options/` |

- Todos los modelos heredan `core.models_base.TimeStampedModel`: `created_at`, `updated_at` y auditoría con `django-simple-history`.
- Crear un `Rental` genera, en una transacción atómica, un `Payment` por mes (el primero puede ir prorrateado) y marca la propiedad como `available=False` (`properties/views.py`). Desactivar o borrar el arriendo la libera.
  - Crear, reactivar y borrar bloquean la fila de la propiedad (`select_for_update`); un contrato nuevo siempre parte activo y no se reactiva si la propiedad tiene otro contrato activo.
  - Las condiciones (propiedad, arrendatario, precio, duración, inicio, prorrateo) son inmutables tras crear el contrato: para cambiarlas se finaliza y se crea uno nuevo.
  - Un `Payment` con `payment_date` no se puede borrar, ni en cascada (`properties/signals.py` lanza `ProtectedError`; la API responde 400).
- Al borrar landlords o tenants se valida que no tengan propiedades o contratos activos; las FK usan `PROTECT`.
- Montos en CLP como `IntegerField`; UF como `DecimalField(10,2)`.
- DRF por defecto: JWT + `IsAuthenticated`, `DjangoFilterBackend`, paginación de 10. Los catálogos (regiones, bancos…) desactivan la paginación.
- Todas las rutas van bajo `/api/` vía `DefaultRouter` en `nua_backend/urls.py`.

## Arquitectura frontend (`frontend/src/`)

- `utils/api.ts`: instancia axios con `baseURL = VITE_API_URL` (termina en `/`), así que las rutas se escriben **sin** slash inicial (`api.get("api/properties/")`). Los interceptores agregan el Bearer y, ante un 401, hacen logout y redirigen a `/login`.
- Estado:
  - Zustand: `store/useAuthStore.ts` guarda token y usuario (en localStorage o sessionStorage según "recordarme"); `store/useUIStore.ts` guarda las notificaciones y preferencias.
  - Fetching: TanStack Query solo en algunas vistas (Dashboard, PropertyList, RentalList, `hooks/useCoreData.ts`); el resto usa `api` directo.
- Formularios: react-hook-form + zod (`utils/schemas.ts`). Formato CLP/RUT en `utils/formatters.ts` y `utils/RUTValidator.ts`.
- Rutas en español bajo `/dashboard/*` (`App.tsx`): `propiedades/lista`, `arriendos/:id/pagos`, `scoring-ia`, etc. Las páginas usan lazy-load.
- Gráficos con Recharts.

### Migración MUI → Tailwind (objetivo del autor: 100% Tailwind)

- MUI v7 sigue presente en ~32 archivos. `tailwind.config.js` tiene `preflight: false` por compatibilidad con MUI; se reactiva cuando MUI ya no esté.
- **Código nuevo: solo Tailwind. No agregar imports de `@mui/*`.** Al tocar un archivo con MUI, preferir migrarlo.
- Dark mode: Tailwind `darkMode: "class"`, gestionado hoy por `theme/AppThemeProvider.tsx` (MUI). Al terminar la migración, quitar `@mui/*`, `@emotion/*` y el chunk `vendor-mui` de `vite.config.js`.
- `npx tsc --noEmit` reporta hoy ~21 errores, 14 de ellos por la prop `item` de `Grid` (eliminada en MUI v7) en `ScoringSimulator.tsx`; se van con la migración.

## Convenciones

- UI y mensajes al usuario en español de Chile. Identificadores de modelos y código en inglés. Las features del modelo ML están en español (`monto_arriendo_clp`, `sueldo_liquido_clp`, …) y deben coincidir entre `ml/serializers.py`, `ml/services.py` y `frontend/src/services/scoringService.ts`. Los valores de `comuna` y `region` se validan contra `ml/models/modelo_metadata.joblib`, que se regenera al reentrenar.
- Commits estilo conventional en español: `feat(ui): ...`, `fix(auth): ...`.
- Secretos: `.env` no se lee ni se commitea; usa `.env.example`.

## Brechas conocidas (a 2026-11-05; actualizar al resolver)

Están comprometidas en el informe académico, pero aún no existen en el código:

- **Multi-tenancy aislado (objetivo general):** no hay modelo de organización/corredora y los querysets no filtran por tenant, así que todos los usuarios ven todos los datos.
- **Celery:** no está instalado (ni Redis en compose). Quedaron desactivados la generación de comprobantes PDF (`PaymentViewSet.perform_update`) y `scan_for_notifications` (`DashboardViewSet`).
- **UF:** el dashboard devuelve `uf_value = 0` (placeholder). El frontend llama a mindicador.cl directamente desde `CreateProperty`/`EditPropertyDialog`.
- **Funcionalidades pendientes:**
  - Conciliación bancaria / carga de cartolas.
  - Generación de contratos PDF.
  - Modelo de sugerencia de precio de arriendo (objetivo 3).
- **Seguridad y normativa (Ley 21.719):**
  - `/api/scoring/*` es `AllowAny`.
  - `CORS_ALLOW_ALL_ORIGINS = True`.
  - El access token JWT dura 7 días.
  - `TIME_ZONE = 'UTC'` y `LANGUAGE_CODE = 'en-us'`; en Chile deberían ser `America/Santiago` y `es-cl`.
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
