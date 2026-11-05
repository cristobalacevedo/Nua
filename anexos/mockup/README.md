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

# O abrir cualquiera de los anteriores:
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2020s.html"
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2010s.html"
Start-Process "c:\Users\crist\OneDrive\Documents\GitHub\Nua\anexos\mockup\2000s.html"
```
