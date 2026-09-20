import { useQuery } from '@tanstack/react-query';
import { api } from '../utils/api';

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

export const useTenants = () => {
  return useQuery({
    queryKey: ['tenants-all'],
    queryFn: async () => {
      const { data } = await api.get('/api/tenants/?page_size=1000');
      return data.results || data;
    },
  });
};

export const useProperties = () => {
  return useQuery({
    queryKey: ['properties-all'],
    queryFn: async () => {
      const { data } = await api.get('/api/properties/?page_size=1000');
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
