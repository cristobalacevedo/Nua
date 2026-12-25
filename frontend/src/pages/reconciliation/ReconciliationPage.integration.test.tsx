import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReconciliationPage from "./ReconciliationPage";
import PaymentsPage from "../rental/PaymentsPage";
import { apiError, currentLocation, paginated, renderPage, useApiServer } from "../../test/msw";
import { makeProfile, makeRental, personRef, placeRef, uid } from "../../test/fixtures";
import { axeViolations } from "../../test/axe";
import type { BankMovement, BankStatement, ReconciliationInstallment, StatementCounts } from "../../types/api";

// Conciliación por cartola (RF07) con la red simulada: subir, revisar las sugerencias, confirmar, asignar a mano,
// descartar y deshacer, y quién la ve.

const installment = (n: number, due: string, amount = 450000): ReconciliationInstallment => ({
  id: uid(n),
  due_date: due,
  amount,
  late_fee: 0,
  payment_date: null,
  rental: { id: uid(31), payment_code: "NUA-0000001F" },
  tenant: personRef(1, "Camila Rojas"),
  property: placeRef(1, "Av. Italia 1420", "depto 52"),
});

const counts = (over: Partial<StatementCounts> = {}): StatementCounts => ({
  suggested: 2, unmatched: 1, reconciled: 0, discarded: 0, exact: 1, ...over,
});

const statement = (over: Partial<BankStatement> = {}): BankStatement => ({
  id: uid(90),
  original_name: "cartola-diciembre.csv",
  file: "/media/statements/x.csv",
  file_size: 2048,
  first_date: "2026-12-01",
  last_date: "2026-12-05",
  movements_count: 3,
  debits_skipped: 2,
  duplicates_skipped: 1,
  row_errors: [{ row: 9, message: "Monto ilegible." }],
  row_errors_count: 1,
  created_at: "2026-12-08T10:00:00-03:00",
  created_by: uid(2),
  created_by_name: "Ana Pérez",
  counts: counts(),
  ...over,
});

const movement = (over: Partial<BankMovement> = {}): BankMovement => ({
  id: uid(70),
  statement: uid(90),
  row: 3,
  date: "2026-12-03",
  amount: 450000,
  description: "TEF de Camila Rojas",
  rut: "12.345.678-5",
  reference: "991",
  status: "suggested",
  rule: "",
  exact: true,
  suggestions: [{ rule: "rut", total: 450000, installments: [installment(11, "2026-12-03")] }],
  payments: [],
  reconciled_at: null,
  reconciled_by_name: "",
  ...over,
});

const suggested = movement();
const ambiguous = movement({
  id: uid(71), row: 4, rut: "", description: "TEF sin datos", exact: false,
  suggestions: [
    { rule: "amount", total: 450000, installments: [installment(12, "2026-12-04")] },
    { rule: "amount", total: 450000, installments: [{ ...installment(13, "2026-12-04"), tenant: personRef(2, "Pedro Soto") }] },
  ],
});
const unmatched = movement({ id: uid(72), row: 5, amount: 123456, description: "Intereses", rut: "", suggestions: [], status: "unmatched", exact: false });

let movements: BankMovement[] = [];
const api = useApiServer({
  "GET api/users/me/": makeProfile(),
  "GET api/bank-statements/": () => paginated([statement()]),
  [`GET api/bank-statements/${uid(90)}/`]: () => statement(),
  "GET api/bank-movements/": (request) => {
    const status = new URL(request.url).searchParams.get("status");
    return paginated(movements.filter((m) => m.status === status));
  },
});

