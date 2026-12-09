import { test, expect, request, type APIRequestContext, type Page } from '@playwright/test';

// Recorrido de la fase 4 contra la API real: crear un contrato, verlo en Arriendos, registrar un
// pago y ver el cambio en Pagos y en el Resumen. Crea sus propios datos (propietario, arrendatario
// y propiedad con un sufijo único) y los borra al final. Requiere el stack levantado.
declare const process: { env: Record<string, string | undefined> };
const EMAIL = process.env.E2E_EMAIL ?? 'admin@nua.cl';
const PASSWORD = process.env.E2E_PASSWORD ?? 'admin123';
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8000';

const stamp = Date.now().toString().slice(-7);
const street = `E2E Libro ${stamp}`;
const tenantName = `Arrendataria${stamp}`;

/** RUT válido (módulo 11) a partir de un número. */
function rut(body: number): string {
  let sum = 0;
  let factor = 2;
  for (const digit of String(body).split('').reverse()) {
    sum += Number(digit) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const dv = 11 - (sum % 11);
  return `${body}-${dv === 11 ? '0' : dv === 10 ? 'K' : dv}`;
}

let api: APIRequestContext;
const created: { landlord?: string; tenant?: string; property?: string; rental?: string } = {};

test.beforeAll(async () => {
  const login = await (await request.newContext({ baseURL: API_URL })).post('/api/auth/login/', {
    data: { email: EMAIL, password: PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const { access } = await login.json();
  api = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${access}` } });

  const first = async (path: string) => {
    const data = await (await api.get(path)).json();
    return (Array.isArray(data) ? data : data.results)[0].id as number | string; // catálogos: número; tipos de propiedad: identificador público
  };
  const [bank, accountType, town, propertyType] = await Promise.all([
    first('/api/banks/'),
    first('/api/bank-account-types/'),
    first('/api/towns/?page_size=1'),
    first('/api/property-types/'),
  ]);
  const person = (name: string, body: number) => ({
    rut: rut(body), name, surname: 'Prueba', email: `e2e${stamp}@ejemplo.cl`, phone: '+56911111111',
    bank, bank_account_type: accountType, account_num: stamp,
  });
  const post = async (path: string, data: object) => {
    const response = await api.post(path, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
    return (await response.json()).id as string;
  };
  created.landlord = await post('/api/landlords/', person(`Propietaria${stamp}`, 20000000 + Number(stamp)));
  created.tenant = await post('/api/tenants/', person(tenantName, 30000000 + Number(stamp)));
  created.property = await post('/api/properties/', {
    street_name: street, num1: '100', town, landlord: created.landlord, property_type: propertyType, size: 60,
    price_clp: 145000000, // valor de la propiedad (no el arriendo)
  });
});

test.afterAll(async () => {
  if (!api) return;
  // Un pago registrado impide borrar el contrato: primero se anula el registro.
  if (created.rental) {
    const payments = await (await api.get(`/api/payments/?rental=${created.rental}&page_size=100`)).json();
    for (const payment of payments.results) {
      if (payment.payment_date) await api.patch(`/api/payments/${payment.id}/`, { data: { payment_date: null } });
    }
    await api.delete(`/api/rentals/${created.rental}/`);
  }
  if (created.property) await api.delete(`/api/properties/${created.property}/`);
  if (created.tenant) await api.delete(`/api/tenants/${created.tenant}/`);
  if (created.landlord) await api.delete(`/api/landlords/${created.landlord}/`);
});

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo', { exact: true }).fill(EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('crea un contrato, registra un pago y lo ve en Pagos y en el Resumen', { tag: ["@critical", "@RF05", "@RF07", "@RF13"] }, async ({ page }) => {
  await signIn(page);

  // 1. Nuevo contrato desde Arriendos, con la vista previa de las cuotas.
  await page.goto('/dashboard/arriendos');
  await page.getByRole('button', { name: 'Nuevo arriendo' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo contrato' });
  await form.getByRole('combobox', { name: 'Propiedad disponible' }).fill(street);
  await page.getByRole('option', { name: new RegExp(street) }).click();
  await form.getByRole('combobox', { name: 'Arrendatario' }).fill(tenantName);
  await page.getByRole('option', { name: new RegExp(tenantName) }).click();
  // El arriendo se escribe: el valor de la propiedad no se usa como arriendo.
  await expect(form.getByLabel('Arriendo mensual')).toHaveValue('');
  await form.getByLabel('Arriendo mensual').fill('480000');
  await form.getByLabel('Duración').selectOption('3');
  await expect(form.getByText('Total del contrato').locator('xpath=following-sibling::*[1]')).toHaveText('$1.440.000');
  await form.getByRole('button', { name: 'Crear contrato' }).click();

  // Al crearlo se abre su ficha.
  await expect(page).toHaveURL(/arriendo=[0-9a-f-]{36}/);
  created.rental = new URL(page.url()).searchParams.get('arriendo') ?? undefined;
  const sheet = page.getByRole('dialog', { name: `${street} 100` });
  await expect(sheet).toContainText('0 de 3 pagadas');
  await sheet.getByRole('button', { name: 'Cerrar' }).click();

  // 2. El contrato aparece en la lista, con la búsqueda de la API.
  await page.getByRole('searchbox', { name: 'Buscar contratos' }).fill(street);
  await expect(page).toHaveURL(/q=/);
  const row = page.getByRole('row', { name: new RegExp(street) });
  await expect(row).toContainText('Vigente');
  await expect(row).toContainText('$480.000');

  // 3. Registrar el pago de la primera cuota (vence hoy) en Pagos.
  await page.goto('/dashboard/pagos');
  const installment = page.getByRole('row', { name: new RegExp(street) });
  await installment.getByRole('button', { name: /Registrar/ }).click();
  const register = page.getByRole('dialog', { name: `${street} 100` });
  await register.getByRole('button', { name: 'Registrar $480.000' }).click();
  await expect(page.getByText(`Pago registrado: ${street} 100 · $480.000`)).toBeVisible();
  await expect(installment).toContainText('Pagada el');

  // 4. El Resumen muestra el pago entre los movimientos del mes.
  await page.goto('/dashboard');
  const movements = page.getByRole('region', { name: 'Movimientos' });
  await expect(movements).toContainText('Pago de arriendo');
  await expect(movements).toContainText(street);
});
