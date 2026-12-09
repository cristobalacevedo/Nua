import { test, expect } from "@playwright/test";
import { NEEDS_DATA, e2eData, hasData, rut, uniqueStamp } from "./support/data";
import { sessionOf } from "./support/session";

// Personas (sección 8.2): crear, editar y eliminar un arrendatario desde los paneles, y eliminar con
// dependencias (propiedades o un contrato vigente) bloqueado con la razón.

test.skip(!hasData(), NEEDS_DATA);
test.use({ storageState: sessionOf("corredor") });

test("crea un arrendatario, lo edita y lo elimina", { tag: ["@RF03"] }, async ({ page }) => {
  const stamp = uniqueStamp();
  const name = `Elisa${stamp}`;
  await page.goto("/dashboard/personas?tipo=arrendatarios");
  await page.getByRole("button", { name: "Nuevo arrendatario" }).click();
  const form = page.getByRole("dialog", { name: "Nuevo arrendatario" });
  await form.getByLabel("Nombre").fill(name);
  await form.getByLabel("Apellidos").fill("Prueba E2E");
  await form.getByLabel("RUT").fill(rut(25_000_000 + Number(stamp.slice(-6))));
  await form.getByLabel("Email").fill(`e2e${stamp}@ejemplo.cl`);
  await form.getByLabel("Teléfono").fill("+56 9 2222 2222");
  await form.getByLabel("Banco").selectOption({ index: 1 });
  await form.getByLabel("Tipo de cuenta").selectOption({ index: 1 });
  await form.getByLabel("Número de cuenta").fill(stamp);
  await form.getByRole("button", { name: "Crear" }).click();

  await expect(page).toHaveURL(/persona=[0-9a-f-]{36}/);
  // Nombres exactos: «Editar a …» también contiene el nombre, y el panel de edición tarda en irse.
  const sheet = page.getByRole("dialog", { name: `${name} Prueba E2E`, exact: true });
  await expect(sheet).toBeVisible();

  await sheet.getByRole("button", { name: "Editar" }).click();
  const edit = page.getByRole("dialog", { name: `Editar a ${name} Prueba E2E`, exact: true });
  await edit.getByLabel("Apellidos").fill("Editada E2E");
  await edit.getByLabel("Teléfono").fill("+56 9 3333 3333");
  await edit.getByRole("button", { name: "Guardar cambios" }).click();
  const edited = page.getByRole("dialog", { name: `${name} Editada E2E`, exact: true });
  await expect(edited).toContainText("+56 9 3333 3333");

  await edited.getByRole("button", { name: "Eliminar" }).click();
  await expect(edited).toContainText(`¿Eliminar a ${name} Editada E2E? Esta acción no se puede deshacer.`);
  await edited.getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByText("Arrendatario eliminado.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Buscar personas" }).fill(name);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
});

test("no elimina a un propietario con propiedades ni a un arrendatario con un contrato vigente", { tag: ["@RF03"] }, async ({ page }) => {
  const { landlords, tenants } = e2eData().portfolio;
  await page.goto(`/dashboard/personas?tipo=propietarios&persona=${landlords.lorena}`);
  const owner = page.getByRole("dialog", { name: "Lorena Propietaria E2E" });
  await expect(owner.getByRole("button", { name: "Eliminar" })).toBeDisabled();
  // Otras pruebas le agregan propiedades: la cantidad varía.
  await expect(owner).toContainText(/No se puede eliminar: tiene .+ a su nombre\./);

  await page.goto(`/dashboard/personas?tipo=arrendatarios&persona=${tenants.tomas}`);
  const tenant = page.getByRole("dialog", { name: "Tomás Arrendatario E2E" });
  await expect(tenant.getByRole("button", { name: "Eliminar" })).toBeDisabled();
  await expect(tenant).toContainText("No se puede eliminar: tiene un contrato vigente.");
});
