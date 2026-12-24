/**
 * Tipos de las respuestas de la API, según los serializers del backend:
 *   backend/properties/serializers.py, backend/people/serializers.py,
 *   backend/accounts/serializers.py, backend/core/serializers.py y DashboardViewSet.
 *
 * Convenciones:
 * - Fechas como texto ISO: ISODate "AAAA-MM-DD", ISODateTime con hora y zona.
 * - Montos en CLP como enteros.
 * - Los DecimalField (UF) llegan como texto ("3150.00"): DRF los serializa así por defecto.
 * - Los registros de la corredora (personas, propiedades, contratos, cuotas, gastos, usuarios…) se
 *   nombran por su identificador público (PublicId, un UUID): su `id` y las FK que apuntan a ellos.
 *   Los catálogos globales (región, comuna, banco, tipo de cuenta) siguen con su id numérico.
 * - Las FK llegan como id; los nombres vienen en campos *_name / *_detail.
 *
 * Si cambia un serializer, actualiza aquí el tipo correspondiente.
 */

export type ISODate = string;
export type ISODateTime = string;
/** Valor de un DecimalField serializado por DRF, p. ej. "3150.00". */
export type DecimalString = string;
/**
 * Identificador público de un registro (UUID, backend/core/public_ids.py). Es opaco: no se ordena,
 * no se suma ni se convierte a número; se compara y se pone tal cual en la URL.
 */
export type PublicId = string;

