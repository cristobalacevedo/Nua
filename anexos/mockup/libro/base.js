/*
  Base común de los mockups "Libro" (Nua, noviembre 2026).
  Se carga en <head> justo después del CDN de Tailwind y deja listos:
    - la configuración de Tailwind y los estilos compartidos (tokens de color como variables CSS),
    - el tema claro/oscuro (antes del primer render),
    - la cabecera, el pie, el panel lateral y los avisos,
    - formatos de pesos, fechas y RUT.
  Todo vive en window.Libro.
*/
(function () {
  var t = null;
  try { t = localStorage.getItem('nua-libro-tema'); } catch (e) {}
  if (t === 'oscuro' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
})();

tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Reddit Sans"', 'system-ui', 'sans-serif'],
        mono: ['"Reddit Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        papel: 'rgb(var(--papel) / <alpha-value>)',
        hoja: 'rgb(var(--hoja) / <alpha-value>)',
        tinta: {
          DEFAULT: 'rgb(var(--tinta) / <alpha-value>)',
          2: 'rgb(var(--tinta-2) / <alpha-value>)',
          3: 'rgb(var(--tinta-3) / <alpha-value>)',
        },
        linea: {
          DEFAULT: 'rgb(var(--linea) / <alpha-value>)',
          2: 'rgb(var(--linea-2) / <alpha-value>)',
        },
        ladrillo: 'rgb(var(--ladrillo) / <alpha-value>)',
        // Color secundario: `acento` para texto y foco (AA), `acento-vivo` para rayas y rellenos.
        acento: {
          DEFAULT: 'rgb(var(--acento) / <alpha-value>)',
          vivo: 'rgb(var(--acento-vivo) / <alpha-value>)',
        },
      },
      maxWidth: { libro: '1160px' },
    },
  },
};

