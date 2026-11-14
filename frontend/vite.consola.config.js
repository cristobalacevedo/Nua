/**
 * Consola de plataforma (anexos/plan-consola-plataforma.md, sección 4.12): otra entrada de Vite, en otro
 * origen (puerto 5175 en desarrollo; subdominio "consola." en producción), para que el almacenamiento del
 * navegador quede separado del de la app de la corredora. Reutiliza el kit, los tokens, las fuentes y las
 * utilidades de src/ con imports relativos; su código vive en src/backoffice/.
 *
 *   npx vite --config vite.consola.config.js            (desarrollo, http://localhost:5175)
 *   npx vite build --config vite.consola.config.js      (build en dist-consola/)
 */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const here = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [react()],
  root: `${here}consola`,
  // Variables VITE_* y PostCSS/Tailwind desde frontend/, como la app.
  envDir: here,
  // public/ de la app: tema.js (el tema antes del primer render, fuera de línea por la CSP).
  publicDir: `${here}public`,
  server: {
    host: "0.0.0.0",
    port: 5175,
    strictPort: true,
    watch: { usePolling: true },
  },
  preview: { port: 5175 },
  build: {
    outDir: `${here}dist-consola`,
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) return "vendor";
        },
      },
    },
  },
});
