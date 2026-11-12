/*
  Datos ficticios de la consola (window.CD). Siguen el modelo de anexos/plan-consola-plataforma.md:
    - una corredora es persona natural (un solo usuario, su titular) o jurídica (titular, administradores
      opcionales, supervisores, corredores e invitados); ambas con RUT y domicilio;
    - cada plan es de un tipo, con límites de propiedades, usuarios y almacenamiento que la consola puede
      ajustar por corredora; las propiedades archivadas no cuentan;
    - la suscripción pasa por en prueba, al día, morosa, suspendida y cancelada; una prueba vencida se ve
      como "prueba vencida" (solo lectura) hasta que el staff actúe.
  "Hoy" es el mismo del mockup Libro: lunes 9 de noviembre de 2026.
  "Fuentes Propiedades SpA" es la corredora del mockup Libro, con sus mismos usuarios.
*/
window.CD = (function () {
  const { fecha, rut, HOY } = Libro;

  const PLANES = [
    { id: 'independiente', nombre: 'Independiente', tipo: 'natural', precioUF: 0.8, propiedades: 25, usuarios: 1, mb: 2048, riesgo: false, ofrecido: true },
    { id: 'independiente-plus', nombre: 'Independiente Plus', tipo: 'natural', precioUF: 1.4, propiedades: 80, usuarios: 1, mb: 5120, riesgo: true, ofrecido: true },
    { id: 'corredora', nombre: 'Corredora', tipo: 'juridica', precioUF: 2.5, propiedades: 150, usuarios: 6, mb: 10240, riesgo: true, ofrecido: true },
    { id: 'corredora-pro', nombre: 'Corredora Pro', tipo: 'juridica', precioUF: 4.5, propiedades: 400, usuarios: 15, mb: 25600, riesgo: true, ofrecido: true },
    { id: 'piloto', nombre: 'Piloto UAT 2026', tipo: 'juridica', precioUF: 0, propiedades: 100, usuarios: 5, mb: 5120, riesgo: true, ofrecido: false },
  ];

  const REGIONES = {
    Providencia: 'Metropolitana', 'Ñuñoa': 'Metropolitana', 'Las Condes': 'Metropolitana', Santiago: 'Metropolitana', Vitacura: 'Metropolitana',
    'Viña del Mar': 'Valparaíso', 'Concepción': 'Biobío', 'Puerto Montt': 'Los Lagos', 'La Serena': 'Coquimbo', Temuco: 'La Araucanía',
    Antofagasta: 'Antofagasta', Rancagua: "O'Higgins", Valdivia: 'Los Ríos',
  };
  const COMUNAS = Object.keys(REGIONES).sort((a, b) => a.localeCompare(b, 'es'));

  const correo = (nombre, apellidos) =>
    `${nombre.split(' ')[0]}.${apellidos.split(' ')[0]}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@ejemplo.cl';

  // Equipo: [nombre, apellidos, rol, último acceso]. Sin último acceso = todavía no activa su cuenta.
  const miembro = ([nombre, apellidos, rolId, ultimo], i) => ({
    id: `m${i}`, nombre, apellidos, nombreCompleto: `${nombre} ${apellidos}`, rol: rolId, ultimo, activo: true, pendiente: ultimo === null,
    email: correo(nombre, apellidos),
  });

  /*
    [id, tipo, rut sin DV, nombre visible, razón social | [nombres, apellidos], giro, calle y número, unidad, comuna,
     plan, estado, alta, fecha del estado (prueba hasta, próximo cobro o desde cuándo), motivo del estado,
     uso [propiedades, archivadas, contratos vigentes, MB, última actividad], ajustes {propiedades, usuarios, mb},
     acceso (all | assigned), equipo [[nombre, apellidos, rol, último acceso]], representante [nombre, rut]]
  */
  const FILAS = [
    ['fuentes', 'juridica', 77345678, 'Fuentes Propiedades', 'Fuentes Propiedades SpA', 'Corretaje y administración de propiedades', 'Av. Providencia 1208', 'oficina 503', 'Providencia',
      'corredora', 'active', '2026-03-02', '2026-12-01', '', [24, 2, 21, 1240, '2026-11-09 09:05'], {}, 'all',
      [['Carla', 'Fuentes Arriagada', 'MASTER', '2026-11-09 08:42'], ['Rodrigo', 'Pérez Lagos', 'ADMIN', '2026-11-08 18:10'], ['Andrés', 'Muñoz Carrasco', 'SUPERUSER', '2026-11-07 12:30'],
       ['Valeria', 'Soto Ibáñez', 'USER', '2026-11-09 09:05'], ['Matías', 'Leiva Rojas', 'USER', '2026-11-06 11:37'], ['Camila', 'Rojas Vidal', 'GUEST', '2026-10-30 16:20']],
      ['Carla Fuentes Arriagada', 12345670]],
    ['tapia', 'natural', 13456789, 'Marcela Tapia Propiedades', ['Marcela', 'Tapia Godoy'], 'Corretaje de propiedades', 'Av. Irarrázaval 3150', 'depto 702', 'Ñuñoa',
      'independiente', 'active', '2026-04-14', '2026-12-14', '', [24, 2, 19, 640, '2026-11-09 10:20'], {}, 'all', [['Marcela', 'Tapia Godoy', 'MASTER', '2026-11-09 10:20']]],
    ['andes', 'juridica', 76543210, 'Los Andes Propiedades', 'Inmobiliaria Los Andes Ltda.', 'Corretaje y administración de bienes raíces', 'Av. Apoquindo 4499', 'piso 12', 'Las Condes',
      'corredora-pro', 'active', '2026-02-10', '2026-12-10', '', [212, 17, 188, 9830, '2026-11-09 08:15'], {}, 'assigned',
      [['Gabriela', 'Echeverría Ruiz', 'MASTER', '2026-11-09 08:15'], ['Felipe', 'Zúñiga Mora', 'ADMIN', '2026-11-08 17:40'], ['Sofía', 'Bustamante León', 'ADMIN', '2026-11-09 07:58'],
       ['Diego', 'Araya Pinto', 'SUPERUSER', '2026-11-08 19:02'], ['Constanza', 'Vidal Reyes', 'USER', '2026-11-09 08:01'], ['Martín', 'Gallardo Ríos', 'USER', '2026-11-07 16:45'],
       ['Josefa', 'Navarro Silva', 'USER', '2026-11-09 09:30'], ['Benjamín', 'Toledo Paz', 'USER', '2026-11-05 10:12'], ['Antonia', 'Cáceres Ulloa', 'USER', '2026-11-08 11:20'],
       ['Vicente', 'Orellana Díaz', 'USER', null], ['Isidora', 'Fuentes Mella', 'GUEST', '2026-10-31 15:00']],
      ['Gabriela Echeverría Ruiz', 9876543]],
    ['vergara', 'juridica', 76987654, 'Vergara & Castro', 'Vergara & Castro Corredores SpA', 'Corretaje de propiedades', 'Av. Libertad 1150', 'oficina 41', 'Viña del Mar',
      'corredora', 'past_due', '2026-05-20', '2026-11-02', 'Cuota de noviembre impaga; se envió recordatorio al correo de facturación.', [87, 6, 71, 3120, '2026-11-08 18:44'], {}, 'all',
      [['Ignacia', 'Castro Moya', 'MASTER', '2026-11-08 18:44'], ['Pablo', 'Vergara Soto', 'ADMIN', '2026-11-06 09:15'], ['Rocío', 'Henríquez Lara', 'USER', '2026-11-08 12:00'], ['Nicolás', 'Pavez Ortiz', 'USER', '2026-11-03 17:20']],
      ['Ignacia Castro Moya', 11222333]],
    ['munoz', 'natural', 15678901, 'Rodrigo Muñoz Corretajes', ['Rodrigo', 'Muñoz Salinas'], '', 'Barros Arana 812', 'oficina 304', 'Concepción',
      'independiente-plus', 'trial', '2026-10-29', '2026-11-12', '', [9, 0, 6, 210, '2026-11-08 21:05'], {}, 'all', [['Rodrigo', 'Muñoz Salinas', 'MASTER', '2026-11-08 21:05']]],
    ['austral', 'juridica', 77890123, 'Austral Gestión', 'Austral Gestión Inmobiliaria SpA', 'Corretaje y administración de propiedades', 'Av. Diego Portales 860', 'oficina 1102', 'Puerto Montt',
      'corredora', 'trial', '2026-10-01', '2026-11-30', '', [31, 0, 24, 980, '2026-11-09 07:40'], {}, 'all',
      [['Felipe', 'Cárdenas Ruiz', 'MASTER', '2026-11-09 07:40'], ['Macarena', 'Oyarzún Vera', 'USER', '2026-11-07 10:10'], ['Tomás', 'Barrientos Soto', 'USER', '2026-11-05 15:32']],
      ['Felipe Cárdenas Ruiz', 14567890]],
    ['pizarro', 'natural', 16789012, 'Daniela Pizarro Propiedades', ['Daniela', 'Pizarro Araya'], '', 'Av. del Mar 2100', 'depto 51', 'La Serena',
      'independiente', 'trial', '2026-10-06', '2026-11-05', '', [12, 0, 10, 330, '2026-11-04 19:22'], {}, 'all', [['Daniela', 'Pizarro Araya', 'MASTER', '2026-11-04 19:22']]],
    ['capital', 'juridica', 76111222, 'Capital Rentas', 'Capital Rentas Ltda.', 'Administración de propiedades', 'Huérfanos 1160', 'oficina 610', 'Santiago',
      'corredora', 'suspended', '2026-01-15', '2026-10-20', 'Dos cuotas impagas (septiembre y octubre). Se avisó al titular el 6 y el 13 oct.', [64, 3, 52, 2450, '2026-11-02 11:05'], {}, 'all',
      [['Óscar', 'Bravo Tapia', 'MASTER', '2026-11-02 11:05'], ['Lorena', 'Saavedra Pino', 'ADMIN', '2026-10-19 16:48'], ['Cristián', 'Muñoz Vega', 'USER', '2026-10-19 12:30'], ['Paula', 'Riquelme Sanhueza', 'USER', '2026-10-18 09:12'], ['Héctor', 'Lillo Rojas', 'GUEST', '2026-09-30 14:00']],
      ['Óscar Bravo Tapia', 8765432]],
    ['reyes', 'natural', 10234567, 'Jaime Reyes Corretajes', ['Jaime', 'Reyes Fuenzalida'], 'Corretaje de propiedades', 'Manuel Montt 545', '', 'Temuco',
      'independiente', 'cancelled', '2026-03-09', '2026-09-30', 'Dejó el corretaje. Datos retenidos hasta el 29 dic para que los exporte.', [0, 14, 0, 410, '2026-09-29 18:00'], {}, 'all', [['Jaime', 'Reyes Fuenzalida', 'MASTER', '2026-09-29 18:00']]],
    ['costa', 'juridica', 77222333, 'Costa Brava Propiedades', 'Costa Brava Propiedades SpA', 'Corretaje de propiedades', 'Av. San Martín 320', 'local 4', 'Viña del Mar',
      'piloto', 'active', '2026-08-03', '2026-12-03', '', [45, 1, 38, 1530, '2026-10-05 13:44'], {}, 'all',
      [['Verónica', 'Alarcón Fierro', 'MASTER', '2026-10-05 13:44'], ['Simón', 'Garrido Peña', 'USER', '2026-09-28 10:05'], ['Elisa', 'Montes Arias', 'USER', '2026-09-30 11:50']],
      ['Verónica Alarcón Fierro', 13579246]],
    ['nunez', 'natural', 12890456, 'Paula Núñez Propiedades', ['Paula', 'Núñez Herrera'], 'Corretaje y administración de propiedades', 'Av. Nueva Providencia 2155', 'oficina 902', 'Providencia',
      'independiente-plus', 'active', '2026-05-04', '2026-12-04', '', [58, 4, 51, 2210, '2026-11-09 08:55'], {}, 'all', [['Paula', 'Núñez Herrera', 'MASTER', '2026-11-09 08:55']]],
    ['pacifico', 'juridica', 76333444, 'Pacífico Corredores', 'Pacífico Corredores Asociados Ltda.', 'Corretaje de propiedades', 'Av. Grecia 1500', 'oficina 201', 'Antofagasta',
      'corredora', 'active', '2026-03-23', '2026-11-23', '', [148, 9, 131, 7420, '2026-11-09 09:40'], {}, 'assigned',
      [['Alejandra', 'Rivas Contreras', 'MASTER', '2026-11-09 09:40'], ['Mauricio', 'Tapia Leyton', 'ADMIN', '2026-11-08 18:02'], ['Carolina', 'Godoy Peña', 'USER', '2026-11-09 09:12'],
       ['Sebastián', 'Varas Moll', 'USER', '2026-11-08 16:20'], ['Fernanda', 'Lagos Silva', 'USER', '2026-11-09 08:47']],
      ['Alejandra Rivas Contreras', 10987654]],
    ['soto', 'natural', 14321987, 'Héctor Soto Propiedades', ['Héctor', 'Soto Quiroga'], '', 'Av. Brasil 1025', '', 'Rancagua',
      'independiente', 'past_due', '2026-06-11', '2026-11-04', 'Cuota de noviembre impaga.', [20, 1, 17, 590, '2026-11-07 20:15'], {}, 'all', [['Héctor', 'Soto Quiroga', 'MASTER', '2026-11-07 20:15']]],
    ['vitacura', 'juridica', 77555666, 'Vitacura Living', 'Vitacura Living SpA', 'Corretaje y arriendo de propiedades', 'Av. Vitacura 3568', 'oficina 1501', 'Vitacura',
      'corredora-pro', 'active', '2026-07-01', '2026-12-01', '', [431, 22, 402, 18900, '2026-11-09 09:58'],
      { propiedades: 500, motivo: 'Trajo la cartera de otra corredora; ajuste acordado hasta pasar a un plan mayor.' }, 'assigned',
      [['Rafael', 'Larraín Edwards', 'MASTER', '2026-11-09 09:58'], ['Trinidad', 'Ossa Vial', 'ADMIN', '2026-11-09 08:30'], ['Joaquín', 'Errázuriz Prieto', 'SUPERUSER', '2026-11-08 19:45'],
       ['Catalina', 'Matte Correa', 'USER', '2026-11-09 09:20'], ['Agustín', 'Valdés Ruiz', 'USER', '2026-11-08 17:05'], ['Emilia', 'Guzmán Ortúzar', 'USER', '2026-11-09 10:01'],
       ['Lucas', 'Pérez Cox', 'USER', '2026-11-07 12:14'], ['Amanda', 'Rojas Lyon', 'USER', '2026-11-09 08:40'], ['Bruno', 'Silva Irarrázaval', 'USER', '2026-11-06 18:33'],
       ['Florencia', 'Prieto Lira', 'USER', '2026-11-09 09:02'], ['Maximiliano', 'Cruz Bulnes', 'USER', '2026-11-08 10:48'], ['Renata', 'Ibáñez Ortiz', 'USER', '2026-11-05 16:22'],
       ['Ricardo', 'Montes Vial', 'GUEST', '2026-10-31 12:00'], ['Pilar', 'Alessandri Toro', 'GUEST', null]],
      ['Rafael Larraín Edwards', 9123456]],
    ['ortiz', 'natural', 17234568, 'Carolina Ortiz Propiedades', ['Carolina', 'Ortiz Bustos'], '', 'General Lagos 1340', '', 'Valdivia',
      'independiente', 'trial', '2026-11-03', '2026-12-03', '', [3, 0, 2, 45, '2026-11-08 22:10'], {}, 'all', [['Carolina', 'Ortiz Bustos', 'MASTER', '2026-11-08 22:10']]],
  ];

  const CORREDORAS = FILAS.map(([id, tipo, cuerpo, nombre, razon, giro, calle, unidad, comuna, plan, estado, alta, fechaEstado, motivo, uso, ajustes, acceso, equipo, representante]) => {
    const natural = tipo === 'natural';
    const c = {
      id, tipo, nombre, rut: rut.desdeNumero(cuerpo), giro, alta, plan, estado, motivo, acceso,
      razonSocial: natural ? null : razon,
      nombres: natural ? razon[0] : null, apellidos: natural ? razon[1] : null,
      domicilio: { calle, unidad, comuna, region: REGIONES[comuna] },
      telefono: `+56 9 ${String(cuerpo).slice(0, 4)} ${String(cuerpo * 3).slice(-4)}`,
      uso: { propiedades: uso[0], archivadas: uso[1], contratos: uso[2], mb: uso[3], ultimaActividad: uso[4] },
      ajustes: { propiedades: ajustes.propiedades ?? null, usuarios: ajustes.usuarios ?? null, mb: ajustes.mb ?? null, motivo: ajustes.motivo || '' },
      equipo: equipo.map(miembro),
      representante: representante ? { nombre: representante[0], rut: rut.desdeNumero(representante[1]) } : null,
    };
    c.titular = c.equipo.find((m) => m.rol === 'MASTER');
    c.email = natural ? c.titular.email : `contacto@${id}.ejemplo.cl`;
    c.facturacion = natural ? c.titular.email : `pagos@${id}.ejemplo.cl`;
    if (estado === 'trial') c.pruebaHasta = fechaEstado;
    else if (estado === 'active') c.proximoCobro = fechaEstado;
    else c.desde = fechaEstado;
    return c;
  });
  // Natural: el RUT del titular es el de la corredora.
  CORREDORAS.forEach((c) => {
    const base = Number(c.rut.replace(/\D/g, '').slice(0, -1)) % 7000000;
    c.titular.rut = c.tipo === 'natural' ? c.rut : rut.desdeNumero(base + 10000000);
    c.equipo.forEach((m, i) => { m.rut = m.rut || rut.desdeNumero(base + 12000000 + i * 104729); });
  });

  const plan = (id) => PLANES.find((p) => p.id === id);
  const corredora = (id) => CORREDORAS.find((c) => c.id === id);

  // Estado efectivo: una prueba cuya fecha ya pasó se trata como suspendida (solo lectura).
  const estado = (c) => (c.estado === 'trial' && c.pruebaHasta < HOY ? 'vencida' : c.estado);

  // Límite efectivo: el ajuste de la consola o el del plan. En persona natural, un usuario siempre.
  function limites(c) {
    const p = plan(c.plan);
    return {
      propiedades: c.ajustes.propiedades ?? p.propiedades,
      usuarios: c.tipo === 'natural' ? 1 : c.ajustes.usuarios ?? p.usuarios,
      mb: c.ajustes.mb ?? p.mb,
      ajustado: c.ajustes.propiedades != null || c.ajustes.usuarios != null || c.ajustes.mb != null,
    };
  }
  const usuariosActivos = (c) => c.equipo.filter((m) => m.activo).length;

  // ── Staff de Nua ──
  const STAFF = [
    ['s1', 'Javiera', 'Morales Díaz', 'OWNER', true, '2026-11-09 09:12'],
    ['s2', 'Tomás', 'Herrera Lagos', 'OPERATOR', true, '2026-11-09 08:31'],
    ['s3', 'Fernanda', 'Gutiérrez Paz', 'OPERATOR', true, '2026-11-06 17:54'],
    ['s4', 'Ignacio', 'Vera Molina', 'VIEWER', false, null],
  ].map(([id, nombre, apellidos, rolId, mfa, ultimo]) => ({
    id, nombre, apellidos, nombreCompleto: `${nombre} ${apellidos}`, rol: rolId, mfa, ultimo, activo: true,
    email: correo(nombre, apellidos).replace('@ejemplo.cl', '@nua.ejemplo.cl'),
  }));
  const staff = (id) => STAFF.find((s) => s.id === id);
  // El staff que mira el mockup depende del rol elegido en "Ver como".
  const staffActual = () => ({ OWNER: STAFF[0], OPERATOR: STAFF[1], VIEWER: { ...STAFF[3], mfa: true, ultimo: '2026-11-09 09:30' } })[Consola.rol()];

  // ── Auditoría ──
  const ACCIONES = {
    'auth.login': { texto: 'Ingresó a la consola', grupo: 'Ingresos' },
    'auth.login_failed': { texto: 'Ingreso fallido (clave incorrecta)', grupo: 'Ingresos', senal: true },
    'auth.mfa_failed': { texto: 'Código de verificación incorrecto', grupo: 'Ingresos', senal: true },
    'organization.create': { texto: 'Dio de alta la corredora', grupo: 'Corredoras' },
    'organization.update': { texto: 'Editó los datos de la corredora', grupo: 'Corredoras' },
    'organization.limits': { texto: 'Ajustó los límites', grupo: 'Corredoras' },
    'organization.convert': { texto: 'Pasó a persona jurídica', grupo: 'Corredoras' },
    'organization.transfer_ownership': { texto: 'Transfirió la titularidad', grupo: 'Corredoras' },
    'subscription.change_plan': { texto: 'Cambió el plan', grupo: 'Suscripciones' },
    'subscription.extend_trial': { texto: 'Extendió la prueba', grupo: 'Suscripciones' },
    'subscription.mark_past_due': { texto: 'Marcó como morosa', grupo: 'Suscripciones' },
    'subscription.mark_paid': { texto: 'Registró el pago', grupo: 'Suscripciones' },
    'subscription.suspend': { texto: 'Suspendió la suscripción', grupo: 'Suscripciones', senal: true },
    'subscription.reactivate': { texto: 'Reactivó la suscripción', grupo: 'Suscripciones' },
    'subscription.cancel': { texto: 'Canceló la suscripción', grupo: 'Suscripciones', senal: true },
    'user.reset_link': { texto: 'Emitió un enlace de restablecimiento', grupo: 'Cuentas' },
    'user.deactivate': { texto: 'Desactivó una cuenta', grupo: 'Cuentas' },
    'plan.create': { texto: 'Creó un plan', grupo: 'Planes' },
    'plan.update': { texto: 'Editó un plan', grupo: 'Planes' },
    'staff.create': { texto: 'Agregó a una persona al staff', grupo: 'Staff' },
    'staff.reset_mfa': { texto: 'Restableció la verificación de alguien del staff', grupo: 'Staff' },
    'staff.deactivate': { texto: 'Desactivó a alguien del staff', grupo: 'Staff', senal: true },
  };
  // [fecha hora, actor, acción, corredora, motivo, detalle, verificación]
  const FILAS_AUDITORIA = [
    ['2026-11-09 09:12', 's1', 'auth.login', null, '', 'Correo, clave y código TOTP.'],
    ['2026-11-09 08:31', 's2', 'auth.login', null, '', 'Correo, clave y código TOTP.'],
    ['2026-11-09 08:29', 's2', 'auth.mfa_failed', null, '', 'Código vencido. El siguiente intento fue correcto.'],
    ['2026-11-06 18:02', 's3', 'subscription.extend_trial', 'austral', 'Pidieron más tiempo para cargar la cartera de Puerto Varas.', 'Prueba hasta: 16 nov → 30 nov.'],
    ['2026-11-06 17:54', 's3', 'auth.login', null, '', 'Correo, clave y código TOTP.'],
    ['2026-11-05 11:40', 's2', 'user.reset_link', 'nunez', 'La titular olvidó su clave y no puede entrar.', 'Enlace para Paula Núñez Herrera (titular).', 'Escribió desde el correo registrado · RUT y domicilio confirmados'],
    ['2026-11-04 10:15', 's2', 'subscription.mark_past_due', 'soto', 'Cuota de noviembre impaga.', 'Al día → Morosa.'],
    ['2026-11-03 16:20', 's1', 'organization.create', 'ortiz', 'Alta pedida por la corredora tras la demo del 30 oct.', 'Persona natural · Independiente · prueba de 30 días.'],
    ['2026-11-02 09:45', 's2', 'subscription.mark_past_due', 'vergara', 'Cuota de noviembre impaga; se envió recordatorio.', 'Al día → Morosa.'],
    ['2026-11-01 12:10', 's1', 'subscription.mark_paid', 'fuentes', 'Transferencia recibida el 1 nov.', 'Próximo cobro: 1 dic.'],
    ['2026-10-31 19:03', 's4', 'auth.login_failed', null, '', 'Clave incorrecta desde 190.161.•••.•••.'],
    ['2026-10-31 19:02', 's4', 'auth.login_failed', null, '', 'Clave incorrecta desde 190.161.•••.•••.'],
    ['2026-10-30 15:00', 's1', 'staff.create', null, 'Se suma al equipo de soporte en modo lectura.', 'Ignacio Vera Molina · Lectura. MFA pendiente.'],
    ['2026-10-29 10:05', 's3', 'organization.create', 'munoz', 'Alta tras la feria de corredores de Concepción.', 'Persona natural · Independiente Plus · prueba de 14 días.'],
    ['2026-10-28 17:30', 's2', 'organization.convert', 'austral', 'Formó una SpA y quiere sumar dos corredores.', 'Persona natural (Felipe Cárdenas Ruiz) → persona jurídica (Austral Gestión Inmobiliaria SpA). Plan: Independiente → Corredora.'],
    ['2026-10-22 11:20', 's2', 'organization.transfer_ownership', 'vergara', 'El titular anterior dejó la sociedad; lo pidió la representante legal.', 'Titular: Pablo Vergara Soto → Ignacia Castro Moya. Pablo queda como Administrador.', 'Llamó y se le devolvió el llamado al teléfono registrado · RUT y último pago confirmados'],
    ['2026-10-20 09:00', 's1', 'subscription.suspend', 'capital', 'Dos cuotas impagas (septiembre y octubre). Se avisó al titular el 6 y el 13 oct.', 'Morosa → Suspendida. La corredora queda en solo lectura.'],
    ['2026-10-15 16:45', 's1', 'plan.update', null, 'Ajuste de precio para 2027 conversado con el equipo.', 'Corredora Pro: UF 4,2 → UF 4,5.'],
    ['2026-10-13 10:30', 's2', 'organization.update', 'pacifico', 'Cambio de domicilio informado por la titular.', 'Domicilio: Av. Angamos 0610 → Av. Grecia 1500, oficina 201.'],
    ['2026-10-09 12:00', 's1', 'organization.limits', 'vitacura', 'Trajo la cartera de otra corredora; ajuste acordado hasta pasar a un plan mayor.', 'Propiedades: 400 (plan) → 500.'],
    ['2026-10-06 18:20', 's3', 'organization.create', 'pizarro', 'Alta pedida por correo.', 'Persona natural · Independiente · prueba de 30 días.'],
    ['2026-10-01 09:30', 's2', 'organization.create', 'austral', 'Alta tras reunión comercial.', 'Persona natural · Independiente · prueba de 30 días.'],
    ['2026-09-30 17:10', 's1', 'subscription.cancel', 'reyes', 'Dejó el corretaje. Datos retenidos hasta el 29 dic para que los exporte.', 'Al día → Cancelada.'],
    ['2026-09-12 11:05', 's2', 'user.deactivate', 'capital', 'La titular pidió quitar el acceso a un corredor que dejó la empresa.', 'Cuenta de Rubén Castillo Mora desactivada; sus 7 propiedades se reasignaron antes.'],
    ['2026-08-03 10:00', 's1', 'organization.create', 'costa', 'Corredora piloto para la UAT del proyecto.', 'Persona jurídica · Piloto UAT 2026 · sin prueba.'],
    ['2026-08-01 09:00', 's1', 'plan.create', null, 'Plan para las corredoras de la UAT.', 'Piloto UAT 2026 · UF 0 · 100 propiedades · 5 usuarios.'],
  ];
  let n = 0;
  const AUDITORIA = FILAS_AUDITORIA.map(([cuando, actor, accion, corredoraId, motivo, detalle, verificacion]) => ({
    id: `a${++n}`, cuando, actor, accion, corredora: corredoraId, motivo, detalle, verificacion: verificacion || '',
    rolActor: staff(actor).rol,
    ip: actor === 's4' && accion === 'auth.login_failed' ? '190.161.•••.•••' : '200.27.•••.•••',
    agente: actor === 's2' ? 'Firefox 133 · Windows' : 'Chrome 131 · macOS',
  }));
  function registrar(accion, corredoraId, motivo, detalle, verificacion = '') {
    const yo = staffActual();
    const ahora = new Date();
    const hora = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
    AUDITORIA.unshift({ id: `a${++n}`, cuando: `${HOY} ${hora}`, actor: yo.id, accion, corredora: corredoraId, motivo, detalle, verificacion, rolActor: yo.rol, ip: '200.27.•••.•••', agente: 'Chrome 131 · macOS' });
  }
  const auditoriaDe = (id) => AUDITORIA.filter((a) => a.corredora === id);

  const ROLES_CORREDORA = {
    MASTER: { nombre: 'Titular', descripcion: 'Todo en la corredora: datos, modo de acceso, equipo y transferir la titularidad. Hay uno solo.' },
    ADMIN: { nombre: 'Administrador', descripcion: 'Datos, modo de acceso, catálogos propios y usuarios de rango menor. No toca al titular.' },
    SUPERUSER: { nombre: 'Supervisor', descripcion: 'Ve y trabaja toda la cartera y reasigna propiedades. No administra usuarios.' },
    USER: { nombre: 'Corredor', descripcion: 'Trabaja todas las propiedades o solo las suyas, según el modo de acceso.' },
    GUEST: { nombre: 'Invitado', descripcion: 'Solo lectura de toda la cartera. Pensado para un contador.' },
  };

  return {
    PLANES, CORREDORAS, COMUNAS, REGIONES, STAFF, AUDITORIA, ACCIONES, ROLES_CORREDORA,
    plan, corredora, estado, limites, usuariosActivos, staff, staffActual, registrar, auditoriaDe, correo,
    nombreLegal: (c) => (c.tipo === 'natural' ? `${c.nombres} ${c.apellidos}` : c.razonSocial),
    domicilio: (c) => `${c.domicilio.calle}${c.domicilio.unidad ? `, ${c.domicilio.unidad}` : ''}, ${c.domicilio.comuna}`,
    suscripcionesDe: (planId) => CORREDORAS.filter((c) => c.plan === planId && c.estado !== 'cancelled').length,
  };
})();
