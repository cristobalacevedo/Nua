/**
 * Tipos de las respuestas de la API, según los serializers del backend:
 *   backend/properties/serializers.py, backend/people/serializers.py,
 *   backend/accounts/serializers.py, backend/core/serializers.py y DashboardViewSet.
 *
 * Convenciones:
 * - Fechas como texto ISO: ISODate "AAAA-MM-DD", ISODateTime con hora y zona.
 * - Montos en CLP como enteros.
 * - Los DecimalField (UF) llegan como texto ("3150.00"): DRF los serializa así por defecto.
 * - Las FK llegan como id; los nombres vienen en campos *_name / *_detail.
 *
 * Si cambia un serializer, actualiza aquí el tipo correspondiente.
 */

export type ISODate = string;
export type ISODateTime = string;
/** Valor de un DecimalField serializado por DRF, p. ej. "3150.00". */
export type DecimalString = string;

/** Campos de TimeStampedModel (core/models_base.py). */
export interface Timestamped {
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Campos de auditoría de quien creó o modificó el registro (id de usuario). */
export interface Audited {
  created_by: number | null;
  updated_by: number | null;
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
  id: number;
  name: string;
}

export type NotificationType = "payment_due" | "rental_expiring" | "system";

export interface Notification extends Timestamped {
  id: number;
  user: number;
  title: string;
  message: string;
  type: NotificationType;
  is_read: boolean;
  link: string | null;
}

// ── Personas (people) ─────────────────────────────────────────────────────────────────────────

export type PersonType = "landlord" | "tenant" | "broker" | "doorman" | "admin";

export interface Person extends Timestamped, Audited {
  id: number;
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
}

// ── Propiedades, contratos, pagos y gastos (properties) ───────────────────────────────────────

export interface PropertyImage {
  id: number;
  image: string;
  is_main: boolean;
  created_at: ISODateTime;
}

export interface Property extends Timestamped, Audited {
  id: number;
  street_name: string;
  num1: string;
  num2: string | null;
  town: number;
  town_name: string;
  town_detail: { id: number; name: string; region: number | null } | null;
  landlord: number;
  landlord_name: string;
  property_type: number;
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
}

/** Métodos de pago de Rental y Payment (mismas opciones en el backend). */
export type PaymentMethod = "Transferencia" | "Efectivo" | "Cheque" | "Otro";

export interface Rental extends Timestamped, Audited {
  id: number;
  property: number;
  property_detail: { id: number; street_name: string; num1: string; town_name: string } | null;
  tenant: number;
  tenant_detail: { id: number; full_name: string; rut: string } | null;
  /** Arriendo mensual. Inmutable después de crear el contrato. */
  price_clp: number;
  duration_months: number;
  /** Las cuotas vencen este mismo día de cada mes (relativedelta). */
  start_date: ISODate;
  is_prorated: boolean;
  /** Monto de la primera cuota si es prorrateada. */
  prorated_amount: number | null;
  payment_method: PaymentMethod;
  active: boolean;
  expiration_notified: boolean;
}

export interface Payment extends Timestamped {
  id: number;
  rental: number;
  due_date: ISODate;
  /** null mientras no se registra el pago; con valor, el pago ya no se puede borrar. */
  payment_date: ISODate | null;
  amount: number;
  payment_method: PaymentMethod | null;
  receipt_pdf: string | null;
}

/** Valores guardados de Expense.category ("Impuestos" se muestra como "Contribuciones"). */
export type ExpenseCategory = "Mantenimiento" | "Reparación" | "Impuestos" | "Seguros" | "Otros";

export interface Expense extends Timestamped {
  id: number;
  property: number;
  property_name: string;
  description: string;
  category: ExpenseCategory;
  amount: number;
  date: ISODate;
  invoice_image: string | null;
}

// ── Resumen (DashboardViewSet, GET api/dashboard-stats/) ──────────────────────────────────────

export interface DashboardStats {
  kpis: {
    total_properties: number;
    /** Porcentaje con un decimal, p. ej. 87.5. */
    occupancy_rate: number;
    total_tenants: number;
    monthly_collection_rate: number;
    total_collected: number;
    total_expected: number;
    cash_received: number;
    /** Hoy siempre 0: el valor de la UF todavía no se calcula en el backend. */
    uf_value: number;
  };
  /** Últimos meses: esperado por fecha de vencimiento, recaudado por fecha de pago. */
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
  /** "Hoy" con el que se calcularon los datos, en la zona del usuario. */
  today: ISODate;
  timezone: string;
}

// ── Cuentas (accounts) ────────────────────────────────────────────────────────────────────────

export type Role = "MASTER" | "ADMIN" | "SUPERUSER" | "USER" | "GUEST";

/** Perfil propio (GET/PATCH api/users/me/): usuario y rol son de solo lectura. */
export interface Profile {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  /** Zona horaria IANA, p. ej. "America/Santiago". */
  timezone: string;
}

/** Usuario visto por un administrador (api/users/). La contraseña solo se envía, nunca llega. */
export type User = Profile;

// ── Riesgo (ml) ───────────────────────────────────────────────────────────────────────────────

export type { ScoringInput, ScoringResult, ScoringOptions, RiskFactor } from "../services/scoringService";
