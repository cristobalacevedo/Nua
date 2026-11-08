/*
  Fichas y formularios que se repiten entre páginas del mockup "Libro".
  Cada función devuelve el contenido para Libro.panel.abrir().
  Las reglas de los botones son las reales del backend:
    - Un arriendo con pagos registrados no se puede eliminar (ProtectedError → 400).
    - Una propiedad o persona con contratos asociados no se puede eliminar (FK PROTECT).
    - Las condiciones de un contrato no se editan: se finaliza y se crea otro.
*/
window.Fichas = (function () {
  const { fecha, clp, uf, mayuscula, plural, renglon, marca, leyendaMarcas, panel, aviso } = Libro;
  const D = Datos;
  const VALOR_UF = 40628.14;

  const enlace = (href, texto) => `<a href="${href}" class="enlace">${texto}</a>`;
  const nota = (texto, senal = false) =>
    `<p class="mt-6 border-l-2 ${senal ? 'border-ladrillo text-ladrillo' : 'border-linea text-tinta-2'} pl-3 text-sm">${texto}</p>`;
  const subtitulo = (texto, extra = '') =>
    `<div class="mt-10 flex items-baseline justify-between gap-4"><h3 class="text-lg font-medium">${texto}</h3>${extra ? `<span class="text-xs text-tinta-3">${extra}</span>` : ''}</div>`;

  // ── Cuotas de un contrato en grilla de 12 columnas ──
  function cuotasHTML(a) {
    const celdas = a.pagos.map((p) => {
      const e = D.estadoPago(p);
      const mes = mayuscula(fecha.MESES_CORTOS[Number(p.vence.slice(5, 7)) - 1]);
      return `<li class="flex flex-col items-center gap-1.5" title="Cuota ${p.numero}, ${fecha.media(p.vence)}">
        ${marca(e)}<span class="text-[11px] text-tinta-3">${mes}</span></li>`;
    }).join('');
    const pagadas = a.pagos.filter((p) => p.pagado).length;
    const tarde = a.pagos.filter((p) => D.estadoPago(p) === 'tarde').length;
    return `${subtitulo('Cuotas', `${fecha.media(a.inicio)} – ${fecha.media(a.termino)}`)}
      <ol class="mt-4 grid grid-cols-12 gap-x-1 gap-y-3">${celdas}</ol>
      <p class="mt-3 text-sm text-tinta-2"><span class="cifra">${pagadas}</span> de <span class="cifra">${a.meses}</span> pagadas${tarde ? ` · <span class="cifra">${tarde}</span> con atraso` : ''}</p>
      <div class="mt-3">${leyendaMarcas()}</div>`;
  }

  // ── Riesgo de atraso (modelo de morosidad) ──
  function riesgoHTML(r) {
    const alto = r.nivel === 'alto';
    return `${subtitulo('Riesgo de atraso')}
      <p class="mt-2 flex items-baseline gap-3">
        <span class="text-4xl font-light tracking-[-0.02em] ${alto ? 'text-ladrillo' : ''}">${mayuscula(r.nivel)}</span>
        <span class="text-sm text-tinta-3">puntaje <span class="cifra">${r.puntaje}</span> de 100</span>
      </p>
      <div class="mt-4" aria-hidden="true">
        <div class="relative h-3">
          <span class="absolute inset-x-0 top-1/2 h-px bg-linea"></span>
          <span class="absolute top-0 h-3 w-px bg-linea" style="left:40%"></span>
          <span class="absolute top-0 h-3 w-px bg-linea" style="left:70%"></span>
          <span class="absolute -top-1 h-5 w-[3px] -translate-x-1/2 ${alto ? 'bg-ladrillo' : 'bg-tinta'}" style="left:${r.puntaje}%"></span>
        </div>
        <div class="mt-1.5 grid text-[11px] text-tinta-3" style="grid-template-columns:40% 30% 30%"><span>Alto</span><span>Medio</span><span>Bajo</span></div>
      </div>
      <ul class="mt-5 space-y-2 text-sm text-tinta-2">${r.factores.map((f) => `<li class="flex gap-2"><span class="text-tinta-3" aria-hidden="true">—</span><span>${f}</span></li>`).join('')}</ul>
      <p class="mt-5 text-xs leading-relaxed text-tinta-3">Calculado por el modelo de morosidad al evaluar al arrendatario. El puntaje va de 0 a 100 y más alto significa menos riesgo. Sirve para apoyar la decisión, no para tomarla.</p>`;
  }

  // ── Ficha de arriendo ──
  function arriendo(a) {
    const p = D.propiedad(a.propiedad), t = D.persona(a.arrendatario), dueno = D.persona(p.propietario);
    const estado = D.estadoArriendo(a);
    const vencida = a.pagos.find((x) => D.estadoPago(x) === 'atrasado');
    let aviso1 = '';
    if (vencida) aviso1 = nota(`La cuota de ${fecha.mes(vencida.vence)} venció el ${fecha.diaMes(vencida.vence)} y lleva ${fecha.plazo(vencida.vence)}.`, true);
    else if (estado === 'por terminar') aviso1 = nota(`El contrato termina el ${fecha.diaMes(a.termino)}. Falta decidir si se renueva (con un contrato nuevo) o se publica la propiedad.`);
    else if (estado === 'por comenzar') aviso1 = nota(`El contrato parte el ${fecha.diaMes(a.inicio)}; ese día vence la primera cuota.`);
    else if (estado === 'finalizado') aviso1 = nota(`Contrato finalizado el ${fecha.larga(a.finalizado)}.`);

    const conPagos = a.pagos.filter((x) => x.pagado).length;
    const cuerpo = `
      <h2 id="panel-titulo" class="text-[1.85rem] font-normal leading-tight tracking-[-0.02em]">${p.direccion}</h2>
      <p class="mt-1 text-sm text-tinta-3">${p.comuna} · ${enlace(`propiedades.html?propiedad=${p.id}`, 'ver propiedad')}</p>
      ${aviso1}
      <dl class="mt-8 space-y-2.5 text-sm">
        ${renglon('Arrendatario', enlace(`personas.html?persona=${t.id}`, t.nombreCompleto))}
        ${renglon('RUT', t.rut, 'cifra')}
        ${renglon('Propietario', enlace(`personas.html?persona=${dueno.id}`, dueno.nombreCompleto))}
        ${renglon('Contrato', `${fecha.media(a.inicio)} – ${fecha.media(a.termino)}`)}
        ${renglon('Duración', `${a.meses} meses`)}
        ${renglon('Arriendo mensual', clp(a.monto), 'cifra')}
        ${a.prorrateo ? renglon('Primera cuota (prorrateada)', clp(a.prorrateo), 'cifra') : ''}
        ${renglon('Vencimiento', `día ${Number(a.inicio.slice(8))} de cada mes`)}
        ${renglon('Método de pago', a.metodo)}
      </dl>
      ${cuotasHTML(a)}
      ${riesgoHTML(a.riesgo)}
      <p class="mt-10 text-xs leading-relaxed text-tinta-3">Las condiciones del contrato no se editan. Para cambiar el monto, la duración o las fechas se finaliza este contrato y se crea uno nuevo.</p>`;

    const eliminar = conPagos
      ? `<button type="button" class="btn btn-peligro ml-auto" disabled title="Tiene ${conPagos} pagos registrados">Eliminar</button>`
      : `<button type="button" class="btn btn-peligro ml-auto" data-accion="eliminar">Eliminar</button>`;
    const pie = `
      <a href="pagos.html?arriendo=${a.id}" class="btn btn-tinta">Ver pagos</a>
      ${a.activo
        ? '<button type="button" class="btn btn-linea" data-accion="finalizar">Finalizar contrato</button>'
        : `<button type="button" class="btn btn-linea" data-accion="reactivar"${D.arriendoVigente(a.propiedad) ? ' disabled title="La propiedad tiene otro contrato vigente"' : ''}>Reactivar</button>`}
      ${eliminar}
      ${conPagos ? `<p class="w-full text-xs text-tinta-3">No se puede eliminar: tiene ${plural(conPagos, 'pago registrado', 'pagos registrados')}.</p>` : ''}`;

    return {
      etiqueta: 'Ficha del arriendo', cuerpo, pie,
      alAbrir(raiz) {
        const pieEl = raiz.querySelector('#panel-pie');
        const confirmar = (texto, boton, mensaje) => {
          const original = pieEl.innerHTML;
          pieEl.innerHTML = `<p class="w-full text-sm">${texto}</p>
            <button type="button" class="btn btn-tinta" data-si>${boton}</button>
            <button type="button" class="btn btn-linea" data-no>Cancelar</button>`;
          pieEl.querySelector('[data-no]').onclick = () => { pieEl.innerHTML = original; enlazar(); };
          pieEl.querySelector('[data-si]').onclick = () => { panel.cerrar(); aviso(mensaje); };
          pieEl.querySelector('[data-si]').focus();
        };
        const enlazar = () => {
          pieEl.querySelector('[data-accion="finalizar"]')?.addEventListener('click', () =>
            confirmar('¿Finalizar el contrato? La propiedad quedará disponible para un nuevo arriendo.', 'Finalizar', 'Contrato finalizado. La propiedad quedó disponible.'));
          pieEl.querySelector('[data-accion="reactivar"]')?.addEventListener('click', () =>
            confirmar('¿Reactivar el contrato? La propiedad volverá a quedar arrendada.', 'Reactivar', 'Contrato reactivado.'));
          pieEl.querySelector('[data-accion="eliminar"]')?.addEventListener('click', () =>
            confirmar('¿Eliminar el contrato y sus cuotas? Esta acción no se puede deshacer.', 'Eliminar', 'Contrato eliminado. La propiedad quedó disponible.'));
        };
        enlazar();
      },
    };
  }

  // ── Ficha de propiedad ──
  function propiedad(p) {
    const dueno = D.persona(p.propietario);
    const vigente = D.arriendoVigente(p.id);
    const contratos = D.arriendosDePropiedad(p.id);
    const gastos = D.gastosDe(p.id);
    const estado = vigente
      ? nota(`Arrendada a ${enlace(`personas.html?persona=${vigente.arrendatario}`, D.persona(vigente.arrendatario).nombreCompleto)} ${D.estadoArriendo(vigente) === 'por comenzar' ? `desde el ${fecha.diaMes(vigente.inicio)}` : `hasta el ${fecha.larga(vigente.termino)}`}.`)
      : nota(`Disponible desde el ${fecha.diaMes(p.disponibleDesde)} (${fecha.hace(p.disponibleDesde)}).`);
    const extras = p.extras.map((e) => D.EXTRAS[e]).join(' · ');
    const edificio = p.edificio.map((e) => D.EXTRAS_EDIFICIO[e]).join(' · ');

    const cuerpo = `
      <h2 id="panel-titulo" class="text-[1.85rem] font-normal leading-tight tracking-[-0.02em]">${p.direccion}</h2>
      <p class="mt-1 text-sm text-tinta-3">${p.comuna} · ${p.region}</p>
      ${estado}
      <dl class="mt-8 space-y-2.5 text-sm">
        ${renglon('Tipo', p.tipo)}
        ${renglon('Superficie', `<span class="cifra">${p.m2}</span> m²`)}
        ${renglon('Dormitorios', p.dormitorios, 'cifra')}
        ${renglon('Baños', p.banos, 'cifra')}
        ${p.piso ? renglon('Piso', p.piso, 'cifra') : ''}
        ${renglon('Estacionamientos', p.estacionamientos, 'cifra')}
        ${renglon('Bodegas', p.bodegas, 'cifra')}
        ${renglon('Rol SII', p.rol, 'cifra')}
        ${renglon('Valor', uf(p.valorUF), 'cifra')}
        ${renglon('En pesos, a la UF de hoy', clp(p.valorUF * VALOR_UF), 'cifra text-tinta-3')}
      </dl>
      ${extras || edificio ? `${subtitulo('Características')}
        <p class="mt-3 text-sm text-tinta-2">${extras || 'Sin características adicionales.'}</p>
        ${edificio ? `<p class="mt-1 text-sm text-tinta-2"><span class="text-tinta-3">Edificio:</span> ${edificio}</p>` : ''}` : ''}
      ${subtitulo('Propietario')}
      <p class="mt-3 text-sm">${enlace(`personas.html?persona=${dueno.id}`, dueno.nombreCompleto)} <span class="cifra text-tinta-3">${dueno.rut}</span></p>
      ${subtitulo('Contratos', contratos.length ? plural(contratos.length, 'contrato', 'contratos') : '')}
      ${contratos.length ? `<ul class="mt-2 text-sm">${contratos.map((a) => `
        <li class="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
          <span>${enlace(`arriendos.html?arriendo=${a.id}`, D.persona(a.arrendatario).nombreCompleto)}
            <span class="detalle block">${fecha.media(a.inicio)} – ${fecha.media(a.termino)} · ${D.estadoArriendo(a)}</span></span>
          <span class="cifra">${clp(a.monto)}</span></li>`).join('')}</ul>`
        : '<p class="mt-3 text-sm text-tinta-3">Todavía no tiene contratos.</p>'}
      ${subtitulo('Gastos', gastos.length ? `total ${clp(gastos.reduce((s, g) => s + g.monto, 0))}` : '')}
      ${gastos.length ? `<ul class="mt-2 text-sm">${gastos.map((g) => `
        <li class="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
          <span>${g.descripcion}<span class="detalle block">${fecha.media(g.fecha)} · ${D.CATEGORIAS[g.categoria]}</span></span>
          <span class="cifra">${clp(g.monto)}</span></li>`).join('')}</ul>`
        : '<p class="mt-3 text-sm text-tinta-3">Sin gastos registrados.</p>'}
      ${subtitulo('Fotos')}
      <p class="mt-3 text-sm text-tinta-3">Sin fotos todavía. <a href="#" class="enlace text-tinta-2">Agregar fotos</a></p>`;

    const pie = `
      ${p.disponible ? `<a href="arriendos.html?nuevo=${p.id}" class="btn btn-tinta">Nuevo arriendo</a>` : ''}
      <button type="button" class="btn btn-linea" data-accion="editar">Editar</button>
      <button type="button" class="btn btn-peligro ml-auto"${contratos.length ? ` disabled title="Tiene contratos asociados"` : ' data-accion="eliminar"'}>Eliminar</button>
      ${contratos.length ? `<p class="w-full text-xs text-tinta-3">No se puede eliminar: tiene ${plural(contratos.length, 'contrato asociado', 'contratos asociados')}.</p>` : ''}`;

    return {
      etiqueta: 'Ficha de la propiedad', cuerpo, pie,
      alAbrir(raiz) {
        raiz.querySelector('[data-accion="editar"]')?.addEventListener('click', () => aviso('En el mockup la edición no está disponible.'));
        raiz.querySelector('[data-accion="eliminar"]')?.addEventListener('click', () => { panel.cerrar(); aviso('Propiedad eliminada.'); });
      },
    };
  }

  // ── Ficha de persona ──
  function persona(per) {
    const esDueno = per.tipo === 'propietario';
    let bloque = '', bloqueo = '';
    if (esDueno) {
      const props = D.propiedadesDe(per.id);
      const vigentes = props.map((p) => D.arriendoVigente(p.id)).filter(Boolean);
      const mensual = vigentes.reduce((s, a) => s + a.monto, 0);
      bloque = `${subtitulo('Propiedades', plural(props.length, 'propiedad', 'propiedades'))}
        <ul class="mt-2 text-sm">${props.map((p) => {
          const a = D.arriendoVigente(p.id);
          return `<li class="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
            <span>${enlace(`propiedades.html?propiedad=${p.id}`, p.direccion)}<span class="detalle block">${p.comuna} · ${a ? `arrendada a ${D.persona(a.arrendatario).nombreCompleto}` : 'disponible'}</span></span>
            <span class="cifra">${a ? clp(a.monto) : '—'}</span></li>`;
        }).join('')}</ul>
        <p class="mt-3 text-sm text-tinta-2">Sus arriendos vigentes suman <span class="cifra text-tinta">${clp(mensual)}</span> al mes.</p>`;
      if (props.length) bloqueo = `No se puede eliminar: tiene ${plural(props.length, 'propiedad', 'propiedades')} a su nombre.`;
    } else {
      const contratos = D.arriendosDePersona(per.id);
      const vigente = contratos.find((a) => a.activo);
      if (vigente) {
        const p = D.propiedad(vigente.propiedad);
        const prox = D.proximaCuota(vigente);
        const e = prox && D.estadoPago(prox);
        bloque = `${subtitulo('Arriendo vigente')}
          <dl class="mt-3 space-y-2.5 text-sm">
            ${renglon('Propiedad', enlace(`arriendos.html?arriendo=${vigente.id}`, p.direccion))}
            ${renglon('Arriendo mensual', clp(vigente.monto), 'cifra')}
            ${renglon('Contrato', `${fecha.media(vigente.inicio)} – ${fecha.media(vigente.termino)}`)}
            ${prox ? renglon('Próxima cuota', `<span class="cifra">${fecha.corta(prox.vence)}</span> · ${e === 'atrasado' ? `<span class="text-ladrillo">${fecha.plazo(prox.vence)}</span>` : fecha.plazo(prox.vence)}`) : ''}
          </dl>
          ${cuotasHTML(vigente)}
          ${riesgoHTML(vigente.riesgo)}`;
        bloqueo = 'No se puede eliminar: tiene un contrato vigente.';
      } else {
        bloque = `${subtitulo('Arriendo vigente')}<p class="mt-3 text-sm text-tinta-3">Sin arriendo vigente.</p>`;
      }
      const anteriores = contratos.filter((a) => !a.activo);
      if (anteriores.length) {
        bloque += `${subtitulo('Contratos anteriores')}
          <ul class="mt-2 text-sm">${anteriores.map((a) => `<li class="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
            <span>${enlace(`arriendos.html?arriendo=${a.id}`, D.propiedad(a.propiedad).direccion)}<span class="detalle block">${fecha.media(a.inicio)} – ${fecha.media(a.termino)}</span></span>
            <span class="cifra">${clp(a.monto)}</span></li>`).join('')}</ul>`;
        if (!bloqueo) bloqueo = 'No se puede eliminar: tiene contratos en su historial.';
      }
    }

    const cuerpo = `
      <h2 id="panel-titulo" class="text-[1.85rem] font-normal leading-tight tracking-[-0.02em]">${per.nombreCompleto}</h2>
      <p class="mt-1 text-sm text-tinta-3">${mayuscula(per.tipo)}</p>
      <dl class="mt-8 space-y-2.5 text-sm">
        ${renglon('RUT', per.rut, 'cifra')}
        ${renglon('Email', `<a href="mailto:${per.email}" class="enlace">${per.email}</a>`)}
        ${renglon('Teléfono', per.telefono, 'cifra')}
      </dl>
      ${subtitulo('Datos bancarios', esDueno ? 'para liquidaciones' : '')}
      <dl class="mt-3 space-y-2.5 text-sm">
        ${renglon('Banco', per.banco)}
        ${renglon('Tipo de cuenta', per.tipoCuenta)}
        ${renglon('Número de cuenta', per.numeroCuenta, 'cifra')}
      </dl>
      ${bloque}`;

    const pie = `
      <button type="button" class="btn btn-linea" data-accion="editar">Editar</button>
      <button type="button" class="btn btn-peligro ml-auto"${bloqueo ? ` disabled title="${bloqueo}"` : ' data-accion="eliminar"'}>Eliminar</button>
      ${bloqueo ? `<p class="w-full text-xs text-tinta-3">${bloqueo}</p>` : ''}`;

    return {
      etiqueta: esDueno ? 'Ficha del propietario' : 'Ficha del arrendatario', cuerpo, pie,
      alAbrir(raiz) {
        raiz.querySelector('[data-accion="editar"]')?.addEventListener('click', () => panel.abrir(formPersona(per.tipo, per)));
        raiz.querySelector('[data-accion="eliminar"]')?.addEventListener('click', () => { panel.cerrar(); aviso('Persona eliminada.'); });
      },
    };
  }

  // ── Formulario de persona (crear o editar), con validación de RUT ──
  function formPersona(tipo, per = null) {
    const opciones = (lista, actual) => lista.map((x) => `<option${x === actual ? ' selected' : ''}>${x}</option>`).join('');
    const campo = (etiqueta, html, ayuda = '') => `<label class="campo"><span class="campo-etiqueta">${etiqueta}</span>${html}${ayuda}</label>`;
    const titulo = per ? `Editar a ${per.nombreCompleto}` : tipo === 'propietario' ? 'Nuevo propietario' : 'Nuevo arrendatario';
    const cuerpo = `
      <h2 id="panel-titulo" class="text-[1.85rem] font-normal leading-tight tracking-[-0.02em]">${titulo}</h2>
      <form id="form-persona" class="mt-8 space-y-5" novalidate>
        <div class="grid grid-cols-2 gap-4">
          ${campo('Nombre', `<input class="entrada" name="nombre" required value="${per ? per.nombre : ''}">`)}
          ${campo('Apellidos', `<input class="entrada" name="apellidos" required value="${per ? per.apellidos : ''}">`)}
        </div>
        ${campo('RUT', `<input class="entrada cifra !text-sm" name="rut" inputmode="text" autocomplete="off" placeholder="12.345.678-5" value="${per ? per.rut : ''}">`, '<span id="rut-ayuda" class="ayuda block">Se guarda con puntos y guion.</span>')}
        <div class="grid grid-cols-2 gap-4">
          ${campo('Email', `<input class="entrada" type="email" name="email" placeholder="nombre@correo.cl" value="${per ? per.email : ''}">`)}
          ${campo('Teléfono', `<input class="entrada cifra !text-sm" name="telefono" placeholder="+56 9 1234 5678" value="${per ? per.telefono : ''}">`)}
        </div>
        <fieldset class="space-y-4 border-t border-linea pt-5">
          <legend class="pr-3 text-sm font-medium">Datos bancarios${tipo === 'propietario' ? ' <span class="font-normal text-tinta-3">· para liquidaciones</span>' : ''}</legend>
          ${campo('Banco', `<select class="entrada" name="banco">${opciones(D.BANCOS, per && per.banco)}</select>`)}
          <div class="grid grid-cols-2 gap-4">
            ${campo('Tipo de cuenta', `<select class="entrada" name="tipoCuenta">${opciones(D.TIPOS_CUENTA, per && per.tipoCuenta)}</select>`)}
            ${campo('Número de cuenta', `<input class="entrada cifra !text-sm" name="cuenta" value="${per ? per.numeroCuenta : ''}">`)}
          </div>
        </fieldset>
        <p class="text-xs text-tinta-3">El RUT no puede repetirse entre ${tipo === 'propietario' ? 'propietarios' : 'arrendatarios'}.</p>
      </form>`;
    const pie = `<button type="submit" form="form-persona" class="btn btn-tinta">${per ? 'Guardar cambios' : 'Crear'}</button>
      <button type="button" class="btn btn-linea" data-cancelar>Cancelar</button>`;
    return {
      etiqueta: tipo === 'propietario' ? 'Propietario' : 'Arrendatario', cuerpo, pie,
      alAbrir(raiz) {
        const form = raiz.querySelector('#form-persona');
        const entradaRut = form.elements.rut, ayuda = raiz.querySelector('#rut-ayuda');
        const revisar = (formatear) => {
          const r = Libro.rut.revisar(entradaRut.value);
          if (!r.texto) { ayuda.textContent = 'Se guarda con puntos y guion.'; ayuda.className = 'ayuda block'; return false; }
          if (formatear) entradaRut.value = r.texto;
          ayuda.textContent = r.valido ? 'RUT válido.' : 'El dígito verificador no corresponde.';
          ayuda.className = `ayuda block ${r.valido ? '' : '!text-ladrillo'}`;
          return r.valido;
        };
        entradaRut.addEventListener('input', () => revisar(false));
        entradaRut.addEventListener('blur', () => revisar(true));
        if (per) revisar(false);
        raiz.querySelector('[data-cancelar]').onclick = panel.cerrar;
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          if (!form.elements.nombre.value.trim() || !form.elements.apellidos.value.trim()) { aviso('Falta el nombre o los apellidos.'); return; }
          if (!revisar(true)) { entradaRut.focus(); aviso('Revisa el RUT.'); return; }
          panel.cerrar();
          aviso(per ? 'Cambios guardados.' : `${tipo === 'propietario' ? 'Propietario' : 'Arrendatario'} creado.`);
        });
      },
    };
  }

  return { arriendo, propiedad, persona, formPersona, cuotasHTML, riesgoHTML };
})();
