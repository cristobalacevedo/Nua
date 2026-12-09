import { test, expect } from '@playwright/test';

// Requiere el stack levantado (docker compose up). Usa el usuario de seed_core_data.py, salvo que
// se definan E2E_EMAIL y E2E_PASSWORD.
// (El tsconfig del frontend no incluye los tipos de Node; Playwright corre en Node y sí tiene `process`.)
declare const process: { env: Record<string, string | undefined> };
const EMAIL = process.env.E2E_EMAIL ?? 'admin@nua.cl';
const PASSWORD = process.env.E2E_PASSWORD ?? 'admin123';

test.describe('login y navegación del Libro', () => {
  test('ingresa, navega con la cabecera y cierra sesión', { tag: ["@smoke", "@critical", "@RF01"] }, async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Ingresar' })).toBeVisible();
    await expect(page.getByText('Servidor en línea')).toBeVisible();

    await page.getByLabel('Correo', { exact: true }).fill(EMAIL);
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Ingresar' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    const nav = page.getByRole('navigation', { name: 'Principal' });
    await expect(nav.getByRole('link', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page');

    await nav.getByRole('link', { name: 'Arriendos' }).click();
    await expect(page).toHaveURL(/\/dashboard\/arriendos$/);
    await expect(nav.getByRole('link', { name: 'Arriendos' })).toHaveAttribute('aria-current', 'page');

    // Las rutas antiguas redirigen a las nuevas.
    await page.goto('/dashboard/scoring-ia');
    await expect(page).toHaveURL(/\/dashboard\/riesgo$/);

    // El botón del menú de cuenta lleva el nombre de quien ingresó (o "Cuenta" en un teléfono).
    await page.getByRole('banner').locator('button[aria-haspopup="menu"]').click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('con datos incorrectos muestra el error en español', { tag: ["@critical", "@RF01"] }, async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo', { exact: true }).fill('no-existe@ejemplo.cl');
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-incorrecta');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByText(/Correo o contraseña incorrectos/)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('avisa cuando la sesión expiró', { tag: ["@RF01"] }, async ({ page }) => {
    await page.goto('/login?motivo=expirada');
    await expect(page.getByText(/Tu sesión expiró/)).toBeVisible();
  });
});
