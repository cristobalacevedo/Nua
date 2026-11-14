# Plan de implementación: consola de plataforma (administración de corredoras)

Plan para construir el panel interno con el que el equipo de Nua administra a las corredoras suscritas, es decir, los *tenants* de la plataforma. Redactado el 11 de noviembre de 2026 a partir del código del commit `6cdcfea`.

> **Modelo de corredora definido el 11 de noviembre de 2026** (secciones 4.1 a 4.6 y 10.1): solo corredores, como persona natural o jurídica; un titular por corredora; un único usuario en persona natural; límites por plan que la consola puede ajustar; y acceso a "todas" o "solo las propias" propiedades dentro de la corredora.

> **Estado (14 de noviembre de 2026):**
> - Fase 0: mockup en [`mockup/consola/`](mockup/consola/login.html), aprobado. Las decisiones de la sección 10.2 siguen abiertas; ninguna bloquea las fases 1 y 2.
> - Fase 1: hecha en la rama `feat/consola-f1-corredora`. App `organizations`, corredora en toda la cartera (migración en tres pasos), aislamiento en vistas, serializers y filtros, usuarios y catálogos por corredora, `api/organization/` y "Configuración > Corredora". 194 tests de backend (29 nuevos: matriz de aislamiento, guardia, unicidad, API de la corredora y migración), 179 de Vitest y 21 e2e en verde.
> - Ajustes respecto del texto de la fase 1: el superusuario de Django conserva el rango de Master, pero solo dentro de su corredora; el RUT del usuario es opcional hasta la fase 2, cuando Equipo lo pida; los límites del plan y `property_access` llegan con sus fases (3 y 2), no en la fase 1.
> - Fase 2: hecha en la rama `feat/consola-f2-roles-visibilidad`. Ingreso con correo (único sin importar mayúsculas; la migración se detiene con la lista de cuentas a corregir), titular único con transferencia, persona natural con un solo usuario, roles en la cartera (el Invitado solo lee), `property_access`, `Property.agent` con reasignación en lote y visibilidad "solo las propias" en toda la cartera (propiedades, personas, contratos, cuotas, gastos, fotos, riesgo y Resumen). En la app: Equipo con RUT, titular y transferencia; modo de acceso en Datos de la corredora; corredor a cargo en Propiedades (columna, filtro, ficha, alta y reasignación en lote); filtro por corredor en el Resumen; solo lectura del Invitado. 224 tests de backend, 189 de Vitest y 22 e2e en verde.
> - Ajustes respecto del texto de la fase 2: el queryset por rol se llama `scope_for_user` (no `visible_to`); las propiedades anteriores quedan sin corredor a cargo y Propiedades ofrece "Sin corredor" para asignarlas; el superusuario de Django se muestra con su rol real y "(superusuario)".
> - Fase 3: hecha en la rama `feat/consola-f3-planes`. `Plan` (los cinco del mockup), ajustes por corredora, límites de propiedades, usuarios y almacenamiento (`file_size` y tamaño del logo), archivar, `Subscription` con sus transiciones, `SubscriptionAccessPolicy` (solo lectura al suspender o vencer la prueba, sin acceso al cancelar), Riesgo según el plan y `OrganizationUsage` con `refresh_organization_usage`. En la app: aviso de la suscripción, Plan y uso, archivadas, paneles de límite y solo lectura con la razón a la vista. 247 tests de backend, 207 de Vitest y 22 e2e en verde. Verificado: suspender la corredora con `manage.py subscription` deja la app en solo lectura, con su aviso, y la API responde 403.
> - Fase 5: hecha en la rama `feat/consola-f5-api`. API de la consola en `api/backoffice/` (`backoffice/api.py` y `services.py`): Resumen, corredoras (lista con filtros, ficha, alta atómica con el enlace del titular, edición), límites, paso a jurídica, titularidad con verificación, las siete acciones de la suscripción (409 si no corresponde), cuentas de la corredora, planes, auditoría y staff. Matriz de permisos con seis actores, RUT enmascarado para Lectura, una entrada de auditoría por mutación y ninguna lectura de la cartera. 297 tests de backend en verde.
> - Ajustes respecto del texto de la fase 5: prueba de 30 días por defecto en el alta (`trial_days` de 0 a 90); cancelar exige escribir el nombre de la corredora también en la API; las cuentas nuevas del staff se activan con un enlace de la consola (`auth/activate/`); `users/{id}/activate/` revisa el cupo de usuarios; sin acceso de soporte a la cartera (decisión 2 tomada con la recomendación). Los catálogos globales se siguen editando en el admin de Django.
> - Fase 6: hecha en la rama `feat/consola-f6-frontend`. Segundo origen en Vite (`frontend/consola/`, `vite.consola.config.js`, servicio `consola` en el puerto 5175), axios y sesión propios (`src/backoffice/api.ts`, `session.ts`: sessionStorage, una sola renovación del token para todas las peticiones que fallen a la vez y cierre a los 15 minutos sin actividad) y las páginas del mockup: ingreso con MFA y enrolamiento, Resumen, Corredoras (lista con filtros en la URL, ficha, alta en cinco pasos con el enlace del titular una vez, y las acciones con motivo), Planes, Auditoría, Staff y Mi cuenta. 299 tests de backend, 229 de Vitest (18 de la consola) y 26 e2e en verde, con `e2e/consola.spec.ts` (Lectura con su código y el RUT enmascarado, axe en claro y oscuro, 375 px). Revisada en el navegador contra el mockup.
> - Ajustes respecto del texto de la fase 6: la API agrega `regions/` (regiones con sus comunas para el domicilio, porque los catálogos de la app no aceptan el token de la consola), `me/change-password/` y `me/recovery-codes/` (códigos nuevos con un código de la app), y el Resumen trae el ingreso por estado, las altas del mes, los totales, las suscripciones por plan y "Requieren atención" ordenado por prioridad. `seed_core_data.py` crea, solo con DEBUG, dos cuentas de staff para los e2e (`consola-e2e@nua.cl` y `lectura-e2e@nua.cl`) con el MFA enrolado con secretos fijos de desarrollo.
> - Fase 7: hecha en la rama `feat/consola-f7-endurecimiento`. RLS de PostgreSQL (`organizations/rls.py` y la migración `0006`: rol `nua_app` sin `BYPASSRLS` ni dueño de las tablas, RLS forzada en la cartera y sus históricas, auditoría sin `UPDATE` ni `DELETE`, `ATOMIC_REQUESTS` y la corredora fijada por la autenticación); nginx con dos orígenes, CSP sin scripts en línea, HSTS y `/api/backoffice/` solo en la consola; admin y documentación de la API apagados en producción; `purge_organization` (provisional hasta la decisión 6); CI en `.github/workflows/ci.yml`; y `npm audit fix` (sin vulnerabilidades altas en producción). 315 tests de backend, 229 de Vitest y 26 e2e en verde con la RLS activa en desarrollo, y los 22 e2e de la app contra `docker-compose.prod.yml` (gunicorn como `nua_app`). Escaneo base de OWASP ZAP en los dos orígenes: sin alertas altas, medias ni bajas (solo dos informativas de una SPA), después de cerrar `style-src 'unsafe-inline'`, agregar COEP y CORP y apagar la prueba de eval de zod; un recorrido con Playwright por la app y la consola no deja violaciones de la CSP.
> - Ajustes respecto del texto de la fase 7: la app y los `manage.py` no usan dos conexiones; el entrypoint le da ingreso a `nua_app` (`manage.py db_app_role`, con `DB_APP_PASSWORD`) y levanta el servidor con ese rol, mientras las migraciones y los comandos siguen con el dueño. El tema antes del primer render pasó a `public/tema.js` por la CSP. Decisiones tomadas con la recomendación: consola en el subdominio `consola.` con lista de IP opcional (4) y Django admin apagado en producción (5).
> - Fase 8: hecha en la rama `feat/consola-f8-cierre`. `CLAUDE.md` (brechas al día: el aislamiento entre corredoras ya no es una brecha; quedan las decisiones 6 y 7, `/media/` sin control de acceso, el cifrado en reposo y el cron del uso), `frontend/README.md` (las dos entradas, la consola y producción) y `anexos/mockup/README.md`. El texto para el informe está en [`informe-consola-requerimientos.md`](informe-consola-requerimientos.md): RF01 y RF02 pasan a "Implementado", RF11 suma la auditoría inmutable y se agrega RF15 (decisión 8 tomada con la recomendación). Pasarlo al documento del Anteproyecto queda en manos del autor.
> - Fase 4: hecha en la rama `feat/consola-f4-staff-mfa`. App `backoffice` con el ingreso en dos pasos, MFA (TOTP cifrado con Fernet, códigos de recuperación con hash, sin reutilizar un código), tokens propios de 15 minutos y 8 horas con rotación y lista negra, throttling, `AuditEntry` de solo agregar y los comandos `create_staff` y `reset_staff_mfa`. Activación por enlace (`api/auth/activate/`, `/activar` en la app) y CORS cerrado. 271 tests de backend, 211 de Vitest y 22 e2e en verde.
> - Ajustes respecto del texto de la fase 4: `auth/mfa/enroll/` sin código entrega el secreto y el QR (SVG generado en el backend con `segno`) y con el primer código confirma; `api/auth/activate/check/` dice a quién corresponde el enlace para saludar; `manage.py activation_link` emite enlaces con motivo y verificación mientras no haya consola; el login de la app rechaza las cuentas del staff; `AuditEntry.actor` es nulo para los comandos de `manage.py`; la semilla agrega un Owner de desarrollo (`owner@nua.cl`), que se enrola en su primer ingreso. Decisiones 3 (enlace copiable) y 5 (admin de Django desactivado en producción, en la fase 7) tomadas con la recomendación.
> - Ajustes respecto del texto de la fase 3: `Subscription.status_changed_at` (para "pago pendiente desde…"); `manage.py subscription` para el ciclo de la suscripción mientras no exista la consola; las corredoras existentes quedan al día en el plan más amplio de su tipo; calcular el riesgo sigue disponible en solo lectura (no guarda nada); los botones de crear quedan deshabilitados con la razón también para el Invitado (antes se ocultaban); "Lo que Nua hizo en tu cuenta" espera a la auditoría (fase 4).

> **Nombres usados en este documento.**
> - "Corredora" es el suscriptor (el *tenant* del SaaS), sea persona natural o jurídica.
> - "Titular" es el usuario que responde por la corredora ante Nua.
> - "Corredor a cargo" es el usuario que administra una propiedad.
> - "Staff" es el equipo de Nua que usa la consola.
>
> La palabra *tenant* ya significa **arrendatario** en el código (`PersonType.tenant`, `/api/tenants/`, `TenantViewSet`), así que el suscriptor se llama `Organization` en el código y nunca `tenant` (sección 2.3).

---

## 1. Resumen

