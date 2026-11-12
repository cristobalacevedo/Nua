/*
  Base de los mockups de la consola de Nua (noviembre 2026).
  Se carga después de ../libro/base.js, que ya deja Tailwind, los tokens de color, el tema, el panel
  lateral, los avisos y los formatos de pesos, fechas y RUT (window.Libro). Esto agrega:
    - la cabecera de la consola: invertida (fondo de tinta) y con la marca "nua. consola", para que
      nadie la confunda con la app de una corredora;
    - el pie con "Ver como", que cambia el rol del staff (Owner, Operador o Lectura) para revisar permisos;
    - los estados de suscripción, las barras de uso y las confirmaciones con motivo y verificación.
  Todo vive en window.Consola.
*/
document.write('<style type="text/tailwindcss">' + `
  @layer components {
    /* Cabecera invertida: el foco y el subrayado van en papel, no en el acento, para que contrasten. */
    .cabecera-consola :focus-visible { outline-color: rgb(var(--papel)); }
    .cab-link { @apply flex items-center whitespace-nowrap border-b-2 border-transparent text-papel/70 transition-colors hover:text-papel; }
    .cab-link[aria-current="page"] { @apply border-papel text-papel; }
    .cab-enlace { @apply underline decoration-papel/40 decoration-1 underline-offset-4 transition-colors hover:decoration-papel; }
    .nota { @apply border-l-2 border-linea pl-3 text-sm text-tinta-2; }
    .nota-senal { @apply border-l-2 border-ladrillo pl-3 text-sm text-tinta-2; }
    .subtitulo { @apply mt-10 flex items-baseline justify-between gap-4 border-t border-linea pt-3 text-sm font-medium; }
    .entrada-area { @apply min-h-[5.5rem] w-full rounded-sm border border-linea bg-papel px-3 py-2 text-sm text-tinta outline-none transition-colors placeholder:text-tinta-3/70 hover:border-tinta-3 focus:border-tinta; }
  }
` + '</style>');

