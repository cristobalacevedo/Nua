import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  // Contra un stack real (gunicorn con pocos workers y el hash de contraseñas de Django), ingresar
  // con muchos tests en paralelo puede tardar más de los 5 s por defecto.
  expect: { timeout: 10_000 },
  use: {
    // Por defecto el stack de desarrollo; con E2E_BASE_URL (y E2E_API_URL) se prueba otro entorno,
    // p. ej. docker-compose.prod.yml en http://localhost:8088.
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
