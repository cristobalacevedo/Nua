/// <reference types="vitest" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// @backend: la carpeta backend/ (tablas compartidas y openapi.json para las pruebas). NUA_BACKEND la cambia: Stryker
// corre en una copia de frontend/ (.stryker-tmp) desde donde la ruta relativa ya no llega (stryker.config.mjs).
const backendDir = process.env.NUA_BACKEND ?? fileURLToPath(new URL("../backend", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@backend": backendDir } },
  server: {
    host: '0.0.0.0',
    port: 5173,
    watch: {
      usePolling: true,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    pool: 'threads',
    // Los flujos de los paneles (crear propiedad, contrato, gasto) con user-event tardan 2-4 s; con todos
    // los archivos en paralelo y Docker encendido pasaban los 5 s por defecto y fallaban al azar.
    testTimeout: 15000,
    // `npx vitest run --coverage` (anexos/plan-pruebas-automatizadas.md, sección 9). Se mide la app: la
    // consola (backoffice) queda fuera, igual que en backend/.coveragerc. Los umbrales son el piso medido al
    // terminar la fase P2 (2026-12-08): la cobertura no puede bajar; se suben a medida que avanza el plan.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/__tests__/**',
        'src/test/**',
        'src/setupTests.ts',
        'src/backoffice/**',
        'src/pages/dev/**',
        'src/main.tsx',
        'src/types/**',
        'src/**/*.d.ts',
      ],
      reporter: ['text-summary', 'html', 'json-summary'],
      // Global (piso al cerrar P2) y, desde P6 (sección 9 del plan), utils/ por su cuenta: la lógica de RUT, fechas,
      // cuotas, montos y reglas (medida al cerrar P6: 99,2 % de líneas, 98,6 % de sentencias y 95,4 % de ramas).
      thresholds: {
        lines: 88,
        statements: 87,
        functions: 82,
        branches: 76,
        "src/utils/**": { lines: 98, statements: 98, functions: 100, branches: 95 },
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Las dependencias van en un chunk aparte: cambian menos que la app y quedan en caché
        // entre versiones. Todas se usan al entrar (el login ya usa react-hook-form y zod), así
        // que separarlas más no achica la carga inicial (~135 kB gzip, medido en la fase 8).
        manualChunks(id) {
          if (id.includes("node_modules")) return "vendor";
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
});
