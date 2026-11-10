/**
 * Funciones que esperan un cambio del backend. "Datos de la empresa" necesita el modelo de
 * organización (B10, multi-tenancy): hasta entonces se muestra solo con VITE_FEATURE_COMPANY=1.
 */
export const FEATURES = {
  companySettings: import.meta.env.VITE_FEATURE_COMPANY === "1",
};
