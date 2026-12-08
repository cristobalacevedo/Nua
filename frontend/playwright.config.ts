import { defineConfig, devices } from '@playwright/test';

// Etiquetas (anexos/plan-pruebas-automatizadas.md, sección 8.1): @smoke (humo), @critical (corren en cada PR)
// y, más adelante, @regresion, @a11y, @movil y @DEF-xx. Solo los críticos: npx playwright test --grep @critical
export default defineConfig({
  testDir: './e2e',
  // Corredora propia de cada corrida con una cuenta por rol (manage.py e2e_setup); E2E_SETUP=off lo apaga.
  globalSetup: './e2e/global-setup.mjs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'html',
  // Contra un stack real (gunicorn con pocos workers y el hash de contraseñas de Django), ingresar
  // con muchos tests en paralelo puede tardar más de los 5 s por defecto.
  expect: { timeout: 10_000 },
  use: {
    // Por defecto el stack de desarrollo; con E2E_BASE_URL (y E2E_API_URL) se prueba otro entorno,
    // p. ej. docker-compose.prod.yml en http://localhost:8088.
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // El humo (e2e/humo.spec.ts, sección 6.2) es la primera puerta: si falla, los demás no corren.
  // Solo el humo: npx playwright test --project smoke
  projects: [
    {
      name: 'smoke',
      testMatch: /humo\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      testIgnore: /humo\.spec\.ts/,
      dependencies: ['smoke'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