- **Qué se construye:** una consola interna ("Consola de Nua") para:
  - dar de alta corredoras y asignarles plan y período de prueba;
  - ver su uso contra los límites y ajustarlos;
  - suspenderlas, reactivarlas o cancelarlas;
  - convertir a un corredor independiente en empresa;
  - entregar y transferir la titularidad (invitación y enlace de restablecimiento, con verificación de identidad);
  - revisar la auditoría de todo lo anterior.
- **Quiénes son las corredoras:** solo corredores de propiedades, nunca propietarios que administran lo suyo. Hay dos tipos, y ambos tienen RUT y domicilio:
  - **persona natural:** un corredor independiente, con un solo usuario;
  - **persona jurídica:** una empresa con un titular, administradores opcionales y corredores.
- **Prerrequisito:** hoy no hay corredoras en el modelo de datos. No existe `Organization` y los querysets no filtran por dueño (brecha B10, RF02 y OE1 del Anteproyecto). La mitad del trabajo, y la parte crítica, es construir esa base multi-tenant, con sus roles y su visibilidad, antes de la consola.
- **Principio rector: la consola ve la corredora, no su cartera.** Maneja datos de la cuenta (identidad legal, plan, estado, uso agregado y usuarios), nunca propietarios, arrendatarios, contratos ni pagos. Esto cumple la minimización de datos de la Ley 21.719 y acota el daño si se roba una cuenta de staff.
- **Enfoque técnico:**
  - Backend: mismo proyecto Django, con una app nueva `organizations` (la base) y otra `backoffice` (la consola). La API de la consola vive bajo `/api/backoffice/`, con su propio tipo de token, MFA obligatorio y auditoría inmutable.
  - Frontend: mismo `frontend/`, con una segunda configuración de Vite que reutiliza el kit del Libro y se sirve en **otro origen** (otro puerto en desarrollo y un subdominio en producción).
- **Orden:** mockup y decisiones → corredora y aislamiento → usuarios, roles y visibilidad → planes, límites y suscripciones → identidad del staff y auditoría → API de la consola → frontend de la consola → endurecimiento (RLS, nginx, CI) → cierre.
- **Duración estimada:** unas 13 semanas a dedicación parcial, en 9 fases (sección 7). El MVP usable (fases 0 a 6) son unas 11. Las fases 1 a 3 mejoran la app de la corredora aunque la consola se atrase.
- **Calendario académico:**
  - La base multi-tenant es la actividad 2.1 del Anteproyecto (S13–16), que ya va atrasada respecto del Gantt.
  - El mockup cabe en el prototipo UI/UX (S21–24).
  - La consola y el endurecimiento corresponden al Proyecto de Título: la codificación iterativa y el despliegue con endurecimiento de seguridad (3.4).

---

## 2. Punto de partida

### 2.1 Lo que hay hoy

| Pieza | Estado actual | Qué implica para este plan |
| :--- | :--- | :--- |
| Usuarios y roles | `accounts.User` con `role` (MASTER, ADMIN, SUPERUSER, USER, GUEST) y `timezone`. Reglas de rango en `accounts/permissions.py`. El superusuario de Django cuenta como MASTER. | Los roles pasan a ser **de la corredora**, con un significado concreto (sección 4.2). Falta un eje aparte para el staff de Nua. |
| Roles en la cartera | No limitan nada: cualquier usuario crea y edita propiedades, contratos y pagos. | Hay que aplicar los roles y la visibilidad por corredor (secciones 4.2 y 4.5). |
| Ingreso | Con `username`. El correo no es único. | Se pasa a ingresar con un correo único (B11). |
| Aislamiento | Ninguno. `UserViewSet` muestra todos los usuarios a cualquier Master o Admin. | Con dos corredoras, un Admin de una administraría las cuentas de la otra. |
| Unicidad | RUT único por tipo en toda la BD (`unique_person_rut_per_type`). `Property.rol_sii` es único en toda la BD. | Un mismo propietario no podría ser cliente de dos corredoras. Además, el error "ya existe" revelaría que otra corredora lo tiene. |
| `PersonType.broker` | `Person` tiene un tipo "Corredor", además de conserje y administrador. | Con los corredores como usuarios, `broker` pasa a ser "Corredor externo" (sección 4.3). |
| Propiedades sin uso | Una propiedad con contratos no se puede eliminar. | Ocuparía cupo para siempre: hace falta archivarla (sección 4.6). |
| Catálogos | Globales. `IsAdminRoleOrReadOnly` deja a cualquier Master o Admin editarlos. | Con varias corredoras, un Admin cambiaría los bancos o los tipos de propiedad de todas. |
| Datos de la empresa | `CompanySection` es una vista previa detrás de `VITE_FEATURE_COMPANY`. | Pasa a ser "Configuración > Corredora", real, con B10. |
| JWT | Access de 7 días y refresh de 30, sin rotación ni lista negra. Claims `role`, `username` y `timezone`. | No sirve para la consola (sección 4.7). |
| Throttling, correo y CI | No hay throttling en DRF, ni `EMAIL_BACKEND`, ni GitHub Actions. | Las invitaciones se entregan como enlace copiable. Throttling y CI entran en el plan. |
| CORS | `CORS_ALLOW_ALL_ORIGINS = True`. | Se cierra en la fase 4. |
| Django admin | `/admin/` queda expuesto, también a través de nginx en producción. | Se desactiva o restringe en producción (sección 5). |
| Auditoría | `simple_history` en todos los modelos. | Registra cambios de filas, pero no el motivo, la IP ni acciones que no son filas (emitir un enlace, un ingreso fallido). La consola necesita su propio registro. |
| Tests | 165 de backend, 174 de Vitest, 21 e2e y `tsc` sin errores. | Siguen en verde. Varios cambian por el ingreso con correo y porque el usuario `admin` de las semillas pasa a ser titular de una corredora. |

### 2.2 Lo comprometido en el Anteproyecto (`f2_s04cacevedo`)

- **RF01 "Control de acceso y roles":** cinco roles (Master, Admin, Superuser, User, Guest), con la autorización por rol pendiente. Este plan les da un significado concreto (sección 4.2).
- **RF02 "Aislamiento lógico por Tenant" (Must have):** la capa de datos y el ORM bloquean cualquier consulta cruzada entre corredoras. Su estado en la sección 4.6 es "Planificado".
- **Sección 2.3:** el identificador de corredora va a nivel de ORM **y** con políticas de seguridad por fila (RLS) de PostgreSQL.
- **Riesgo R3 (filtración entre corredoras):** la mitigación comprometida es la "validación de Tenant-ID en cada endpoint de la API".
- **OE1:** confidencialidad de los datos de cada corredora según la Ley 21.719.

La consola en sí no aparece en el Anteproyecto, pero un SaaS la necesita: alguien tiene que crear las corredoras y controlar sus suscripciones. Para el informe se propone agregarla como **RF15 "Consola de plataforma"** (decisión 8 de la sección 10.2).

### 2.3 Nombres

| Concepto | En el código | En la interfaz |
| :--- | :--- | :--- |
| Suscriptor del SaaS | `Organization`, campo `organization` | "corredora" |
| Tipo de corredora | `Organization.kind`: `natural`, `legal` | "persona natural", "persona jurídica" |
| Titular | `User.role = MASTER`, uno por corredora | "Titular" |
| Corredor a cargo de una propiedad | `Property.agent` | "corredor a cargo" |
| Modo de acceso a propiedades | `Organization.property_access`: `all`, `assigned` | "todas las propiedades", "solo las propias" |
| App Django de la consola | `backoffice` (no `platform`, que sombrea el módulo `platform` de la biblioteca estándar) | "Consola de Nua" |
| Rol del staff | `User.platform_role` | "Owner", "Operador", "Lectura" |

---

## 3. Alcance

### 3.1 Qué hace la consola (MVP)

| Capacidad | Detalle |
| :--- | :--- |
| Resumen | Corredoras por tipo y estado; ingreso mensual recurrente en UF (suma del precio de los planes al día); pruebas que vencen en 7 días; morosas; corredoras sin actividad en 30 días; altas del mes. |
| Corredoras | Lista con búsqueda (nombre, razón social, RUT) y filtros por tipo, estado y plan. Ficha con identidad legal, domicilio, suscripción, uso contra límites, equipo y bitácora de acciones. |
| Alta de corredora | Tipo (natural o jurídica) → datos de la corredora → plan de ese tipo y prueba → titular → revisión → enlace de activación, que se muestra **una sola vez**. Todo en una transacción. |
| Ciclo de suscripción | Cambiar plan, extender prueba, marcar morosa o al día, suspender, reactivar y cancelar, siempre con motivo. |
| Límites por corredora | Ajustar, por sobre el plan, el tope de propiedades y de almacenamiento, y en persona jurídica el de usuarios. En persona natural el tope de usuarios es siempre 1 y no se puede ajustar. |
| Paso a persona jurídica | Convertir a un corredor independiente en empresa (nuevo RUT, razón social, giro y representante legal), conservando sus datos y su titular. |
| Titularidad | Transferirla cuando el titular no puede hacerlo él mismo, previa verificación de identidad. |
| Cuentas de la corredora | Ver usuarios (nombre, correo, rol, último acceso, activo); emitir un enlace de restablecimiento para el titular, previa verificación de identidad; desactivar o activar cuentas. El staff nunca ve ni fija contraseñas. |
| Planes | Crear y editar planes por tipo de corredora: precio en UF, límites (propiedades, usuarios y almacenamiento) y funciones incluidas (riesgo). Un plan con suscripciones no se borra; se retira de la oferta. |
| Auditoría | Registro de todo lo hecho en la consola, incluidos los ingresos, con filtros. Solo lectura. |
| Staff | Cuentas del equipo de Nua, su rol y el estado de su MFA. Solo para el rol Owner. |

### 3.2 Fuera de alcance

- **Propietarios que administran sus propias propiedades** sin ser corredores. Decidido: Nua es solo para corredores.
- **Pasar de persona jurídica a natural.** Solo se ofrece el paso de natural a jurídica.
- **Un usuario en varias corredoras.** Un corredor que trabaje para dos corredoras necesita dos cuentas con correos distintos.
- **Cobro automático y pasarela de pago:** el Anteproyecto excluye las pasarelas. La facturación se registra a mano (morosa o al día, y fecha del próximo cobro). Las facturas del SII también quedan fuera.
- **Ver o editar la cartera de una corredora** desde la consola (propiedades, personas, contratos, pagos). Si soporte lo llega a necesitar, sería un "acceso de soporte" con consentimiento del titular (decisión 2 de la sección 10.2).
- **Autorregistro de corredoras** (alta pública desde la web).
- **Correo saliente.** El enlace de activación se copia y se envía por otro medio hasta que haya un proveedor de correo (decisión 3).

---

## 4. Modelo y decisiones de arquitectura

### 4.1 La corredora (B10)

**`organizations.Organization`** (hereda `TimeStampedModel`, con historial). Campos de ambos tipos:

| Campo | Tipo | Nota |
| :--- | :--- | :--- |
| `kind` | `natural` o `legal` | Lo fija la consola en el alta. Solo puede cambiar de natural a jurídica (sección 4.11). |
| `rut` | texto, único | Obligatorio, validado con módulo 11 y guardado en formato canónico con `format_rut`. Por convención, los RUT de personas jurídicas parten sobre 50.000.000: si no calza con el tipo elegido, el formulario de la consola avisa, pero no bloquea. |
| `display_name` | texto | Nombre que ven los clientes (nombre de fantasía). En persona natural parte con sus nombres y apellidos. |
| `street`, `street_number`, `unit`, `town` | texto, texto, texto, FK `Town` | **Domicilio obligatorio.** `unit` (depto u oficina) es opcional. La región sale de la comuna. |
| `phone`, `email`, `billing_email` | texto | Contacto de la corredora y correo para la facturación de Nua. |
| `timezone` | texto IANA | Zona por defecto de los usuarios nuevos. Chile tiene tres: `America/Santiago`, `America/Punta_Arenas` y `Pacific/Easter`. |
| `property_access` | `all` o `assigned` | Modo de acceso a propiedades (sección 4.5). Parte en `all`. No aplica a persona natural. |
| `max_properties`, `max_users`, `max_storage_mb` | enteros nulos | Ajustes de la consola por sobre el plan (sección 4.6). Nulo significa "lo que diga el plan". |
| `logo` | imagen, opcional | En el volumen `media_data`. Se borra el archivo al reemplazarlo. |
| `bank`, `bank_account_type`, `bank_account_number` | FK, FK, texto, opcionales | Cuenta para recibir arriendos. |

Campos según el tipo:

| Persona natural | Persona jurídica |
| :--- | :--- |
| `first_names` y `last_names`, obligatorios | `legal_name` (razón social), obligatoria |
| `business_activity` (giro), opcional: solo si tiene inicio de actividades | `business_activity` (giro), obligatorio |
| — | `legal_representative_name` y `legal_representative_rut`, obligatorios. Los necesitarán los mandatos y documentos que emita la plataforma. |

- Los campos que dependen del tipo se validan en el serializer y con `CheckConstraint` en la BD: por ejemplo, una persona jurídica sin razón social no se guarda.
- **El RUT y el tipo solo los cambia la consola,** porque son la identidad legal de la corredora. El resto lo editan el titular y los administradores desde Configuración.
- Los datos de una corredora persona natural (RUT, nombres y domicilio) son datos personales según la Ley 21.719, también dentro de la consola (sección 5.3).

### 4.2 Usuarios, titular y roles (B10, B11 y B12)

**En `accounts.User`:**

- `organization`: FK a `Organization`, nula y con `PROTECT`. Un usuario pertenece a una sola corredora.
- `platform_role`: `OWNER`, `OPERATOR`, `VIEWER` o nulo. Una restricción en BD impide tener las dos cosas (`CheckConstraint`). La API de la corredora exige `organization` y la de la consola exige `platform_role`.
- `rut`: obligatorio para los usuarios de una corredora y único dentro de ella (`UniqueConstraint` sobre `organization` y `rut`). En persona natural debe ser igual al RUT de la corredora.
- `email`: único en toda la plataforma, sin distinguir mayúsculas (`UniqueConstraint(Lower("email"))`).
  - **Se ingresa con el correo** (B11): un backend de autenticación busca por correo y el serializer de login recibe `email`. `username` queda como identificador interno.
  - La migración se detiene si hay correos vacíos o repetidos y lista las cuentas que hay que corregir, como hizo `people/0002` con los RUT.
- La corredora de cada petición sale **siempre del usuario en la BD**, nunca de un claim del token. El token puede traer el nombre de la corredora para la interfaz, pero el backend no confía en él.

**Un titular por corredora.** Hay exactamente un MASTER por corredora (`UniqueConstraint(fields=["organization"], condition=Q(role="MASTER"))`).
- Se crea con el alta y no se puede eliminar, desactivar ni bajar de rol: solo cambia por transferencia.
- **El titular la transfiere** a un usuario activo de su corredora, confirmando su contraseña. En una transacción, el titular anterior pasa a Administrador y después el nuevo pasa a Titular (en ese orden, por la restricción).
- **La consola la transfiere** cuando el titular no puede hacerlo (dejó la empresa, por ejemplo), previa verificación de identidad (sección 4.8) y con motivo.

**Persona natural: un único usuario.** La corredora tiene exactamente un usuario, su titular, sin asistentes ni cuentas de solo lectura.
- El límite se calcula en un solo lugar (`organization.user_limit`), que vale 1 para `natural` sin importar el plan ni los ajustes de la consola.
- `POST api/users/` responde 403 con un mensaje claro. Tampoco la consola puede crear un segundo usuario.
- Para tener equipo, la corredora pasa a persona jurídica.

**Roles.** Los cinco roles de RF01, con un significado concreto:

| Rol | En la interfaz | Puede | Ve |
| :--- | :--- | :--- | :--- |
| `MASTER` | Titular | Todo en su corredora: datos, modo de acceso, equipo (incluidos los administradores), catálogos propios y transferir la titularidad. | Toda la cartera |
| `ADMIN` | Administrador (solo en persona jurídica; opcional) | Datos de la corredora, modo de acceso, catálogos propios y usuarios de rango menor (Supervisor, Corredor, Invitado). No crea administradores ni toca al titular. | Toda la cartera |
| `SUPERUSER` | Supervisor | Trabajar toda la cartera y reasignar el corredor a cargo. No administra usuarios ni la configuración. | Toda la cartera |
| `USER` | Corredor | Trabajar la cartera según el modo de acceso. | Todas o solo las propias (sección 4.5) |
| `GUEST` | Invitado (solo lectura) | Solo leer. Pensado para un contador. | Toda la cartera, sin editar |

- En la interfaz, "Superuser" se muestra como **"Supervisor"**, para no confundirlo con el superusuario de Django. Cambian `utils/roles.ts` y `accountRoleLabel`.
- Las reglas de rango de `accounts/permissions.py` se mantienen (un administrador solo gestiona rangos menores al suyo) y se agregan otras: misma corredora, el titular solo cambia por transferencia, y una persona natural no tiene más usuarios.
- **`OrganizationRolePolicy`** aplica los roles en la cartera: el Invitado solo usa métodos de lectura y la configuración queda para el titular y los administradores. Entra en `DEFAULT_PERMISSION_CLASSES`, así cada endpoint nuevo queda cubierto por defecto.
- `api/users/me/` amplía `permissions` con lo que el usuario puede hacer en su corredora (`manage_organization`, `transfer_ownership`, `assign_agents`, `write_portfolio`, `see_all_properties`). Así la interfaz no repite las reglas, como ya ocurre con `manage_users`.
- El superusuario de Django deja de equivaler a un MASTER global (sección 4.7).

### 4.3 Qué tablas cambian

| Modelo | Hoy | Con B10 a B13 |
| :--- | :--- | :--- |
| `Person` | sin dueño | FK `organization`. La unicidad pasa a ser (`organization`, `type`, `rut`). El tipo `broker` pasa a llamarse **"Corredor externo"**: el que trae al arrendatario en un canje o comisión compartida. Los corredores de la corredora son usuarios. |
| `Property` | sin dueño | FK `organization`; `rol_sii` único por corredora; **`agent`** (corredor a cargo, FK a un usuario de la misma corredora, nulo) y **`archived_at`** (sección 4.6). |
| `Rental`, `Payment`, `Expense`, `PropertyImage`, `RiskAssessment` | dependen de otro modelo | FK `organization` **desnormalizada** en cada tabla, porque la RLS necesita la columna en la propia tabla, sin joins. Se valida al guardar que coincida con la de su padre. Las cuotas que crea `RentalViewSet.perform_create` la heredan del contrato. |
| `PropertyImage`, `Expense` | | Además, `file_size`, para el límite de almacenamiento. Una migración de datos calcula el tamaño de los archivos que ya existen. |
| `PropertyType` | catálogo global que edita cualquier Admin | Global (`organization` nula, la edita el staff) más los propios de cada corredora. El nombre no se repite dentro de la corredora ni con un tipo global, sin importar mayúsculas. |
| `Country`, `Region`, `Town`, `Bank`, `BankAccountType` | globales que edita cualquier Admin | Siguen globales, pero **solo el staff** los modifica. En Configuración > Catálogos quedan en solo lectura para la corredora. |
| `Notification` | por usuario | Sin cambio: el usuario ya define la corredora. |
| Modelo de ML (`.pkl`) y UF | globales | Sin cambio. |

La migración va en tres pasos por tabla:
1. agregar la columna nula;
2. asignar todo lo existente a una "Corredora inicial" con una migración de datos;
3. dejar la columna `NOT NULL`, con índices compuestos que empiezan por `organization`.

La "Corredora inicial" queda como persona jurídica, en modo `all` (equivale a lo de hoy). Su titular es el MASTER más antiguo y los demás MASTER pasan a Administrador. Antes de aplicar las migraciones se hace un `pg_dump`.

### 4.4 Cómo se aplica el aislamiento entre corredoras

| Capa | Mecanismo | Falla… |
| :--- | :--- | :--- |
| 1. Vista | `OrganizationScopedMixin` en todos los ViewSets de la corredora. `get_queryset()` parte de `Model.objects.for_organization(org).visible_to(user)`, es decir, la corredora y después la visibilidad de la sección 4.5. `perform_create` asigna la corredora y el campo es de solo lectura: nadie lo envía en el payload. Cubre también las acciones propias (`summary`, `dashboard-stats`, `next_installment`) y los agregados del Resumen. | abierta si alguien olvida el mixin. Por eso existe el test guardia (sección 6.1). |
| 2. Serializer | Cada FK que llega del cliente (`property`, `tenant`, `landlord`, `rental`, `person`, `property_type`, `agent`) usa un campo con el queryset limitado a la corredora y a lo que el usuario ve. Un id ajeno responde lo mismo que un id inexistente (400 "no existe"), así no sirve de oráculo. | abierta si un campo nuevo no usa la clase. Lo cubren las matrices de aislamiento y de visibilidad. |
| 3. Base de datos (fase 7) | RLS de PostgreSQL en las tablas de la corredora, con la política `organization_id = NULLIF(current_setting('app.organization_id', true), '')::bigint`. La variable se fija con `set_config(..., true)`, local a la transacción (`ATOMIC_REQUESTS = True`), en la misma clase de autenticación que hoy activa la zona horaria. La app se conecta con un rol `nua_app` que no es dueño de las tablas y no tiene `BYPASSRLS`; las migraciones corren con `nua_owner`. | **cerrada**: sin variable no se ve ninguna fila. |

La RLS aísla corredoras entre sí. La visibilidad entre corredores de una misma corredora la aplica solo la app (capas 1 y 2).

