/*
  Piezas de los mockups de la app de la corredora (app-*.html) con el modelo de corredora del plan:
  tipo (natural o jurídica), titular, roles con significado, modo de acceso, corredor a cargo, archivar,
  límites del plan y avisos de suscripción. Se carga después de ../libro/base.js, ../libro/datos.js,
  base.js y datos.js. Reutiliza la cartera del mockup Libro (24 propiedades) y la corredora
  "Fuentes Propiedades" (jurídica) o "Marcela Tapia Propiedades" (natural) de la consola.

  "Ver como" (en el pie, o por URL): ?tipo=juridica|natural · ?ver=titular|administrador|supervisor|corredor|invitado
  · ?estado=active|trial|vencida|past_due|suspended. Se recuerda en este navegador.
*/
window.App = (function () {
  const { parametro, fecha, plural, HOY } = Libro;

  function valor(clave, opciones, porDefecto) {
    const url = parametro(clave);
    if (opciones.includes(url)) { try { localStorage.setItem(`nua-app-${clave}`, url); } catch (e) {} return url; }
    let v = null;
    try { v = localStorage.getItem(`nua-app-${clave}`); } catch (e) {}
    return opciones.includes(v) ? v : porDefecto;
  }
  const TIPO = valor('tipo', ['juridica', 'natural'], 'juridica');
  const NATURAL = TIPO === 'natural';
  const VER = NATURAL ? 'titular' : valor('ver', ['titular', 'administrador', 'supervisor', 'corredor', 'invitado'], 'titular');
  const ESTADO = valor('estado', ['active', 'trial', 'vencida', 'past_due', 'suspended'], 'active');

  const ORG = CD.corredora(NATURAL ? 'tapia' : 'fuentes');
  const USUARIOS = ORG.equipo;
  const porRol = (r) => USUARIOS.find((m) => m.rol === r);
  const YO = { titular: ORG.titular, administrador: porRol('ADMIN'), supervisor: porRol('SUPERUSER'), corredor: porRol('USER'), invitado: porRol('GUEST') }[VER];
  const ROL = YO.rol;
  const ROLES = CD.ROLES_CORREDORA;

  // Modo de acceso: lo cambia el titular o un administrador en Configuración > Corredora.
  const acceso = {
    leer() { let v = null; try { v = localStorage.getItem('nua-app-acceso'); } catch (e) {} return NATURAL ? 'all' : v === 'all' || v === 'assigned' ? v : ORG.acceso; },
    guardar(v) { try { localStorage.setItem('nua-app-acceso', v); } catch (e) {} },
  };

  // ── Permisos (en la app real vienen de api/users/me/ → permissions) ──
  const SOLO_LECTURA = ['suspended', 'vencida'].includes(ESTADO);
  const permisos = {
    gestionarCorredora: ['MASTER', 'ADMIN'].includes(ROL),
    transferir: ROL === 'MASTER' && !NATURAL,
    reasignar: ['MASTER', 'ADMIN', 'SUPERUSER'].includes(ROL) && !NATURAL,
    verTodo: ROL !== 'USER' || acceso.leer() === 'all',
    escribir: ROL !== 'GUEST' && !SOLO_LECTURA,
  };
  const razonSoloLectura = () => (ROL === 'GUEST' ? 'Tu rol es Invitado: solo puedes consultar.'
    : ESTADO === 'suspended' ? 'La cuenta de la corredora está suspendida: solo lectura.'
    : ESTADO === 'vencida' ? 'La prueba terminó: la cuenta está en solo lectura hasta que se active.' : '');

  // ── Cartera: las 24 propiedades del Libro, con corredor a cargo, más 2 archivadas ──
  const turno = ['m3', 'm4', 'm0', 'm3', 'm1'];
  const PROPIEDADES = Datos.PROPIEDADES.map((p, i) => ({ ...p, agente: NATURAL ? 'm0' : i >= 21 ? null : turno[i % 5], archivada: null }));
  const archivada = (id, calle, depto, comuna, tipo, propietario, m2, valorUF, rol, fechaA, motivo) => ({
    id, calle, depto, comuna, region: 'Región Metropolitana de Santiago', tipo, propietario, direccion: depto ? `${calle}, ${depto}` : calle, corta: calle,
    m2, dormitorios: 2, banos: 1, piso: null, estacionamientos: 0, bodegas: 0, rol, valorUF, extras: [], edificio: [], disponible: true, disponibleDesde: null,
    agente: NATURAL ? 'm0' : 'm4', archivada: fechaA, motivoArchivo: motivo,
  });
  PROPIEDADES.push(
    archivada('bellavista', 'Bellavista 0112', 'depto 23', 'Providencia', 'Departamento', 'l2', 54, 3300, '1488-023', '2026-08-30', 'El propietario la vendió.'),
    archivada('exequiel', 'Exequiel Fernández 2380', '', 'Macul', 'Casa', 'l4', 88, 3900, '6188-041', '2026-06-15', 'El propietario la administra directamente.'),
  );

  const usuario = (id) => USUARIOS.find((m) => m.id === id);
  const visibles = () => PROPIEDADES.filter((p) => permisos.verTodo || p.agente === YO.id);
  const activas = () => PROPIEDADES.filter((p) => !p.archivada);
  const limites = () => CD.limites(ORG);
  const plan = () => CD.plan(ORG.plan);

  // ── Avisos de la suscripción (debajo de la cabecera) ──
  const DEMO = {
    trial: fecha.sumarDias(HOY, 3), vencida: fecha.sumarDias(HOY, -4), past_due: fecha.sumarDias(HOY, -7), suspended: '2026-10-20',
  };
  function bannerHTML(estado = ESTADO, rol = ROL) {
    const titular = rol === 'MASTER', admin = ['MASTER', 'ADMIN'].includes(rol);
    const caja = (etiqueta, senal, texto) => `<div class="border-b border-linea bg-hoja" role="status">
      <div class="mx-auto flex max-w-libro flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-8">
        <span class="font-medium ${senal ? 'text-ladrillo' : 'text-tinta'}">${etiqueta}</span><span class="text-tinta-2">${texto}</span></div></div>`;
    if (estado === 'trial') return caja('En prueba', false, `Tu prueba termina el ${fecha.diaMes(DEMO.trial)} (${fecha.plazo(DEMO.trial)}). ${admin ? 'Para seguir sin interrupciones, <a href="app-configuracion.html#plan" class="enlace">revisa tu plan</a>.' : ''}`);
    if (estado === 'vencida') return caja('Prueba terminada', true, `Desde el ${fecha.diaMes(DEMO.vencida)} la cuenta está en solo lectura: puedes consultar y exportar, pero no crear ni editar. ${titular ? 'Escribe a Nua para activarla.' : 'El titular puede activarla con Nua.'}`);
    if (estado === 'past_due') return admin ? caja('Pago pendiente', true, `El pago de Nua está pendiente desde el ${fecha.diaMes(DEMO.past_due)}. Mantienes el acceso completo; si sigue impago, la cuenta pasará a solo lectura.`) : '';
    if (estado === 'suspended') return caja('Cuenta suspendida', true, `Desde el ${fecha.diaMes(DEMO.suspended)} la cuenta de ${ORG.nombre} está en solo lectura: puedes consultar y exportar tu información, pero no crear ni editar. ${titular ? 'Escribe a Nua para reactivarla.' : 'El titular puede reactivarla con Nua.'}`);
    return '';
  }

  // ── Cabecera de la app (la del Libro, con los enlaces que cambian en este plan) ──
  function cabecera() {
    const actual = document.body.dataset.pagina;
    const nav = [['resumen', 'Resumen', '../libro/resumen.html'], ['arriendos', 'Arriendos', '../libro/arriendos.html'], ['pagos', 'Pagos', '../libro/pagos.html'],
      ['propiedades', 'Propiedades', 'app-propiedades.html'], ['personas', 'Personas', '../libro/personas.html'], ['gastos', 'Gastos', '../libro/gastos.html']];
    if (plan().riesgo) nav.push(['riesgo', 'Riesgo', '../libro/riesgo.html']);
    const item = (href, texto) => `<a role="menuitem" tabindex="-1" href="${href}" class="block px-4 py-1.5 text-tinta-2 outline-none hover:bg-tinta/[0.04] hover:text-tinta focus:bg-tinta/[0.06] focus:text-tinta">${texto}</a>`;
    return `<a href="#contenido" class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-papel focus:px-3 focus:py-1 focus:text-sm">Saltar al contenido</a>
    <header class="border-b border-linea">
      <div class="mx-auto flex h-14 max-w-libro items-stretch gap-6 px-4 sm:gap-8 sm:px-8">
        <a href="../libro/resumen.html" class="flex items-center text-[1.6rem] font-semibold leading-none tracking-[-0.04em]" aria-label="Nua, resumen">nua<span class="text-acento-vivo">.</span></a>
        <nav aria-label="Principal" class="sin-barra -mb-px flex min-w-0 flex-1 gap-5 overflow-x-auto pr-6 text-sm [mask-image:linear-gradient(to_right,black_80%,transparent)] sm:gap-6 sm:pr-0 sm:[mask-image:none]">
          ${nav.map(([id, texto, href]) => `<a href="${href}" class="nav-link"${id === actual ? ' aria-current="page"' : ''}>${texto}</a>`).join('')}
        </nav>
        <div class="flex shrink-0 items-center gap-5 text-sm text-tinta-2">
          <span class="cifra hidden lg:inline" title="Valor UF del día">UF $40.628,14</span>
          <button id="tema" type="button" class="enlace">Oscuro</button>
          <div class="relative flex items-center self-stretch">
            <button id="menu-cuenta" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="menu-cuenta-lista"
              class="-mb-px flex h-full items-center gap-1.5 border-b ${actual === 'configuracion' ? 'border-acento-vivo text-tinta' : 'border-transparent'} transition-colors hover:text-tinta">
              <span class="hidden md:inline">${ORG.nombre}</span><span class="md:hidden">Cuenta</span>
              <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg>
            </button>
            <div id="menu-cuenta-lista" role="menu" aria-labelledby="menu-cuenta"
              class="absolute right-0 top-full z-40 hidden w-72 border border-linea bg-hoja py-2 text-sm shadow-[0_8px_24px_-12px_rgb(0_0_0/0.25)]">
              <div class="border-b border-linea-2 px-4 pb-3 pt-1.5"><p class="font-medium text-tinta">${YO.nombreCompleto}</p><p class="text-xs text-tinta-3">${YO.email} · ${ROLES[ROL].nombre}</p></div>
              <p class="px-4 pb-1 pt-3 text-xs text-tinta-3">Tu cuenta</p>
              ${item('../libro/configuracion.html#cuenta', 'Mi cuenta')}${item('../libro/configuracion.html#seguridad', 'Seguridad')}${item('../libro/configuracion.html#preferencias', 'Preferencias')}
              <p class="px-4 pb-1 pt-3 text-xs text-tinta-3">${ORG.nombre}</p>
              ${item('app-configuracion.html#corredora', 'Datos de la corredora')}${NATURAL ? '' : item('app-configuracion.html#equipo', 'Equipo')}${item('app-configuracion.html#plan', 'Plan y uso')}${item('app-configuracion.html#catalogos', 'Catálogos')}
              <div class="mt-2 border-t border-linea-2 pt-2">${item('../libro/login.html', 'Cerrar sesión')}</div>
            </div>
          </div>
        </div>
      </div>
    </header>${bannerHTML()}`;
  }

  // ── Pie con los controles del mockup ──
  function pie() {
    const grupo = (clave, titulo, opciones, actual, deshabilitado = false) => `<div>
        <p id="vc-${clave}" class="mb-1">${titulo}</p>
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-sm" role="group" aria-labelledby="vc-${clave}" data-grupo="${clave}">
          ${opciones.map(([v, t]) => `<button type="button" class="filtro" data-valor="${v}" aria-pressed="${v === actual}"${deshabilitado ? ' disabled' : ''}>${t}</button>`).join('')}
        </div></div>`;
    return `<footer class="border-t border-linea">
      <div class="mx-auto max-w-libro space-y-6 px-4 py-8 text-xs text-tinta-3 sm:px-8">
        <p>Nua · App de la corredora con el modelo de corredora del plan de la consola · Mockup con datos ficticios.
          Ver también: <a href="resumen.html" class="enlace">Consola</a> · <a href="app-configuracion.html" class="enlace">Configuración</a> ·
          <a href="app-propiedades.html" class="enlace">Propiedades</a> · <a href="app-avisos.html" class="enlace">Avisos y límites</a> · <a href="app-activar.html" class="enlace">Activar cuenta</a></p>
        <div class="grid gap-5 md:grid-cols-3">
          ${grupo('tipo', 'Corredora', [['juridica', 'Jurídica · Fuentes Propiedades'], ['natural', 'Natural · Marcela Tapia']], TIPO)}
          ${grupo('ver', NATURAL ? 'Usuario · en persona natural solo hay uno' : 'Ver como', [['titular', 'Titular'], ['administrador', 'Administrador'], ['supervisor', 'Supervisor'], ['corredor', 'Corredor'], ['invitado', 'Invitado']], VER, NATURAL)}
          ${grupo('estado', 'Suscripción', [['active', 'Al día'], ['trial', 'En prueba'], ['vencida', 'Prueba vencida'], ['past_due', 'Morosa'], ['suspended', 'Suspendida']], ESTADO)}
        </div>
      </div>
    </footer>`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const c = document.getElementById('cabecera-app');
    if (c) c.outerHTML = cabecera();
    const p = document.getElementById('pie-app');
    if (p) p.outerHTML = pie();
    document.getElementById('tema')?.addEventListener('click', () => Libro.tema.fijar(document.documentElement.classList.contains('dark') ? 'claro' : 'oscuro'));
    Libro.tema.aplicar();
    Consola.activarMenu();
    document.querySelectorAll('[data-grupo]').forEach((g) => g.addEventListener('click', (e) => {
      const b = e.target.closest('[data-valor]');
      if (!b) return;
      try { localStorage.setItem(`nua-app-${g.dataset.grupo}`, b.dataset.valor); } catch (err) {}
      const url = new URL(location.href);
      ['tipo', 'ver', 'estado'].forEach((k) => url.searchParams.delete(k));
      location.href = url.toString();
    }));
  });

  // Botón deshabilitado con la razón a la vista (no solo en un title).
  const deshabilitar = (boton, razon) => {
    if (!boton || !razon) return;
    boton.disabled = true;
    boton.title = razon;
    boton.insertAdjacentHTML('afterend', `<span class="block w-full text-xs text-tinta-3 sm:w-auto">${razon}</span>`);
  };

  return {
    TIPO, NATURAL, VER, ESTADO, ORG, USUARIOS, YO, ROL, ROLES, PROPIEDADES, DEMO,
    acceso, permisos, razonSoloLectura, usuario, visibles, activas, limites, plan, bannerHTML, deshabilitar,
  };
})();
