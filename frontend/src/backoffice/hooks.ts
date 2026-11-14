/** Consultas y mutaciones de la consola (TanStack Query sobre consoleApi). */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toLocalISODate } from "../utils/dates";
import { consoleApi } from "./api";
import type {
  AuditEntry,
  OrganizationDetail,
  OrganizationRow,
  OneTimeLink,
  Paginated,
  Plan,
  StaffMember,
  StaffProfile,
  SubscriptionAction,
  Summary,
  TeamMember,
} from "./types";

export function useStaffMe({ enabled = true } = {}) {
  return useQuery({
    queryKey: ["console", "me"],
    queryFn: async () => (await consoleApi.get<StaffProfile>("me/")).data,
    staleTime: 60_000,
    enabled,
  });
}

/** "Hoy" en la zona de la persona del staff (como en la app: nunca el día UTC). */
export function useConsoleToday(): string {
  const me = useStaffMe();
  return toLocalISODate(new Date(), me.data?.timezone);
}

export function useSummary() {
  return useQuery({ queryKey: ["console", "summary"], queryFn: async () => (await consoleApi.get<Summary>("summary/")).data });
}

export interface OrganizationFilters {
  search: string;
  kind: string;
  status: string;
  plan: string;
  page: number;
}

export function useOrganizations({ search, kind, status, plan, page }: OrganizationFilters) {
  return useQuery({
    queryKey: ["console", "organizations", { search, kind, status, plan, page }],
    queryFn: async () =>
      (
        await consoleApi.get<Paginated<OrganizationRow>>("organizations/", {
          params: {
            search: search || undefined,
            kind: kind || undefined,
            status: status || undefined,
            plan: plan || undefined,
            page,
          },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

export function useOrganization(id: number | null) {
  return useQuery({
    queryKey: ["console", "organization", id],
    queryFn: async () => (await consoleApi.get<OrganizationDetail>(`organizations/${id}/`)).data,
    enabled: id != null,
  });
}

export function useOrganizationUsers(id: number | null) {
  return useQuery({
    queryKey: ["console", "organization", id, "users"],
    queryFn: async () => (await consoleApi.get<TeamMember[]>(`organizations/${id}/users/`)).data,
    enabled: id != null,
  });
}

/** Acciones sobre una corredora: cada una refresca la ficha, la lista, el Resumen y la auditoría. */
export function useOrganizationActions() {
  const queryClient = useQueryClient();
  const refresh = (organization?: OrganizationDetail) => {
    if (organization) queryClient.setQueryData(["console", "organization", organization.id], organization);
    return Promise.all(
      [["console", "organizations"], ["console", "summary"], ["console", "audit"]].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  };
  const post = <T,>(path: string, body: unknown) => consoleApi.post<T>(path, body).then((r) => r.data);

  const create = useMutation({
    mutationFn: (payload: Record<string, unknown>) => post<OrganizationDetail>("organizations/", payload),
    onSuccess: (org) => refresh(org),
  });
  const update = useMutation({
    mutationFn: ({ id, ...data }: { id: number } & Record<string, unknown>) =>
      consoleApi.patch<OrganizationDetail>(`organizations/${id}/`, data).then((r) => r.data),
    onSuccess: refresh,
  });
  const limits = useMutation({
    mutationFn: ({ id, ...data }: { id: number } & Record<string, unknown>) =>
      consoleApi.patch<OrganizationDetail>(`organizations/${id}/limits/`, data).then((r) => r.data),
    onSuccess: refresh,
  });
  const convert = useMutation({
    mutationFn: ({ id, ...data }: { id: number } & Record<string, unknown>) =>
      post<OrganizationDetail>(`organizations/${id}/convert-to-legal/`, data),
    onSuccess: refresh,
  });
  const transfer = useMutation({
    mutationFn: ({ id, ...data }: { id: number; new_titular: number; reason: string; verification: string }) =>
      post<OrganizationDetail>(`organizations/${id}/transfer-ownership/`, data),
    onSuccess: (org) => {
      queryClient.invalidateQueries({ queryKey: ["console", "organization", org.id, "users"] });
      return refresh(org);
    },
  });
  const subscription = useMutation({
    mutationFn: ({ id, action, ...data }: { id: number; action: SubscriptionAction } & Record<string, unknown>) =>
      post<OrganizationDetail>(`organizations/${id}/subscription/${action}/`, data),
    onSuccess: refresh,
  });
  const refreshUsage = useMutation({
    mutationFn: (id: number) => post<OrganizationDetail>(`organizations/${id}/refresh-usage/`, {}),
    onSuccess: refresh,
  });
  const userOperation = useMutation({
    mutationFn: ({
      id,
      userId,
      operation,
      ...data
    }: {
      id: number;
      userId: number;
      operation: "reset-link" | "deactivate" | "activate";
      reason: string;
      verification?: string;
    }) => post<OneTimeLink | { is_active: boolean }>(`organizations/${id}/users/${userId}/${operation}/`, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["console", "organization", id, "users"] });
      return refresh();
    },
  });
  return { create, update, limits, convert, transfer, subscription, refreshUsage, userOperation };
}

export function usePlans() {
  return useQuery({ queryKey: ["console", "plans"], queryFn: async () => (await consoleApi.get<Plan[]>("plans/")).data });
}

export function usePlanActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["console", "plans"] });
  const create = useMutation({
    mutationFn: (data: Partial<Plan>) => consoleApi.post<Plan>("plans/", data).then((r) => r.data),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: ({ id, ...data }: Partial<Plan> & { id: number }) => consoleApi.patch<Plan>(`plans/${id}/`, data).then((r) => r.data),
    onSuccess: refresh,
  });
  return { create, update };
}

export interface AuditFilters {
  organization: string;
  action: string;
  actor: string;
  from: string;
  to: string;
  page: number;
}

export function useAudit({ organization, action, actor, from, to, page }: AuditFilters) {
  return useQuery({
    queryKey: ["console", "audit", { organization, action, actor, from, to, page }],
    queryFn: async () =>
      (
        await consoleApi.get<Paginated<AuditEntry>>("audit/", {
          params: {
            organization: organization || undefined,
            action__startswith: action || undefined,
            actor: actor || undefined,
            date__gte: from || undefined,
            date__lte: to || undefined,
            page,
          },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

export function useStaff({ enabled = true } = {}) {
  return useQuery({
    queryKey: ["console", "staff"],
    queryFn: async () => (await consoleApi.get<StaffMember[]>("staff/")).data,
    enabled,
  });
}

export function useStaffActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["console", "staff"] });
  const create = useMutation({
    mutationFn: (data: Partial<StaffMember>) =>
      consoleApi.post<StaffMember & { activation_link: string; expires_at: string | null }>("staff/", data).then((r) => r.data),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: ({ id, ...data }: Partial<StaffMember> & { id: number }) =>
      consoleApi.patch<StaffMember>(`staff/${id}/`, data).then((r) => r.data),
    onSuccess: refresh,
  });
  const resetMfa = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      consoleApi.post<StaffMember>(`staff/${id}/reset-mfa/`, { reason }).then((r) => r.data),
    onSuccess: refresh,
  });
  return { create, update, resetMfa };
}

export function useAccountActions() {
  const queryClient = useQueryClient();
  const changePassword = useMutation({
    mutationFn: (data: { current_password: string; new_password: string }) =>
      consoleApi.post<{ detail: string }>("me/change-password/", data).then((r) => r.data),
  });
  const recoveryCodes = useMutation({
    mutationFn: (code: string) => consoleApi.post<{ recovery_codes: string[] }>("me/recovery-codes/", { code }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["console", "me"] }),
  });
  return { changePassword, recoveryCodes };
}

export interface RegionWithTowns {
  id: number;
  name: string;
  towns: { id: number; name: string }[];
}

/** Regiones con sus comunas (api/backoffice/regions/): el domicilio del alta y de la edición. */
export function useRegions({ enabled = true } = {}) {
  return useQuery({
    queryKey: ["console", "regions"],
    queryFn: async () => (await consoleApi.get<RegionWithTowns[]>("regions/")).data,
    staleTime: Infinity,
    enabled,
  });
}

/** Todas las corredoras por nombre, para elegir una en un filtro (la auditoría). */
export function useOrganizationOptions() {
  return useQuery({
    queryKey: ["console", "organizations", "options"],
    queryFn: async () =>
      (
        await consoleApi.get<Paginated<OrganizationRow>>("organizations/", {
          params: { page_size: 200, ordering: "display_name" },
        })
      ).data.results.map((o) => ({ id: o.id, display_name: o.display_name })),
    staleTime: 60_000,
  });
}