window.Consola = (function () {
  const { fecha, plural, panel, aviso, parametro } = Libro;

  // ── Rol del staff que mira el mockup ("Ver como" en el pie, o ?rol=owner|operador|lectura) ──
  const ROLES = {
    OWNER: { nombre: 'Owner', descripcion: 'Todo: corredoras, suscripciones, límites, planes, staff y catálogos globales.' },
    OPERATOR: { nombre: 'Operador', descripcion: 'Corredoras, suscripciones, límites, paso a persona jurídica, titularidad y cuentas de la corredora.' },
    VIEWER: { nombre: 'Lectura', descripcion: 'Solo lectura: resumen, corredoras, planes y auditoría, con el RUT de las personas naturales enmascarado.' },
  };
  const DESDE_URL = { owner: 'OWNER', operador: 'OPERATOR', lectura: 'VIEWER' };
  (function () {
    const p = DESDE_URL[(parametro('rol') || '').toLowerCase()];
    if (p) try { localStorage.setItem('nua-consola-rol', p); } catch (e) {}
  })();
  function rol() {
    let r = null;
    try { r = localStorage.getItem('nua-consola-rol'); } catch (e) {}
    return ROLES[r] ? r : 'OWNER';
  }
  const PERMISOS = {
    escribir: ['OWNER', 'OPERATOR'],      // corredoras, suscripciones, límites, titularidad y cuentas
    rutCompleto: ['OWNER', 'OPERATOR'],
    planes: ['OWNER'],
    staff: ['OWNER'],
  };
  const puede = (accion) => PERMISOS[accion].includes(rol());

  // ── Estados de suscripción. El ladrillo solo marca lo que requiere atención. ──
  const ESTADOS = {
    trial: { texto: 'En prueba', clase: 'text-tinta' },
    vencida: { texto: 'Prueba vencida', clase: 'text-ladrillo' },
    active: { texto: 'Al día', clase: 'text-tinta-2' },
    past_due: { texto: 'Morosa', clase: 'text-ladrillo' },
    suspended: { texto: 'Suspendida', clase: 'text-ladrillo' },
    cancelled: { texto: 'Cancelada', clase: 'text-tinta-3' },
  };
  const TIPOS = { natural: 'Persona natural', juridica: 'Persona jurídica' };

  // Barra de uso: texto "18 de 30" y una raya; en ladrillo si llegó al límite.
  // `formato` convierte el número en texto (por ejemplo, MB a "1,2 GB").
  function barra(usado, limite, formato = (n) => n.toLocaleString('es-CL')) {
    if (limite == null) return `<span class="cifra">${formato(usado)}</span> <span class="text-tinta-3">· sin límite</span>`;
    const p = Math.min(100, Math.round((usado / limite) * 100));
    const lleno = usado >= limite, cerca = !lleno && p >= 90;
    return `<span class="block whitespace-nowrap"><span class="cifra ${lleno ? 'text-ladrillo' : ''}">${formato(usado)}</span>
        <span class="text-tinta-3">de <span class="cifra">${formato(limite)}</span></span>${lleno ? ' <span class="text-ladrillo">· al límite</span>' : cerca ? ' <span class="text-tinta-2">· cerca</span>' : ''}</span>
      <span class="mt-1.5 block h-[3px] w-full max-w-[9rem] bg-linea" aria-hidden="true"><span class="block h-full ${lleno ? 'bg-ladrillo' : 'bg-acento-vivo'}" style="width:${p}%"></span></span>`;
  }

  const mb = (n) => (n >= 1024 ? `${(n / 1024).toLocaleString('es-CL', { maximumFractionDigits: 1 })} GB` : `${n} MB`);

  // RUT de una persona natural: enmascarado para el rol Lectura (dato personal, Ley 21.719).
  function rutVisible(c) {
    if (c.tipo !== 'natural' || puede('rutCompleto')) return c.rut;
    return c.rut.replace(/^(\d{1,2})\.\d{3}\.\d{3}/, '$1.•••.•••');
  }

  const titulo = (texto, sub = '') => `<h2 id="panel-titulo" class="text-[1.85rem] font-normal leading-tight tracking-[-0.02em]">${texto}</h2>${sub ? `<p class="mt-1 text-sm text-tinta-3">${sub}</p>` : ''}`;
  const campo = (etiqueta, html, clase = '') => `<label class="campo ${clase}"><span class="campo-etiqueta">${etiqueta}</span>${html}</label>`;

  // Enlace que se muestra una sola vez (activación o restablecimiento).
  function enlaceUnaVez(url, para) {
    return `<div class="mt-6 border border-linea bg-papel p-4">
        <p class="text-xs text-tinta-3">Enlace para ${para} · vence en <span class="cifra">72</span> horas</p>
        <p class="cifra mt-2 break-all text-sm" data-enlace>${url}</p>
        <button type="button" class="btn btn-linea btn-sm mt-3" data-copiar>Copiar enlace</button>
      </div>
      <p class="nota-senal mt-4">No se volverá a mostrar. Envíalo solo al correo registrado, desde el buzón de soporte de Nua.</p>`;
  }
  function activarCopiar(raiz) {
    raiz.querySelector('[data-copiar]')?.addEventListener('click', async () => {
      const texto = raiz.querySelector('[data-enlace]').textContent;
      try { await navigator.clipboard.writeText(texto); aviso('Enlace copiado.'); } catch (e) { aviso('No se pudo copiar: selecciona el enlace y cópialo.'); }
    });
  }
  const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  const tokenFicticio = () => `${hex(6)}-${hex(32)}`;

  /*
    Confirmación de una acción sensible en el panel lateral. Opciones:
      etiqueta, titulo, sub, texto (html), campos (html extra dentro del form),
      motivo (por defecto true), escribir (nombre que hay que teclear para confirmar),
      verificacion (pide el medio y los datos confirmados de la persona), boton, peligro,
      volver() (Cancelar vuelve a la ficha), alConfirmar(form) → html de resultado o nada.
  */
  function confirmar(o) {
    const pedirMotivo = o.motivo !== false;
    const verificacion = o.verificacion ? `
      <fieldset class="space-y-3 border-t border-linea pt-5">
        <legend class="pr-3 text-sm font-medium">Verificación de identidad</legend>
        ${campo('Cómo llegó la solicitud', `<select class="entrada" name="medio">
          <option value="">Elige una opción</option>
          <option>Escribió desde el correo registrado</option>
          <option>Se le respondió al correo registrado</option>
          <option>Llamó y se le devolvió el llamado al teléfono registrado</option></select>`)}
        <label class="flex items-start gap-2.5 text-sm"><input type="checkbox" class="casilla mt-1" name="rut"> Confirmó el RUT de la cuenta</label>
        <label class="flex items-start gap-2.5 text-sm"><input type="checkbox" class="casilla mt-1" name="dato"> Confirmó un dato de la corredora (domicilio o último pago a Nua)</label>
      </fieldset>` : '';
    panel.abrir({
      etiqueta: o.etiqueta || 'Confirmar',
      cuerpo: `${titulo(o.titulo, o.sub)}
        ${o.texto ? `<div class="mt-6 space-y-3 text-sm text-tinta-2">${o.texto}</div>` : ''}
        <form id="form-confirmar" class="mt-8 space-y-5" novalidate>
          ${o.campos || ''}
          ${verificacion}
          ${pedirMotivo ? campo('Motivo <span class="text-tinta-3">· queda en la auditoría</span>', '<textarea class="entrada-area" name="motivo" placeholder="Por ejemplo: pago de noviembre pendiente, conversado con el titular el 3 nov."></textarea>') : ''}
          ${o.escribir ? campo(`Para confirmar, escribe <span class="font-medium text-tinta">${o.escribir}</span>`, '<input class="entrada" name="escribir" autocomplete="off">') : ''}
        </form>
        <div id="resultado"></div>`,
      pie: `<button type="submit" form="form-confirmar" class="btn ${o.peligro ? 'border-ladrillo bg-ladrillo text-papel hover:bg-ladrillo/85' : 'btn-tinta'}">${o.boton || 'Confirmar'}</button>
        <button type="button" class="btn btn-linea" data-volver>Cancelar</button>`,
      alAbrir(raiz) {
        raiz.querySelector('[data-volver]').onclick = () => (o.volver ? o.volver() : panel.cerrar());
        raiz.querySelector('#form-confirmar').addEventListener('submit', (e) => {
          e.preventDefault();
          const f = e.target;
          if (o.validar) { const error = o.validar(f); if (error) { aviso(error); return; } }
          if (o.verificacion && (!f.elements.medio.value || !f.elements.rut.checked || !f.elements.dato.checked)) { aviso('Completa la verificación de identidad.'); return; }
          if (pedirMotivo && f.elements.motivo.value.trim().length < 8) { aviso('Escribe el motivo: queda en la auditoría.'); return; }
          if (o.escribir && f.elements.escribir.value.trim() !== o.escribir) { aviso(`Escribe «${o.escribir}» tal como aparece.`); return; }
          const resultado = o.alConfirmar(f);
          if (resultado) {
            f.classList.add('hidden');
            raiz.querySelector('#resultado').innerHTML = resultado;
            raiz.querySelector('#panel-pie').innerHTML = `<button type="button" class="btn btn-tinta" data-listo>Listo</button>`;
            raiz.querySelector('[data-listo]').onclick = () => (o.volver ? o.volver() : panel.cerrar());
            activarCopiar(raiz);
          }
        });
      },
    });
  }

  // ── Menú de la cuenta del staff (mismo patrón de teclado que el de la app) ──
  function menuHTML(yo) {
    const item = (href, texto, extra = '') => `<a role="menuitem" tabindex="-1" href="${href}" ${extra} class="block px-4 py-1.5 text-tinta-2 outline-none hover:bg-tinta/[0.04] hover:text-tinta focus:bg-tinta/[0.06] focus:text-tinta">${texto}</a>`;
    return `<div class="relative flex items-center self-stretch">
      <button id="menu-cuenta" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="menu-cuenta-lista"
        class="-mb-px flex h-full items-center gap-1.5 border-b-2 ${document.body.dataset.pagina === 'cuenta' ? 'border-papel text-papel' : 'border-transparent'} transition-colors hover:text-papel">
        <span class="hidden md:inline">${yo ? yo.nombre : 'Cuenta'}</span><span class="md:hidden">Cuenta</span>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg>
      </button>
      <div id="menu-cuenta-lista" role="menu" aria-labelledby="menu-cuenta"
        class="absolute right-0 top-full z-40 hidden w-72 border border-linea bg-hoja py-2 text-sm text-tinta shadow-[0_8px_24px_-12px_rgb(0_0_0/0.25)]">
        ${yo ? `<div class="border-b border-linea-2 px-4 pb-3 pt-1.5">
          <p class="font-medium">${yo.nombreCompleto}</p>
          <p class="text-xs text-tinta-3">${yo.email} · ${ROLES[yo.rol].nombre}</p></div>` : ''}
        <div class="pt-2">${item('cuenta.html', 'Mi cuenta')}</div>
        <div class="mt-2 border-t border-linea-2 pt-2">${item('login.html', 'Cerrar sesión')}</div>
      </div>
    </div>`;
  }
  function activarMenu() {
    const boton = document.getElementById('menu-cuenta'), lista = document.getElementById('menu-cuenta-lista');
    if (!boton) return;
    const items = () => [...lista.querySelectorAll('[role="menuitem"]')];
    const abierto = () => boton.getAttribute('aria-expanded') === 'true';
    const abrir = (foco) => { lista.classList.remove('hidden'); boton.setAttribute('aria-expanded', 'true'); if (foco) items()[foco === 'ultimo' ? items().length - 1 : 0].focus(); };
    const cerrar = (devolver) => { lista.classList.add('hidden'); boton.setAttribute('aria-expanded', 'false'); if (devolver) boton.focus(); };
    boton.addEventListener('click', () => (abierto() ? cerrar(false) : abrir(null)));
    boton.addEventListener('keydown', (e) => {
      if (['ArrowDown', 'Enter', ' '].includes(e.key)) { e.preventDefault(); abrir('primero'); }
      if (e.key === 'ArrowUp') { e.preventDefault(); abrir('ultimo'); }
    });
    lista.addEventListener('keydown', (e) => {
      const l = items(), i = l.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); l[(i + 1) % l.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); l[(i - 1 + l.length) % l.length].focus(); }
      if (e.key === 'Escape') { e.preventDefault(); cerrar(true); }
      if (e.key === 'Tab') cerrar(false);
    });
    document.addEventListener('click', (e) => { if (abierto() && !e.target.closest('#menu-cuenta, #menu-cuenta-lista')) cerrar(false); });
  }

  // ── Cabecera y pie de la consola ──
  function cabecera() {
    const actual = document.body.dataset.pagina;
    const paginas = [['resumen', 'Resumen'], ['corredoras', 'Corredoras'], ['planes', 'Planes'], ['auditoria', 'Auditoría']];
    if (puede('staff')) paginas.push(['staff', 'Staff']);
    const yo = window.CD ? CD.staffActual() : null;
    return `<a href="#contenido" class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-papel focus:px-3 focus:py-1 focus:text-sm">Saltar al contenido</a>
    <header class="cabecera-consola bg-tinta text-papel">
      <div class="mx-auto flex h-14 max-w-libro items-stretch gap-6 px-4 sm:gap-8 sm:px-8">
        <a href="resumen.html" class="flex shrink-0 items-baseline gap-2 self-center" aria-label="Consola de Nua, resumen">
          <span class="text-[1.6rem] font-semibold leading-none tracking-[-0.04em]">nua<span class="text-acento-vivo">.</span></span>
          <span class="text-sm text-papel/70">consola</span>
        </a>
        <nav aria-label="Principal" class="sin-barra flex min-w-0 flex-1 gap-5 overflow-x-auto pr-6 text-sm [mask-image:linear-gradient(to_right,black_80%,transparent)] sm:gap-6 sm:pr-0 sm:[mask-image:none]">
          ${paginas.map(([id, texto]) => `<a href="${id}.html" class="cab-link"${id === actual ? ' aria-current="page"' : ''}>${texto}</a>`).join('')}
        </nav>
        <div class="flex shrink-0 items-center gap-5 text-sm text-papel/80">
          <button id="tema" type="button" class="cab-enlace">Oscuro</button>
          ${menuHTML(yo)}
        </div>
      </div>
    </header>`;
  }

  function pie() {
    const actual = rol();
    return `<footer class="border-t border-linea">
      <div class="mx-auto grid max-w-libro gap-6 px-4 py-8 text-xs text-tinta-3 sm:px-8 md:grid-cols-[1fr_auto]">
        <div class="space-y-2">
          <p>Nua · Consola de plataforma · Mockup con datos ficticios. Lo que se cambia aquí vive en memoria y se pierde al recargar.</p>
          <p>App de la corredora:
            <a href="app-configuracion.html" class="enlace">Configuración</a> ·
            <a href="app-propiedades.html" class="enlace">Propiedades</a> ·
            <a href="app-avisos.html" class="enlace">Avisos y límites</a> ·
            <a href="app-activar.html" class="enlace">Activar cuenta</a> ·
            <a href="../libro/resumen.html" class="enlace">Libro</a></p>
        </div>
        <div>
          <p id="ver-como-t" class="mb-1">Ver la consola como</p>
          <div id="ver-como" class="flex gap-4 text-sm" role="group" aria-labelledby="ver-como-t">
            ${Object.entries(ROLES).map(([id, r]) => `<button type="button" class="filtro" data-rol="${id}" aria-pressed="${id === actual}">${r.nombre}</button>`).join('')}
          </div>
        </div>
      </div>
    </footer>`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const c = document.getElementById('cabecera-consola');
    if (c) c.outerHTML = cabecera();
    const p = document.getElementById('pie-consola');
    if (p) p.outerHTML = pie();
    document.getElementById('tema')?.addEventListener('click', () =>
      Libro.tema.fijar(document.documentElement.classList.contains('dark') ? 'claro' : 'oscuro'));
    Libro.tema.aplicar();
    activarMenu();
    document.getElementById('ver-como')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rol]');
      if (!b) return;
      try { localStorage.setItem('nua-consola-rol', b.dataset.rol); } catch (err) {}
      const url = new URL(location.href);
      url.searchParams.delete('rol');
      location.href = url.toString();
    });
  });

  // Fecha y hora "2026-11-09 08:42" → "hoy, 08:42" o "3 nov 2026, 18:10".
  function cuando(s) {
    if (!s) return '<span class="text-tinta-3">nunca</span>';
    const [f, h] = s.split(' ');
    const dia = f === Libro.HOY ? 'hoy' : fecha.dias(f, Libro.HOY) === 1 ? 'ayer' : fecha.media(f);
    return h ? `${dia}, <span class="cifra">${h}</span>` : dia;
  }

  return { ROLES, rol, puede, ESTADOS, TIPOS, barra, mb, rutVisible, titulo, campo, enlaceUnaVez, activarCopiar, tokenFicticio, confirmar, cuando, plural, activarMenu };
})();