Los comandos que recorren varias corredoras (uso y retención) fijan la variable una corredora a la vez con un helper `organization_context(org)`, que también usan los tests.

### 4.5 Visibilidad dentro de la corredora (B12)

El titular y los administradores eligen el modo en Configuración > Corredora (`Organization.property_access`):

- **`all`, "todas las propiedades"** (por defecto): todos los usuarios ven y trabajan toda la cartera, según su rol.
- **`assigned`, "solo las propias":** el Corredor (`USER`) solo ve y trabaja lo que tiene a su cargo. Titular, administradores, supervisores e invitados siguen viendo todo.

**Corredor a cargo:**
- Toda propiedad nueva queda a cargo de quien la crea, en ambos modos. Así, pasar después a `assigned` no deja propiedades huérfanas.
- Un Corredor no puede asignar una propiedad a otro. El titular, los administradores y los supervisores la reasignan, una a una o en lote (`POST api/properties/assign-agent/`).
- `created_by` sigue siendo solo un dato de auditoría.

**Qué ve un Corredor en modo `assigned`:**

| Recurso | Lo ve si… |
| :--- | :--- |
| Propiedad | está a su cargo |
| Contrato, cuota, gasto y foto | su propiedad está a su cargo |
| Propietario o arrendatario | está ligado a una propiedad suya (es su propietario o arrendatario de un contrato sobre ella) o lo registró él |
| Evaluación de riesgo | es de un contrato o arrendatario que ve, o la hizo él |
| Resumen y `summary` | las cifras suman solo lo que ve |

**Reglas:**
- **RUT ya registrado por otro corredor de la misma corredora:** se responde "Este RUT ya está registrado en la corredora. Pide a un administrador que te lo asigne". Dentro de la corredora es aceptable revelar que existe. Un contrato con un arrendatario que el corredor no ve lo crea un administrador o un supervisor.
- **Al pasar de `all` a `assigned`,** las propiedades sin corredor a cargo (las anteriores a este cambio) solo las ven titular, administradores, supervisores e invitados hasta que se asignen. Configuración muestra cuántas faltan.
- **No se puede desactivar ni eliminar a un corredor con propiedades a su cargo:** se responde 400 "Reasigna sus N propiedades antes de desactivarlo".
- **Los datos son de la corredora, no del corredor.** Si un corredor se va, la cartera queda en la corredora. Se deja escrito en los términos del servicio, y calza con la Ley 21.719: la responsable de los datos es la corredora.
- **En persona natural no aplica:** hay un solo usuario y la opción no se muestra.

**Implementación:** un método `visible_to(user)` en el queryset de cada modelo, que `OrganizationScopedMixin` aplica después del filtro de corredora. Los campos FK de los serializers usan los mismos querysets. La matriz de visibilidad (sección 6.1) lo prueba en todos los endpoints.

### 4.6 Planes, límites y suscripciones (B13)

**`Plan`:**
- `code`, `name` y `price_uf` (`DecimalField(10,2)`).
- `organization_kind`: `natural` o `legal`. Por ejemplo, "Independiente" para persona natural y "Corredora" para persona jurídica. En el alta, la consola solo ofrece planes del tipo elegido.
- Límites: `max_properties`, `max_users` (solo en persona jurídica; en natural es siempre 1) y `max_storage_mb`. Nulo significa sin límite.
- Funciones: `includes_risk`, como booleano explícito y no como JSON, para poder validarlo.
- `is_offered`: si se ofrece a corredoras nuevas.
- Con historial.

**Límite efectivo:** el ajuste que haya fijado la consola en la corredora o, si no hay, el del plan. Se calcula en un solo lugar (`organization.limits`).

| Límite | Qué cuenta |
| :--- | :--- |
| Propiedades | las no archivadas |
| Usuarios | los activos, en persona jurídica. En persona natural es siempre 1 (sección 4.2). |
| Almacenamiento | la suma de `file_size` de fotos, boletas y logo |

**Archivar propiedades:**
- `Property.archived_at`. Se puede archivar una propiedad sin contrato vigente, por terminar ni por comenzar. Pueden hacerlo quienes pueden editarla.
- Una propiedad archivada:
  - sale de las listas por defecto (`?archived=true` la muestra);
  - no cuenta para el límite;
  - no admite contratos nuevos ni ediciones;
  - conserva su historial (contratos, cuotas y gastos) para la Ley 21.461.
- Desarchivar revisa el límite. Endpoints `POST api/properties/{id}/archive/` y `unarchive/`.

**Al alcanzar un límite** se responde 403 con código `plan_limit` y un mensaje como "Tu plan Independiente permite 30 propiedades. Archiva las que ya no administras o escribe a Nua para ampliar el cupo". Bajar de plan o de ajuste por debajo del uso actual se permite con una advertencia en la consola: no se borra nada, solo se impide crear más.

**`Subscription`** (una por corredora): `plan` (FK con `PROTECT`), `status`, `trial_ends_at`, `next_billing_date`, `suspended_at`, `cancelled_at` y `status_reason`, con historial. Las transiciones viven en un módulo de servicio (`organizations/subscriptions.py`) y no en las vistas, para que la consola, los comandos y los tests usen la misma regla.

| Estado | Acceso de la corredora | Llega desde | Puede pasar a |
| :--- | :--- | :--- | :--- |
| `trial` (en prueba) | Completo, con aviso de los días que quedan | alta | `active`, `suspended`, `cancelled` |
| `active` (al día) | Completo | `trial`, `past_due`, `suspended` | `past_due`, `suspended`, `cancelled` |
| `past_due` (morosa) | Completo, con aviso al titular y a los administradores | `active` | `active`, `suspended`, `cancelled` |
| `suspended` (suspendida) | **Solo lectura** (y exportar, cuando exista), con aviso | `trial`, `active`, `past_due` | `active`, `cancelled` |
| `cancelled` (cancelada) | Sin acceso. Los datos se retienen según la sección 5.3 | cualquiera | — (reactivar una cancelada queda como decisión) |

- **Prueba vencida sin Celery:** no hace falta una tarea programada. La regla de acceso trata una prueba con `trial_ends_at` pasado como suspendida (solo lectura) hasta que el staff actúe, y el Resumen de la consola la lista como "prueba vencida".
- **Regla de acceso:** `SubscriptionAccessPolicy` entra en `DEFAULT_PERMISSION_CLASSES`. En `suspended` bloquea los métodos que escriben (403 con código `organization_suspended`), salvo `users/me` y el cambio de contraseña. En `cancelled` se rechaza el ingreso con un mensaje claro.
- **Funciones:** sin `includes_risk`, `/api/scoring/*` y el POST de `/api/risk-assessments/` responden 403 `plan_feature`, y el frontend oculta "Riesgo".
- **`api/users/me/`** suma `organization`: tipo, nombre, estado, días de prueba, plan con límites y funciones, y uso. Con eso se dibujan los avisos sin repetir reglas en la interfaz.

### 4.7 Identidad del staff (B15)

| Rol | Puede |
| :--- | :--- |
| `OWNER` | Todo: corredoras, suscripciones, límites, planes, staff y catálogos globales. |
| `OPERATOR` | Corredoras, suscripciones, límites, paso a persona jurídica, titularidad y cuentas de la corredora (enlaces, activar o desactivar). No toca planes ni staff. |
| `VIEWER` | Solo lectura: Resumen, corredoras, planes y auditoría, con el RUT de las personas naturales enmascarado. |

- **Ingreso en dos pasos:**
  1. `POST /api/backoffice/auth/login/` (correo y clave) responde un `mfa_token` firmado de 5 minutos.
  2. `POST /api/backoffice/auth/mfa/` (código TOTP o de recuperación) entrega los tokens de la consola.
  - Si el staff aún no tiene MFA, el paso 1 lleva al enrolamiento: secreto, QR y 10 códigos de recuperación que se muestran una vez y se guardan con hash.
- **Tokens propios:** subclases de los tokens de simplejwt con `token_type = "backoffice_access"` y `"backoffice_refresh"`.
  - Duración: access de 15 minutos; refresh de 8 horas como máximo, con rotación y lista negra (`token_blacklist`).
  - La autenticación de la consola solo acepta ese tipo y la de la corredora solo acepta `access`. Un token nunca sirve en la API equivocada, por construcción.
- **MFA:** TOTP (RFC 6238) con `pyotp`.
  - El secreto se guarda cifrado con Fernet (`cryptography`), con la clave en la variable `BACKOFFICE_MFA_KEY`.
  - Se rechaza un código ya usado en la misma ventana: se guarda el último paso de tiempo usado.
- **El superusuario de Django** deja de equivaler a un MASTER global. En la API de la corredora necesita una corredora como cualquier usuario, y en la consola necesita `platform_role`. Queda para emergencias con `manage.py`.
- **Primer Owner:** se crea con `manage.py create_staff --role OWNER`. Los siguientes, desde la consola. `manage.py reset_staff_mfa` sirve si el único Owner pierde su teléfono.

### 4.8 Invitaciones, restablecimiento y verificación de identidad (B16)

- **Alta del titular:** al crear la corredora, el titular queda con contraseña inutilizable. La consola muestra **una sola vez** un enlace de activación de la app de la corredora: `/activar#<uid>.<token>`.
- **Token:** `PasswordResetTokenGenerator` de Django.
  - Expira según `PASSWORD_RESET_TIMEOUT` (72 horas).
  - Deja de servir en cuanto se fija la contraseña, porque el hash incluye la clave y el último ingreso.
- **El token va en el fragmento (`#`):** el navegador no lo envía al servidor, así que no queda en los logs de nginx ni en el `Referer`. La página lo lee y lo manda por POST a `POST /api/auth/activate/` (`uid`, `token`, `new_password`), que aplica los validadores de contraseña de Django y tiene throttling.
- **Restablecimiento:**
  - En persona jurídica, el titular o un administrador restablece a los demás desde Equipo, como hoy.
  - El titular, y por lo tanto el único usuario de una persona natural, depende de Nua, porque nadie más en la corredora puede restablecerlo.

**Verificación de identidad.** Es obligatoria antes de que la consola emita un enlace de restablecimiento, transfiera la titularidad o cambie el correo del titular:

1. La solicitud llega desde el correo registrado de la cuenta, o se responde a ese correo.
2. Se confirma el RUT del usuario y un dato de la corredora (domicilio o último pago a Nua).
3. El staff registra el medio de verificación y el motivo. Ambos quedan en la auditoría.
4. El enlace se envía **solo al correo registrado**, nunca a uno que se pida en la misma conversación. Cambiar ese correo exige la misma verificación.

Mientras no haya proveedor de correo, el staff copia el enlace y lo envía desde el buzón de soporte de Nua.

### 4.9 Auditoría de la consola (B17)

