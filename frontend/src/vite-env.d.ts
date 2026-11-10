/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  /** "1" muestra "Datos de la empresa" en Configuración (espera el modelo de organización, B10). */
  readonly VITE_FEATURE_COMPANY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}