/** Campos de TimeStampedModel (core/models_base.py). */
export interface Timestamped {
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Campos de auditoría de quien creó o modificó el registro (identificador del usuario). */
export interface Audited {
  created_by: PublicId | null;
  updated_by: PublicId | null;
}

/** Respuesta paginada (core/pagination.py, 10 por página salvo ?page_size=). */
export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// ── Catálogos (core) ──────────────────────────────────────────────────────────────────────────

export interface Region extends Timestamped {
  id: number;
  name: string;
  country: number;
  /** Cuántas comunas tiene (Catálogos). */
  towns_count: number;
}

export interface Town extends Timestamped {
  id: number;
  name: string;
  region: number;
  region_name: string;
}

export interface Bank extends Timestamped {
  id: number;
  name: string;
}

export interface BankAccountType extends Timestamped {
  id: number;
  name: string;
}

export interface PropertyType extends Timestamped {
  id: PublicId;
  name: string;
  /** Propiedades de la corredora que lo usan: con alguna, no se puede eliminar. */
  properties_count: number;
  /** Corredora dueña del tipo; null en los globales de Nua. */
  organization: PublicId | null;
  /** Tipo global de Nua: la corredora lo ve, pero no lo edita ni lo quita. */
  is_global: boolean;
}

export type NotificationType = "payment_due" | "payment_overdue" | "rental_expiring" | "system";

export interface Notification extends Timestamped {
  id: PublicId;
  user: PublicId;
  title: string;
  message: string;
  type: NotificationType;
  is_read: boolean;
  link: string | null;
}

// ── Personas (people) ─────────────────────────────────────────────────────────────────────────

export type PersonType = "landlord" | "tenant" | "broker" | "doorman" | "admin";

export interface Person extends Timestamped, Audited {
  id: PublicId;
  /** Formato canónico "12.345.678-5". */
  rut: string;
  name: string;
  surname: string;
  full_name: string;
  email: string;
  phone: string;
  type: PersonType;
  bank: number;
  bank_id: number;
  bank_name: string;
  bank_account_type: number;
  account_type_id: number;
  bank_account_type_display: string;
  account_num: string;
  active: boolean;
  has_rentals: boolean;
  /** Solo arrendatarios con contrato vigente: vencimiento de la próxima cuota impaga. */
  next_payment_date: ISODate | null;
  /** B5: resumen según el tipo (null para otros tipos de persona). */
  summary: LandlordSummary | TenantSummary | null;
}

/** Propietario: propiedades a su nombre, cuántas arrendadas y la suma mensual de sus arriendos vigentes. */
export interface LandlordSummary {
  properties: number;
  rented: number;
  monthly_rent: number;
}

/** Arrendatario: su contrato vigente (si tiene) y cuántos contratos tiene en total. */
export interface TenantSummary {
  active_rental: {
    id: PublicId;
    property: PropertyRef;
    price_clp: number;
    /** Canon en UF; null si el contrato es en pesos. */
    price_uf: DecimalString | null;
    start_date: ISODate;
    end_date: ISODate | null;
    next_installment: { id: PublicId; due_date: ISODate; amount: number } | null;
  } | null;
  rentals: number;
}

/** GET api/people/summary/ */
export interface PeopleSummary {
  landlords: number;
  tenants: number;
  tenants_with_rental: number;
  tenants_overdue: number;
}

// ── Propiedades, contratos, pagos y gastos (properties) ───────────────────────────────────────

export interface PropertyImage {
  id: PublicId;
  property: PublicId;
  image: string;
  is_main: boolean;
  created_at: ISODateTime;
}

/**
 * GET api/properties/summary/?search=&property_type=&agent= : cantidad por estado (B4). No trae el
 * valor total de la cartera (se quitó el 2026-11-25).
 */
export interface PropertySummary {
  all: { count: number };
  rented: { count: number };
  available: { count: number };
  /** Sin corredor a cargo (plan de la consola, 4.5). */
  unassigned: { count: number };
  /** Archivadas: no están en las demás cifras ni cuentan para el límite del plan. */
  archived: { count: number };
  /** Propietarios con propiedades en la selección. */
  landlords: number;
  oldest_available: { id: PublicId; address: string; available_since: ISODate; days: number } | null;
}

export interface Property extends Timestamped, Audited {
  id: PublicId;
  street_name: string;
  num1: string;
  num2: string | null;
  town: number;
  town_name: string;
  town_detail: { id: number; name: string; region: number | null } | null;
  landlord: PublicId;
  landlord_name: string;
  property_type: PublicId;
  property_type_name: string;
  /** Superficie en m². */
  size: number;
  rol_sii: string | null;
  price_uf: DecimalString | null;
  price_clp: number | null;
  /** Si el valor principal de la propiedad está en UF (si no, en CLP). */
  is_uf: boolean;
  available: boolean;
  is_rented: boolean;
  current_tenant_name: string;
  room_qty: number | null;
  bath_qty: number | null;
  floor: number | null;
  parking_qty: number | null;
  storage_qty: number | null;
  floor_qty: number | null;
  has_balcony: boolean;
  in_condo: boolean;
  condo_id: number | null;
  building_has_lift: boolean;
  building_has_pool: boolean;
  building_has_gym: boolean;
  building_has_laundry: boolean;
  building_has_bbq: boolean;
  has_parking: boolean;
  has_garden: boolean;
  has_patio: boolean;
  has_pool: boolean;
  has_storage: boolean;
  has_bbq: boolean;
  has_terrace: boolean;
  has_laundry: boolean;
  active: boolean;
  images: PropertyImage[];
  /** B4: disponible desde (null mientras está arrendada). */
  available_since: ISODate | null;
  /** B4: contrato vigente, si tiene. */
  current_rental: {
    id: PublicId;
    tenant: PersonRef;
    price_clp: number;
    /** Canon en UF; null si el contrato es en pesos. */
    price_uf: DecimalString | null;
    start_date: ISODate;
    end_date: ISODate | null;
    status: RentalStatus;
  } | null;
  /** Cantidad de contratos (vigentes o no): con alguno, la propiedad no se puede eliminar. */
  rentals_count: number;
  /** Corredor a cargo (plan de la consola, 4.5); null en las anteriores a ese campo. */
  agent: PublicId | null;
  agent_detail: AgentRef | null;
  /** Comisión de administración, en % del arriendo e IVA incluido (liquidaciones, RF08); null si no se cobra. */
  management_fee_percent: DecimalString | null;
  /** Archivada (plan de la consola, 4.6): fuera de las listas y del límite, sin contratos ni ediciones. */
  archived_at: string | null;
  archive_reason: string;
}

/** Alguien del equipo que puede tener propiedades a cargo (api/users/agents/). */
export interface AgentRef {
  id: PublicId;
  full_name: string;
  role: Role;
}

/** Métodos de pago de Rental y Payment (mismas opciones en el backend). */
export type PaymentMethod = "Transferencia" | "Efectivo" | "Cheque" | "Otro";

/** Multa por atraso pactada en el contrato (RF08): % del arriendo por día o monto fijo por cuota. */
export interface LateFeeClause {
  type: "daily" | "fixed";
  value: DecimalString;
  /** Días después del vencimiento en que no se cobra. */
  grace_days: number;
}

/** Un hecho de la historia del contrato (GET api/rentals/:id/history/). */
export interface RentalEvent {
  id: string;
  date: ISODateTime;
  type: "created" | "installments" | "ended" | "reactivated" | "updated" | "paid" | "annulled" | "priced" | "notice";
  title: string;
  detail: string;
  /** Quién lo hizo; "" si fue el sistema. */
  user: string;
}

export interface Rental extends Timestamped, Audited {
  id: PublicId;
  property: PublicId;
  property_detail: {
    id: PublicId;
    street_name: string;
    num1: string;
    /** Depto u oficina; "" si no tiene. */
    num2: string;
    town_name: string;
    landlord: PersonRef | null;
  } | null;
  tenant: PublicId;
  tenant_detail: { id: PublicId; full_name: string; rut: string } | null;
  /** Arriendo mensual en pesos. En un contrato en UF es price_uf a la última UF conocida: cambia cada día. */
  price_clp: number;
  /** El canon se pactó en UF (price_uf). La moneda y el canon son inmutables después de crear el contrato. */
  is_uf: boolean;
  price_uf: DecimalString | null;
  duration_months: number;
  /** Las cuotas vencen este mismo día de cada mes (relativedelta). */
  start_date: ISODate;
  is_prorated: boolean;
  /** Monto de la primera cuota si es prorrateada: en pesos o, en un contrato en UF, en UF. */
  prorated_amount: number | null;
  prorated_uf: DecimalString | null;
  payment_method: PaymentMethod;
  /** Multa por atraso: "" si no se pactó. Es una condición: no cambia después de crear el contrato. */
  late_fee_type: LateFeeClause["type"] | "";
  late_fee_value: DecimalString | null;
  late_fee_grace_days: number;
  active: boolean;
  expiration_notified: boolean;
  /** Término del plazo: inicio + duración en meses (igual que las cuotas). */
  end_date: ISODate;
  /** Día en que se finalizó; null mientras está activo. */
  ended_on: ISODate | null;
  /** Estado con "hoy" en la zona del usuario (B3). */
  status: RentalStatus;
  installments: InstallmentSummary;
  /** Primera cuota vigente sin pagar (puede estar atrasada). */
  next_installment: { id: PublicId; due_date: ISODate; amount: number; estimated: boolean; late_fee_due: number } | null;
  /** Todas las cuotas, de la primera a la última. */
  schedule: ScheduleItem[];
  /** Código que el arrendatario escribe en su transferencia ("NUA-3F9A1C2B"): lo usa la conciliación (RF07). */
  payment_code: string;
}

/** current = vigente; ending = termina en 30 días o menos (o ya terminó y sigue activo). */
export type RentalStatus = "current" | "ending" | "upcoming" | "ended";

export interface InstallmentSummary {
  total: number;
  paid: number;
  /** De las pagadas, cuántas después del vencimiento. */
  paid_late: number;
  overdue: number;
  pending: number;
  /** Sin pagar y con vencimiento desde la finalización del contrato: no se cobran. */
  voided: number;
}

export interface ScheduleItem {
  id: PublicId;
  due_date: ISODate;
  payment_date: ISODate | null;
  amount: number;
  /** Monto en UF; null en los contratos en pesos. */
  amount_uf: DecimalString | null;
  /** En UF y sin vencer: los pesos son una estimación con la última UF. */
  estimated: boolean;
  voided: boolean;
  /** Multa cobrada con el pago. */
  late_fee: number;
  /** Multa que lleva hoy si está atrasada y sin pagar. */
  late_fee_due: number;
}

/** GET api/rentals/summary/?search= : cantidad y suma mensual por estado. */
export interface RentalSummary {
  active: { count: number; monthly: number };
  ending: { count: number; monthly: number };
  upcoming: { count: number; monthly: number; next_start: ISODate | null };
  ended: { count: number; monthly: number };
  all: { count: number; monthly: number };
}

export interface Payment extends Timestamped {
  id: PublicId;
  rental: PublicId;
  due_date: ISODate;
  /** null mientras no se registra el pago; con valor, el pago ya no se puede borrar. */
  payment_date: ISODate | null;
  /** Siempre en pesos: en un contrato en UF, amount_uf por uf_value (la UF del día uf_date). */
  amount: number;
  amount_uf: DecimalString | null;
  uf_value: DecimalString | null;
  uf_date: ISODate | null;
  /** En UF y sin vencer: el monto se fija con la UF del vencimiento o, si se paga antes, con la de ese día. */
  estimated: boolean;
  payment_method: PaymentMethod | null;
  /** Multa por atraso cobrada con el pago (aparte de amount) y la que correspondía y no se cobró. */
  late_fee: number;
  late_fee_waived: number;
  /** Multa que lleva hoy si está atrasada y sin pagar. */
  late_fee_due: number;
  /** Sin pagar y con vencimiento desde la finalización del contrato: no se cobra. */
  voided: boolean;
  /** Número de la cuota en su contrato (1, 2, …). */
  number: number | null;
  rental_detail: {
    id: PublicId;
    active: boolean;
    ended_on: ISODate | null;
    duration_months: number;
    payment_method: PaymentMethod;
    late_fee: LateFeeClause | null;
    property: PropertyRef;
    tenant: PersonRef;
  };
}

/** Valores guardados de Expense.category ("Impuestos" se muestra como "Contribuciones"). */
export type ExpenseCategory = "Mantenimiento" | "Reparación" | "Impuestos" | "Seguros" | "Otros";

export interface Expense extends Timestamped {
  id: PublicId;
  property: PublicId;
  property_name: string;
  description: string;
  category: ExpenseCategory;
  amount: number;
  date: ISODate;
  /** Imagen de la boleta o factura (URL), si se adjuntó. */
  invoice_image: string | null;
  /** B6: dirección, comuna y propietario de la propiedad. */
  property_detail: PropertyRef & { landlord: PersonRef | null };
}

// ── Documentos emitidos (RF08, api/documents/) ───────────────────────────────────────────────

/** Comprobante de pago o liquidación: una vez emitido no cambia; solo se anula. */
export interface IssuedDocument {
  id: PublicId;
  kind: "receipt" | "settlement";
  number: number;
  /** "C-000001" o "L-000001": correlativo por corredora y tipo. */
  code: string;
  payment: PublicId | null;
  landlord: PublicId | null;
  /** Mes liquidado (AAAA-MM); null en un comprobante. */
  month: string | null;
  total: number;
  created_at: ISODateTime;
  issued_by_name: string;
  void: { reason: string; created_at: ISODateTime; by: string } | null;
  /** SHA-256 del contenido, y si el guardado sigue siendo el que se emitió. */
  content_hash: string;
  intact: boolean;
}

/** GET api/documents/preview/?landlord=&month= */
export interface SettlementPreview {
  month: string;
  payments: {
    property: string;
    tenant: string;
    installment: string;
    date: ISODate;
    rent: number;
    late_fee: number;
    commission: number;
    commission_percent: DecimalString;
  }[];
  expenses: { property: string; date: ISODate; category: string; description: string; amount: number }[];
  totals: { rent: number; late_fees: number; commission: number; expenses: number };
  total: number;
  account: { bank: string; type: string; last_digits: string };
  /** Por qué no se puede emitir (ya está liquidado, el mes no empieza), o null. */
  blocked: string | null;
}

// ── Conciliación por cartola (RF07, api/bank-statements/ y api/bank-movements/) ───────────────

/** Regla con que se sugirió (o concilió) un abono; `manual` es una asignación a mano. */
export type MatchRule = "code" | "rut" | "amount" | "manual";

/** Estado de un abono: las sugerencias se calculan en vivo con las cuotas pendientes. */
export type MovementStatus = "suggested" | "unmatched" | "reconciled" | "discarded";

/** Una cuota en la conciliación. */
export interface ReconciliationInstallment {
  id: PublicId;
  due_date: ISODate;
  amount: number;
  /** Multa por atraso que incluye el abono. */
  late_fee: number;
  payment_date: ISODate | null;
  rental: { id: PublicId; payment_code: string };
  tenant: PersonRef;
  property: PropertyRef;
}

/** Una lectura posible de un abono: una cuota o varias seguidas de un contrato. */
export interface Suggestion {
  rule: MatchRule;
  total: number;
  installments: ReconciliationInstallment[];
}

export interface StatementCounts {
  suggested: number;
  unmatched: number;
  reconciled: number;
  discarded: number;
  /** Sugerencias únicas por código o RUT: las que "Confirmar las exactas" confirma de una vez. */
  exact: number;
}

export interface BankStatement {
  id: PublicId;
  original_name: string;
  file: string;
  file_size: number;
  first_date: ISODate | null;
  last_date: ISODate | null;
  movements_count: number;
  debits_skipped: number;
  duplicates_skipped: number;
  row_errors: { row: number; message: string }[];
  row_errors_count: number;
  created_at: ISODateTime;
  created_by: PublicId | null;
  created_by_name: string;
  counts: StatementCounts;
}

export interface BankMovement {
  id: PublicId;
  statement: PublicId;
  /** Fila en el archivo (la primera es la 1). */
  row: number;
  date: ISODate;
  amount: number;
  description: string;
  rut: string;
  reference: string;
  status: MovementStatus;
  /** Regla con que se concilió ("" mientras está por conciliar). */
  rule: MatchRule | "";
  exact: boolean;
  suggestions: Suggestion[];
  /** Cuotas que pagó (conciliado). */
  payments: ReconciliationInstallment[];
  reconciled_at: ISODateTime | null;
  reconciled_by_name: string;
}

// ── Resumen (DashboardViewSet, GET api/dashboard-stats/) ──────────────────────────────────────

/** Persona en una respuesta resumida (properties/dashboard.py). */
export interface PersonRef {
  id: PublicId;
  full_name: string;
}

/** Propiedad en una respuesta resumida: calle y número, depto u oficina aparte ("" si no hay). */
export interface PropertyRef {
  id: PublicId;
  address: string;
  unit: string;
  town: string;
}

/** Cuota del mes sin pagar. */
export interface Receivable {
  id: PublicId;
  rental_id: PublicId;
  due_date: ISODate;
  amount: number;
  /** Cuota en UF sin vencer: el monto todavía puede cambiar. */
  estimated: boolean;
  /** Venció antes de hoy. */
  overdue: boolean;
  /** Multa que lleva hoy según el contrato. */
  late_fee_due: number;
  property: PropertyRef;
  tenant: PersonRef;
  /** B7: nivel de la evaluación del contrato o, si no hay, la última del arrendatario. */
  risk_level: RiskAssessment["level"] | null;
}

/** Grupo de pendientes: el total y los primeros cinco. */
export interface PendingGroup<T> {
  count: number;
  items: T[];
}

export interface DashboardPending {
  /** Contratos vigentes que terminan en 30 días o menos (o ya terminaron sin finalizarse). */
  ending_rentals: PendingGroup<{ rental_id: PublicId; end_date: ISODate; property: PropertyRef; tenant: PersonRef }>;
  /** Propiedades disponibles, la que lleva más tiempo primero. */
  available_properties: PendingGroup<{ property: PropertyRef; available_since: ISODate; days: number }>;
  /** Todas las cuotas vencidas sin pagar, también de meses anteriores. */
  overdue: { count: number; amount: number; previous_months_count: number; previous_months_amount: number };
  /** Contratos vigentes que todavía no comienzan. */
  upcoming_rentals: PendingGroup<{
    rental_id: PublicId;
    start_date: ISODate;
    first_amount: number | null;
    property: PropertyRef;
    tenant: PersonRef;
  }>;
}

export type Movement =
  | {
      type: "payment";
      date: ISODate;
      amount: number;
      rental_id: PublicId;
      payment_method: PaymentMethod | "";
      property: PropertyRef;
      tenant: PersonRef;
    }
  | { type: "expense"; date: ISODate; amount: number; description: string; category: ExpenseCategory; property: PropertyRef }
  | {
      type: "rental";
      date: ISODate;
      amount: null;
      rental_id: PublicId;
      start_date: ISODate;
      duration_months: number;
      property: PropertyRef;
      tenant: PersonRef;
    };

export interface DashboardStats {
  kpis: {
    total_properties: number;
    rented_properties: number;
    available_properties: number;
    /** Porcentaje con un decimal, p. ej. 87.5. */
    occupancy_rate: number;
    total_tenants: number;
    total_landlords: number;
    monthly_collection_rate: number;
    total_collected: number;
    total_expected: number;
    cash_received: number;
    /** UF de hoy (mindicador.cl, caché diaria); null si la API externa no respondió. */
    uf_value: number | null;
  };
  /** Últimos 12 meses: esperado por fecha de vencimiento, recaudado por fecha de pago. */
  cashflow_chart: { period: string; month: string; expected: number; collected: number }[];
  occupancy_chart: { name: "Arrendadas" | "Disponibles"; value: number }[];
  payment_status_chart: { name: "Pagados" | "Pendientes" | "Vencidos"; value: number; amount: number }[];
  collection_alert: {
    type: "warning" | "info" | "success";
    title: string;
    count: number;
    amount: number;
    message: string;
    next_due_date: string | null;
    has_issues: boolean;
  };
  /** Cuotas del mes sin pagar, de la que vence primero a la última. */
  receivables: Receivable[];
  pending: DashboardPending;
  /** Pagos, gastos y contratos firmados este mes; los ocho más recientes. */
  movements: Movement[];
  /** "Hoy" con el que se calcularon los datos, en la zona del usuario. */
  today: ISODate;
  timezone: string;
  /** Corredor a cargo por el que se filtró (?agent=); null, toda la cartera visible. */
  agent: PublicId | null;
}

/**
 * GET api/uf/. Si ninguna fuente respondió, `value` es el último valor guardado, `stale` es true y
 * `value_date` es el día de ese valor. `value` es null solo si nunca se obtuvo una UF.
 */
export interface UfValue {
  date: ISODate;
  value: number | null;
  value_date?: ISODate | null;
  stale?: boolean;
}

// ── Cuentas (accounts) ────────────────────────────────────────────────────────────────────────

export type Role = "MASTER" | "ADMIN" | "SUPERUSER" | "USER" | "GUEST";

interface AccountBase {
  id: PublicId;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  /** Zona horaria IANA, p. ej. "America/Santiago". */
  timezone: string;
  /** Último ingreso (B8), en la zona de quien consulta; null si nunca ha entrado. */
  last_login: string | null;
  /** Superusuario de Django: tiene el alcance de Master (dentro de su corredora) sea cual sea su rol. */
  is_superuser: boolean;
  /** RUT de la persona, único dentro de su corredora ("" si no se ha registrado). */
  rut: string;
}

/** Lo que el rol deja hacer en Configuración (mismas reglas que accounts/permissions.py). */
export interface ProfilePermissions {
  manage_users: boolean;
  manage_catalogs: boolean;
  /** Editar los datos de la corredora (titular y administradores). */
  manage_organization: boolean;
  /** Roles que puede asignar a otros, de mayor a menor rango (nunca el de titular: se transfiere). */
  assignable_roles: Role[];
  /** Solo el titular de una persona jurídica. */
  transfer_ownership: boolean;
  /** Reasignar el corredor a cargo: titular, administradores y supervisores. */
  assign_agents: boolean;
  /** Crear y editar en la cartera: todos menos el Invitado. */
  write_portfolio: boolean;
  /** Con "solo las propias", el Corredor ve solo lo que tiene a su cargo. */
  see_all_properties: boolean;
  /** Plan y uso (Configuración): titular y administradores. */
  view_plan: boolean;
}

/** Estado de la suscripción; `trial_expired` es una prueba vencida (solo lectura hasta que Nua actúe). */
export type SubscriptionStatus = "trial" | "active" | "past_due" | "suspended" | "cancelled" | "trial_expired";

/** Acceso de la corredora según su suscripción: suspendida o con la prueba vencida, solo lectura. */
export type OrganizationAccess = "full" | "read_only";

export interface SubscriptionSummary {
  status: SubscriptionStatus;
  trial_ends_at: ISODate | null;
  /** Días que quedan de prueba (negativo si ya terminó). */
  trial_days_left: number | null;
  next_billing_date: ISODate | null;
  /** Desde cuándo está en el estado actual. */
  status_since: ISODate | null;
  plan: {
    code: string;
    name: string;
    includes_risk: boolean;
    /** Solo para el titular y los administradores. */
    price_uf: string | null;
  };
}

/** Límites efectivos (el ajuste de Nua o el del plan); null es sin límite. */
export interface OrganizationLimits {
  properties: number | null;
  users: number | null;
  storage_mb: number | null;
}

export interface OrganizationUsageSummary {
  /** Propiedades no archivadas: las que cuentan para el límite. */
  properties: number;
  archived_properties: number;
  users: number;
  storage_bytes: number;
}

/** La corredora de la persona: cabecera, menú de cuenta, avisos y límites del plan. */
export interface OrganizationSummary {
  id: PublicId;
  kind: OrganizationKind;
  display_name: string;
  property_access: PropertyAccess;
  access: OrganizationAccess;
  /** Por qué la cuenta está en solo lectura (null con acceso completo). */
  read_only_reason: string | null;
  customer_since: ISODate;
  /** null en una corredora sin suscripción (acceso completo y sin límites). */
  subscription: SubscriptionSummary | null;
  features: { risk: boolean };
  limits: OrganizationLimits;
  usage: OrganizationUsageSummary;
}

/** Qué propiedades ve un Corredor: todas, o solo las que tiene a su cargo. */
export type PropertyAccess = "all" | "assigned";

/** Perfil propio (GET/PATCH api/users/me/): usuario, rol y último acceso son de solo lectura. */
export interface Profile extends AccountBase {
  permissions: ProfilePermissions;
  organization: OrganizationSummary | null;
}

// ── Corredora (organizations) ─────────────────────────────────────────────────────────────────

export type OrganizationKind = "natural" | "legal";

/**
 * Datos de la corredora (GET/PATCH api/organization/). El tipo, el RUT y el nombre legal son de
 * solo lectura: los corrige el equipo de Nua. El resto lo editan el titular y los administradores.
 */
export interface Organization {
  id: PublicId;
  kind: OrganizationKind;
  kind_display: string;
  rut: string;
  /** Razón social, o nombres y apellidos en persona natural. */
  legal_display: string;
  display_name: string;
  first_names: string;
  last_names: string;
  legal_name: string;
  legal_representative_name: string;
  legal_representative_rut: string;
  business_activity: string;
  street: string;
  street_number: string;
  unit: string;
  town: number;
  town_detail: { id: number; name: string; region: { id: number; name: string } | null };
  phone: string;
  email: string;
  billing_email: string;
  timezone: string;
  logo: string | null;
  bank: number | null;
  bank_account_type: number | null;
  bank_account_number: string;
  property_access: PropertyAccess;
  /** Avisos de pago por correo (RF12): a los arrendatarios antes de vencer y al corredor por las atrasadas. */
  remind_tenants: boolean;
  notify_overdue: boolean;
  /** Propiedades sin corredor a cargo: con "solo las propias", solo las ven quienes ven todo. */
  unassigned_properties: number;
  created_at: ISODateTime;
}

/** Usuario visto por un administrador (api/users/, Equipo). La contraseña solo se envía, nunca llega. */
export interface User extends AccountBase {
  /** Si quien consulta puede editarlo o eliminarlo (can_manage_target); nunca la cuenta propia. */
  manageable: boolean;
  /** Propiedades a su cargo: con alguna, no se puede eliminar la cuenta. */
  assigned_properties: number;
}

/** Alta o edición de un usuario en Equipo. Se ingresa con el correo; el usuario lo arma el backend. */
export interface UserInput {
  email: string;
  rut?: string;
  first_name: string;
  last_name: string;
  role?: Role;
  timezone: string;
  /** Inicial al crear; al editar, solo si se restablece. */
  password?: string;
}

// ── Riesgo (ml) ───────────────────────────────────────────────────────────────────────────────

export type { ScoringInput, ScoringResult, ScoringOptions, RiskFactor } from "../services/scoringService";
import type { RiskFactor, ScoringInput } from "../services/scoringService";

/** B7: evaluación de riesgo guardada (GET api/risk-assessments/?person=&rental=). */
export interface RiskAssessment {
  id: PublicId;
  /** Arrendatario evaluado; null si se guardó como postulante sin ficha. */
  person: PublicId | null;
  person_detail: PersonRef | null;
  rental: PublicId | null;
  inputs: ScoringInput;
  /** 0 a 100: más alto, menos riesgo. */
  score: number;
  probability: number;
  level: "Bajo" | "Medio" | "Alto";
  /** Arriendo / sueldo líquido (0,41 = 41 %). */
  rent_to_income: number;
  factors: RiskFactor[];
  recommendation: string;
  model_version: string;
  created_at: ISODateTime;
  created_by: PublicId | null;
}