**`backoffice.AuditEntry`**: `created_at`, `actor` (FK con `PROTECT`), `actor_role` (copia del rol en ese momento), `action`, `organization` (nula), `target_type`, `target_id`, `changes` (antes y después, sin secretos), `reason`, `verification` (medio de verificación de identidad, cuando aplica), `ip` y `user_agent`.

- **Acciones registradas:** `auth.login`, `auth.login_failed`, `auth.mfa_failed`, `organization.create`, `organization.update`, `organization.limits`, `organization.convert`, `organization.transfer_ownership`, `subscription.<transición>`, `user.reset_link`, `user.deactivate`, `plan.create`, `plan.update`, `staff.create` y `staff.reset_mfa`, entre otras.
- **Motivo obligatorio** en suspender, cancelar, desactivar, emitir un enlace, ajustar límites, convertir, transferir la titularidad y cambiar de plan hacia abajo.
- **Se escribe en la misma transacción que la acción:** no hay acción sin registro ni registro de una acción que falló. Los ingresos fallidos son la excepción y se escriben aparte.
- **Solo se agregan entradas:**
  - En la app: la API no tiene métodos para editar ni borrar, y `save()` rechaza actualizaciones.
  - En la BD (fase 7): `REVOKE UPDATE, DELETE` al rol `nua_app`.
- **Transparencia (opcional):** la corredora ve en Configuración lo que Nua hizo sobre su cuenta, por ejemplo "Nua suspendió la cuenta el 3 dic: pago pendiente".

### 4.10 Uso de cada corredora (B14)

**`OrganizationUsage`**: propiedades activas y archivadas, contratos vigentes, usuarios, usuarios activos en 30 días, almacenamiento usado, última actividad (el `last_login` más reciente) y `computed_at`.

- Se calcula con `manage.py refresh_organization_usage`, que recorre las corredoras con `organization_context` (compatible con la RLS). En producción corre con cron en el contenedor, sin Celery.
- También se puede recalcular desde la ficha con "Actualizar uso".
- **La consola solo lee esta tabla**, nunca las tablas de la cartera: son conteos sin datos personales.
- Los límites se revisan con conteos en vivo al crear (sección 4.6), no con esta tabla.

### 4.11 API (B11 a B18)

**Cambios en la API de la corredora:**

| Método y ruta | Qué hace | Quién |
| :--- | :--- | :--- |
| `POST api/auth/login/` | Pasa a recibir `email` en vez de `username` | público |
| `POST api/auth/activate/` | Activación y restablecimiento (sección 4.8) | público, con throttling |
| `GET/PATCH api/organization/` | Datos de la corredora y modo de acceso. El RUT y el tipo son de solo lectura | GET todos; PATCH titular y administradores |
| `POST api/organization/transfer-ownership/` | Transferir la titularidad a un usuario activo, confirmando la contraseña | titular |
| `POST api/properties/assign-agent/` | Reasignar el corredor a cargo, en lote | titular, administradores y supervisores |
| `POST api/properties/{id}/archive/`, `unarchive/` | Archivar y desarchivar | quienes pueden editar la propiedad |
| `GET api/properties/?agent=&archived=` y `dashboard-stats/?agent=` | Filtros nuevos | según la visibilidad |

**API de la consola.** Rutas en `backoffice/urls.py`, montadas en `api/backoffice/` con su propio router, aparte del `DefaultRouter` de la corredora. Paginación de 25.

| Método y ruta | Qué hace | Roles |
| :--- | :--- | :--- |
| `POST auth/login/`, `auth/mfa/`, `auth/mfa/enroll/` | Ingreso en dos pasos y enrolamiento | público, con throttling |
| `POST auth/refresh/`, `auth/logout/` | Rotación y lista negra | staff |
| `GET me/` | Perfil y permisos calculados (`manage_staff`, `manage_plans`, `write`) | todos |
| `GET summary/` | Indicadores del Resumen | todos |
| `GET organizations/?search=&kind=&status=&plan=&ordering=` | Lista con tipo, plan, estado y uso | todos |
| `POST organizations/` | Alta atómica: corredora, suscripción y titular. Responde el enlace de activación | Operador, Owner |
| `GET/PATCH organizations/{id}/` | Ficha y edición de los datos de la corredora, incluidos el RUT y el domicilio | GET todos; PATCH Operador, Owner |
| `PATCH organizations/{id}/limits/` | Ajustes de propiedades, almacenamiento y (en jurídica) usuarios, con motivo | Operador, Owner |
| `POST organizations/{id}/convert-to-legal/` | De natural a jurídica: RUT, razón social, giro, representante y un plan jurídico, con motivo. Conserva los datos y el titular | Operador, Owner |
| `POST organizations/{id}/transfer-ownership/` | Nuevo titular (un usuario activo de la corredora), con verificación de identidad y motivo | Operador, Owner |
| `POST organizations/{id}/subscription/{acción}/` | `change-plan`, `extend-trial`, `mark-past-due`, `mark-paid`, `suspend`, `reactivate`, `cancel`, todas con `reason`. Una transición inválida responde 409 | Operador, Owner |
| `POST organizations/{id}/refresh-usage/` | Recalcula el uso | Operador, Owner |
| `GET organizations/{id}/users/` | Equipo de la corredora, solo con los campos mínimos | todos |
| `POST organizations/{id}/users/{uid}/reset-link/`, `deactivate/`, `activate/` | Cuentas de la corredora. El enlace exige verificación de identidad | Operador, Owner |
| `GET/POST/PATCH plans/` | Planes | GET todos; escribir Owner |
| `GET audit/?organization=&actor=&action=&date__gte=&date__lte=` | Auditoría | todos |
| `GET/POST/PATCH staff/`, `POST staff/{id}/reset-mfa/` | Staff | Owner |

### 4.12 Frontend

**Consola:**

- **Segunda configuración de Vite** (`frontend/vite.consola.config.js`) con su entrada en `frontend/consola/index.html` y el código en `frontend/src/backoffice/`.
  - Usa el puerto 5175 en desarrollo y genera el build en `dist-consola/`.
  - Reutiliza `components/ui`, los tokens, las fuentes y `utils/*` con imports relativos.
  - `tailwind.config.js` agrega `src/backoffice` a `content`. Vitest ya incluye `src/**/*.test.tsx`.
- **Por qué otro origen:** el almacenamiento del navegador queda separado del de la app de la corredora, así que un XSS en la app no alcanza los tokens del staff. Además, en producción la API `/api/backoffice/` solo se reenvía desde el servidor de la consola: desde el origen de la app ni siquiera existe.
  - Desarrollo: un servicio `consola` en `docker-compose.yml` y una entrada en `.claude/launch.json`.
  - Producción: un bloque `server` aparte en nginx (subdominio `consola.`), con CSP estricta, `frame-ancestors 'none'` y una lista de IP permitidas opcional.
- **Sesión:**
  - Instancia propia de axios (`backofficeApi`): renueva el token ante un 401 una vez y, si falla, va a `/login?motivo=expirada`.
  - Store propio en **`sessionStorage`**, sin "recordarme".
  - Se cierra la sesión tras 15 minutos sin actividad.
- **Páginas,** según el mockup, con el estado en la URL como en la app:
  - Ingreso (con MFA y enrolamiento).
  - Resumen.
  - Corredoras: lista con `?tipo=`, `?estado=` y `?q=`; ficha con `?corredora=ID`; alta con `?nueva=1`, cuyos pasos cambian según el tipo. Las acciones (límites, paso a jurídica, titularidad, suscripción y enlaces) piden confirmación y motivo, y cancelar exige escribir el nombre de la corredora.
  - Planes, Auditoría, Staff y Mi cuenta (MFA y contraseña).
- **Identidad visual:** la del Libro, con una marca inconfundible de consola, para que nadie la confunda con la app de una corredora: cabecera invertida (`bg-tinta text-papel`) y la marca "nua. consola". Se decide en el mockup sin colores fuera de los tokens.

**Cambios en la app de la corredora:**

| Cambio | Dónde |
| :--- | :--- |
| Ingreso con correo ("Correo" en vez de "Usuario") | `components/LoginForm.tsx`, `utils/schemas.ts` |
| Configuración > Corredora: datos según el tipo (RUT y tipo de solo lectura), modo de acceso y conteo de propiedades sin corredor a cargo. Reemplaza "Datos de la empresa" y se quita `VITE_FEATURE_COMPANY` | `CompanySection.tsx` pasa a `OrganizationSection.tsx`; `utils/flags.ts`; ruta `configuracion/corredora` (la antigua `empresa` redirige) |
| Equipo: titular marcado, transferir la titularidad, roles "Supervisor" e "Invitado", reasignar antes de desactivar. **Oculto en persona natural** | `TeamSection.tsx`, `UserFormPanel.tsx`, `utils/roles.ts` |
| Corredor a cargo en la ficha, el formulario y la lista de propiedades (columna y filtro), con reasignación en lote. **Oculto en persona natural** | `PropertySheet.tsx`, `PropertyFormPanel.tsx`, `PropertiesPage.tsx` |
| Archivar y desarchivar; filtro "Archivadas" | `PropertySheet.tsx`, `PropertiesPage.tsx` |
| Filtro por corredor en el Resumen, para quienes ven toda la cartera de una persona jurídica | `pages/Dashboard.tsx` |
| Solo lectura para el Invitado y para una corredora suspendida: botones de crear y editar deshabilitados, con la razón | páginas y paneles, a partir de `me.permissions` y `me.organization.access` |
| Avisos de suscripción (prueba por vencer, morosa, suspendida) | `components/layout/AppHeader.tsx` y un hook `useOrganization` |
| Mensajes de límite del plan (`plan_limit`, `plan_feature`) y "Riesgo" oculto si el plan no lo incluye | `utils/apiErrors.ts`, `AppHeader` y rutas |
| Página de activación `/activar` | `pages/ActivatePage.tsx`, ruta pública |
| Catálogos globales en solo lectura y tipos de propiedad propios | `components/settings/CatalogsSection.tsx` |
| "Corredor externo" en Personas | `types/api.ts`, `PeoplePage.tsx`, `PersonFormPanel.tsx` |
| Nombre de la corredora en el menú de cuenta | `components/layout/AccountMenu.tsx` |

---

## 5. Seguridad

### 5.1 Amenazas y controles

Referencias: OWASP Top 10:2025, sobre todo A01 (control de acceso roto), A02 (configuración insegura), A07 (fallas de autenticación) y A09 (fallas de registro y alertas).

