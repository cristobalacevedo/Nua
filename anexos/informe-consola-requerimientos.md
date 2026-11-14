# Informe: requerimientos tras la consola de plataforma

Texto para el informe del Anteproyecto (`9° Trimestre/Anteproyecto/4ª Semana/f2_s04cacevedo.docx`), con lo que cambió entre el 11 y el 14 de noviembre de 2026 al implementar el [plan de la consola](plan-consola-plataforma.md) (fases 1 a 7). Cierra la fase 8 del plan y su decisión 8 con la opción recomendada: la consola entra como **RF15** y RF01 y RF02 pasan a "Implementado".

Sigue la estrategia acordada para el documento: lo que existe va en presente y lo pendiente, como trabajo planificado en una actividad del Gantt. No incluye cifras del modelo predictivo.

---

## 1. Tabla 3 (Matriz de Requerimientos Funcionales)

Reemplazar las filas de RF01 y RF02 y agregar RF15 al final.

| ID | Módulo del sistema | Nombre del requerimiento | Descripción técnica y contextual | Prioridad |
| :--- | :--- | :--- | :--- | :--- |
| RF01 | Autenticación y Cuentas (AUTH) | Control de Acceso y Roles | El sistema debe autenticar a los usuarios con su correo y una contraseña cifrada, emitiendo tokens JWT con expiración temporal, y autorizar cada acción según cinco roles dentro de la corredora: Titular (único por corredora), Administrador, Supervisor, Corredor e Invitado (solo lectura). La corredora puede restringir a cada Corredor a las propiedades que tiene a cargo. | Must Have |
| RF02 | Multi-Tenancy y Aislamiento | Aislamiento Lógico por Corredora | El sistema debe garantizar, en la capa de aplicación (ORM) y en la base de datos (seguridad por fila de PostgreSQL), que cada corredora acceda exclusivamente a sus propiedades, clientes, contratos, pagos y evaluaciones, bloqueando cualquier consulta cruzada entre corredoras aun ante un error en el código de la aplicación. | Must Have |
| RF15 | Administración de la Plataforma (CONSOLA) | Consola de Plataforma | El sistema debe ofrecer al equipo de NUA una consola separada, con autenticación en dos pasos, para dar de alta corredoras, administrar sus planes, límites y suscripciones (prueba, al día, morosa, suspendida y cancelada) y las cuentas de su equipo. Cada acción exige un motivo y queda en un registro de auditoría inmutable. La consola no accede a la cartera de las corredoras. | Must Have |

## 2. Tabla 6 (Estado de implementación)

Reemplazar las filas de RF01, RF02 y RF11 y agregar RF15.

| ID | Requerimiento | Estado | Evidencia en el sistema actual | Planificación de lo pendiente |
| :--- | :--- | :--- | :--- | :--- |
| RF01 | Control de Acceso y Roles | Implementado | Ingreso con correo y JWT; cinco roles por corredora aplicados en la API (el Invitado solo lee) y visibilidad "solo las propias" por corredor a cargo; titular único con transferencia; activación de cuentas por enlace de un solo uso. | -- |
| RF02 | Aislamiento Lógico por Corredora | Implementado | Identificador de corredora en todas las tablas de la cartera; filtrado obligatorio en vistas, serializadores y filtros de la API; políticas de seguridad por fila (RLS) de PostgreSQL con un rol de aplicación sin privilegios de dueño, que sin la corredora de la sesión no ve ninguna fila. | -- |
| RF11 | Registro Histórico Inmutable | Parcial | Historial de cambios con django-simple-history en todas las entidades; registro de auditoría de la consola que solo admite agregar entradas, en la aplicación y en la base de datos (sin permisos de modificación ni borrado). | Eliminación lógica de contratos y pagos: Proyecto de Título (3.1) |
| RF15 | Consola de Plataforma | Implementado | Consola web en un origen propio con autenticación en dos pasos (TOTP y códigos de recuperación), tres roles del staff (Owner, Operador y Lectura), alta de corredoras, planes con límites, ciclo de la suscripción, ajustes de límites, paso a persona jurídica, transferencia de titularidad, auditoría y supresión de datos tras cancelar. | Plazos definitivos de retención: con el docente guía (Proyecto de Título) |

## 3. Sección 4.6: evidencia de verificación

Reemplazar las viñetas de pruebas del backend, del frontend y end-to-end. La viñeta del modelo predictivo se mantiene.

· **Pruebas del backend:** 315 casos de prueba con Django TestCase, con un 100 % de aprobación. Incluyen:
  - Una matriz de aislamiento que recorre todos los endpoints de la cartera y comprueba que ninguno entrega, modifica ni acepta registros de otra corredora.
  - Pruebas de roles y visibilidad por corredor, de planes y límites, y de la API de la consola con su matriz de permisos por rol del staff.
  - Pruebas de la seguridad por fila de PostgreSQL ejecutadas con el rol de la aplicación.

· **Pruebas del frontend:** 229 casos de prueba con Vitest y React Testing Library, con un 100 % de aprobación. Cubren cada página de la aplicación y de la consola con la API simulada, los formularios, la sesión y el manejo de errores.

· **Pruebas end-to-end:** 26 pruebas con Playwright sobre los flujos críticos (contratos, pagos, propiedades, personas, gastos, riesgo, configuración y la consola). Incluyen accesibilidad automatizada con axe (WCAG 2.1 A/AA, en modo claro y oscuro) y uso en móvil a 375 píxeles. Se ejecutan contra el entorno de desarrollo con la seguridad por fila activa, y las de la aplicación también contra el entorno de producción contenerizado.

· **Seguridad:** el escaneo base de OWASP ZAP sobre los dos orígenes de producción (aplicación y consola) no reporta alertas de riesgo alto, medio ni bajo. Las cabeceras de seguridad incluyen una política de contenido sin código en línea, protección contra el enmarcado y HSTS. Un flujo de integración continua (GitHub Actions) ejecuta las pruebas, revisa las migraciones y audita las dependencias con pip-audit y npm audit.

Y en el párrafo final, después de "(Gunicorn y Nginx)", agregar: "La aplicación y la consola se sirven desde orígenes separados, y la documentación de la API y el panel de administración de Django quedan deshabilitados en producción."

## 4. Otras filas de la Tabla 6 que quedaron desactualizadas (fuera de la consola)

Al revisar el informe contra el código aparecieron estas diferencias, anteriores a la consola. Conviene corregirlas en la misma pasada:

- **RF06:** dice "sin persistencia ni caché", pero el valor de la UF se guarda en caché por un día (`core/uf_utils.py`, `GET /api/uf/`). La sincronización diaria automática sigue pendiente.
- **RF13:** dice "flujo de caja de seis meses"; el Resumen muestra doce meses (y la Tabla 3 también dice seis).
- **Pruebas:** las cifras de la sección 4.6 (38 del backend, 35 del frontend y una prueba de humo) quedan reemplazadas por las de la sección 3 de este documento.

## 5. Normativa (sección de seguridad y Ley 21.719)

Si el informe describe la retención de datos, puede agregar: "Una corredora cancelada dispone de un plazo para exportar sus datos (90 días en la configuración actual). Después, un procedimiento auditado suprime las evaluaciones de riesgo, las fotografías, las boletas y los datos de contacto, y conserva los contratos y pagos con la identificación de las partes como tratamiento necesario para cumplir obligaciones legales (art. 13 de la Ley 21.719). Los plazos definitivos se revisarán con el docente guía."

El cifrado de campos en reposo (AES-256) que menciona el informe sigue sin implementarse: solo el secreto del segundo factor del staff va cifrado. No conviene presentarlo como existente.