/*
  Cada color tiene un solo trabajo (color secundario decidido el 2026-11-11):
    - tinta: leer y actuar (texto, cifras clave, botones);
    - acento: estructura y lo cobrado (raya de cada sección, lo elegido, doble raya de los totales,
      foco, selección, casillas, lo recaudado y el punto del logo). Azul de libro en claro y tinta
      dorada en oscuro. `acento` es para texto y foco; `acento-vivo`, para rayas y rellenos.
    - ladrillo: avisar (atrasos, riesgo alto). Sigue siendo el único color de señal.
  En oscuro el oro y el ladrillo casi no se distinguen por luminosidad: en la regla del mes el tramo
  atrasado va separado por un espacio, y los montos con su nombre van debajo, en texto.
*/
document.write('<style type="text/tailwindcss">' + `
  :root {
    --papel: 245 242 234;    /* fondo */
    --hoja: 250 248 243;     /* panel lateral */
    --tinta: 29 28 25;       /* texto principal */
    --tinta-2: 78 74 67;     /* texto secundario */
    --tinta-3: 111 106 95;   /* etiquetas y cosas resueltas (contraste 4,8:1) */
    --linea: 219 213 200;    /* rayas */
    --linea-2: 232 227 216;  /* rayas suaves entre filas */
    --ladrillo: 164 64 40;   /* único color de señal: atrasos y riesgo alto */
    --acento: 36 68 120;     /* azul de libro: texto y foco (8,6:1) */
    --acento-vivo: 74 112 168; /* rayas, subrayados y lo recaudado (4,5:1) */
    color-scheme: light;
  }
  .dark {
    --papel: 22 21 18;
    --hoja: 30 29 25;
    --tinta: 236 231 220;
    --tinta-2: 186 179 165;
    --tinta-3: 140 134 122;
    --linea: 56 53 46;
    --linea-2: 42 40 35;
    --ladrillo: 226 125 96;
    --acento: 227 182 83;    /* tinta dorada (9,6:1) */
    --acento-vivo: 184 137 42; /* (5,8:1) */
    color-scheme: dark;
  }

  @layer base {
    body { @apply bg-papel font-sans text-[15px] leading-relaxed text-tinta antialiased; }
    ::selection { background: rgb(var(--acento-vivo) / 0.25); }
    :focus-visible { outline: 2px solid rgb(var(--acento)); outline-offset: 3px; border-radius: 2px; }
  }

  @layer components {
    /* Solo números puros (montos, fechas, RUT, conteos); el texto mixto va en la sans. */
    .cifra { @apply font-mono; font-size: 0.93em; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }
    .titulo-pagina { @apply text-[3.25rem] font-light leading-none tracking-[-0.035em] sm:text-7xl; }
    .frase { @apply max-w-[34em] text-[1.35rem] font-light leading-snug tracking-[-0.01em] text-tinta-2 sm:text-2xl sm:leading-snug; }
    .titulo-seccion { @apply flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t border-acento-vivo pt-3; }
    .titulo-seccion > h2 { @apply text-2xl font-medium tracking-[-0.015em]; }
    .renglon { @apply flex items-baseline; }
    .puntos { @apply mx-2 min-w-[1.5rem] flex-1 border-b border-dotted border-tinta-3/60; transform: translateY(-0.3em); }
    .enlace { @apply underline decoration-linea decoration-1 underline-offset-4 transition-colors hover:decoration-acento; }
    .btn { @apply inline-flex h-9 items-center justify-center whitespace-nowrap rounded-sm border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45; }
    .btn-sm { @apply h-7 px-2.5 text-xs; }
    .btn-tinta { @apply border-tinta bg-tinta text-papel hover:bg-tinta/85; }
    .btn-linea { @apply border-linea text-tinta hover:border-tinta disabled:hover:border-linea; }
    .btn-peligro { @apply border-ladrillo/40 text-ladrillo hover:border-ladrillo disabled:hover:border-ladrillo/40; }
    .nav-link { @apply flex items-center whitespace-nowrap border-b border-transparent text-tinta-3 transition-colors hover:text-tinta; }
    .nav-link[aria-current="page"] { @apply border-acento-vivo text-tinta; }
    .filtro { @apply whitespace-nowrap text-tinta-3 decoration-1 underline-offset-[6px] transition-colors hover:text-tinta; }
    .filtro[aria-pressed="true"] { @apply text-tinta underline decoration-acento-vivo; }
    .tabla { @apply w-full text-sm; }
    .tabla thead tr { @apply border-b border-linea text-left text-xs text-tinta-3; }
    .tabla th { @apply py-2 pr-4 font-normal last:pr-0; }
    .tabla tbody tr { @apply border-b border-linea-2 align-top; }
    .tabla tbody tr[data-id] { @apply cursor-pointer transition-colors hover:bg-tinta/[0.03]; }
    .tabla td { @apply py-3.5 pr-4 last:pr-0; }
    .detalle { @apply mt-0.5 text-xs text-tinta-3; }
    .campo { @apply block text-sm; }
    .campo-etiqueta { @apply mb-1.5 block text-xs text-tinta-3; }
    .entrada { @apply h-10 w-full rounded-sm border border-linea bg-papel px-3 text-sm text-tinta outline-none transition-colors placeholder:text-tinta-3/70 hover:border-tinta-3 focus:border-tinta; }
    select.entrada { @apply appearance-none pr-9; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' fill='none' stroke='%238a857a' stroke-width='1.5'%3E%3Cpath d='M1 1l4 4 4-4'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 0.85rem center; }
    .casilla { @apply h-4 w-4 shrink-0 cursor-pointer; accent-color: rgb(var(--acento)); }
    .ayuda { @apply mt-1 text-xs text-tinta-3; }
    .sin-barra { scrollbar-width: none; }
    .sin-barra::-webkit-scrollbar { display: none; }
  }
` + '</style>');

