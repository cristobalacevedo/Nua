import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import { useAuthStore } from "../store/useAuthStore";
import type { AgentRef, Paginated, Profile, PublicId, User, UserInput } from "../types/api";

/**
 * Quiénes pueden tener propiedades a cargo (GET api/users/agents/): las cuentas activas de la
 * corredora que no son invitados. Lo ve todo el equipo (selectores y filtro del Resumen).
 */
export function useAgents({ enabled = true } = {}) {
  return useQuery({
    queryKey: ["agents"],
    queryFn: async () => (await api.get<AgentRef[]>("api/users/agents/")).data,
    staleTime: 5 * 60_000,
    enabled,
  });
}

/** Equipo (GET api/users/): el titular y los administradores ven a todos; el resto, solo su cuenta. */
export function useUsers({ enabled = true } = {}) {
  return useQuery({
    queryKey: ["users"],
    queryFn: async () => (await api.get<Paginated<User>>("api/users/", { params: { page_size: 200 } })).data.results,
    enabled,
  });
}

/** Alta, edición y eliminación de usuarios en Equipo; el backend aplica las reglas de rango. */
export function useUserActions() {
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["users"] });
    queryClient.invalidateQueries({ queryKey: ["agents"] });
  };

  const create = useMutation({
    mutationFn: async (input: UserInput) => (await api.post<User>("api/users/", input)).data,
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...input }: Partial<UserInput> & { id: PublicId }) =>
      (await api.patch<User>(`api/users/${id}/`, input)).data,
    onSuccess: (_user, { id }) => {
      refresh();
      // Editar la cuenta propia desde Equipo también cambia el perfil.
      if (queryClient.getQueryData<Profile>(["me"])?.id === id) queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
  const remove = useMutation({
    mutationFn: async (id: PublicId) => {
      await api.delete(`api/users/${id}/`);
    },
    onSuccess: refresh,
  });
  return { create, update, remove };
}

/** Mi cuenta y Preferencias (PATCH api/users/me/) y Seguridad (POST api/users/change-password/). */
export function useProfileActions() {
  const queryClient = useQueryClient();

  const update = useMutation({
    mutationFn: async (input: Partial<Pick<Profile, "first_name" | "last_name" | "email" | "timezone">>) =>
      (await api.patch<Profile>("api/users/me/", input)).data,
    onSuccess: (profile, input) => {
      queryClient.setQueryData(["me"], profile);
      // La sesión guardada también lleva nombre, correo y zona (cabecera y "hoy" mientras carga el perfil).
      const { user, setUser } = useAuthStore.getState();
      if (user) {
        setUser({
          ...user,
          email: profile.email,
          firstname: profile.first_name,
          lastname: profile.last_name,
          timezone: profile.timezone,
        });
      }
      // Otra zona horaria cambia qué día es "hoy": cuotas vencidas, mes en curso y resumen.
      if (input.timezone) queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "me" });
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });

  const changePassword = useMutation({
    mutationFn: async (input: { current_password: string; new_password: string }) =>
      (await api.post<{ detail: string; access: string; refresh: string }>("api/users/change-password/", input)).data,
    // El cambio cierra las demás sesiones; esta sigue con los tokens nuevos.
    onSuccess: ({ access, refresh }) => {
      if (access) useAuthStore.getState().setTokens({ access, refresh });
    },
  });

  return { update, changePassword };
}