describe("RF07 Conciliación por cartola contra la API simulada", () => {
  beforeEach(() => {
    movements = [suggested, ambiguous, unmatched];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T12:00:00-03:00"));
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => vi.useRealTimers());

  it("abre la cartola más reciente con sus sugerencias, cifras y filas no leídas", async () => {
    renderPage(<ReconciliationPage />, "/dashboard/pagos/conciliacion");
    expect(await screen.findByText(/TEF de Camila Rojas/)).toBeInTheDocument();
    expect(screen.getByText(/trae/).textContent).toMatch(/tres abonos.*Dos por confirmar y uno sin coincidencia/);
    expect(screen.getByText(/Sugerida por RUT del arrendatario · NUA-0000001F/)).toBeInTheDocument();
    expect(screen.getAllByText(/Cuota de diciembre 2026 · Camila Rojas · Av. Italia 1420/).length).toBeGreaterThan(0);
    expect(screen.getByText(/dos cargos omitidos y un abono ya importado en otra cartola/)).toBeInTheDocument();
    expect(screen.getByText(/fila 9 \(Monto ilegible\)/)).toBeInTheDocument();
    expect(screen.getByText("tres abonos · cero conciliados · tres por revisar")).toBeInTheDocument();
    const listRequest = api.requests.find((r) => r.path === "api/bank-movements/");
    expect(listRequest?.search).toContain(`statement=${uid(90)}`);
    expect(listRequest?.search).toContain("status=suggested");
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("confirma una sugerencia enviando sus cuotas y vuelve a pedir los abonos", async () => {
    api.use({
      [`POST api/bank-movements/${uid(71)}/confirm/`]: (_request, body) => {
        movements = [suggested, { ...ambiguous, status: "reconciled" }, unmatched];
        return { ...ambiguous, status: "reconciled", body };
      },
    });
    renderPage(<ReconciliationPage />, "/dashboard/pagos/conciliacion");
    await screen.findByText(/TEF sin datos/);
    const pedro = screen.getByText(/Pedro Soto/).closest("div") as HTMLElement;
    await userEvent.click(within(pedro).getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({ payments: [uid(13)] }));
    await waitFor(() => expect(screen.queryByText(/TEF sin datos/)).not.toBeInTheDocument());
    expect(await screen.findByText(/Pago registrado: \$450\.000 · Pedro Soto/)).toBeInTheDocument();
  });

  it("confirma de una vez las sugerencias por código o RUT", async () => {
    api.use({ [`POST api/bank-statements/${uid(90)}/confirm-exact/`]: { confirmed: 1 } });
    renderPage(<ReconciliationPage />, "/dashboard/pagos/conciliacion");
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar la sugerencia por código o RUT" }));
    expect(await screen.findByText("un pago registrado por código o RUT.")).toBeInTheDocument();
  });

  it("descarta, restaura y deshace con su confirmación", async () => {
    const discarded = { ...unmatched, status: "discarded" as const };
    const reconciled = movement({ id: uid(73), status: "reconciled", rule: "rut", suggestions: [], payments: [installment(11, "2026-12-03")],
      reconciled_by_name: "Ana Pérez" });
    movements = [unmatched, reconciled];
    api.use({
      [`POST api/bank-movements/${uid(72)}/discard/`]: discarded,
      [`POST api/bank-movements/${uid(73)}/undo/`]: { ...reconciled, status: "suggested" },
      [`GET api/bank-statements/${uid(90)}/`]: () => statement({ counts: counts({ reconciled: 1 }) }),
    });
    renderPage(<ReconciliationPage />, `/dashboard/pagos/conciliacion?cartola=${uid(90)}&estado=sin-coincidencia`);
    await screen.findByText("Intereses");
    expect(screen.getByText("Ninguna cuota pendiente calza con este abono.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(await screen.findByText("Abono descartado.")).toBeInTheDocument();
    // Una cartola con abonos conciliados no ofrece eliminarse.
    expect(screen.queryByRole("button", { name: "Eliminar cartola" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Conciliados/ }));
    await waitFor(() => expect(currentLocation()).toContain("estado=conciliados"));
    expect(await screen.findByText(/Conciliado por RUT del arrendatario por Ana Pérez/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(screen.getByText("¿Anular el registro del pago?")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Deshacer" })[0]);
    expect(await screen.findByText(/Conciliación deshecha/)).toBeInTheDocument();
    expect(api.count("POST", `api/bank-movements/${uid(73)}/undo/`)).toBe(1);
  });

  it("asigna a mano: elige el contrato y cuotas que sumen el abono", async () => {
    const rental = makeRental({
      schedule: [
        { id: uid(21), due_date: "2026-11-03", payment_date: null, amount: 61728, amount_uf: null, estimated: false, voided: false, late_fee: 0, late_fee_due: 0 },
        { id: uid(22), due_date: "2026-12-03", payment_date: null, amount: 61728, amount_uf: null, estimated: false, voided: false, late_fee: 0, late_fee_due: 0 },
        { id: uid(23), due_date: "2027-01-03", payment_date: null, amount: 61728, amount_uf: null, estimated: false, voided: true, late_fee: 0, late_fee_due: 0 },
      ],
    });
    api.use({
      "GET api/rentals/": paginated([rental]),
      [`POST api/bank-movements/${uid(72)}/confirm/`]: { ...unmatched, status: "reconciled" },
    });
    renderPage(<ReconciliationPage />, `/dashboard/pagos/conciliacion?estado=sin-coincidencia`);
    await screen.findByText("Intereses");
    await userEvent.click(screen.getByRole("button", { name: "Asignar a mano" }));
    const panel = await screen.findByRole("dialog");
    await userEvent.click(within(panel).getByLabelText("Contrato"));
    await userEvent.click(await screen.findByRole("option", { name: /Camila Rojas/ }));
    const register = within(panel).getByRole("button", { name: "Registrar el pago" });
    // La cuota sin efecto no se ofrece.
    expect(within(panel).queryByText(/enero 2027/)).not.toBeInTheDocument();
    await userEvent.click(within(panel).getByLabelText(/Cuota de noviembre 2026/));
    expect(register).toBeDisabled();
    await userEvent.click(within(panel).getByLabelText(/Cuota de diciembre 2026/));
    expect(register).toBeEnabled();
    await userEvent.click(register);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({ payments: [uid(21), uid(22)] });
  });

  it("RF08: una sugerencia dice si trae la multa, y al asignar el abono puede ser con ella o sin ella", async () => {
    const withFee = { ...unmatched, date: "2026-11-13", amount: 520000 };
    movements = [withFee];
    const rental = makeRental({
      late_fee_type: "fixed",
      late_fee_value: "20000.00",
      late_fee_grace_days: 5,
      schedule: [
        { id: uid(21), due_date: "2026-11-03", payment_date: null, amount: 500000, amount_uf: null, estimated: false, voided: false, late_fee: 0, late_fee_due: 20000 },
      ],
    });
    api.use({
      "GET api/rentals/": paginated([rental]),
      [`POST api/bank-movements/${uid(72)}/confirm/`]: {
        ...withFee,
        status: "reconciled",
      },
    });
    renderPage(<ReconciliationPage />, `/dashboard/pagos/conciliacion?estado=sin-coincidencia`);
    await screen.findByText("Intereses");
    await userEvent.click(screen.getByRole("button", { name: "Asignar a mano" }));
    const panel = await screen.findByRole("dialog");
    await userEvent.click(within(panel).getByLabelText("Contrato"));
    await userEvent.click(await screen.findByRole("option", { name: /Camila Rojas/ }));
    await userEvent.click(within(panel).getByLabelText(/Cuota de noviembre 2026/));
    expect(panel).toHaveTextContent("más $20.000 de multa");
    expect(within(panel).getByText("Con la multa por atraso").parentElement).toHaveTextContent("$520.000");
    await userEvent.click(within(panel).getByRole("button", { name: "Registrar el pago" }));
    await waitFor(() => expect(api.count("POST", `api/bank-movements/${uid(72)}/confirm/`)).toBe(1));
  });

  it("RF05: al asignar, una cuota en UF que se paga antes de vencer vale la UF del día del abono", async () => {
    const early = { ...unmatched, date: "2026-12-01", amount: 798000 };
    movements = [early];
    const rental = makeRental({
      schedule: [
        { id: uid(21), due_date: "2026-12-05", payment_date: null, amount: 800000, amount_uf: "20.00", estimated: true, voided: false, late_fee: 0, late_fee_due: 0 },
      ],
    });
    api.use({
      "GET api/rentals/": paginated([rental]),
      "GET api/uf/": { date: "2026-12-01", value: 39900, value_date: "2026-12-01", stale: false },
    });
    renderPage(<ReconciliationPage />, `/dashboard/pagos/conciliacion?estado=sin-coincidencia`);
    await screen.findByText("Intereses");
    await userEvent.click(screen.getByRole("button", { name: "Asignar a mano" }));
    const panel = await screen.findByRole("dialog");
    await userEvent.click(within(panel).getByLabelText("Contrato"));
    await userEvent.click(await screen.findByRole("option", { name: /Camila Rojas/ }));
    expect(await within(panel).findByText("UF 20")).toBeInTheDocument();
    await userEvent.click(within(panel).getByLabelText(/Cuota de diciembre 2026/));
    await waitFor(() => expect(within(panel).getByRole("button", { name: "Registrar el pago" })).toBeEnabled());
    expect(api.requests.find((r) => r.path === "api/uf/")?.search).toContain("date=2026-12-01");
  });

  it("sube una cartola, la abre y muestra el error del backend si no la puede leer", async () => {
    api.use({
      "POST api/bank-statements/": apiError(400, { file: ["No se encontraron los encabezados de la cartola."] }),
    });
    renderPage(<ReconciliationPage />, "/dashboard/pagos/conciliacion");
    await userEvent.click(await screen.findByRole("button", { name: "Subir cartola" }));
    const panel = await screen.findByRole("dialog");
    const input = within(panel).getByLabelText("Archivo de la cartola");

    await userEvent.click(within(panel).getByRole("button", { name: "Subir y revisar" }));
    expect(within(panel).getByText("Elige el archivo de la cartola.")).toBeInTheDocument();
    await userEvent.upload(input, new File(["foto"], "comprobante.jpg", { type: "image/jpeg" }), { applyAccept: false });
    await userEvent.click(within(panel).getByRole("button", { name: "Subir y revisar" }));
    expect(within(panel).getByText("La cartola debe ser un archivo .pdf, .xlsx o .csv.")).toBeInTheDocument();
    expect(api.count("POST", "api/bank-statements/")).toBe(0);

    await userEvent.upload(input, new File(["Fecha;Monto"], "cartola.csv", { type: "text/csv" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Subir y revisar" }));
    expect(await within(panel).findByText("No se encontraron los encabezados de la cartola.")).toBeInTheDocument();

    // En PDF también: el backend dice si trae texto.
    api.use({ "POST api/bank-statements/": statement({ id: uid(91) }), [`GET api/bank-statements/${uid(91)}/`]: statement({ id: uid(91) }) });
    await userEvent.upload(input, new File(["%PDF"], "cartola.pdf", { type: "application/pdf" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Subir y revisar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(currentLocation()).toContain(`cartola=${uid(91)}`));
  });

  it("sin cartolas invita a subir la primera", async () => {
    api.use({ "GET api/bank-statements/": paginated([]) });
    renderPage(<ReconciliationPage />, "/dashboard/pagos/conciliacion");
    expect(await screen.findByText(/Sube la cartola del banco/)).toBeInTheDocument();
    expect(api.count("GET", "api/bank-movements/")).toBe(0);
  });

  it("el Invitado lee pero no confirma ni sube", async () => {
    api.use({ "GET api/users/me/": makeProfile({ role: "GUEST", permissions: { write_portfolio: false } }) });
    renderPage(<ReconciliationPage />, "/dashboard/pagos/conciliacion");
    await screen.findByText(/TEF de Camila Rojas/);
    expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Asignar a mano" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Subir cartola" })).toBeDisabled();
    expect(screen.getByText("Tu rol es Invitado: solo puedes consultar.")).toBeInTheDocument();
  });

  it("un Corredor que ve solo sus propiedades no la usa (ni ve el enlace en Pagos)", async () => {
    api.use({
      "GET api/users/me/": makeProfile({ role: "USER", permissions: { see_all_properties: false } }),
      "GET api/payments/": paginated([]),
    });
    renderPage(<ReconciliationPage />, "/dashboard/pagos/conciliacion");
    expect(await screen.findByText(/tu cuenta ve solo las propiedades a tu cargo/)).toBeInTheDocument();
    await waitFor(() => expect(api.count("GET", "api/users/me/")).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "Subir cartola" })).not.toBeInTheDocument();
  });

  it("Pagos lleva a la conciliación a quien ve toda la cartera", async () => {
    api.use({ "GET api/payments/": paginated([]) });
    renderPage(<PaymentsPage />, "/dashboard/pagos");
    expect(await screen.findByRole("link", { name: "Conciliar cartola" })).toHaveAttribute("href", "/dashboard/pagos/conciliacion");
  });
});
