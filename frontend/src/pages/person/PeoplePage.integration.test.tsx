import { describe, it, expect } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PeoplePage from "./PeoplePage";
import { apiError, paginated, renderPage, useApiServer } from "../../test/msw";
import { makeOrganizationSummary, makeProfile, uid } from "../../test/fixtures";
import type { Person } from "../../types/api";

// Personas con la red simulada (anexos/plan-pruebas-automatizadas.md, sección 5.3): los hooks, TanStack Query
// y axios son los reales. Se prueba lo que las pruebas con los hooks simulados no ven: los errores de campo
// del backend bajo su campo, qué se vuelve a pedir después de crear, el solo lectura que decide el backend y
// la ficha de algo que no existe (404).

const patricia = {
  id: uid(7),
  name: "Patricia",
  surname: "Valenzuela",
  type: "landlord",
  rut: "9.876.543-3",
  email: "patricia@ejemplo.cl",
  phone: "+56981234567",
  bank: 1,
  bank_name: "Banco de Chile",
  bank_account_type: 1,
  bank_account_type_display: "Cuenta corriente",
  account_num: "1",
  active: true,
  next_payment_date: null,
  summary: { properties: 1, rented: 0, monthly_rent: 0 },
} as unknown as Person;

const api = useApiServer({
  "GET api/users/me/": makeProfile(),
  "GET api/people/summary/": { landlords: 1, tenants: 0, tenants_with_rental: 0, tenants_overdue: 0 },
  "GET api/landlords/": paginated([patricia]),
  "GET api/tenants/": paginated([]),
  "GET api/banks/": [{ id: 1, name: "Banco de Chile" }],
  "GET api/bank-account-types/": [{ id: 1, name: "Cuenta corriente" }],
});

async function fillLandlord(panel: HTMLElement, rut: string) {
  const user = userEvent.setup();
  await user.type(within(panel).getByLabelText("Nombre"), "Ana");
  await user.type(within(panel).getByLabelText("Apellidos"), "Cortés");
  await user.clear(within(panel).getByLabelText("RUT"));
  await user.type(within(panel).getByLabelText("RUT"), rut);
  await user.type(within(panel).getByLabelText("Email"), "ana@ejemplo.cl");
  await user.type(within(panel).getByLabelText("Teléfono"), "+56956789123");
  await user.selectOptions(within(panel).getByLabelText("Banco"), "1");
  await user.selectOptions(within(panel).getByLabelText("Tipo de cuenta"), "1");
  await user.type(within(panel).getByLabelText("Número de cuenta"), "123456");
  return user;
}

describe("RF03 Personas contra la API simulada", () => {
  it("el RUT repetido que rechaza el backend aparece bajo el campo; al corregirlo se crea y se vuelve a pedir la lista", async () => {
    let attempts = 0;
    api.use({
      "POST api/landlords/": (_request, body) => {
        attempts += 1;
        if (attempts === 1) return apiError(400, { rut: ["Ya existe un propietario registrado con este RUT."] });
        return { ...patricia, id: uid(9), ...(body as object), summary: { properties: 0, rented: 0, monthly_rent: 0 } };
      },
    });
    renderPage(<PeoplePage />, "/dashboard/personas?tipo=propietarios");
    expect(await screen.findByText(/Valenzuela/)).toBeInTheDocument();
    const listRequests = api.count("GET", "api/landlords/");

    await userEvent.click(screen.getByRole("button", { name: "Nuevo propietario" }));
    const panel = await screen.findByRole("dialog", { name: "Nuevo propietario" });
    const user = await fillLandlord(panel, "9.876.543-3");
    await user.click(within(panel).getByRole("button", { name: "Crear" }));

    expect(await within(panel).findByText("Ya existe un propietario registrado con este RUT.")).toBeInTheDocument();
    expect(within(panel).getByLabelText("RUT")).toHaveAttribute("aria-invalid", "true");
    expect(api.requests.find((r) => r.method === "POST")?.body).toMatchObject({ rut: "9.876.543-3", name: "Ana", bank: 1 });

    await user.clear(within(panel).getByLabelText("RUT"));
    await user.type(within(panel).getByLabelText("RUT"), "103456789");
    await user.click(within(panel).getByRole("button", { name: "Crear" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nuevo propietario" })).not.toBeInTheDocument());
    expect(attempts).toBe(2);
    // La mutación invalida la lista y el resumen: la página los vuelve a pedir.
    await waitFor(() => expect(api.count("GET", "api/landlords/")).toBeGreaterThan(listRequests));
    await waitFor(() => expect(api.count("GET", "api/people/summary/")).toBeGreaterThan(1));
  });

  it("con la cuenta en solo lectura que informa el backend, crear queda deshabilitado con su razón", async () => {
    api.use({
      "GET api/users/me/": makeProfile({
        organization: makeOrganizationSummary({
          access: "read_only",
          read_only_reason: "La cuenta de la corredora está suspendida: solo lectura.",
        }),
        permissions: { write_portfolio: false },
      }),
    });
    renderPage(<PeoplePage />, "/dashboard/personas?tipo=propietarios");
    expect(await screen.findByText(/Valenzuela/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Nuevo propietario" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Nuevo arrendatario" })).toBeDisabled();
    expect(screen.getByText(/suspendida: solo lectura/)).toBeInTheDocument();
    expect(api.requests.some((r) => r.method !== "GET")).toBe(false);
  });

  it("la ficha de una persona que no existe (404) lo dice sin invitar a reintentar, y no se reintenta (DEF-24)", async () => {
    const missing = uid(404);
    api.use({ [`GET api/landlords/${missing}/`]: apiError(404, { detail: "No encontrado." }) });
    renderPage(<PeoplePage />, `/dashboard/personas?tipo=propietarios&persona=${missing}`);
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByText(/No encontramos la persona/)).toBeInTheDocument();
    expect(within(sheet).queryByText(/Intenta de nuevo/)).not.toBeInTheDocument();
    expect(api.count("GET", `api/landlords/${missing}/`)).toBe(1);
  });

  it("un error del servidor (500) sí invita a reintentar y se reintenta", async () => {
    const broken = uid(500);
    api.use({ [`GET api/landlords/${broken}/`]: apiError(500, { detail: "Error interno." }) });
    renderPage(<PeoplePage />, `/dashboard/personas?tipo=propietarios&persona=${broken}`);
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByText(/Intenta de nuevo/)).toBeInTheDocument();
    expect(api.count("GET", `api/landlords/${broken}/`)).toBe(4); // la primera y tres reintentos (utils/queryRetry.ts)
  });
});
