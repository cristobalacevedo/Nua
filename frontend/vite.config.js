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
