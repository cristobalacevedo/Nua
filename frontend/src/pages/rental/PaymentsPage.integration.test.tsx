import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PaymentsPage from "./PaymentsPage";
import { apiError, paginated, renderPage, useApiServer } from "../../test/msw";
import { makePayment, makeProfile, personRef, placeRef, uid } from "../../test/fixtures";
import type { Payment } from "../../types/api";

// Registrar un pago con la red simulada (anexos/plan-pruebas-automatizadas.md, sección 5.3): lo que se envía,
// lo que se vuelve a pedir después (cuotas, contratos y Resumen) y el error del backend en el panel.

const detail = { id: uid(31), duration_months: 12, active: true, ended_on: null, payment_method: "Transferencia" as const, late_fee: null,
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

  it("RF08: con atraso se suma la multa del contrato según la fecha, y se puede no cobrar", async () => {
    const clause = { type: "daily" as const, value: "0.50", grace_days: 1 };
    current = [{ ...due, late_fee_due: 9000, rental_detail: { ...detail, late_fee: clause } }];
    api.use({ [`PATCH api/payments/${uid(1)}/`]: { ...paid, late_fee_waived: 9000 } });
    renderPage(<PaymentsPage />, "/dashboard/pagos");
    const row = await screen.findByRole("row", { name: /Av. Italia 1420/ });
    expect(row).toHaveTextContent("+ $9.000 de multa");
    await userEvent.click(within(row).getByRole("button", { name: /Registrar/ }));
    const panel = await screen.findByRole("dialog");
    // Vencía el 3 y hoy es 8: cinco días, uno de gracia.
    expect(within(panel).getByText("Multa por 4 días de atraso")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Registrar $459.000" })).toBeEnabled();
    expect(panel).toHaveTextContent("0,5 % del arriendo por día de atraso, con 1 día de gracia");
    const date = within(panel).getByLabelText("Fecha de pago");
    await userEvent.clear(date);
    await userEvent.type(date, "04/11/2026");
    expect(within(panel).getByRole("button", { name: "Registrar $450.000" })).toBeEnabled(); // en la gracia, sin multa
    expect(within(panel).queryByLabelText(/Cobrar la multa/)).not.toBeInTheDocument();
    await userEvent.clear(date);
    await userEvent.type(date, "08/11/2026");
    await userEvent.click(within(panel).getByLabelText(/Cobrar la multa por atraso/));
    expect(panel).toHaveTextContent("Queda registrado que no se cobró.");
    await userEvent.click(within(panel).getByRole("button", { name: "Registrar $450.000" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      payment_date: "2026-11-08",
      payment_method: "Transferencia",
      charge_late_fee: false,
    });
  });

  it("RF08: una cuota pagada descarga su comprobante sin abrir la ficha", async () => {
    current = [{ ...paid, late_fee: 9000 }];
    const url = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:comprobante");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    api.use({ [`GET api/payments/${uid(1)}/receipt/`]: { ok: true } });
    renderPage(<PaymentsPage />, "/dashboard/pagos");
    const row = await screen.findByRole("row", { name: /Av. Italia 1420/ });
    expect(row).toHaveTextContent("+ $9.000 de multa");
    await userEvent.click(within(row).getByRole("button", { name: "Comprobante" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    url.mockRestore();
    click.mockRestore();
  });

  it("RF05: una cuota en UF que se paga antes de vencer usa la UF del día elegido", async () => {
    current = [{ ...due, due_date: "2026-11-20", amount: 800000, amount_uf: "20.00", uf_value: "40000.00", uf_date: "2026-11-08", estimated: true }];
    api.use({
      "GET api/uf/": (request: Request) =>
        new URL(request.url).searchParams.get("date") === "2026-11-06"
          ? { date: "2026-11-06", value: null, value_date: null, stale: false }
          : { date: "2026-11-08", value: 39900.5, value_date: "2026-11-08", stale: false },
      [`PATCH api/payments/${uid(1)}/`]: { ...current[0], payment_date: "2026-11-08", amount: 798010, estimated: false },
    });
    renderPage(<PaymentsPage />, "/dashboard/pagos");
    const row = await screen.findByRole("row", { name: /Av. Italia 1420/ });
    expect(row).toHaveTextContent("$800.000UF 20 · estimado");
    await userEvent.click(within(row).getByRole("button", { name: /Registrar/ }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByRole("button", { name: "Registrar $798.010" })).toBeEnabled();
    expect(within(panel).getByText("UF del 8 nov 2026").parentElement).toHaveTextContent("$39.900,50");

    // Sin la UF de ese día no se puede registrar.
    const dateInput = within(panel).getByLabelText("Fecha de pago");
    await userEvent.clear(dateInput);
    await userEvent.type(dateInput, "06/11/2026");
    expect(await within(panel).findByText(/No pudimos obtener la UF de ese día/)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Registrar" })).toBeDisabled();

    await userEvent.clear(dateInput);
    await userEvent.type(dateInput, "08/11/2026");
    await userEvent.click(await within(panel).findByRole("button", { name: "Registrar $798.010" }));
    expect(await screen.findByText(/Pago registrado: Av. Italia 1420 · \$798\.010/)).toBeInTheDocument();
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