| # | Amenaza | Ejemplo | Control | Se verifica con |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Filtración entre corredoras (A01) | `GET /api/properties/123` de otra corredora; un contrato con la propiedad de otra | Capas 1 a 3 de la sección 4.4 | Matriz de aislamiento por endpoint |
| 2 | Filtración entre corredores de una misma corredora (A01) | En modo "solo las propias", un corredor abre la ficha de un cliente de otro | `visible_to` en querysets y campos FK (sección 4.5) | Matriz de visibilidad por endpoint |
| 3 | Escalada dentro de la corredora (A01) | Un Administrador se da el rol de Titular o le baja el rol al titular | Rangos, titular único (restricción en BD) que solo cambia por transferencia | Tests de roles |
| 4 | Oráculo de existencia | "RUT ya registrado" revela un cliente de otra corredora | Unicidad por corredora; el mismo mensaje para un id ajeno o inexistente | Tests de unicidad y de FK ajenas |
| 5 | Escalada de corredora a consola | Un titular llama a `/api/backoffice/` | Eje `platform_role` aparte, tipo de token distinto y API publicada solo en el origen de la consola | Matriz de permisos y prueba de nginx |
| 6 | Confusión de tokens | Token de consola en la API de la corredora, o al revés | `token_type` distinto en cada autenticación | Tests de autenticación |
| 7 | Robo de credenciales del staff (A07) | Phishing | MFA obligatorio, access de 15 minutos, refresh de 8 horas con rotación y lista negra, sin "recordarme" y lista de IP opcional | Tests y e2e |
| 8 | Ingeniería social en la recuperación (A07) | Alguien se hace pasar por el titular de una persona natural para quedarse con su cuenta | Verificación de identidad (sección 4.8), enlace solo al correo registrado y auditoría con el medio de verificación | Tests del flujo y guion de aceptación |
| 9 | Fuerza bruta y enumeración (A07) | Probar claves o correos | `ScopedRateThrottle` en ingreso, MFA y activación (5 por minuto por IP y cuenta); el mismo mensaje para cuenta inexistente o clave mala; los fallos van a la auditoría | Tests (el sexto intento da 429) |
| 10 | Abuso interno | Staff curioso que mira los clientes de una corredora | La consola no lee la cartera (diseño, tabla de uso y RLS); roles mínimos; motivo obligatorio; auditoría inmutable; la corredora ve lo que Nua hizo (opcional) | Test que captura el SQL de cada endpoint de la consola (`CaptureQueriesContext`) y verifica que no nombra tablas de la cartera |
| 11 | Manipulación de la auditoría (A09) | Borrar huellas | Solo se agregan entradas, en la app y en la BD (`REVOKE`) | Test con el rol `nua_app` |
| 12 | Toma de cuenta por enlace | Un enlace de activación filtrado | Un solo uso, expira en 72 horas, va en el fragmento y se muestra una vez | Tests del token |
| 13 | XSS en la consola | Robar tokens del staff | Origen separado, CSP sin `unsafe-inline` para scripts, React escapa el contenido y `sessionStorage` | Escaneo ZAP y revisión de cabeceras |
| 14 | Clickjacking | La consola dentro de un iframe | `frame-ancestors 'none'` y `X-Frame-Options: DENY` | Revisión de cabeceras |
| 15 | CORS abierto (A02) | Otro sitio llama a la API con un token robado | `CORS_ALLOWED_ORIGINS` con los dos orígenes | Test de configuración |
| 16 | Django admin como puerta trasera (A02) | El superusuario ve todas las corredoras en `/admin/` | En producción, desactivado (o restringido por IP en nginx) | Lista de chequeo del despliegue |
| 17 | Swagger expone la API de la consola (A02) | `/api/docs/` público | En producción, desactivado o solo con sesión de staff | Lista de chequeo del despliegue |
| 18 | Datos personales en los logs | Payloads en `nua_debug.log` | No se registran payloads; la IP y el user agent solo van en la auditoría | Revisión de código |
| 19 | Secretos expuestos | `BACKOFFICE_MFA_KEY` o `SECRET_KEY` en el repo | Variables de entorno, `.env.example` y nunca en git | Lista de chequeo |

### 5.2 Permisos de la consola

| Acción | Owner | Operador | Lectura |
| :--- | :---: | :---: | :---: |
| Ver Resumen, corredoras, planes y auditoría | ✓ | ✓ | ✓ |
| Ver el RUT completo de una corredora persona natural | ✓ | ✓ | enmascarado |
| Dar de alta y editar los datos de una corredora | ✓ | ✓ | — |
| Cambiar el estado o el plan de una suscripción | ✓ | ✓ | — |
| Ajustar límites, convertir a persona jurídica y transferir la titularidad | ✓ | ✓ | — |
| Emitir enlaces y activar o desactivar cuentas de la corredora | ✓ | ✓ | — |
| Crear y editar planes | ✓ | — | — |
| Editar catálogos globales | ✓ | — | — |
| Administrar staff y restablecer su MFA | ✓ | — | — |
| Ver la cartera de una corredora | — | — | — |

Igual que en Equipo, `GET me/` devuelve los permisos calculados y la interfaz no repite las reglas.

### 5.3 Normativa (Ley 21.719)

- La corredora es responsable de los datos de su cartera y Nua actúa como encargado. La consola respeta ese papel: no accede a la cartera, registra lo que hace y permite cumplir la supresión cuando termina el servicio.
- **Corredoras persona natural:** su RUT, nombres y domicilio son datos personales del corredor. La consola muestra el RUT enmascarado al rol Lectura, y esos datos entran en la exportación y en la supresión al cancelar.
- **Retención tras cancelar:** un plazo para que la corredora exporte sus datos (por ejemplo, 90 días). Después, el comando `manage.py purge_organization` borra o anonimiza lo que no deba conservarse, con confirmación y registro en la auditoría. Los contratos y pagos se conservan durante el plazo legal, como tratamiento necesario para cumplir obligaciones legales (el Anteproyecto lo ampara en el artículo 13 de la Ley 21.719). Los plazos exactos quedan como decisión 6 de la sección 10.2.
- El cifrado de campos en reposo (AES-256) comprometido en el informe es una línea aparte. El secreto de MFA de este plan ya usa cifrado simétrico.

---

## 6. QA y pruebas

### 6.1 Backend (`manage.py test`)

| Suite | Qué cubre |
| :--- | :--- |
| `organizations/tests_isolation.py` | **Matriz de aislamiento generada desde `router.registry`.** Para cada ViewSet de la corredora, con dos corredoras y datos en ambas, un usuario de A cumple que: la lista no trae nada de B; leer, editar o borrar algo de B responde 404; crear con una FK de B responde 400. Lo mismo para `dashboard-stats` y los `summary` (las cifras solo suman lo propio). |
| Test guardia | Cada ViewSet registrado usa `OrganizationScopedMixin` o está en una lista explícita de catálogos globales. **Un endpoint nuevo hace fallar el test hasta que se clasifique.** |
| `organizations/tests_visibility.py` | **Matriz de visibilidad, también generada desde el router.** En modo `assigned`, con dos Corredores de la misma corredora: A no lista, no lee, no edita ni referencia por FK nada de B. En modo `all`, sí. Titular, administrador, supervisor e invitado ven todo. Las cifras del Resumen y de los `summary` siguen la visibilidad. |
| Roles | Matriz por rol de corredora: el Invitado solo usa GET; el Corredor no reasigna; el Supervisor reasigna, pero no gestiona usuarios; el Administrador no crea administradores ni toca al titular. Restricción de un titular; transferencia atómica (por el titular y por la consola); el titular no se desactiva ni se elimina. |
| Persona natural | Un segundo usuario responde 403, por la API de la corredora y por la consola. El RUT del usuario debe ser el de la corredora. Validaciones por tipo (`CheckConstraint`). |
| Paso a jurídica | Conserva los datos y el titular, exige un plan jurídico y habilita el equipo. No existe el paso de jurídica a natural. |
| Ingreso con correo | Sin distinguir mayúsculas; correo repetido rechazado; la migración se detiene ante correos vacíos o repetidos. |
| Unicidad | El mismo RUT y el mismo `rol_sii` se aceptan en dos corredoras. Repetidos dentro de una, no. |
| Límites | La propiedad 31 con tope 30 responde 403 `plan_limit`; una archivada no cuenta; desarchivar revisa el límite; no se archiva con un contrato vigente; exceder el almacenamiento responde 403; el ajuste de la consola gana al plan. |
| Corredor a cargo | Una propiedad nueva queda a cargo de quien la crea; desactivar a un corredor con propiedades responde 400; la reasignación en lote valida que el nuevo corredor sea de la corredora. |
| Suscripción | Transiciones válidas e inválidas (409). Acceso por estado y método sobre todos los endpoints (también por introspección): en `suspended`, GET responde 200 y POST 403; en `cancelled` no se puede ingresar; una prueba vencida queda en solo lectura. Función de riesgo según el plan. |
| Consola: permisos | Matriz de cada endpoint por cada actor: anónimo, usuario de corredora, titular, superusuario sin rol, Lectura, Operador y Owner. |
| Consola: autenticación | Tokens cruzados en ambos sentidos; `mfa_token` vencido; código TOTP malo o repetido; código de recuperación de un solo uso; enrolamiento obligatorio; throttling (el sexto intento da 429); refresh rotado y en lista negra tras cerrar sesión. |
| Auditoría | Cada mutación de la consola crea exactamente una entrada; si la acción falla no queda entrada; la API no acepta PUT, PATCH ni DELETE; las acciones sensibles sin motivo, o sin verificación cuando la exigen, responden 400. |
| Alta atómica | Si falla la creación del titular, no queda ni la corredora ni la suscripción. |
| Activación | Token válido una vez; vencido; de otro usuario; contraseña débil. |
| Migración de datos | Con `MigrationExecutor`: después de migrar no queda ninguna fila sin `organization`, los conteos por tabla no cambian y la "Corredora inicial" tiene exactamente un titular. |
| Uso | `refresh_organization_usage` cuenta bien cada corredora. |
| Consultas | `assertNumQueries` en la lista y la ficha de corredoras, y en las listas de la app con `visible_to` (sin N+1). |
| RLS (fase 7) | Dentro del test, `SET ROLE nua_app`: con la variable de A no se ve nada de B y sin variable no se ve ninguna fila. La auditoría no se puede editar con ese rol. |

### 6.2 Frontend (Vitest y Testing Library)

- **Utilidades:**
  - Etiquetas de rol ("Titular", "Supervisor", "Invitado").
  - Etiqueta y tono de cada estado de suscripción, porcentaje de uso y aviso cerca del límite.
  - Acciones disponibles según rol, tipo y estado.
  - RUT enmascarado y aviso de RUT que no calza con el tipo (la convención de los 50 millones).
  - Lectura del token de activación desde el fragmento.
- **Consola,** con datos de prueba en `src/backoffice/test/fixtures.ts`, tomados del mockup:
  - Los filtros de la lista cambian la URL.
  - El alta muestra los campos de cada tipo y solo los planes de ese tipo.
  - La ficha muestra las acciones según el rol, el tipo y el estado.
  - El diálogo exige el motivo, y además el nombre de la corredora para cancelar.
  - El enlace de activación se muestra una vez y se copia.
  - El ingreso pasa por los pasos de MFA.
  - Los filtros de auditoría funcionan.
