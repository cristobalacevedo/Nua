/** Datos de prueba de la consola (respuestas de api/backoffice/). */
import type {
  AuditEntry,
  OrganizationDetail,
  Plan,
  PlatformRole,
  StaffMember,
  StaffProfile,
  Summary,
  TeamMember,
} from "../types";

export function makeStaffProfile(role: PlatformRole = "OPERATOR", overrides: Partial<StaffProfile> = {}): StaffProfile {
  return {
    id: 1,
    email: "operadora@nua.cl",
    first_name: "Paula",
    last_name: "Rojas",
    platform_role: role,
    timezone: "America/Santiago",
    last_login: "2026-11-13T12:00:00Z",
    mfa_enabled: true,
    recovery_codes_left: 8,
    permissions: {
      write: role !== "VIEWER",
      manage_plans: role === "OWNER",
      manage_staff: role === "OWNER",
      view_full_rut: role !== "VIEWER",
    },
    ...overrides,
  };
}

export function makePlan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: 1,
    code: "corredora-pro",
    name: "Corredora Pro",
    price_uf: "2.50",
    includes_risk: true,
    organization_kind: "legal",
    max_properties: 150,
    max_users: 6,
    max_storage_mb: 10240,
    is_offered: true,
    subscriptions_count: 3,
    ...overrides,
  };
}

export const PLANS: Plan[] = [
  makePlan(),
  makePlan({ id: 2, code: "corredora-mini", name: "Corredora Mini", price_uf: "1.00", max_properties: 30, max_users: 2, subscriptions_count: 0 }),
  makePlan({
    id: 3,
    code: "independiente",
    name: "Independiente",
    organization_kind: "natural",
    price_uf: "0.80",
    max_properties: 25,
    max_users: null,
    includes_risk: false,
    subscriptions_count: 1,
  }),
];

export const REGIONS = [{ id: 13, name: "Región Metropolitana de Santiago", towns: [{ id: 131, name: "Providencia" }] }];

export function makeOrganization(overrides: Partial<OrganizationDetail> = {}): OrganizationDetail {
  return {
    id: 7,
    kind: "legal",
    rut: "77.111.222-6",
    display_name: "Fuentes Propiedades",
    legal_display: "Fuentes Propiedades SpA",
    first_names: "",
    last_names: "",
    legal_name: "Fuentes Propiedades SpA",
    business_activity: "Corretaje de propiedades",
    legal_representative_name: "Carla Fuentes",
    legal_representative_rut: "12.345.678-5",
    street: "Av. Providencia",
    street_number: "1208",
    unit: "",
    town: 131,
    town_detail: { id: 131, name: "Providencia", region: "Región Metropolitana de Santiago" },
    phone: "+56 2 2345 6789",
    email: "contacto@fuentes.cl",
    billing_email: "",
    timezone: "America/Santiago",
    property_access: "all",
    subscription: {
      status: "past_due",
      effective_status: "past_due",
      plan: { id: 1, code: "corredora-pro", name: "Corredora Pro", price_uf: "2.50", includes_risk: true },
      trial_ends_at: null,
      next_billing_date: null,
      status_changed_at: "2026-11-02T13:00:00Z",
      status_reason: "No pagó la cuota de octubre",
    },
    usage: {
      active_properties: 48,
      archived_properties: 3,
      current_rentals: 31,
      users: 4,
      active_users_30d: 3,
      storage_bytes: 512 * 1024 * 1024,
      last_activity: "2026-11-12T15:30:00Z",
      computed_at: "2026-11-13T09:00:00Z",
    },
    limits: {
      properties: 150,
      users: 6,
      storage_mb: 10240,
      adjusted: { max_properties: null, max_users: null, max_storage_mb: null },
      plan: { max_properties: 150, max_users: 6, max_storage_mb: 10240 },
    },
    titular: { id: 21, full_name: "Carla Fuentes", email: "carla@fuentes.cl", last_login: "2026-11-12T15:30:00Z", activated: true },
    created_at: "2026-06-01T12:00:00Z",
    ...overrides,
  };
}

export const TEAM: TeamMember[] = [
  { id: 21, full_name: "Carla Fuentes", email: "carla@fuentes.cl", role: "MASTER", is_active: true, last_login: null, activated: true },
  { id: 22, full_name: "Luis Soto", email: "luis@fuentes.cl", role: "USER", is_active: true, last_login: null, activated: true },
];

export function makeAuditEntry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: 100,
    created_at: "2026-11-12T14:00:00Z",
    actor: { id: 1, email: "operadora@nua.cl", full_name: "Paula Rojas" },
    actor_role: "OPERATOR",
    action: "subscription.mark_past_due",
    organization: { id: 7, display_name: "Fuentes Propiedades" },
    target_type: "organization",
    target_id: "7",
    changes: { status: { before: "active", after: "past_due" } },
    reason: "No pagó la cuota de octubre",
    verification: "",
    ip: "10.0.0.1",
    ...overrides,
  };
}

export function makeSummary(overrides: Partial<Summary> = {}): Summary {
  return {
    today: "2026-11-13",
    organizations: { total: 3, by_kind: { natural: 1, legal: 2 }, by_status: { active: 1, trial: 1, past_due: 1 }, cancelled: 1 },
    mrr_uf: { active: "2.50", past_due: "2.50", trial: "0.80" },
    new_this_month: [{ id: 9, display_name: "Marcela Tapia Propiedades" }],
    totals: { properties: 73, users: 6 },
    by_plan: [
      { id: 1, name: "Corredora Pro", is_offered: true, subscriptions: 2 },
      { id: 3, name: "Independiente", is_offered: true, subscriptions: 1 },
    ],
    attention: [
      {
        organization: { id: 7, display_name: "Fuentes Propiedades", kind: "legal", rut: "77.111.222-6", plan: "Corredora Pro" },
        kind: "past_due",
        date: "2026-11-02",
      },
      {
        organization: { id: 9, display_name: "Marcela Tapia Propiedades", kind: "natural", rut: "13.•••.•••-9", plan: "Independiente" },
        kind: "trial_ending",
        date: "2026-11-16",
      },
    ],
    recent_activity: [makeAuditEntry()],
    ...overrides,
  };
}

export function makeStaffMember(overrides: Partial<StaffMember> = {}): StaffMember {
  return {
    id: 1,
    email: "owner@nua.cl",
    first_name: "Cristóbal",
    last_name: "Acevedo",
    platform_role: "OWNER",
    is_active: true,
    last_login: null,
    mfa_enabled: true,
    ...overrides,
  };
}