window.Libro = (function () {
  // ── Hoy en el mockup: lunes 9 de noviembre de 2026 (zona America/Santiago). ──
  const HOY = '2026-11-09';
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const pad = (n) => String(n).padStart(2, '0');
  const partes = (iso) => iso.split('-').map(Number);
  const aIso = (f) => `${f.getFullYear()}-${pad(f.getMonth() + 1)}-${pad(f.getDate())}`;
  const aFecha = (iso) => { const [y, m, d] = partes(iso); return new Date(y, m - 1, d); };

  const fecha = {
    // Igual que relativedelta(months=n) del backend: si el día no existe, usa el último del mes.
    sumarMeses(iso, n) {
      const [y, m, d] = partes(iso);
      const ultimo = new Date(y, m - 1 + n + 1, 0).getDate();
      return aIso(new Date(y, m - 1 + n, Math.min(d, ultimo)));
    },
    sumarDias(iso, n) { const f = aFecha(iso); f.setDate(f.getDate() + n); return aIso(f); },
    dias(desde, hasta) { return Math.round((aFecha(hasta) - aFecha(desde)) / 864e5); },
    corta(iso) { const [, m, d] = partes(iso); return `${pad(d)} ${MESES_CORTOS[m - 1]}`; },
    media(iso) { const [y, m, d] = partes(iso); return `${d} ${MESES_CORTOS[m - 1]} ${y}`; },
    larga(iso) { const [y, m, d] = partes(iso); return `${d} de ${MESES[m - 1]} de ${y}`; },
    diaMes(iso) { const [, m, d] = partes(iso); return `${d} de ${MESES[m - 1]}`; },
    mes(iso) { return MESES[partes(iso)[1] - 1]; },
    mesAnio(clave) { const [y, m] = partes(clave); return `${MESES[m - 1]} ${y}`; },
    clave(iso) { return iso.slice(0, 7); },
    // "6 días de atraso", "hoy", "mañana", "en 3 días"
    plazo(iso) {
      const d = fecha.dias(iso, HOY);
      if (d > 0) return d === 1 ? '1 día de atraso' : `${d} días de atraso`;
      if (d === 0) return 'hoy';
      if (d === -1) return 'mañana';
      return `en ${-d} días`;
    },
    hace(iso) { const d = fecha.dias(iso, HOY); return d === 0 ? 'hoy' : d === 1 ? 'hace 1 día' : `hace ${d} días`; },
    MESES, MESES_CORTOS,
  };

  const clp = (n) => '$' + Math.round(n).toLocaleString('es-CL');
  const uf = (n) => 'UF ' + n.toLocaleString('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  // RUT: dígito verificador y formato canónico "12.345.678-5", como core/utils.py.
  const rut = {
    dv(cuerpo) {
      let suma = 0, mult = 2;
      for (const d of String(cuerpo).split('').reverse()) { suma += Number(d) * mult; mult = mult === 7 ? 2 : mult + 1; }
      const r = 11 - (suma % 11);
      return r === 11 ? '0' : r === 10 ? 'K' : String(r);
    },
    formato(cuerpo, dv) { return String(cuerpo).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv; },
    desdeNumero(cuerpo) { return rut.formato(cuerpo, rut.dv(cuerpo)); },
    // Valida lo que escribe la persona: devuelve { valido, texto }.
    revisar(texto) {
      const limpio = texto.replace(/[^0-9kK]/g, '').toUpperCase();
      if (limpio.length < 2) return { valido: false, texto: '' };
      const cuerpo = limpio.slice(0, -1), dv = limpio.slice(-1);
      return { valido: rut.dv(cuerpo) === dv, texto: rut.formato(cuerpo, dv) };
    },
  };

  const parametro = (nombre) => new URLSearchParams(location.search).get(nombre);

  // ── Piezas de interfaz ──
  function riesgo(nivel) {
    const n = { bajo: 1, medio: 2, alto: 3 }[nivel];
    const alto = nivel === 'alto';
    const barras = ['h-[5px]', 'h-[8px]', 'h-[11px]'].map((h, i) =>
      `<span class="w-[3px] ${h} ${i < n ? (alto ? 'bg-ladrillo' : 'bg-tinta-2') : 'bg-linea'}"></span>`).join('');
    return `<span class="inline-flex items-center gap-2"><span class="inline-flex items-end gap-[2px]" aria-hidden="true">${barras}</span><span class="${alto ? 'text-ladrillo' : 'text-tinta-2'}">${mayuscula(nivel)}</span></span>`;
  }

  const renglon = (etiqueta, valor, extra = '') =>
    `<div class="renglon"><dt class="text-tinta-3">${etiqueta}</dt><span class="puntos" aria-hidden="true"></span><dd class="text-right ${extra}">${valor}</dd></div>`;

  // Marca de una cuota: a tiempo, con atraso, impaga, por vencer o sin contrato.
  const MARCAS = {
    ok: { clase: 'bg-tinta-2', texto: 'pagada a tiempo' },
    tarde: { clase: 'bg-ladrillo', texto: 'pagada con atraso' },
    atrasado: { clase: 'border-[1.5px] border-ladrillo', texto: 'impaga' },
    pendiente: { clase: 'border border-tinta-3', texto: 'por vencer' },
  };
  const marca = (estado, tam = 'h-3.5 w-3.5') => estado
    ? `<span class="${tam} ${MARCAS[estado].clase}"></span>`
    : `<span class="flex ${tam} items-center justify-center"><span class="h-px w-2/3 bg-linea"></span></span>`;
  const leyendaMarcas = () => `<div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-tinta-3" aria-hidden="true">
      <span class="flex items-center gap-1.5">${marca('ok', 'h-2.5 w-2.5')}a tiempo</span>
      <span class="flex items-center gap-1.5">${marca('tarde', 'h-2.5 w-2.5')}con atraso</span>
      <span class="flex items-center gap-1.5">${marca('atrasado', 'h-2.5 w-2.5')}impaga</span>
      <span class="flex items-center gap-1.5">${marca('pendiente', 'h-2.5 w-2.5')}por vencer</span>
    </div>`;

  // Filtros de texto subrayado: [{clave, texto, cuenta}], llama a alCambiar(clave).
  function filtros(contenedor, opciones, activa, alCambiar) {
    contenedor.innerHTML = opciones.map((o) =>
      `<button type="button" class="filtro" data-clave="${o.clave}" aria-pressed="${o.clave === activa}">${o.texto}${o.cuenta != null ? ` <span class="cifra text-tinta-3">${o.cuenta}</span>` : ''}</button>`).join('');
    contenedor.setAttribute('role', 'group');
    contenedor.onclick = (e) => {
      const b = e.target.closest('[data-clave]');
      if (!b) return;
      contenedor.querySelectorAll('[data-clave]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      alCambiar(b.dataset.clave);
    };
  }

  // ── Cabecera y pie ──
  const PAGINAS = [
    ['resumen', 'Resumen'], ['arriendos', 'Arriendos'], ['pagos', 'Pagos'], ['propiedades', 'Propiedades'],
    ['personas', 'Personas'], ['gastos', 'Gastos'], ['riesgo', 'Riesgo'],
  ];

  function cabecera() {
    const actual = document.body.dataset.pagina;
    const nav = PAGINAS.map(([id, texto]) =>
      `<a href="${id}.html" class="nav-link"${id === actual ? ' aria-current="page"' : ''}>${texto}</a>`).join('');
    return `<a href="#contenido" class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-papel focus:px-3 focus:py-1 focus:text-sm">Saltar al contenido</a>
    <header class="border-b border-linea">
      <div class="mx-auto flex h-14 max-w-libro items-stretch gap-6 px-4 sm:gap-8 sm:px-8">
        <a href="resumen.html" class="flex items-center text-[1.6rem] font-semibold leading-none tracking-[-0.04em]" aria-label="Nua, resumen">nua<span class="text-acento-vivo">.</span></a>
        <nav aria-label="Principal" class="sin-barra -mb-px flex min-w-0 flex-1 gap-5 overflow-x-auto pr-6 text-sm [mask-image:linear-gradient(to_right,black_80%,transparent)] sm:gap-6 sm:pr-0 sm:[mask-image:none]">${nav}</nav>
        <div class="flex shrink-0 items-center gap-5 text-sm text-tinta-2">
          <span class="cifra hidden lg:inline" title="Valor UF del día">UF $40.628,14</span>
          <button id="tema" type="button" class="enlace">Oscuro</button>
          ${menuUsuario(actual === 'configuracion')}
        </div>
      </div>
    </header>`;
  }

  // ── Menú de cuenta y empresa (abre configuracion.html en la sección elegida) ──
  function menuUsuario(activo) {
    const u = window.Datos ? Datos.usuarioActual() : null, e = window.Datos ? Datos.EMPRESA : null;
    const item = (seccion, texto) =>
      `<a role="menuitem" tabindex="-1" href="configuracion.html#${seccion}" class="block px-4 py-1.5 text-tinta-2 outline-none hover:bg-tinta/[0.04] hover:text-tinta focus:bg-tinta/[0.06] focus:text-tinta">${texto}</a>`;
    return `<div class="relative flex items-center self-stretch">
      <button id="menu-cuenta" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="menu-cuenta-lista"
        class="-mb-px flex h-full items-center gap-1.5 border-b ${activo ? 'border-acento-vivo text-tinta' : 'border-transparent'} transition-colors hover:text-tinta">
        <span class="hidden md:inline">${e ? e.nombre : 'Cuenta'}</span><span class="md:hidden">Cuenta</span>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg>
      </button>
      <div id="menu-cuenta-lista" role="menu" aria-labelledby="menu-cuenta"
        class="absolute right-0 top-full z-40 hidden w-72 border border-linea bg-hoja py-2 text-sm shadow-[0_8px_24px_-12px_rgb(0_0_0/0.25)]">
        ${u ? `<div class="border-b border-linea-2 px-4 pb-3 pt-1.5">
          <p class="font-medium text-tinta">${u.nombreCompleto}</p>
          <p class="text-xs text-tinta-3">${u.email} · ${Datos.rol(u.rol).nombre}</p>
        </div>` : ''}
        <p class="px-4 pb-1 pt-3 text-xs text-tinta-3">Tu cuenta</p>
        ${item('cuenta', 'Mi cuenta')}${item('seguridad', 'Seguridad')}${item('preferencias', 'Preferencias')}
        <p class="px-4 pb-1 pt-3 text-xs text-tinta-3">${e ? e.nombre : 'Empresa'}</p>
        ${item('empresa', 'Datos de la empresa')}${item('equipo', 'Equipo')}${item('catalogos', 'Catálogos')}
        <div class="mt-2 border-t border-linea-2 pt-2">
          <button role="menuitem" tabindex="-1" type="button" data-cerrar-sesion class="block w-full px-4 py-1.5 text-left text-tinta-2 outline-none hover:bg-tinta/[0.04] hover:text-tinta focus:bg-tinta/[0.06] focus:text-tinta">Cerrar sesión</button>
        </div>
      </div>
    </div>`;
  }

  function activarMenu() {
    const boton = document.getElementById('menu-cuenta'), lista = document.getElementById('menu-cuenta-lista');
    if (!boton) return;
    const items = () => [...lista.querySelectorAll('[role="menuitem"]')];
    const abierto = () => boton.getAttribute('aria-expanded') === 'true';
    const abrir = (foco) => {
      lista.classList.remove('hidden'); boton.setAttribute('aria-expanded', 'true');
      if (foco !== null) items()[foco === 'ultimo' ? items().length - 1 : 0].focus();
    };
    const cerrar = (devolverFoco) => {
      lista.classList.add('hidden'); boton.setAttribute('aria-expanded', 'false');
      if (devolverFoco) boton.focus();
    };
    boton.addEventListener('click', () => (abierto() ? cerrar(false) : abrir(null)));
    boton.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir('primero'); }
      if (e.key === 'ArrowUp') { e.preventDefault(); abrir('ultimo'); }
    });
    lista.addEventListener('keydown', (e) => {
      const lista_ = items(), i = lista_.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); lista_[(i + 1) % lista_.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); lista_[(i - 1 + lista_.length) % lista_.length].focus(); }
      if (e.key === 'Home') { e.preventDefault(); lista_[0].focus(); }
      if (e.key === 'End') { e.preventDefault(); lista_[lista_.length - 1].focus(); }
      if (e.key === 'Escape') { e.preventDefault(); cerrar(true); }
      if (e.key === 'Tab') cerrar(false);
    });
    lista.addEventListener('click', (e) => {
      if (e.target.closest('[data-cerrar-sesion]')) location.href = 'login.html';
      if (e.target.closest('[role="menuitem"]')) cerrar(false);
    });
    document.addEventListener('click', (e) => { if (abierto() && !e.target.closest('#menu-cuenta, #menu-cuenta-lista')) cerrar(false); });
  }

  const pie = () => `<footer class="border-t border-linea">
      <div class="mx-auto flex max-w-libro flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-8 text-xs text-tinta-3 sm:px-8">
        <p>Nua · Propuesta “Libro” · Mockup con datos ficticios.</p>
        <p>Otras propuestas:
          <a href="../2020sTailwind.html" class="enlace">2020s Tailwind</a> ·
          <a href="../2020s.html" class="enlace">2020s</a> ·
          <a href="../2010s.html" class="enlace">2010s</a> ·
          <a href="../2000s.html" class="enlace">2000s</a>
        </p>
      </div>
    </footer>`;

  // ── Panel lateral (fichas y formularios) ──
  const panel = (function () {
    let raiz, velo, cuerpo, pieP, etiqueta, focoPrevio = null, temporizador = null;
    function crear() {
      document.body.insertAdjacentHTML('beforeend', `
        <div id="velo" class="fixed inset-0 z-40 hidden bg-tinta/20"></div>
        <div id="panel" role="dialog" aria-modal="true" aria-labelledby="panel-titulo" aria-hidden="true" tabindex="-1"
             class="invisible fixed inset-y-0 right-0 z-50 flex w-full max-w-[460px] translate-x-full flex-col border-l border-linea bg-hoja outline-none transition-transform duration-200 ease-out motion-reduce:transition-none">
          <div class="flex h-14 shrink-0 items-center justify-between border-b border-linea px-6">
            <span id="panel-etiqueta" class="text-sm text-tinta-3"></span>
            <button id="panel-cerrar" type="button" class="enlace text-sm">Cerrar</button>
          </div>
          <div id="panel-cuerpo" class="flex-1 overflow-y-auto px-6 pb-10 pt-8"></div>
          <div id="panel-pie" class="flex shrink-0 flex-wrap items-center gap-3 border-t border-linea px-6 py-4"></div>
        </div>`);
      raiz = document.getElementById('panel');
      velo = document.getElementById('velo');
      cuerpo = document.getElementById('panel-cuerpo');
      pieP = document.getElementById('panel-pie');
      etiqueta = document.getElementById('panel-etiqueta');
      document.getElementById('panel-cerrar').addEventListener('click', cerrar);
      velo.addEventListener('click', cerrar);
      document.addEventListener('keydown', (e) => {
        if (!abierto()) return;
        if (e.key === 'Escape') { cerrar(); return; }
        if (e.key === 'Tab') {
          const enfocables = [...raiz.querySelectorAll('button:not([disabled]), a[href], input, select, textarea')]
            .filter((el) => el.offsetParent !== null);
          const primero = enfocables[0], ultimo = enfocables[enfocables.length - 1];
          if (e.shiftKey && (document.activeElement === primero || document.activeElement === raiz)) { e.preventDefault(); ultimo.focus(); }
          else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
        }
      });
    }
    const abierto = () => raiz && raiz.getAttribute('aria-hidden') === 'false';
    // contenido: { etiqueta, cuerpo, pie, ancho: 'normal' | 'ancho', alAbrir(raiz) }
    function abrir(contenido) {
      if (!raiz) crear();
      clearTimeout(temporizador);
      if (!abierto()) focoPrevio = document.activeElement;
      etiqueta.textContent = contenido.etiqueta || '';
      cuerpo.innerHTML = contenido.cuerpo || '';
      pieP.innerHTML = contenido.pie || '';
      pieP.classList.toggle('hidden', !contenido.pie);
      raiz.classList.toggle('max-w-[460px]', contenido.ancho !== 'ancho');
      raiz.classList.toggle('max-w-[600px]', contenido.ancho === 'ancho');
      cuerpo.scrollTop = 0;
      velo.classList.remove('hidden');
      raiz.classList.remove('invisible');
      raiz.setAttribute('aria-hidden', 'false');
      requestAnimationFrame(() => raiz.classList.remove('translate-x-full'));
      document.body.style.overflow = 'hidden';
      raiz.focus({ preventScroll: true });
      if (contenido.alAbrir) contenido.alAbrir(raiz);
    }
    function cerrar() {
      if (!abierto()) return;
      raiz.classList.add('translate-x-full');
      raiz.setAttribute('aria-hidden', 'true');
      velo.classList.add('hidden');
      document.body.style.overflow = '';
      temporizador = setTimeout(() => raiz.classList.add('invisible'), 200);
      if (focoPrevio && document.contains(focoPrevio)) focoPrevio.focus({ preventScroll: true });
    }
    return { abrir, cerrar, abierto };
  })();

  // ── Avisos breves ("Pago registrado") ──
  function aviso(texto) {
    let caja = document.getElementById('aviso');
    if (!caja) {
      document.body.insertAdjacentHTML('beforeend',
        '<div id="aviso" role="status" aria-live="polite" class="pointer-events-none fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-sm bg-tinta px-4 py-2.5 text-sm text-papel opacity-0 transition-opacity duration-200"></div>');
      caja = document.getElementById('aviso');
    }
    caja.textContent = texto;
    caja.classList.remove('opacity-0');
    clearTimeout(aviso.t);
    aviso.t = setTimeout(() => caja.classList.add('opacity-0'), 3200);
  }

  // ── Tema: "sistema" (sigue al sistema operativo), "claro" u "oscuro" ──
  const tema = (function () {
    const consulta = window.matchMedia('(prefers-color-scheme: dark)');
    const leer = () => { try { return localStorage.getItem('nua-libro-tema'); } catch (e) { return null; } };
    const preferencia = () => ({ oscuro: 'oscuro', claro: 'claro' }[leer()] || 'sistema');
    function aplicar() {
      const p = preferencia();
      document.documentElement.classList.toggle('dark', p === 'oscuro' || (p === 'sistema' && consulta.matches));
      const boton = document.getElementById('tema');
      if (boton) {
        const oscuro = document.documentElement.classList.contains('dark');
        boton.textContent = oscuro ? 'Claro' : 'Oscuro';
        boton.setAttribute('aria-label', oscuro ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro');
      }
    }
    function fijar(p) {
      try { if (p === 'sistema') localStorage.removeItem('nua-libro-tema'); else localStorage.setItem('nua-libro-tema', p); } catch (e) {}
      aplicar();
      document.dispatchEvent(new CustomEvent('libro:tema', { detail: p }));
    }
    consulta.addEventListener('change', aplicar);
    return { preferencia, fijar, aplicar };
  })();

  // Preferencias de la persona en este navegador (equivale a useUIStore con persist).
  const preferencias = {
    leer(clave, porDefecto) { try { const v = localStorage.getItem(`nua-libro-${clave}`); return v === null ? porDefecto : JSON.parse(v); } catch (e) { return porDefecto; } },
    guardar(clave, valor) { try { localStorage.setItem(`nua-libro-${clave}`, JSON.stringify(valor)); } catch (e) {} },
  };

  // ── Arranque común: cabecera, pie, botón de tema y menú de cuenta ──
  document.addEventListener('DOMContentLoaded', () => {
    const c = document.getElementById('cabecera');
    if (c) c.outerHTML = cabecera();
    const p = document.getElementById('pie');
    if (p) p.outerHTML = pie();
    document.getElementById('tema')?.addEventListener('click', () =>
      tema.fijar(document.documentElement.classList.contains('dark') ? 'claro' : 'oscuro'));
    tema.aplicar();
    activarMenu();
  });

  return { HOY, fecha, clp, uf, mayuscula, plural, rut, parametro, riesgo, renglon, marca, leyendaMarcas, filtros, panel, aviso, tema, preferencias };
})();