- **App de la corredora:**
  - Ingreso con correo.
  - Configuración > Corredora según el tipo, con el RUT de solo lectura.
  - En persona natural no aparecen Equipo, el modo de acceso ni la columna de corredor.
  - Equipo con el titular marcado y la transferencia.
  - Corredor a cargo, reasignación y archivar.
  - Los avisos según el estado y los botones deshabilitados en solo lectura (corredora suspendida o Invitado).
  - El mensaje de límite del plan y "Riesgo" oculto si el plan no lo incluye.
  - La página `/activar`.

### 6.3 End to end (Playwright)

Dos proyectos en `playwright.config.ts`: `app` (5173) y `consola` (5175).

**Semillas.** `seed_core_data.py` crea:
- la "Corredora demo" (jurídica), con el titular `admin`, un administrador y dos corredores;
- la "Corredora B" (jurídica), para el aislamiento;
- un "Corredor independiente" (persona natural);
- un Owner de staff con un secreto TOTP de prueba, que el test lee de `E2E_STAFF_TOTP_SECRET` y nunca es un secreto real.

Las variables `E2E_USERNAME` y `E2E_PASSWORD` pasan a ser `E2E_EMAIL` y `E2E_PASSWORD`.

| # | Recorrido |
| :--- | :--- |
| 1 | Ingreso a la consola con MFA; sin el código no se entra; la sesión se cierra tras 15 minutos sin actividad (con reloj simulado). |
| 2 | Alta de una corredora jurídica → copiar el enlace → activar en la app → el titular nuevo ingresa y crea una propiedad → en la consola, "Actualizar uso" muestra 1 propiedad. |
| 3 | Suspender con motivo → la corredora ve el aviso, los botones están deshabilitados y la API responde 403 → reactivar → todo vuelve a funcionar. |
| 4 | Aislamiento: el titular de B abre `?propiedad=<id de A>` y ve "no encontrada". |
| 5 | Modo "solo las propias": el titular cambia el modo; el corredor 1 no ve la propiedad del corredor 2; después de reasignarla, sí. |
| 6 | Persona natural: no ve Equipo ni el modo de acceso; la consola la convierte en jurídica y aparece Equipo. |
| 7 | El titular transfiere la titularidad desde Equipo y queda como Administrador. |
| 8 | Archivar una propiedad libera cupo: con el límite alcanzado, archivar una permite crear otra. |
| 9 | Un staff de Lectura no ve acciones de escritura ni el RUT completo de una persona natural. |
| 10 | Accesibilidad con axe (WCAG 2.1 A/AA) en claro y oscuro, teclado y móvil a 375 px en la consola, como `accesibilidad.spec.ts` y `movil.spec.ts`. |

### 6.4 Pruebas de seguridad

- **Escaneo base con OWASP ZAP** contra el entorno de prueba, en los dos orígenes. No deben quedar alertas altas.
- **Revisión de cabeceras:** CSP, `frame-ancestors`, HSTS y `Referrer-Policy`.
- **Lista de chequeo manual:**
  - IDOR con ids correlativos en cada recurso, entre corredoras y entre corredores en modo "solo las propias".
  - JWT alterado: `alg: none`, firma inválida o token vencido.
  - Token de la consola en la app.
  - Enumeración de cuentas por correo.
  - `/api/backoffice/` pedido desde el origen de la app (debe responder 404 en nginx).
  - `/admin/` y `/api/docs/` en producción.
- **Dependencias:** `pip-audit` y `npm audit --omit=dev` en CI.

### 6.5 Integración continua

Hoy no hay CI. Se agrega `.github/workflows/ci.yml` con tres jobs:

- **Backend:** servicio de PostgreSQL 16 y `manage.py test`.
- **Frontend:** `npx tsc --noEmit`, `npx vitest run` y el build de las dos entradas.
- **e2e:** levanta el stack con compose y corre Playwright. Puede ser manual al principio.

Los dos primeros son obligatorios para integrar a `main`.

### 6.6 Aceptación

- **La consola es interna:** se acepta con un guion propio (alta de cada tipo, suspensión, ajuste de límites, paso a jurídica, transferencia de titularidad y restablecimiento con verificación) y se toma el tiempo de cada tarea.
- **Lo que ve la corredora entra en la UAT con corredoras PYME** (OE4, escala SUS): ingreso con correo, activación de la cuenta, datos de la corredora, modo de acceso, corredor a cargo, archivar, avisos y límites. Conviene incluir al menos un corredor independiente y una corredora con equipo.

### 6.7 Cuándo una fase está terminada

- [ ] `manage.py test`, `npx vitest run`, `npx tsc --noEmit` y los e2e en verde.
- [ ] Las matrices de aislamiento y de visibilidad, y el test guardia, cubren todos los endpoints registrados.
- [ ] Cada acción nueva de la consola tiene test de permisos y de auditoría.
- [ ] Las pantallas se ven como el mockup en escritorio, móvil (375 px) y oscuro, en persona natural y jurídica; se usan con teclado y pasan axe.
- [ ] Mensajes en español de Chile, sin códigos internos a la vista.
- [ ] Ningún endpoint de la consola lee tablas de la cartera.
- [ ] `CLAUDE.md` y las brechas conocidas al día.

---

## 7. Fases

Cada fase va en su propia rama (`feat/consola-fN-...`) con commits convencionales en español, y se integra solo con las suites en verde.

### Fase 0: mockup y decisiones (1 semana)

- **Mockup en `anexos/mockup/consola/`** (hecho), con la base del Libro (`../libro/base.js`) más `base.js`, `datos.js` y `app.js` propios.
  - **Datos ficticios coherentes en `datos.js`:** 15 corredoras de ambos tipos y en todos los estados, 5 planes (2 de persona natural y 3 de jurídica, uno retirado), 26 entradas de auditoría y 4 personas de staff. "Fuentes Propiedades" es la corredora del Libro.
  - **Páginas de la consola:**
    - `login.html`: ingreso, MFA y enrolamiento, con `?paso=`.
    - `resumen.html`.
    - `corredoras.html`: lista; ficha con `?corredora=`; alta en pasos con `?nueva=1`, según el tipo; acciones de suscripción, límites, paso a jurídica, titularidad (con verificación) y enlaces, con motivo.
    - `planes.html`, `auditoria.html`, `staff.html` y `cuenta.html`.
    - "Ver como" en el pie: Owner, Operador o Lectura.
  - **Páginas de la app de la corredora** (`app-*.html`), con "Ver como" en el pie para el tipo, el usuario y el estado de la suscripción:
    - `app-configuracion.html`: datos de la corredora según el tipo, modo de acceso, Equipo con titular, roles y transferencia, plan y uso, y catálogos.
    - `app-propiedades.html`: corredor a cargo, reasignación, archivar y cupo del plan.
    - `app-avisos.html`: avisos de cada estado, solo lectura, límites del plan e ingreso con correo.
    - `app-activar.html`: activación y restablecimiento con el token en el fragmento.
- **Identidad de la consola** (hecha): cabecera invertida y marca "nua. consola", con contraste AA en claro y oscuro.
- **Revisión del mockup** (hecha en parte): sin desborde a 375 px, sin errores en la consola del navegador, panel y menú con teclado (foco atrapado, `Esc` devuelve el foco) y los recorridos principales probados. Falta la revisión visual y aprobarlo.
- **Cerrar las decisiones de la sección 10.2** y anotarlas en `anexos/mockup/README.md`.

**Lista cuando:** el mockup se puede recorrer completo, está aprobado y las decisiones están cerradas.

### Fase 1: corredora y aislamiento (2,5 semanas) · B10

1. App `organizations` con `Organization` y sus campos por tipo; `User.organization`, `platform_role` y `rut`, con sus restricciones.
2. `organization` en `Person`, `Property`, `Rental`, `Payment`, `Expense`, `PropertyImage` y `RiskAssessment` (migración en tres pasos, con `pg_dump` antes), con índices compuestos y unicidad por corredora. Migración de datos a la "Corredora inicial", con un titular.
3. `OrganizationScopedMixin` y los campos FK por corredora en todos los ViewSets, acciones y agregados del Resumen.
4. Usuarios por corredora: `UserViewSet`, `can_manage_target` (misma corredora) y el nuevo papel del superusuario.
5. Catálogos: los globales solo los edita el staff; tipos de propiedad globales y propios. `broker` pasa a "Corredor externo".
6. `GET/PATCH api/organization/` y "Configuración > Corredora" con los datos según el tipo, sin la bandera.
7. Semillas con las tres corredoras y variables de los e2e al día.
8. Tests: matriz de aislamiento, test guardia, unicidad y migración.

**Lista cuando:** dos corredoras en la misma BD no se ven en ningún endpoint, la app funciona igual que antes para la corredora inicial y todas las suites están en verde.

### Fase 2: usuarios, roles y visibilidad (1,5 semanas) · B11 y B12

1. Ingreso con correo: backend de autenticación, migración con la unicidad del correo y login con "Correo".
2. Titular único y transferencia (por el titular); persona natural con un único usuario.
3. Roles en la cartera (`OrganizationRolePolicy`) y `me.permissions` ampliado.
4. `property_access`, `Property.agent`, `visible_to` en todos los querysets y reasignación en lote.
5. Frontend: Equipo (titular, roles, transferencia, reasignar antes de desactivar), modo de acceso, corredor a cargo, filtro del Resumen, solo lectura del Invitado e interfaz simplificada para persona natural.
6. Tests: matrices de visibilidad y de roles, persona natural e ingreso con correo.

**Lista cuando:** en modo "solo las propias" un corredor no ve nada de otro en ningún endpoint, una persona natural no puede tener un segundo usuario y todas las suites están en verde.

### Fase 3: planes, límites y suscripciones (1,5 semanas) · B13 y B14

- `Plan` por tipo, ajustes por corredora y `organization.limits`.
- Archivar propiedades, `file_size` y límite de almacenamiento.
- `Subscription`, el servicio de transiciones y `SubscriptionAccessPolicy` por defecto. Funciones del plan.
- `OrganizationUsage` con su comando.
- En la app de la corredora: avisos, solo lectura, archivar, mensajes de límite y "Riesgo" según el plan.

**Lista cuando:** suspender una corredora desde `manage.py shell` deja la app en solo lectura, con su aviso; al llegar al límite no se crean propiedades y archivar libera cupo; los tests están en verde.

### Fase 4: identidad del staff, MFA, invitaciones y auditoría (1,5 semanas) · B15, B16 y B17

- `platform_role`, tokens de la consola, ingreso en dos pasos, MFA con recuperación, throttling y lista negra.
- `AuditEntry` y los comandos `create_staff` y `reset_staff_mfa`.
- Activación por enlace, la página `/activar` en la app y el registro de la verificación de identidad.
- Cerrar CORS (`CORS_ALLOWED_ORIGINS`).

