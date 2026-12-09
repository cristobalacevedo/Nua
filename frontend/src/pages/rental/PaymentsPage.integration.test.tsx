import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PaymentsPage from "./PaymentsPage";
import { apiError, paginated, renderPage, useApiServer } from "../../test/msw";
import { makePayment, makeProfile, personRef, placeRef, uid } from "../../test/fixtures";
import type { Payment } from "../../types/api";

// Registrar un pago con la red simulada (anexos/plan-pruebas-automatizadas.md, sección 5.3): lo que se envía,
// lo que se vuelve a pedir después (cuotas, contratos y Resumen) y el error del backend en el panel.

const detail = { id: uid(31), duration_months: 12, active: true, ended_on: null, payment_method: "Transferencia" as const,
  property: placeRef(31, "Av. Italia 1420"), tenant: personRef(31, "Camila Rojas") };
const due = makePayment({ id: uid(1), rental: uid(31), due_date: "2026-11-03", number: 3, rental_detail: detail });
const paid: Payment = { ...due, payment_date: "2026-11-08", payment_method: "Efectivo" };

let current: Payment[] = [due];
const api = useApiServer({
  "GET api/users/me/": makeProfile(),
  "GET api/payments/": () => paginated(current),
});

describe("RF07 Pagos contra la API simulada", () => {
  beforeEach(() => {
    current = [due];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-08T12:00:00-03:00"));
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => vi.useRealTimers());

  it("registra el pago, envía fecha y método, y la lista vuelve a pedirse con la cuota pagada", async () => {
    api.use({
      [`PATCH api/payments/${uid(1)}/`]: (_request, body) => {
        current = [paid];
        return { ...paid, ...(body as object) };
      },
    });
    renderPage(<PaymentsPage />, "/dashboard/pagos");
    const row = await screen.findByRole("row", { name: /Av. Italia 1420/ });
    expect(api.requests.find((r) => r.path === "api/payments/")?.search).toContain("month=2026-11");

    await userEvent.click(within(row).getByRole("button", { name: /Registrar/ }));
    const panel = await screen.findByRole("dialog");
    await userEvent.selectOptions(within(panel).getByLabelText("Método"), "Efectivo");
    await userEvent.click(within(panel).getByRole("button", { name: "Registrar $450.000" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({ payment_date: "2026-11-08", payment_method: "Efectivo" });
    await waitFor(() => expect(api.count("GET", "api/payments/")).toBeGreaterThan(1));
    await waitFor(() =>
      expect(within(screen.getByRole("row", { name: /Av. Italia 1420/ })).queryByRole("button", { name: /Registrar/ })).not.toBeInTheDocument(),
    );
  });

  it("si el backend rechaza el pago, el panel queda abierto con su mensaje", async () => {
    api.use({ [`PATCH api/payments/${uid(1)}/`]: apiError(400, { payment_date: ["La fecha de pago no puede ser futura."] }) });
    renderPage(<PaymentsPage />, "/dashboard/pagos");
    const row = await screen.findByRole("row", { name: /Av. Italia 1420/ });
    await userEvent.click(within(row).getByRole("button", { name: /Registrar/ }));
    const panel = await screen.findByRole("dialog");
    await userEvent.click(within(panel).getByRole("button", { name: "Registrar $450.000" }));
    expect(await screen.findByText("La fecha de pago no puede ser futura.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(api.count("GET", "api/payments/")).toBe(1);
  });
});
