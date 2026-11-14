/** Tipos de la API de la consola (api/backoffice/, backend/backoffice/). */
import type { ISODate, OrganizationKind } from "../types/api";

export type PlatformRole = "OWNER" | "OPERATOR" | "VIEWER";
export type EffectiveStatus = "trial" | "active" | "past_due" | "suspended" | "cancelled" | "trial_expired" | "none";

export interface StaffPermissions {
  write: boolean;
  manage_plans: boolean;
  manage_staff: boolean;
  view_full_rut: boolean;
}

export interface StaffProfile {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  platform_role: PlatformRole;
  timezone: string;
  last_login: string | null;
  mfa_enabled: boolean;
  recovery_codes_left: number;
  permissions: StaffPermissions;
}

export interface PlanRef {
  id: number;
  code: string;
  name: string;
  price_uf: string;
  includes_risk: boolean;
}

export interface Plan extends PlanRef {
  organization_kind: OrganizationKind;
  max_properties: number | null;
  max_users: number | null;
  max_storage_mb: number | null;
  is_offered: boolean;
  subscriptions_count: number;
}

export interface SubscriptionInfo {
  status: Exclude<EffectiveStatus, "trial_expired" | "none">;
  effective_status: EffectiveStatus;
  plan: PlanRef;
  trial_ends_at: ISODate | null;
  next_billing_date: ISODate | null;
  status_changed_at?: string | null;
  suspended_at?: string | null;
  cancelled_at?: string | null;
  status_reason?: string;
}

export interface UsageInfo {
  active_properties: number;
  archived_properties: number;
  current_rentals: number;
  users: number;
  active_users_30d: number;
  storage_bytes: number;
  last_activity: string | null;
  computed_at: string;
}

export interface LimitsInfo {
  properties: number | null;
  users: number | null;
  storage_mb: number | null;
  adjusted: { max_properties: number | null; max_users: number | null; max_storage_mb: number | null };
  plan: { max_properties: number | null; max_users: number | null; max_storage_mb: number | null } | null;
}

export interface OrganizationRow {
  id: number;
  kind: OrganizationKind;
  rut: string;
  display_name: string;
  legal_display: string;
  subscription: SubscriptionInfo | null;
  usage: UsageInfo | null;
  limits: LimitsInfo;
  created_at: string;
}

export interface OrganizationDetail extends OrganizationRow {
  first_names: string;
  last_names: string;
  legal_name: string;
  business_activity: string;
  legal_representative_name: string;
  legal_representative_rut: string;
  street: string;
  street_number: string;
  unit: string;
  town: number;
  town_detail: { id: number; name: string; region: string | null };
  phone: string;
  email: string;
  billing_email: string;
  timezone: string;
  property_access: "all" | "assigned";
  titular: { id: number; full_name: string; email: string; last_login: string | null; activated: boolean } | null;
  /** Cuándo se suprimieron sus datos tras cancelar (manage.py purge_organization). */
  purged_at?: string | null;
  /** Solo en la respuesta del alta: el enlace de activación del titular, que se muestra una vez. */
  titular_link?: OneTimeLink;
  /** Solo al ajustar límites: avisos si quedan bajo el uso. */
  warnings?: string[];
}

export interface OneTimeLink {
  activation_link: string;
  expires_at: string | null;
  sent_to: string;
}

export interface TeamMember {
  id: number;
  full_name: string;
  email: string;
  role: "MASTER" | "ADMIN" | "SUPERUSER" | "USER" | "GUEST";
  is_active: boolean;
  last_login: string | null;
  activated: boolean;
}

export interface AuditEntry {
  id: number;
  created_at: string;
  actor: { id: number; email: string; full_name: string } | null;
  actor_role: PlatformRole | "";
  action: string;
  organization: { id: number; display_name: string } | null;
  target_type: string;
  target_id: string;
  changes: Record<string, unknown>;
  reason: string;
  verification: string;
  ip: string | null;
}

export interface StaffMember {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  platform_role: PlatformRole;
  is_active: boolean;
  last_login: string | null;
  mfa_enabled: boolean;
}

export type AttentionKind =
  | "trial_ending"
  | "trial_expired"
  | "past_due"
  | "suspended"
  | "property_limit"
  | "user_limit"
  | "inactive";

export interface AttentionItem {
  organization: { id: number; display_name: string; kind: OrganizationKind; rut: string; plan: string | null };
  kind: AttentionKind;
  date?: string | null;
  used?: number;
  limit?: number;
  full?: boolean;
}

export interface Summary {
  today: ISODate;
  organizations: { total: number; by_kind: Partial<Record<OrganizationKind, number>>; by_status: Partial<Record<EffectiveStatus, number>>; cancelled: number };
  mrr_uf: { active: string; past_due: string; trial: string };
  new_this_month: { id: number; display_name: string }[];
  totals: { properties: number; users: number };
  by_plan: { id: number; name: string; is_offered: boolean; subscriptions: number }[];
  attention: AttentionItem[];
  recent_activity: AuditEntry[];
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type SubscriptionAction =
  | "change-plan"
  | "extend-trial"
  | "mark-past-due"
  | "mark-paid"
  | "suspend"
  | "reactivate"
  | "cancel";
