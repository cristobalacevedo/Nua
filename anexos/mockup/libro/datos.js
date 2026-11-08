/*
  Datos ficticios compartidos por todas las páginas del mockup "Libro".
  Siguen las reglas reales del backend:
    - Person: un solo modelo con tipo (propietario / arrendatario), RUT canónico y datos bancarios.
    - Rental: al crearse genera una cuota por mes con vencimiento el mismo día que la fecha de inicio
      (la primera puede ir prorrateada) y deja la propiedad como no disponible.
    - Payment: monto fijo; registrar un pago solo agrega fecha y método.
    - Expense: categorías Mantenimiento, Reparación, Impuestos (contribuciones), Seguros y Otros.
  Cifras de noviembre 2026: 20 cuotas por $11.350.000, 14 pagadas por $8.420.000.
*/
window.Datos = (function () {
  const { fecha, rut, HOY } = Libro;

  // ── Catálogos (iguales a seed_core_data.py, con mayúsculas normales) ──
  const BANCOS = ['Banco de Chile - Edwards', 'Banco Internacional', 'Banco del Estado de Chile', 'Scotiabank', 'BCI / MACH',
    'Banco do Brasil S.A.', 'Itaú Corpbanca', 'Banco BICE', 'HSBC Bank', 'Banco Santander', 'Itaú Chile', 'Banco Security',
    'Banco Falabella', 'Banco Ripley', 'Banco Consorcio', 'Banco Paris', 'BBVA (Bco Bilbao Vizcaya Arg)', 'Coopeuch Dale',
    'La Polar Prepago', 'Prepago Los Héroes', 'Tenpo Prepago S.A.', 'Tapp Caja Los Andes', 'Global66', 'Copec Pay', 'Prex',
    'Fintual', 'Mercado Pago'];
  const TIPOS_CUENTA = ['Cuenta corriente', 'Cuenta vista', 'Cuenta de ahorro'];
  // Los dos primeros son los que usa la cartera de ejemplo (índices 0 y 1 en PROPIEDADES).
  const TIPOS_PROPIEDAD = ['Departamento', 'Casa', 'Oficina', 'Bodega', 'Estacionamiento', 'Comercial', 'Industrial', 'Parcela/Terreno'];
  const METODOS = ['Transferencia', 'Efectivo', 'Cheque', 'Otro'];
  const CATEGORIAS = { Mantenimiento: 'Mantenimiento', 'Reparación': 'Reparación', Impuestos: 'Contribuciones', Seguros: 'Seguros', Otros: 'Otros' };
  const EXTRAS = {
    balcon: 'Balcón', estacionamiento: 'Estacionamiento', jardin: 'Jardín', patio: 'Patio', piscina: 'Piscina',
    bodega: 'Bodega', quincho: 'Quincho', terraza: 'Terraza', lavanderia: 'Lavandería',
  };
  const EXTRAS_EDIFICIO = { ascensor: 'Ascensor', piscina: 'Piscina', gimnasio: 'Gimnasio', lavanderia: 'Lavandería', quincho: 'Quincho' };
  const SIN_FACTORES = 'Perfil financiero y laboral sólido, sin antecedentes negativos.';

  // ── Personas ── [id, nombre, apellidos, rut sin DV, banco (índice en BANCOS), tipo de cuenta (índice), teléfono]
  const BANCOS_CARTERA = ['Banco de Chile - Edwards', 'Banco del Estado de Chile', 'Banco Santander', 'BCI / MACH', 'Scotiabank',
    'Itaú Chile', 'Banco BICE', 'Banco Security', 'Banco Falabella', 'Coopeuch Dale', 'Banco Ripley', 'Banco Internacional'];
  const persona = (tipo) => ([id, nombre, apellidos, cuerpo, banco, cuenta, tel]) => ({
    id, tipo, nombre, apellidos, nombreCompleto: `${nombre} ${apellidos}`,
    rut: rut.desdeNumero(cuerpo),
    email: `${nombre.split(' ')[0]}.${apellidos.split(' ')[0]}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@ejemplo.cl',
    telefono: `+56 9 ${tel.slice(0, 4)} ${tel.slice(4)}`,
    banco: BANCOS_CARTERA[banco], tipoCuenta: TIPOS_CUENTA[cuenta],
    numeroCuenta: String(cuerpo).slice(0, 3) + '-' + String(cuerpo * 7).slice(-5) + '-0' + (cuerpo % 9),
  });

  const PROPIETARIOS = [
    ['l1', 'Patricia', 'Valenzuela Rojas', 9876543, 0, 0, '81234567'],
    ['l2', 'Jorge', 'Contreras Lillo', 7654321, 2, 0, '82345678'],
    ['l3', 'María Eugenia', 'Bravo Silva', 8234567, 3, 0, '83456789'],
    ['l4', 'Ricardo', 'Fuenzalida Mora', 6789012, 1, 1, '84567891'],
    ['l5', 'Ana Luisa', 'Cortés Peña', 10345678, 5, 0, '85678912'],
    ['l6', 'Hernán', 'Saavedra Toro', 7123456, 0, 0, '86789123'],
    ['l7', 'Isabel', 'Medina Arancibia', 11234890, 7, 0, '87891234'],
    ['l8', 'Gonzalo', 'Pino Cárcamo', 9345120, 4, 0, '88912345'],
    ['l9', 'Verónica', 'Lagos Ulloa', 8901234, 6, 0, '89123456'],
    ['l10', 'Claudio', 'Rebolledo Vega', 12456789, 1, 2, '91234567'],
    ['l11', 'Mónica', 'Sepúlveda Ríos', 10987321, 2, 0, '92345678'],
    ['l12', 'Raúl', 'Figueroa Núñez', 6543210, 3, 0, '93456789'],
    ['l13', 'Teresa', 'Olivares Campos', 9012345, 8, 1, '94567891'],
    ['l14', 'Eduardo', 'Fuentes Molina', 11678234, 0, 0, '95678912'],
  ].map(persona('propietario'));

  const ARRENDATARIOS = [
    ['t1', 'Javiera', 'Muñoz Soto', 18456231, 1, 1, '96123456'],
    ['t2', 'Tomás', 'Herrera Díaz', 16902574, 2, 0, '96234567'],
    ['t3', 'Felipe', 'Soto Araya', 15338920, 0, 0, '96345678'],
    ['t4', 'Carolina', 'Paredes Vidal', 13771045, 3, 0, '96456789'],
    ['t5', 'Matías', 'Rojas Fuentes', 19604118, 1, 1, '96567891'],
    ['t6', 'Daniela', 'Castro Reyes', 17083562, 9, 1, '96678912'],
    ['t7', 'Rodrigo', 'Méndez Castillo', 16234871, 4, 0, '96789123'],
    ['t8', 'Paula', 'Navarro Fuentes', 17890112, 0, 0, '96891234'],
    ['t9', 'Sofía', 'Lagos Herrera', 18765320, 5, 0, '96912345'],
    ['t10', 'Andrés', 'Pizarro Lobos', 15902447, 2, 0, '97123456'],
    ['t11', 'Valentina', 'Ortiz Bravo', 17345981, 6, 0, '97234567'],
    ['t12', 'Ignacio', 'Vera Salinas', 16578203, 3, 0, '97345678'],
    ['t13', 'Fernanda', 'Silva Rojas', 20113456, 1, 1, '97456789'],
    ['t14', 'Martín', 'Guzmán Ibarra', 12987654, 0, 0, '97567891'],
    ['t15', 'Catalina', 'Espinoza Reyes', 18023567, 8, 0, '97678912'],
    ['t16', 'Diego', 'Ramírez Soto', 19456782, 1, 1, '97789123'],
    ['t17', 'Antonia', 'Reyes Tapia', 19987123, 10, 1, '97891234'],
    ['t18', 'Joaquín', 'Morales Díaz', 16745390, 2, 0, '97912345'],
    ['t19', 'Constanza', 'Herrera Pinto', 20456891, 1, 1, '98123456'],
    ['t20', 'Sebastián', 'Vargas Leiva', 17612984, 7, 0, '98234567'],
    ['t21', 'Benjamín', 'Torres Leal', 19234567, 3, 0, '98345678'],
    ['t22', 'Josefa', 'Rivas Pérez', 18890345, 1, 1, '98456789'],
    ['t23', 'Lucas', 'Fuentealba Muñoz', 17456123, 0, 0, '98567891'],
  ].map(persona('arrendatario'));

  // ── Propiedades ──
  // [id, calle y número, depto, comuna, tipo, propietario, m², dorm, baños, piso, estac, bodegas, rol SII, valor UF, extras, edificio, disponible desde]
  const PROPIEDADES = [
    ['irarrazaval', 'Av. Irarrázaval 2940', 'depto 304', 'Ñuñoa', 0, 'l1', 52, 2, 1, 3, 1, 0, '3401-118', 3150, ['balcon'], ['ascensor', 'lavanderia']],
    ['santa-isabel', 'Santa Isabel 0175', 'depto 1201', 'Providencia', 0, 'l2', 61, 2, 2, 12, 1, 1, '1520-245', 4100, ['balcon', 'estacionamiento', 'bodega'], ['ascensor', 'piscina', 'gimnasio']],
    ['los-leones', 'Los Leones 450', 'depto 82', 'Providencia', 0, 'l3', 58, 2, 2, 8, 1, 0, '1418-082', 3900, ['balcon', 'estacionamiento'], ['ascensor', 'quincho']],
    ['alessandri', 'José Pedro Alessandri 1520', '', 'Macul', 1, 'l4', 96, 3, 2, null, 2, 0, '6210-014', 4300, ['estacionamiento', 'jardin', 'patio', 'quincho'], []],
    ['gran-avenida', 'Gran Avenida 5840', 'depto 21', 'San Miguel', 0, 'l5', 44, 1, 1, 2, 0, 0, '7715-033', 2200, [], ['ascensor']],
    ['grecia', 'Av. Grecia 1830', 'depto 603', 'Ñuñoa', 0, 'l1', 49, 2, 1, 6, 1, 1, '3488-207', 2950, ['balcon', 'estacionamiento', 'bodega'], ['ascensor', 'gimnasio']],
    ['matucana', 'Av. Matucana 1100', 'depto 707', 'Santiago', 0, 'l6', 38, 1, 1, 7, 0, 0, '0512-311', 2050, [], ['ascensor', 'lavanderia']],
    ['holanda', 'Holanda 2250', 'depto 34', 'Providencia', 0, 'l2', 63, 2, 2, 3, 1, 1, '1544-067', 4250, ['balcon', 'estacionamiento', 'bodega'], ['ascensor']],
    ['pedro-valdivia', 'Pedro de Valdivia 2025', 'depto 506', 'Providencia', 0, 'l7', 72, 3, 2, 5, 1, 1, '1602-150', 4700, ['balcon', 'estacionamiento', 'bodega', 'lavanderia'], ['ascensor', 'quincho']],
    ['eliodoro', 'Eliodoro Yáñez 1890', 'depto 1104', 'Providencia', 0, 'l8', 65, 2, 2, 11, 1, 1, '1575-221', 4400, ['balcon', 'estacionamiento', 'bodega'], ['ascensor', 'piscina']],
    ['apoquindo', 'Av. Apoquindo 4500', 'depto 1502', 'Las Condes', 0, 'l9', 88, 3, 2, 15, 2, 1, '2110-405', 6600, ['terraza', 'estacionamiento', 'bodega', 'lavanderia'], ['ascensor', 'piscina', 'gimnasio', 'quincho']],
    ['malaga', 'Málaga 120', 'depto 41', 'Las Condes', 0, 'l3', 80, 2, 2, 4, 1, 1, '2135-018', 5900, ['balcon', 'estacionamiento', 'bodega'], ['ascensor', 'piscina']],
    ['vicuna', 'Av. Vicuña Mackenna 3450', 'depto 1508', 'San Joaquín', 0, 'l10', 40, 1, 1, 15, 0, 0, '8302-512', 2000, ['balcon'], ['ascensor', 'gimnasio', 'lavanderia']],
    ['bilbao', 'Bilbao 2875', '', 'Providencia', 1, 'l9', 160, 4, 3, null, 2, 1, '1650-009', 9800, ['estacionamiento', 'jardin', 'patio', 'quincho', 'terraza'], []],
    ['ossa', 'Av. Ossa 1240', 'depto 302', 'La Reina', 0, 'l11', 70, 3, 2, 3, 1, 1, '5402-130', 4400, ['balcon', 'estacionamiento', 'bodega'], ['ascensor', 'piscina']],
    ['san-pablo', 'San Pablo 1450', 'depto 1210', 'Santiago', 0, 'l6', 35, 1, 1, 12, 0, 0, '0388-402', 1850, [], ['ascensor', 'lavanderia', 'gimnasio']],
    ['macul', 'Av. Macul 2600', 'depto 203', 'Macul', 0, 'l10', 48, 2, 1, 2, 1, 0, '6155-090', 2700, ['estacionamiento'], []],
    ['simon-bolivar', 'Simón Bolívar 3010', 'depto 55', 'Ñuñoa', 0, 'l12', 74, 3, 2, 5, 1, 1, '3420-055', 4800, ['balcon', 'estacionamiento', 'bodega'], ['ascensor']],
    ['pajaritos', 'Av. Pajaritos 3140', 'depto 88', 'Maipú', 0, 'l5', 46, 2, 1, 8, 1, 0, '9012-188', 2100, ['estacionamiento'], ['ascensor', 'quincho']],
    ['ricardo-lyon', 'Ricardo Lyon 1680', 'depto 702', 'Providencia', 0, 'l7', 67, 2, 2, 7, 1, 1, '1590-274', 4500, ['balcon', 'estacionamiento', 'bodega'], ['ascensor', 'gimnasio']],
    ['lira', 'Lira 340', 'depto 1802', 'Santiago', 0, 'l13', 42, 1, 1, 18, 0, 1, '0455-610', 2300, ['bodega'], ['ascensor', 'gimnasio', 'lavanderia']],
    ['matta', 'Av. Matta 820', 'depto 1103', 'Santiago', 0, 'l14', 45, 2, 1, 11, 0, 0, '0498-207', 2150, ['balcon'], ['ascensor'], '2026-10-17'],
    ['carmen', 'Carmen 1250', 'depto 405', 'Santiago', 0, 'l13', 39, 1, 1, 4, 0, 0, '0521-044', 1900, [], ['ascensor', 'lavanderia'], '2026-11-01'],
    ['tres-antonios', 'Los Tres Antonios 2050', '', 'Ñuñoa', 1, 'l12', 120, 3, 2, null, 1, 1, '3511-020', 6900, ['estacionamiento', 'jardin', 'patio', 'bodega'], [], '2026-11-02'],
  ].map(([id, calle, depto, comuna, tipo, propietario, m2, dormitorios, banos, piso, estacionamientos, bodegas, rol, valorUF, extras, edificio, disponibleDesde]) => ({
    id, calle, depto, comuna, region: 'Región Metropolitana de Santiago', tipo: TIPOS_PROPIEDAD[tipo], propietario,
    direccion: depto ? `${calle}, ${depto}` : calle, corta: calle,
    m2, dormitorios, banos, piso, estacionamientos, bodegas, rol, valorUF, extras, edificio,
    disponible: Boolean(disponibleDesde), disponibleDesde: disponibleDesde || null,
  }));

  // ── Arriendos ──
  // [id, propiedad, arrendatario, monto, inicio, meses, método, cuotas pagadas con atraso (AAAA-MM),
  //  pago de noviembre (fecha) o null, riesgo [nivel, puntaje, factores], extra]
  const r = (nivel, puntaje, factores = [SIN_FACTORES]) => ({ nivel, puntaje, factores });
  const ARRIENDOS = [
    ['irarrazaval', 'irarrazaval', 't1', 480000, '2026-04-03', 12, 'Transferencia', ['2026-06', '2026-08', '2026-10'], null,
      r('alto', 5, ['El arriendo es el 41 % de su sueldo líquido; lo recomendable es hasta 30 %.', '3 cuotas pagadas con atraso en los últimos 6 meses.', '5 meses en su empleo actual.'])],
    ['santa-isabel', 'santa-isabel', 't2', 620000, '2026-06-05', 12, 'Transferencia', ['2026-09'], null, r('medio', 54, ['El arriendo es el 36 % de su sueldo líquido.'])],
    ['los-leones', 'los-leones', 't3', 520000, '2025-12-10', 12, 'Transferencia', ['2026-02'], null, r('bajo', 88)],
    ['alessandri', 'alessandri', 't4', 450000, '2025-08-10', 24, 'Transferencia', [], null, r('bajo', 92)],
    ['gran-avenida', 'gran-avenida', 't5', 390000, '2026-09-12', 12, 'Efectivo', ['2026-10'], null, r('medio', 62, ['4 meses en su empleo actual.']), { prorrateo: 260000 }],
    ['grecia', 'grecia', 't6', 470000, '2026-01-20', 12, 'Transferencia', [], null, r('bajo', 85)],
    ['matucana', 'matucana', 't7', 430000, '2026-03-05', 12, 'Transferencia', ['2026-07'], '2026-11-08', r('medio', 58, ['El arriendo es el 35 % de su sueldo líquido.'])],
    ['holanda', 'holanda', 't8', 560000, '2025-07-06', 24, 'Transferencia', [], '2026-11-06', r('bajo', 90)],
    ['pedro-valdivia', 'pedro-valdivia', 't9', 610000, '2026-02-05', 12, 'Cheque', [], '2026-11-05', r('bajo', 86)],
    ['eliodoro', 'eliodoro', 't10', 540000, '2025-10-04', 24, 'Transferencia', [], '2026-11-04', r('bajo', 93)],
    ['apoquindo', 'apoquindo', 't11', 890000, '2026-01-01', 12, 'Transferencia', [], '2026-11-01', r('bajo', 95)],
    ['malaga', 'malaga', 't12', 780000, '2026-05-02', 12, 'Transferencia', [], '2026-11-02', r('bajo', 89)],
    ['vicuna', 'vicuna', 't13', 380000, '2026-08-03', 12, 'Efectivo', [], '2026-11-03', r('bajo', 77)],
    ['bilbao', 'bilbao', 't14', 1050000, '2025-09-01', 24, 'Transferencia', [], '2026-11-01', r('bajo', 94)],
    ['ossa', 'ossa', 't15', 610000, '2025-11-05', 24, 'Transferencia', ['2026-03'], '2026-11-05', r('bajo', 82)],
    ['san-pablo', 'san-pablo', 't16', 360000, '2026-06-01', 12, 'Transferencia', ['2026-08', '2026-09'], '2026-11-05', r('medio', 48, ['2 cuotas pagadas con atraso en los últimos 6 meses.'])],
    ['macul', 'macul', 't17', 470000, '2026-04-02', 12, 'Transferencia', [], '2026-11-02', r('bajo', 84)],
    ['simon-bolivar', 'simon-bolivar', 't18', 720000, '2026-01-03', 12, 'Transferencia', [], '2026-11-03', r('bajo', 91)],
    ['pajaritos', 'pajaritos', 't19', 340000, '2026-10-05', 12, 'Efectivo', [], '2026-11-05', r('bajo', 79)],
    ['ricardo-lyon', 'ricardo-lyon', 't20', 680000, '2025-12-01', 12, 'Transferencia', [], '2026-11-01', r('bajo', 87)],
    ['lira', 'lira', 't21', 450000, '2026-12-01', 12, 'Transferencia', [], null, r('bajo', 90), { creado: '2026-11-05' }],
    ['matta-2025', 'matta', 't22', 400000, '2025-10-17', 12, 'Transferencia', [], null, r('bajo', 83), { finalizado: '2026-10-16' }],
    ['carmen-2025', 'carmen', 't23', 350000, '2025-11-01', 12, 'Transferencia', ['2026-04'], null, r('medio', 60, ['El arriendo es el 34 % de su sueldo líquido.']), { finalizado: '2026-10-31' }],
  ].map(([id, propiedad, arrendatario, monto, inicio, meses, metodo, tarde, pagoNoviembre, riesgo, extra = {}]) => {
    const a = {
      id, propiedad, arrendatario, monto, inicio, meses, metodo, riesgo,
      termino: fecha.sumarDias(fecha.sumarMeses(inicio, meses), -1),
      activo: !extra.finalizado, finalizado: extra.finalizado || null,
      prorrateo: extra.prorrateo || null, creado: extra.creado || inicio,
    };
    a.pagos = Array.from({ length: meses }, (_, i) => {
      const vence = fecha.sumarMeses(inicio, i);
      const p = { id: `${id}-${i + 1}`, arriendo: id, numero: i + 1, vence, monto: i === 0 && a.prorrateo ? a.prorrateo : monto, pagado: null, metodo: null };
      if (fecha.clave(vence) === '2026-11' && a.activo) {
        if (pagoNoviembre) { p.pagado = pagoNoviembre; p.metodo = metodo; }
      } else if (vence <= HOY) {
        p.pagado = tarde.includes(fecha.clave(vence)) ? fecha.sumarDias(vence, 9) : vence;
        p.metodo = metodo;
      }
      return p;
    });
    return a;
  });

  // Estado de una cuota según hoy: ok, tarde, atrasado (impaga y vencida) o pendiente (por vencer).
  function estadoPago(p) {
    if (p.pagado) return p.pagado > p.vence ? 'tarde' : 'ok';
    return p.vence < HOY ? 'atrasado' : 'pendiente';
  }

  // ── Gastos ── [id, fecha, propiedad, categoría, descripción, monto, tiene boleta]
  const GASTOS = [
    ['g1', '2026-11-07', 'grecia', 'Reparación', 'Reparación de calefont', 95000, true],
    ['g2', '2026-11-04', 'bilbao', 'Mantenimiento', 'Limpieza de canaletas', 60000, true],
    ['g3', '2026-11-02', 'matta', 'Otros', 'Publicación en portal inmobiliario', 25000, false],
    ['g4', '2026-10-25', 'carmen', 'Reparación', 'Cambio de chapa de la puerta principal', 48000, true],
    ['g5', '2026-10-20', 'matta', 'Mantenimiento', 'Pintura interior entre arriendos', 380000, true],
    ['g6', '2026-10-15', 'alessandri', 'Seguros', 'Seguro de incendio, renovación anual', 118500, true],
    ['g7', '2026-10-10', 'irarrazaval', 'Reparación', 'Filtración en el baño', 135000, true],
    ['g8', '2026-10-03', 'simon-bolivar', 'Mantenimiento', 'Mantención del termo', 45000, false],
    ['g9', '2026-09-30', 'bilbao', 'Impuestos', 'Contribuciones, 3.ª cuota', 142300, true],
    ['g10', '2026-09-30', 'grecia', 'Impuestos', 'Contribuciones, 3.ª cuota', 86400, true],
    ['g11', '2026-09-22', 'santa-isabel', 'Reparación', 'Cambio de llave de la cocina', 32000, false],
    ['g12', '2026-09-12', 'lira', 'Otros', 'Certificado de dominio vigente', 6500, true],
    ['g13', '2026-09-05', 'macul', 'Mantenimiento', 'Revisión de gas (sello verde)', 38000, true],
  ].map(([id, f, propiedad, categoria, descripcion, monto, boleta]) => ({ id, fecha: f, propiedad, categoria, descripcion, monto, boleta }));

  // ── Cuenta, equipo y empresa ──
  // Roles y rangos de accounts/models.py y accounts/permissions.py. Solo Master y Admin administran
  // usuarios y catálogos; los demás solo gestionan su propia cuenta.
  const ROLES = [
    { id: 'MASTER', nombre: 'Master', rango: 4, descripcion: 'Control total: administra a todo el equipo y asigna cualquier rol.' },
    { id: 'ADMIN', nombre: 'Admin', rango: 3, descripcion: 'Administra a usuarios de rango menor y los catálogos.' },
    { id: 'SUPERUSER', nombre: 'Superuser', rango: 2, descripcion: 'Gestiona solo su propia cuenta.' },
    { id: 'USER', nombre: 'Usuario', rango: 1, descripcion: 'Gestiona solo su propia cuenta.' },
    { id: 'GUEST', nombre: 'Invitado', rango: 0, descripcion: 'Gestiona solo su propia cuenta. Es el rango más bajo.' },
  ];
  // Mismas opciones que TIMEZONE_OPTIONS en frontend/src/utils/dates.ts.
  const ZONAS = [
    ['America/Santiago', 'Chile continental (Santiago)'], ['America/Punta_Arenas', 'Chile, Región de Magallanes (Punta Arenas)'],
    ['Pacific/Easter', 'Chile, Isla de Pascua'], ['America/Argentina/Buenos_Aires', 'Argentina (Buenos Aires)'], ['America/La_Paz', 'Bolivia (La Paz)'],
    ['America/Sao_Paulo', 'Brasil (São Paulo)'], ['America/Bogota', 'Colombia (Bogotá)'], ['America/Guayaquil', 'Ecuador (Guayaquil)'],
    ['America/Mexico_City', 'México (Ciudad de México)'], ['America/Asuncion', 'Paraguay (Asunción)'], ['America/Lima', 'Perú (Lima)'],
    ['America/Montevideo', 'Uruguay (Montevideo)'], ['America/Caracas', 'Venezuela (Caracas)'], ['Europe/Madrid', 'España (Madrid)'], ['UTC', 'UTC (tiempo universal)'],
  ].map(([valor, texto]) => ({ valor, texto }));
  // [id, usuario, nombre, apellidos, rol, zona horaria, último acceso]
  const USUARIOS = [
    ['u1', 'cfuentes', 'Carla', 'Fuentes Arriagada', 'MASTER', 'America/Santiago', '2026-11-09 08:42'],
    ['u2', 'rperez', 'Rodrigo', 'Pérez Lagos', 'ADMIN', 'America/Santiago', '2026-11-08 18:10'],
    ['u3', 'vsoto', 'Valeria', 'Soto Ibáñez', 'USER', 'America/Santiago', '2026-11-09 09:05'],
    ['u4', 'mleiva', 'Matías', 'Leiva Rojas', 'USER', 'America/Punta_Arenas', '2026-11-06 11:37'],
    ['u5', 'crojas', 'Camila', 'Rojas Vidal', 'GUEST', 'America/Santiago', '2026-10-30 16:20'],
  ].map(([id, usuario, nombre, apellidos, rol, zona, ultimoAcceso]) => ({
    id, usuario, nombre, apellidos, nombreCompleto: `${nombre} ${apellidos}`, rol, zona, ultimoAcceso,
    email: `${nombre}.${apellidos.split(' ')[0]}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@ejemplo.cl',
  }));
  // La plataforma todavía no tiene modelo de empresa (multi-tenancy pendiente): esto es la propuesta.
  const EMPRESA = {
    razonSocial: 'Fuentes Propiedades SpA', nombre: 'Fuentes Propiedades', rut: rut.desdeNumero(77345678),
    giro: 'Corretaje y administración de propiedades', direccion: 'Av. Providencia 1208, oficina 503', comuna: 'Providencia',
    telefono: '+56 2 2345 6789', email: 'contacto@ejemplo.cl',
    banco: 'Banco de Chile - Edwards', tipoCuenta: 'Cuenta corriente', numeroCuenta: '00-123-45678-09',
  };
  const REGIONES_COMUNAS = { regiones: 16, comunas: 345 }; // lo que carga seed_core_data.py

  // ── Consultas ──
  const indice = (lista) => Object.fromEntries(lista.map((x) => [x.id, x]));
  const iPropiedad = indice(PROPIEDADES), iPersona = indice([...PROPIETARIOS, ...ARRENDATARIOS]), iArriendo = indice(ARRIENDOS);
  const todosLosPagos = () => ARRIENDOS.flatMap((a) => a.pagos);

  return {
    BANCOS, TIPOS_CUENTA, TIPOS_PROPIEDAD, METODOS, CATEGORIAS, EXTRAS, EXTRAS_EDIFICIO, SIN_FACTORES,
    PROPIETARIOS, ARRENDATARIOS, PROPIEDADES, ARRIENDOS, GASTOS,
    ROLES, ZONAS, USUARIOS, EMPRESA, REGIONES_COMUNAS,
    usuarioActual: () => USUARIOS[0],
    rol: (id) => ROLES.find((r) => r.id === id),
    // can_manage_target / can_assign_role de accounts/permissions.py
    puedeAdministrar(actor, objetivo) {
      const ra = ROLES.find((r) => r.id === actor.rol).rango, ro = ROLES.find((r) => r.id === objetivo.rol).rango;
      return ra >= 3 && (ra === 4 || ro < ra);
    },
    puedeAsignar(actor, rolId) {
      const ra = ROLES.find((r) => r.id === actor.rol).rango;
      return ra >= 3 && (ra === 4 || ROLES.find((r) => r.id === rolId).rango < ra);
    },
    propiedad: (id) => iPropiedad[id],
    persona: (id) => iPersona[id],
    arriendo: (id) => iArriendo[id],
    estadoPago,
    todosLosPagos,
    pagosDelMes: (clave) => todosLosPagos().filter((p) => fecha.clave(p.vence) === clave && iArriendo[p.arriendo].activo),
    arriendosDePropiedad: (id) => ARRIENDOS.filter((a) => a.propiedad === id).sort((x, y) => (x.inicio < y.inicio ? 1 : -1)),
    arriendoVigente: (propiedadId) => ARRIENDOS.find((a) => a.propiedad === propiedadId && a.activo) || null,
    arriendosDePersona: (id) => ARRIENDOS.filter((a) => a.arrendatario === id).sort((x, y) => (x.inicio < y.inicio ? 1 : -1)),
    propiedadesDe: (id) => PROPIEDADES.filter((p) => p.propietario === id),
    gastosDe: (id) => GASTOS.filter((g) => g.propiedad === id),
    // Estado de un contrato para listas: vigente, por terminar (≤ 30 días), por comenzar o finalizado.
    estadoArriendo(a) {
      if (!a.activo) return 'finalizado';
      if (a.inicio > HOY) return 'por comenzar';
      if (fecha.dias(HOY, a.termino) <= 30) return 'por terminar';
      return 'vigente';
    },
    proximaCuota: (a) => a.pagos.find((p) => !p.pagado) || null,
  };
})();
