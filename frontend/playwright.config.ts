import { defineConfig, devices } from '@playwright/test';

// Etiquetas (anexos/plan-pruebas-automatizadas.md, sección 8.1): @smoke (humo), @critical (corren en cada PR),
// @regresion y @DEF-xx (un defecto), @movil y @cp (casos con captura, en playwright.cp.config.ts).
// Solo los críticos: npx playwright test --grep @critical

// Navegador de la corrida (sección 8.1): Chromium en los PR; de noche, también Firefox, WebKit y un teléfono
// emulado, cada uno en su propia corrida (y su propia corredora de e2e_setup: las pruebas que gastan algo, como
// el enlace de activación, no se pisan). E2E_NAVEGADOR=firefox|webkit|movil (por defecto, chromium).
const BROWSERS = {
  chromium: devices['Desktop Chrome'],
  firefox: devices['Desktop Firefox'],
  webkit: devices['Desktop Safari'],
  movil: devices['Pixel 7'],
} as const;
type Browser = keyof typeof BROWSERS;
const browser = (process.env.E2E_NAVEGADOR ?? 'chromium') as Browser;
if (!(browser in BROWSERS)) throw new Error(`E2E_NAVEGADOR desconocido: ${browser} (chromium, firefox, webkit o movil).`);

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
    // Diagnóstico de una falla (se sube como artefacto en el CI): traza, video y captura. El video solo en el CI,
    // que corre con un worker: en local, con un worker por núcleo grabando a la vez, el equipo no da abasto y
    // las páginas no alcanzan a cargar.
    trace: 'retain-on-failure',
    video: process.env.CI ? 'retain-on-failure' : 'off',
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
      name: browser,
      testIgnore: /humo\.spec\.ts/,
      dependencies: ['smoke'],
      use: { ...BROWSERS[browser] },
      // En el teléfono, los flujos pensados para él: el diseño adaptable (@movil) y los críticos.
      ...(browser === 'movil' ? { grep: /@movil|@critical/ } : {}),
    },
  ],
});