**Lista cuando:** el staff ingresa con MFA, los tokens no se cruzan entre APIs y los tests de autenticación y auditoría están en verde.

### Fase 5: API de la consola (1 semana) · B18

- Endpoints de la sección 4.11: alta atómica por tipo, límites, paso a jurídica, transferencia de titularidad, suscripción y cuentas, con auditoría en cada mutación y etiqueta `backoffice` en el esquema OpenAPI.
- Matriz de permisos completa.

**Lista cuando:** todo el recorrido del mockup se puede hacer por la API, con tests.

### Fase 6: frontend de la consola (2 semanas)

- `vite.consola.config.js`, el servicio en compose, `launch.json`, la instancia de axios y el store de sesión.
- Las páginas del mockup, en este orden: ingreso, corredoras (lista, ficha, alta y acciones), Resumen, planes, auditoría, staff y Mi cuenta.
- Tests de Vitest y los e2e de la sección 6.3.

**Lista cuando:** la consola se ve como el mockup y los e2e están en verde.

### Fase 7: endurecimiento y despliegue (1,5 semanas) · B19 y B20

- **RLS (B19):** roles `nua_owner` y `nua_app`, `ATOMIC_REQUESTS`, políticas con `FORCE ROW LEVEL SECURITY` y `REVOKE` en la auditoría.
- **nginx:** bloque `server` de la consola, CSP, HSTS y `/api/backoffice/` solo en ese bloque. `/admin/` y `/api/docs/` desactivados o restringidos en producción.
- **Retención (B20):** `purge_organization`.
- **Revisiones:** ZAP, `pip-audit`, `npm audit` y el workflow de CI.

**Lista cuando:** los tests de RLS con `nua_app` están en verde, ZAP no deja alertas altas y `docker-compose.prod.yml` levanta los dos orígenes.

### Fase 8: cierre (0,5 semanas)

- **`CLAUDE.md`:**
  - Agregar las apps `organizations` y `backoffice`, el modelo de corredora (tipos, titular, roles, visibilidad, límites), el staff, los comandos y la consola.
  - Quitar de las brechas el multi-tenancy, CORS y la bandera de "Datos de la empresa".
- **READMEs:** `frontend/README.md` y `anexos/mockup/README.md`.
- **Informe:** RF01 y RF02 pasan a "Implementado"; se agrega RF15 con la evidencia de los tests (matrices de aislamiento y visibilidad, y RLS).

### Calendario estimado

| Fase | Duración | Acumulado |
| :--- | :--- | :--- |
| 0 · Mockup y decisiones | 1 semana | 1 |
| 1 · Corredora y aislamiento | 2,5 | 3,5 |
| 2 · Usuarios, roles y visibilidad | 1,5 | 5 |
| 3 · Planes, límites y suscripciones | 1,5 | 6,5 |
| 4 · Staff, MFA, invitaciones y auditoría | 1,5 | 8 |
| 5 · API de la consola | 1 | 9 |
| 6 · Frontend de la consola | 2 | 11 |
| 7 · Endurecimiento y despliegue | 1,5 | 12,5 |
| 8 · Cierre | 0,5 | 13 |

Las estimaciones suponen una persona a dedicación parcial. Las fases 1 a 3 sirven aunque la consola se atrase: cierran RF01 y RF02 y desbloquean "Datos de la corredora". Si el tiempo aprieta, se pueden presentar las fases 1 y 2 en el Anteproyecto y dejar de la 3 en adelante para el Proyecto de Título.

---

## 8. Mapa de cambios (orientativo)

| Área | Archivos |
| :--- | :--- |
| Backend nuevo | `backend/organizations/` (modelos, `limits`, mixin, `visible_to`, campos FK, políticas de rol y de suscripción, servicio de suscripciones, comandos `refresh_organization_usage` y `purge_organization`), `backend/backoffice/` (tokens, autenticación, MFA, auditoría, vistas, `urls.py`, comandos `create_staff` y `reset_staff_mfa`) |
| Backend que cambia | `accounts/models.py`, `permissions.py`, `serializers.py`, `views.py` y un backend de autenticación por correo; `people/models.py` y `views.py`; `properties/models.py`, `views.py`, `dashboard.py` y `signals.py`; `ml/views.py`; `core/viewsets.py` (`CatalogViewSet`); `nua_backend/settings.py` (permisos por defecto, throttling, `token_blacklist`, CORS, `ATOMIC_REQUESTS` y credenciales de BD separadas para migrar y para la app); `nua_backend/urls.py`; `seed_core_data.py` y `seed_api.py` |
| Frontend nuevo | `vite.consola.config.js`, `consola/index.html`, `src/backoffice/**`, `src/pages/ActivatePage.tsx`, `components/settings/OrganizationSection.tsx`, `e2e/consola-*.spec.ts` |
| Frontend que cambia | `components/LoginForm.tsx`, `components/settings/TeamSection.tsx`, `UserFormPanel.tsx` y `CatalogsSection.tsx`, `components/property/PropertySheet.tsx` y `PropertyFormPanel.tsx`, `pages/property/PropertiesPage.tsx`, `pages/person/PeoplePage.tsx`, `pages/Dashboard.tsx`, `components/layout/AppHeader.tsx` y `AccountMenu.tsx`, `hooks/useMe.ts`, `types/api.ts`, `utils/apiErrors.ts`, `utils/roles.ts`, `utils/schemas.ts`, `utils/flags.ts` (se elimina) y `components/settings/CompanySection.tsx` (se reemplaza), `App.tsx`, `tailwind.config.js`, `playwright.config.ts` |
| Infraestructura | `docker-compose.yml` (servicio `consola`), `docker-compose.prod.yml` y `frontend/nginx.conf` (bloque de la consola), `.github/workflows/ci.yml`, `.env.example` (`BACKOFFICE_MFA_KEY`, orígenes, roles de BD), `.claude/launch.json` |
| Documentación | `CLAUDE.md`, `frontend/README.md`, `anexos/mockup/README.md`, este plan |

---

## 9. Riesgos

| Riesgo | Efecto | Mitigación |
| :--- | :--- | :--- |
| La migración a multi-tenant toca todos los modelos y muchos tests | Regresiones en la app que ya funciona | Fase 1 sola, migración en tres pasos, `pg_dump` antes, matriz de aislamiento y suites completas antes de integrar. |
| Aplicar los roles cambia lo que hoy puede hacer cada usuario | Usuarios existentes pierden permisos sin aviso | La "Corredora inicial" parte en modo `all`, que equivale a lo de hoy; un solo titular (el MASTER más antiguo) y los demás MASTER como Administrador. Se avisa a los usuarios del entorno de prueba antes de migrar. |
| Correos vacíos o repetidos en los usuarios existentes | La migración del ingreso con correo no corre | Se detiene con la lista de cuentas que hay que corregir, como `people/0002`. |
| Un endpoint nuevo se publica sin filtro de corredora o de visibilidad | Filtración entre corredoras o entre corredores | Test guardia por router, matrices generadas, políticas por defecto y RLS que falla cerrada. |
| La visibilidad por corredor complica las consultas | Listas y Resumen más lentos, N+1 | `visible_to` con subconsultas sobre columnas indexadas (`agent`, `organization`) y `assertNumQueries`. |
| La RLS complica tests, comandos y el shell (sin variable no se ve nada) | Fricción en el desarrollo | Helper `organization_context`, fase 7 aparte y documentarlo en `CLAUDE.md`. |
| El alcance crece (cobro automático, facturas del SII, acceso de soporte) | Se atrasa el resto | Lo que queda fuera está explícito en la sección 3.2; se decide en la fase 0. |
| El calendario académico: la base multi-tenant ya va atrasada respecto del Gantt (S13–16) | Llegar a la defensa con RF02 "Planificado" | Las fases 1 y 2 van justo después del mockup y no dependen de la consola. |
| Sin proveedor de correo | Las invitaciones y restablecimientos dependen de un paso manual | Enlace copiable que se muestra una vez y se envía solo al correo registrado; un proveedor se agrega después sin cambiar el modelo. |
| El único Owner pierde su MFA | Nadie entra a la consola | Códigos de recuperación y `manage.py reset_staff_mfa` con acceso al servidor. |
| Los e2e y las semillas dependen del superusuario `admin` y del ingreso con usuario | Fallan al exigir corredora y correo | Las semillas asignan `admin` como titular de la "Corredora demo" y los e2e pasan a `E2E_EMAIL` en las fases 1 y 2. |

---

## 10. Decisiones

### 10.1 Tomadas (11 de noviembre de 2026)

1. **Solo corredores:** una corredora es un corredor independiente (persona natural) o una empresa (persona jurídica). No se atiende a propietarios que administran lo suyo.
2. **RUT y domicilio obligatorios** en ambos tipos. El RUT y el tipo solo los cambia la consola.
3. **Un usuario pertenece a una sola corredora** y se ingresa con un correo único en toda la plataforma.
4. **Un titular por corredora**, transferible, más administradores opcionales en persona jurídica.
5. **Persona natural: exactamente un usuario**, su titular, sin asistentes ni cuentas de solo lectura. Para tener equipo, pasa a persona jurídica desde la consola.
6. **Los cinco roles de RF01** con el significado de la sección 4.2. "Superuser" se muestra como "Supervisor".
7. **Límites** de propiedades, usuarios (solo jurídica) y almacenamiento por plan, que la consola puede ajustar por corredora. Las propiedades archivadas no cuentan.
8. **Modo de acceso** "todas" o "solo las propias", elegido por el titular o un administrador, con corredor a cargo en cada propiedad.
9. **Los datos son de la corredora,** no del corredor que los cargó.
10. **Planes por tipo de corredora** ("Independiente" y "Corredora").
11. **`broker` pasa a ser "Corredor externo".**
12. **Verificación de identidad** antes de que la consola restablezca o transfiera una cuenta.

### 10.2 Pendientes

Se cierran en la fase 0. La recomendación va primero.

1. **Corredora suspendida:** solo lectura (recomendado, permite consultar y exportar) o sin acceso.
2. **Acceso de soporte a la cartera:** ninguno en el MVP (recomendado), o temporal, de solo lectura y con consentimiento del titular, registrado en la auditoría.
3. **Correo saliente:** enlace copiable en el MVP (recomendado) o un proveedor (SES, Resend u otro) desde ya.
4. **Origen de la consola en producción:** subdominio `consola.` con o sin lista de IP permitidas.
5. **Django admin en producción:** desactivado (recomendado) o restringido por IP.
6. **Plazos de retención tras cancelar:** cuánto tiempo hay para exportar y qué se conserva por obligación legal. Conviene revisarlo con el docente guía a la luz de la Ley 21.719 y la Ley 21.461.
7. **Planes iniciales:** precios en UF y límites de "Independiente" y "Corredora". El mockup usa valores ficticios.
8. **Informe:** agregar la consola como RF15 "Consola de plataforma" (recomendado) o incluirla dentro de RF01 y RF02.
