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

- **Color con significado**: papel cálido y tinta casi negra. El **ladrillo** es el único color de señal y solo marca lo que requiere atención (atrasos, riesgo alto). Lo resuelto se apaga a gris, lo pendiente queda en tinta.
- **Tipografía antes que contenedores**: *Reddit Sans* para todo el texto (Light en "Noviembre" y en la frase que resume el mes) y *Reddit Mono* solo para números puros: montos, fechas, RUT y conteos. Se eligieron por ser las alternativas libres (OFL, Google Fonts) más parecidas a Everyday Sans y Everyday Sans Mono de Walmart, que es de uso exclusivo de esa marca. Las secciones se separan con una raya de tinta, no con tarjetas.
- **Detalles de libro contable**: renglones con puntos guía (`Propiedades ........ 24`), totales con doble raya y una regla del mes que reparte lo esperado entre recaudado, atrasado y por vencer.
- **Lenguaje simple**: "Riesgo" en vez de "Scoring IA". La ficha muestra el nivel, el puntaje de 0 a 100 (como lo entrega `/api/scoring/predict/`) y los factores, y aclara que el modelo apoya la decisión, no la toma.
- **Un solo patrón por página**: frase que resume el estado, filtros de texto subrayado, tabla con totales y una ficha lateral para el detalle. Los formularios se abren en el mismo panel.
- **Interacción**: tema claro/oscuro (respeta el del sistema y se recuerda), panel lateral con `Esc` y foco atrapado, y diseño adaptable a móvil. Registrar un pago o un gasto actualiza la página (solo en memoria; al recargar vuelve a los datos de ejemplo).

**Para llevarlo al frontend:** los colores están definidos como variables CSS (`--papel`, `--tinta`, `--linea`, `--ladrillo`…) que el modo oscuro solo redefine. Bastaría copiarlas a `frontend/src/index.css`, declarar los nombres en `tailwind.config.js` y cargar Reddit Sans y Reddit Mono (Google Fonts o autoalojadas). La clase `.cifra` (mono + cifras tabulares) va solo en números puros; el texto mixto como "día 3 de cada mes" queda en la sans.

**Lo que el mockup propone y la API todavía no tiene:**
- Riesgo guardado por arriendo: hoy el modelo solo se consulta a pedido en el simulador.
- Vista global de pagos: el endpoint `api/payments/` existe, pero el frontend solo muestra los pagos de un contrato.
- Pendientes del resumen: salen de los datos (contratos por terminar, propiedades disponibles, cuotas atrasadas, contratos por comenzar). El backend tiene `Rental.expiration_notified` y `Notification`, pero `scan_for_notifications` está desactivado.
- Comprobantes PDF: el enlace existe, pero su generación depende de Celery, que no está instalado.
- Datos de la empresa: no hay modelo de organización (multi-tenancy pendiente); la sección lo supone. El equipo y los catálogos sí existen en la API (`api/users/`, `api/property-types/`, `api/banks/`…), pero el frontend no tiene pantallas para administrarlos.
- Roles: hoy solo limitan la gestión de usuarios y catálogos. La página lo dice explícitamente, porque cualquier usuario puede operar la cartera.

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

Todos los archivos son 100% autónomos y pueden abrirse directamente con doble clic o desde PowerShell:

```powershell
# Abrir el nuevo mockup con Tailwind CSS:
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2020sTailwind.html"

# Abrir la propuesta minimalista "Libro" (empieza en el resumen):
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\libro\resumen.html"

# O abrir cualquiera de los anteriores:
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2020s.html"
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2010s.html"
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2000s.html"
```
