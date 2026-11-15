import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { Organization, PublicId } from "../types/api";

/** La corredora de la persona conectada (GET api/organization/). */
export function useOrganization() {
  return useQuery({
    queryKey: ["organization"],
    queryFn: async () => (await api.get<Organization>("api/organization/")).data,
    staleTime: 5 * 60_000,
  });
}

/**
 * Editar los datos de la corredora (titular y administradores). El logo va como multipart; el resto,
 * como JSON. Al guardar se refresca también el perfil, que trae el nombre de la corredora.
 */
export function useOrganizationActions() {
  const queryClient = useQueryClient();
  const saved = (organization: Organization) => {
    queryClient.setQueryData(["organization"], organization);
    queryClient.invalidateQueries({ queryKey: ["me"] });
  };
  const update = useMutation({
    mutationFn: async (data: Partial<Organization>) => (await api.patch<Organization>("api/organization/", data)).data,
    onSuccess: saved,
  });
  const uploadLogo = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append("logo", file);
      return (await api.patch<Organization>("api/organization/", form)).data;
    },
    onSuccess: saved,
  });
  return { update, uploadLogo };
}

/** El titular entrega la titularidad (POST api/organization/transfer-ownership/) y pasa a Administrador. */
export function useTransferOwnership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { new_titular: PublicId; password: string }) =>
      (await api.post<{ titular: PublicId; detail: string }>("api/organization/transfer-ownership/", input)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}
