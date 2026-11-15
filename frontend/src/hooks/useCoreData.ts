import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../utils/api';
import type { PropertyType, PublicId } from '../types/api';

export const useBanks = () => {
  return useQuery({
    queryKey: ['banks'],
    queryFn: async () => {
      const { data } = await api.get('/api/banks/');
      return data;
    },
  });
};

export const useBankAccountTypes = () => {
  return useQuery({
    queryKey: ['bank-account-types'],
    queryFn: async () => {
      const { data } = await api.get('/api/bank-account-types/');
      return data;
    },
  });
};

export const useRegions = () => {
  return useQuery({
    queryKey: ['regions'],
    queryFn: async () => {
      const { data } = await api.get('/api/regions/');
      return data;
    },
  });
};

export const usePropertyTypes = () => {
  return useQuery({
    queryKey: ['property-types'],
    queryFn: async () => {
      const { data } = await api.get('/api/property-types/');
      return data;
    },
  });
};

export const useLandlords = () => {
  return useQuery({
    queryKey: ['landlords-all'],
    queryFn: async () => {
      const { data } = await api.get('/api/landlords/?page_size=1000');
      return data.results || data;
    },
  });
};

export const useTowns = (regionId?: number | string | null) => {
  return useQuery({
    queryKey: ['towns', regionId],
    queryFn: async () => {
      let url = '/api/towns/';
      if (regionId) url += `?region=${regionId}`;
      const { data } = await api.get(url);
      return data;
    },
    enabled: !!regionId || regionId === null,
  });
};

/** Catálogos: alta y baja de tipos de propiedad (solo titular y administradores; con propiedades no se borra). */
export const usePropertyTypeActions = () => {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['property-types'] });
  const create = useMutation({
    mutationFn: async (name: string) => (await api.post<PropertyType>('api/property-types/', { name })).data,
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: PublicId) => {
      await api.delete(`api/property-types/${id}/`);
    },
    onSuccess: refresh,
  });
  return { create, remove };
};
