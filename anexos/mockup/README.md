# Galería de Mockups: Dashboard Nua Inmobiliaria (2000s — 2010s — 2020s)

Este directorio contiene una colección de prototipos visuales e interactivos de la interfaz principal `/dashboard` del sistema **Nua**, recreando la evolución del diseño de interfaces web en tres décadas y explorando diferentes arquitecturas de estilos:

---

## 📂 Archivos y Mockups Disponibles

| Archivo | Época | Stack / Tecnología | Descripción Visual |
| :--- | :--- | :--- | :--- |
| [`2000s.html`](file:///c:/Users/crist/OneDrive/Documents/GitHub/Nua/anexos/mockup/2000s.html) | **2000 - 2004** | HTML Tables + CSS 1.0/2.0 | **Portal Y2K & Windows XP Luna**: Tablas fijas de `980px`, `<marquee>` con noticias, gráficos de barras construidos con celdas `<td>`, odómetro de visitas, diálogo XP y sellos clásicos de 88x31. |
| [`2010s.html`](file:///c:/Users/crist/OneDrive/Documents/GitHub/Nua/anexos/mockup/2010s.html) | **2010 - 2013** | CSS3 Skeuomorphism | **Web 2.0 / Aqua Glass**: Degradados con brillo al 50%, botones biselados con relieve, pestañas curvadas estilo Mac OS X Snow Leopard, orbes 3D, barras de progreso rayadas y sellos W3C. |
| [`2020s.html`](file:///c:/Users/crist/OneDrive/Documents/GitHub/Nua/anexos/mockup/2020s.html) | **2020 - 2026** | Pure Modern CSS | **Modern SaaS Bento Grid**: Esquinas de `16px`, micro-interacciones, curvas vectoriales SVG de área, modo oscuro/claro con variables CSS y resplandor *Aurora Glow*. |
| [`2020sTailwind.html`](file:///c:/Users/crist/OneDrive/Documents/GitHub/Nua/anexos/mockup/2020sTailwind.html) | **2020 - 2026** | **Tailwind CSS v3** | **Bento Grid con Utility Classes**: Todo el diseño moderno implementado con clases utilitarias de Tailwind (`grid-cols-12`, `bg-slate-900/90`, `backdrop-blur-xl`, `border-slate-800`), selector de tema dark/light, Copilot IA modal y atajo `Ctrl+K`. |
| [`libro/`](libro/resumen.html) | **Propuesta 2026** | Tailwind CSS v3 + variables CSS | **"Libro"**: minimalista, inspirado en el libro de arriendos de la corredora. Siete páginas navegables con datos compartidos. Papel cálido, tinta y un solo color de señal (ladrillo), sin tarjetas, sombras ni degradados. Reddit Sans + Reddit Mono. `2026Libro.html` redirige aquí. |
| [`consola/`](consola/resumen.html) | **Propuesta 2026** | Libro + cabecera invertida | **Consola de plataforma**: el panel interno con que el equipo de Nua administra a las corredoras suscritas (fase 0 de [`plan-consola-plataforma.md`](../plan-consola-plataforma.md)). Siete páginas de la consola y cuatro de la app de la corredora con el modelo de corredora (persona natural o jurídica, titular, roles, acceso a propiedades, límites del plan). |

---

## 📒 Propuesta "Libro" ([`libro/resumen.html`](libro/resumen.html))

Alternativa al estilo SaaS genérico (bento grid, morado, glow, "Copilot IA") del dashboard actual. La referencia es lo que la corredora PYME ya usa: el libro o la planilla de arriendos.

### Páginas

Cada página reproduce lo que la plataforma ya hace hoy (rutas de `frontend/src/App.tsx`, modelos y vistas de `backend/properties`, `backend/people` y `backend/ml`):

| Página | Equivale a | Qué muestra y permite |
| :--- | :--- | :--- |
| [`login.html`](libro/login.html) | `LoginForm` | Usuario y contraseña con las reglas del `loginSchema`, mostrar contraseña, aviso de mayúsculas, recordar usuario, estado real del servidor (`api/health/`) y mensajes por caso (datos incorrectos, sin conexión, sesión expirada; se pueden ver con `?estado=`). Sin las promesas del login actual que el sistema no cumple (cifrado AES-256, conciliación). "Cerrar sesión" del menú de cuenta lleva aquí. |
| [`resumen.html`](libro/resumen.html) | `Dashboard` | Frase del mes, regla recaudado / atrasado / por vencer, cuotas por cobrar, cartera, pendientes, movimientos y recaudación de 12 meses (esperado por vencimiento y recaudado por fecha de pago, como `DashboardViewSet`). |
| [`arriendos.html`](libro/arriendos.html) | `RentalList` + `CreateRental` | Contratos vigentes, por terminar y finalizados; ficha con cuotas y riesgo; finalizar, reactivar y eliminar con las reglas reales. El formulario de contrato nuevo muestra en vivo las cuotas que se generarán (una por mes, el mismo día de inicio, la primera prorrateable). |
| [`pagos.html`](libro/pagos.html) | `PaymentList` + `api/payments/` | Cuotas del mes de toda la cartera, con navegación entre meses; registrar pago (fecha y método; el monto es fijo); vista de un contrato con `?arriendo=`. |
| [`propiedades.html`](libro/propiedades.html) | `PropertyList` + `CreateProperty` | Cartera con búsqueda (dirección, comuna, propietario, rol) y filtro por tipo; ficha con características, valor en UF y en pesos, contratos y gastos; alta en los cuatro pasos reales. |
| [`personas.html`](libro/personas.html) | `Landlord` + `Renter` | Propietarios y arrendatarios en una sola página (como el modelo `Person`); ficha con datos bancarios, propiedades o arriendo vigente; formulario con validación de RUT. |
| [`gastos.html`](libro/gastos.html) | `ExpenseList` | Registro por mes con filtros por categoría y propiedad, boleta adjunta, eliminar y registrar gasto; resumen por categoría y por propiedad. |
| [`riesgo.html`](libro/riesgo.html) | `ScoringSimulator` | Los mismos campos que `/api/scoring/predict/`. Con el backend local levantado consulta el modelo real (y las comunas de `/options/`); sin backend muestra una aproximación con las reglas de `ml/services.py`. |
| [`configuracion.html`](libro/configuracion.html) | `Settings` + `UserViewSet` | Se abre desde el menú de cuenta de la cabecera (el nombre de la empresa, arriba a la derecha). **Tu cuenta**: Mi cuenta, Seguridad y Preferencias, como las tres pestañas de `Settings.tsx` (tema, recordatorio de cobranza y zona horaria con las mismas opciones que `TIMEZONE_OPTIONS`). **Empresa**: datos de la corredora (propuesta), equipo con los roles y las reglas de rango de `accounts/permissions.py`, y catálogos editables solo por Master y Admin (`IsAdminRoleOrReadOnly`). |

Las páginas comparten [`libro/base.js`](libro/base.js) (Tailwind, colores, cabecera, panel lateral, formatos de pesos, fechas y RUT), [`libro/datos.js`](libro/datos.js) (24 propiedades, 14 propietarios, 23 arrendatarios, 23 contratos y 13 gastos, todos ficticios y coherentes entre páginas) y [`libro/fichas.js`](libro/fichas.js) (fichas y formularios que se repiten). Los enlaces cruzan páginas con parámetros: `arriendos.html?arriendo=irarrazaval`, `personas.html?persona=t1`, `propiedades.html?propiedad=matta`, `pagos.html?arriendo=irarrazaval`.

### Diseño

- **Color con significado**: papel cálido y tinta casi negra. El **ladrillo** es el único color de señal y solo marca lo que requiere atención (atrasos, riesgo alto). Lo resuelto se apaga a gris, lo pendiente queda en tinta. Un color secundario, el **acento** (azul de libro en claro, tinta dorada en oscuro), ordena la página y marca lo cobrado; ver más abajo.
- **Tipografía antes que contenedores**: *Reddit Sans* para todo el texto (Light en "Noviembre" y en la frase que resume el mes) y *Reddit Mono* solo para números puros: montos, fechas, RUT y conteos. Se eligieron por ser las alternativas libres (OFL, Google Fonts) más parecidas a Everyday Sans y Everyday Sans Mono de Walmart, que es de uso exclusivo de esa marca. Las secciones se separan con una raya del acento, no con tarjetas.
- **Detalles de libro contable**: renglones con puntos guía (`Propiedades ........ 24`), totales con doble raya y una regla del mes que reparte lo esperado entre recaudado, atrasado y por vencer.
- **Lenguaje simple**: "Riesgo" en vez de "Scoring IA". La ficha muestra el nivel, el puntaje de 0 a 100 (como lo entrega `/api/scoring/predict/`) y los factores, y aclara que el modelo apoya la decisión, no la toma.
- **Un solo patrón por página**: frase que resume el estado, filtros de texto subrayado, tabla con totales y una ficha lateral para el detalle. Los formularios se abren en el mismo panel.
- **Interacción**: tema claro/oscuro (respeta el del sistema y se recuerda), panel lateral con `Esc` y foco atrapado, y diseño adaptable a móvil. Registrar un pago o un gasto actualiza la página (solo en memoria; al recargar vuelve a los datos de ejemplo).

#### Color secundario: azul de libro en claro, tinta dorada en oscuro (decidido el 2026-11-11)

Cada color tiene un solo trabajo: la **tinta** es para leer y actuar (texto, cifras clave, botones), el **acento** para la estructura y lo cobrado, y el **ladrillo** para avisar (sigue siendo el único color de señal). El acento va en la raya de cada sección, el subrayado de la página, del filtro y de la sección elegidos, la doble raya de los totales, el foco, la selección, las casillas, lo recaudado (regla del mes, barras de 12 meses y sus leyendas) y el punto del logo. Las cifras que destaca la frase siguen en tinta: en color bajarían de 15:1 a ~5:1 de contraste, y el acento dejaría de significar "lo cobrado".

Hay dos tokens por modo, junto a los demás en `base.js` (`acento` y `acento-vivo` en Tailwind):

| Modo | `acento` (texto y foco) | `acento-vivo` (rayas, rellenos, logo) |
| :--- | :--- | :--- |
| Claro: azul de libro | 36 68 120 (8,6:1 sobre el papel) | 74 112 168 (4,5:1) |
| Oscuro: tinta dorada | 227 182 83 (9,6:1) | 184 137 42 (5,8:1) |

**Por qué dos tonos.** El oro funciona sobre el papel oscuro, pero no sobre el claro: el amarillo es el tono más luminoso, y al oscurecerlo para llegar al contraste se vuelve café (sus rayas quedaban en 2,5:1 contra el papel, bajo el 3:1 que piden los gráficos). Además, con daltonismo rojo-verde el oro de texto y el ladrillo se confundían. El azul sigue viéndose azul al oscurecerlo. También se separa del ladrillo en el eje azul-amarillo, que el daltonismo rojo-verde conserva (ΔE 79 con deuteranopía, contra 31 del dorado). Recuerda el rayado azul de los libros contables y la tinta de las firmas, y con el oro del modo oscuro forma el par azul y oro, institucional y financiero. Con el tema "sistema" el acento cambia al anochecer; lo atenúan las leyendas y los montos, que siempre acompañan al color.

**Lo que se probó y descartó.**
- Petróleo: se separa menos del ladrillo con protanopía (ΔE 38).
- Timbre (el violeta de los timbres de notaría): menos sobrio.
- Verde: con el ladrillo arma un semáforo, que el Libro evita a propósito, y es la pareja que peor se distingue con daltonismo (ΔE 29 con deuteranopía y 19 con protanopía).
- Dorado en claro (filete, tinta dorada y hoja de oro): ver arriba.

En oscuro, el oro y el ladrillo casi no se distinguen por luminosidad (~1,1:1). Por eso, en la regla del mes el tramo atrasado va separado por un espacio, y los montos van debajo con su nombre.

**Ya está en el frontend** (2026-11-11): los tokens están en `frontend/src/index.css` y `tailwind.config.js`, y el kit los usa (detalle en [`frontend/README.md`](../../frontend/README.md)).

**Ya está en el frontend** (rediseño terminado el 2026-11-10, fases 0 a 8 de [`plan-frontend-libro.md`](../plan-frontend-libro.md); detalle en [`frontend/README.md`](../../frontend/README.md)): las variables CSS del mockup viven en `frontend/src/index.css` y `tailwind.config.js`, Reddit Sans y Reddit Mono están autoalojadas y las nueve páginas usan la API real. El mockup queda como referencia visual: sus datos son ficticios y lo que se registra en él vive solo en memoria.

**Lo que el mockup proponía y cómo quedó:**
- Riesgo guardado por arriendo: hecho (B7, `RiskAssessment`); se ve en las fichas de arriendo y de arrendatario.
- Vista global de pagos: hecha (B3, página Pagos con `?mes=`).
- Pendientes del resumen: hechos (B2, se calculan con los datos; `scan_for_notifications` sigue desactivado).
- Equipo y catálogos: hechos (B8 y B9) en Configuración, con las reglas de rango del backend.
- Comprobantes PDF: pendiente; su generación depende de Celery, que no está instalado.
- Datos de la empresa: hecho como "Datos de la corredora" (B10), con la corredora del plan de la consola (fase 1): campos según el tipo, domicilio, cuenta bancaria y logo.
- Roles: desde la fase 2 del plan de la consola también limitan la cartera: el Invitado solo lee y, en modo "solo las propias", cada Corredor ve solo sus propiedades y lo que cuelga de ellas.
- "Valor total" al pie de Propiedades: quitado el 2026-11-25, porque sumar el valor de todas las propiedades no le dice nada a la corredora. El mockup lo sigue mostrando; el valor de cada propiedad sigue en la tabla y en la ficha.

---

## 🛠️ Consola de plataforma ([`consola/login.html`](consola/login.html))

Fase 0 del [plan de la consola](../plan-consola-plataforma.md), hecha el 11 de noviembre de 2026. Usa la base del Libro (tokens, kit, panel lateral y formatos de `libro/base.js`) y le agrega `consola/base.js` (cabecera de la consola, "Ver como", estados de suscripción, barras de uso y confirmaciones), `consola/datos.js` (datos ficticios) y `consola/app.js` (piezas de la app de la corredora).

### Páginas de la consola

| Página | Equivale a | Qué muestra y permite |
| :--- | :--- | :--- |
| [`login.html`](consola/login.html) | `backoffice/auth/*` | Correo y clave, luego el código TOTP; código de recuperación; enrolamiento la primera vez (QR, clave manual y 10 códigos que se muestran una vez). `?paso=`, `?motivo=expirada`; con `ignacio.vera@nua.ejemplo.cl` se ve el enrolamiento y con `000000`, el error. |
| [`resumen.html`](consola/resumen.html) | `summary/` | Corredoras por estado, ingreso mensual recurrente en UF (al día, morosas y en prueba), lo que requiere atención (pruebas por vencer o vencidas, morosas, suspendidas, al límite, sin actividad) y la actividad reciente. |
| [`corredoras.html`](consola/corredoras.html) | `organizations/` | Lista con filtros por estado, tipo y plan. Ficha con suscripción, uso contra límites, identidad legal, equipo y bitácora. Acciones: activar o registrar pago, marcar morosa, suspender, reactivar, extender la prueba, cambiar plan, ajustar límites, editar, pasar a persona jurídica, transferir la titularidad, enlace para el titular, desactivar una cuenta y cancelar. Alta en cinco pasos según el tipo (`?nueva=1`). |
| [`planes.html`](consola/planes.html) | `plans/` | Planes por tipo de corredora, con precio, límites, Riesgo y cuántas corredoras los tienen. Solo el Owner los edita; un plan con suscripciones se retira, no se borra. |
| [`auditoria.html`](consola/auditoria.html) | `audit/` | Entradas con filtros por período, corredora, persona y tipo de acción; detalle con motivo, verificación, IP y navegador. Solo lectura. |
| [`staff.html`](consola/staff.html) | `staff/` | Personas del staff, rol y estado de la verificación; agregar (con enlace), cambiar rol, restablecer verificación y desactivar. Matriz de permisos. Solo Owner. |
| [`cuenta.html`](consola/cuenta.html) | `me/` | Datos, contraseña, códigos de recuperación nuevos y la sesión (15 minutos sin uso, 8 horas como máximo). |

### Páginas de la app de la corredora

| Página | Qué cambia respecto del Libro |
| :--- | :--- |
| [`app-configuracion.html`](consola/app-configuracion.html) | "Datos de la empresa" pasa a "Datos de la corredora" (campos según el tipo; RUT y tipo de solo lectura) con el modo de acceso a las propiedades. Equipo con titular, roles con significado (Titular, Administrador, Supervisor, Corredor, Invitado), transferencia de la titularidad, límite de usuarios y reasignación antes de desactivar. "Plan y uso", con lo que Nua hizo en la cuenta. Catálogos de Nua (solo lectura) y tipos de propiedad propios. |
| [`app-propiedades.html`](consola/app-propiedades.html) | Corredor a cargo (columna, filtro, ficha y reasignación en lote), "solo las propias", archivar y desarchivar, y el cupo del plan. |
| [`app-avisos.html`](consola/app-avisos.html) | Avisos de cada estado de la suscripción, solo lectura con la razón a la vista, mensajes de límite (propiedades, usuarios, almacenamiento y Riesgo) e ingreso con correo. |
| [`app-activar.html`](consola/app-activar.html) | Página pública `/activar` para crear la clave (activación o restablecimiento) y el enlace vencido. |

### Controles del mockup

- **Consola:** "Ver la consola como" en el pie (Owner, Operador o Lectura), o `?rol=owner|operador|lectura`. Con Lectura desaparecen las acciones y el RUT de las personas naturales se enmascara; Staff solo aparece para Owner.
- **App:** en el pie se elige la corredora (jurídica: Fuentes Propiedades, la del Libro; natural: Marcela Tapia), el usuario (titular, administrador, supervisor, corredor o invitado) y el estado de la suscripción. También por URL: `?tipo=`, `?ver=`, `?estado=`. Se recuerdan en el navegador.
- Lo que se cambia (altas, suspensiones, reasignaciones) vive en memoria; al recargar vuelven los datos de ejemplo. El modo de acceso elegido en Configuración se recuerda para que Propiedades lo use.

**Ya está en el código** (fases 1 a 7 del plan, terminadas el 14 de noviembre de 2026; detalle en [`frontend/README.md`](../../frontend/README.md)):
- La consola es otra entrada del frontend (`frontend/consola/`, `src/backoffice/`), en su propio origen: el puerto 5175 en desarrollo y `consola.` en producción. Sus siete páginas usan la API real (`api/backoffice/`).
- Las páginas de la app (`app-*.html`) quedaron en Configuración (Datos de la corredora, Equipo, Plan y uso), Propiedades (corredor a cargo, archivadas), el aviso de la suscripción y `/activar`.
- Lo que el mockup no podía mostrar también existe: aislamiento por corredora en la API y en PostgreSQL (RLS), MFA del staff, auditoría que solo agrega y la retención tras cancelar.
- Cambio respecto del mockup: la ficha de una corredora agrega "Actualizar el uso ahora", porque los conteos se calculan aparte (`refresh_organization_usage`).
- Pendiente de la propuesta 5: el staff usa el mismo mínimo de clave que la app (8 caracteres, el de Django), no 12.

### Decisiones de diseño tomadas en el mockup

1. **Identidad de la consola:** cabecera invertida (fondo de tinta, texto de papel) y la marca "nua. consola", con los mismos tokens del Libro. El foco y el subrayado de la navegación van en papel para que contrasten: los enlaces quedan sobre 8:1 en claro y 6:1 en oscuro.
2. **El ladrillo marca solo lo que requiere atención:** morosa, suspendida, prueba vencida, al límite del plan, ingresos fallidos y acciones como suspender o cancelar.
3. **Acciones sensibles en el panel lateral:** motivo obligatorio; cancelar exige escribir el nombre de la corredora; emitir un enlace al titular y transferir la titularidad exigen la verificación de identidad; los enlaces se muestran una sola vez.
4. **En la app, los botones deshabilitados dicen por qué** (cuenta suspendida, prueba terminada o rol Invitado), a la vista y no solo en un tooltip.
5. **Propuesta para el staff:** contraseña de al menos 12 caracteres (en la app son 8) y sin "recordar sesión".

El mockup asume las opciones recomendadas de las decisiones pendientes del plan (sección 10.2): corredora suspendida en solo lectura, sin acceso de soporte a la cartera, enlace copiable en vez de correo y la consola en un subdominio `consola.`. Los precios y límites de los planes son ficticios.

Datos de ejemplo: 15 corredoras (7 personas naturales y 8 jurídicas, en todos los estados), 5 planes (uno retirado), 4 personas del staff y 26 entradas de auditoría, todos ficticios.

---

## 🔍 Detalles del Mockup con Tailwind CSS ([`2020sTailwind.html`](file:///c:/Users/crist/OneDrive/Documents/GitHub/Nua/anexos/mockup/2020sTailwind.html))

- **Motor Tailwind autónomo**: Utiliza la CDN de Tailwind CSS con configuración extendida para modo oscuro y sombras resplandecientes (`shadow-glow-blue`, `shadow-glow-purple`).
- **Arquitectura de Clases Utilitarias**:
  - **Bento Grid**: `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5`
  - **Efecto Vidrio (*Glassmorphism*)**: `bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/80`
  - **Botones con Degradado**: `bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 shadow-lg shadow-purple-500/25`
  - **Píldoras y Badges**: `inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400`
  - **Indicador Pulsante**: `<span class="animate-ping absolute ..."></span>`
- **Interactividad**:
  - Modal Copilot Scoring IA con simulación predictiva.
  - Alternador de Modo Claro / Modo Oscuro con persistencia visual.
  - Atajo de teclado `Ctrl + K` (o `⌘K`) para abrir el buscador / modal.
  - Dock flotante inferior para alternar al instante entre cualquiera de los 4 mockups.

---

## 🚀 Cómo Visualizarlos en el Navegador

Todos los archivos son 100% autónomos y pueden abrirse directamente con doble clic o desde PowerShell. En el navegador integrado de la app de Claude, que no carga los scripts relativos desde `file://`, usa la configuración `mockups` de `.claude/launch.json`: sirve esta carpeta en `http://localhost:5180` (por ejemplo, `http://localhost:5180/consola/login.html`).

```powershell
# Abrir el nuevo mockup con Tailwind CSS:
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2020sTailwind.html"

# Abrir la propuesta minimalista "Libro" (empieza en el resumen):
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\libro\resumen.html"

# Abrir la consola de plataforma (empieza en el ingreso):
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\consola\login.html"

# O abrir cualquiera de los anteriores:
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2020s.html"
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2010s.html"
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2000s.html"
```
