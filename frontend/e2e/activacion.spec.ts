import { test, expect } from "@playwright/test";
import { NEEDS_DATA, e2eData, hasData } from "./support/data";
import { signIn } from "./support/session";

// Activación por enlace (sección 8.2): la cuenta sin clave que crea e2e_setup ("Paula Pendiente E2E") y su
// enlace /activar#<uid>.<token>. El enlace sirve una vez: la primera prueba lo gasta.

test.skip(!hasData(), NEEDS_DATA);
test.describe.configure({ mode: "serial" });

const NEW_PASSWORD = "Pradera!Norte58";

test("activa la cuenta con el enlace: saludo, reglas en vivo, ingreso con la clave nueva y el enlace ya no sirve", { tag: ["@RF01"] }, async ({ page }) => {
  const data = e2eData();
  await page.goto(`/activar#${data.activation}`);
  await expect(page.getByRole("heading", { name: "Activa tu cuenta" })).toBeVisible();
  await expect(page.getByText(/Hola, Paula\./)).toContainText(`a ${data.organization.name} como Corredor`);
  // El token sale de la barra de direcciones apenas se lee.
  await expect.poll(() => new URL(page.url()).hash).toBe("");
  await expect(page.getByLabel(/^Correo/)).toHaveValue(data.accounts.pendiente);

  const rules = page.getByRole("list", { name: "Reglas de la contraseña" });
  await page.getByLabel("Nueva contraseña").fill("12345678");
  await expect(rules.getByText(/No puede ser solo números/)).toContainText("No cumple.");
  await page.getByRole("button", { name: "Activar mi cuenta" }).click();
  await expect(page.getByText("La contraseña no cumple las reglas.")).toBeVisible();

  await page.getByLabel("Nueva contraseña").fill(NEW_PASSWORD);
  await page.getByLabel("Repite la contraseña").fill(NEW_PASSWORD);
  await expect(rules.getByText("No cumple.")).toHaveCount(0);
  await page.getByRole("button", { name: "Activar mi cuenta" }).click();
  await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible();
  await expect(page.getByText("Tu cuenta está activa.")).toContainText(data.accounts.pendiente);

  await page.getByRole("link", { name: "Ingresar" }).click();
  await signIn(page, data.accounts.pendiente, NEW_PASSWORD);

  // El mismo enlace ya se usó.
  const again = await page.context().newPage();
  await again.goto(`/activar#${data.activation}`);
  await expect(again.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  await again.close();
});

test("un enlace alterado no sirve", { tag: ["@RF01"] }, async ({ page }) => {
  const [uid, token] = e2eData().activation.split(".");
  const altered = `${uid}.${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
  await page.goto(`/activar#${altered}`);
  await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  await expect(page.getByLabel("Nueva contraseña")).toHaveCount(0);
});
