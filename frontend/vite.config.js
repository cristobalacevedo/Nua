/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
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
    // terminar la fase P1 (2026-12-08): la cobertura no puede bajar; se suben a medida que avanza el plan.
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
      thresholds: { lines: 87, statements: 86, functions: 80, branches: 75 },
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
