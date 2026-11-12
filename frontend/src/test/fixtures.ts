/** Datos de prueba con la forma de la API (types/api.ts), para los tests de contratos y pagos. */
import type { OrganizationSummary, Payment, Profile, ProfilePermissions, Rental, ScheduleItem } from "../types/api";

export const personRef = (id: number, full_name: string) => ({ id, full_name });
export const placeRef = (id: number, address: string, unit = "", town = "Ñuñoa") => ({ id, address, unit, town });

export function makeRental(overrides: Partial<Rental> = {}): Rental {
  const schedule: ScheduleItem[] = overrides.schedule ?? [
    { id: 1, due_date: "2026-09-03", payment_date: "2026-09-03", amount: 450000, voided: false },
    { id: 2, due_date: "2026-10-03", payment_date: "2026-10-09", amount: 450000, voided: false },
    { id: 3, due_date: "2026-11-03", payment_date: null, amount: 450000, voided: false },
  ];
  return {
    id: 31,
    property: 1,
    tenant: 1,
    price_clp: 450000,
    duration_months: 3,
    start_date: "2026-09-03",
    end_date: "2026-12-03",
    ended_on: null,
    is_prorated: false,
    prorated_amount: null,
    payment_method: "Transferencia",
    active: true,
    expiration_notified: false,
    status: "ending",
    installments: { total: 3, paid: 2, paid_late: 1, overdue: 1, pending: 0, voided: 0 },
    next_installment: { id: 3, due_date: "2026-11-03", amount: 450000 },
    property_detail: {
      id: 1,
      street_name: "Av. Italia",
      num1: "1420",
      num2: "depto 52",
      town_name: "Ñuñoa",
      landlord: personRef(20, "Marta Fuentes"),
    },
    tenant_detail: { id: 1, full_name: "Camila Rojas", rut: "12.345.678-5" },
    created_at: "2026-08-20T10:00:00-04:00",
    updated_at: "2026-08-20T10:00:00-04:00",
    created_by: null,
    updated_by: null,
    ...overrides,
    schedule,
  };
}

export function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 1,
    rental: 31,
    due_date: "2026-11-03",
    payment_date: null,
    amount: 450000,
    payment_method: null,
    receipt_pdf: null,
    voided: false,
    number: 3,
    rental_detail: {
      id: 31,
      active: true,
      ended_on: null,
      duration_months: 12,
      payment_method: "Transferencia",
      property: placeRef(1, "Av. Italia 1420", "depto 52"),
      tenant: personRef(1, "Camila Rojas"),
    },
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

/**
 * Perfil (GET api/users/me/) de alguien de una persona jurídica. Por defecto, una administradora que
 * ve toda la cartera y reasigna propiedades; el rol y los permisos se cambian con overrides.
 */
export function makeProfile(
  overrides: Omit<Partial<Profile>, "permissions"> & { permissions?: Partial<ProfilePermissions> } = {},
): Profile {
  return {
    id: 2,
    username: "ana",
    email: "ana@nua.cl",
    first_name: "Ana",
    last_name: "Pérez",
    role: "ADMIN",
    timezone: "America/Santiago",
    last_login: "2026-11-09T09:00:00-03:00",
    is_superuser: false,
    rut: "15.234.567-4",
    organization: makeOrganizationSummary(),
    ...overrides,
    permissions: {
      manage_users: true,
      manage_catalogs: true,
      manage_organization: true,
      assignable_roles: ["SUPERUSER", "USER", "GUEST"],
      transfer_ownership: false,
      assign_agents: true,
      write_portfolio: true,
      see_all_properties: true,
      view_plan: true,
      ...overrides.permissions,
    },
  };
}

/**
 * La corredora del perfil (me.organization): persona jurídica al día en el plan Corredora, con acceso
 * completo. Para una cuenta suspendida: { access: "read_only", read_only_reason: "…" }.
 */
export function makeOrganizationSummary(overrides: Partial<OrganizationSummary> = {}): OrganizationSummary {
  return {
    id: 1,
    kind: "legal",
    display_name: "Fuentes Propiedades",
    property_access: "all",
    access: "full",
    read_only_reason: null,
    customer_since: "2026-03-02",
    subscription: {
      status: "active",
      trial_ends_at: null,
      trial_days_left: null,
      next_billing_date: "2026-12-10",
      status_since: "2026-03-02",
      plan: { code: "corredora", name: "Corredora", includes_risk: true, price_uf: "2.50" },
    },
    features: { risk: true },
    limits: { properties: 150, users: 6, storage_mb: 10240 },
    usage: { properties: 24, archived_properties: 2, users: 4, storage_bytes: 850 * 1024 * 1024 },
    ...overrides,
  };
}
