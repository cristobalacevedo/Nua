import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import PaymentsPage from "./PaymentsPage";
import { useMonthPayments, useRegisterPayment, useRentalPayments } from "../../hooks/usePayments";
import { useRental } from "../../hooks/useRental";
import { makePayment, makeRental, personRef, placeRef, uid } from "../../test/fixtures";

vi.mock("../../hooks/useUfOn", () => ({ useUfOn: () => ({ data: undefined, isFetching: false }) }));
vi.mock("../../hooks/useRisk", () => ({ useRiskAssessments: () => ({ data: [], isLoading: false, isSuccess: true }) }));
vi.mock("../../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useMe")>()),
  useToday: () => "2026-11-08",
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
  useHasRisk: vi.fn(() => true),
}));
vi.mock("../../hooks/usePayments", () => ({
  useMonthPayments: vi.fn(),
  useRentalPayments: vi.fn(),
  useRegisterPayment: vi.fn(),
}));
vi.mock("../../hooks/useRental", () => ({
  useRental: vi.fn(),
  useRentalActions: () => ({ setActive: { isPending: false }, remove: { isPending: false } }),
}));

const detail = (id: number, address: string, tenant: string) => ({
  id: uid(id),
  active: true,
  ended_on: null,
  duration_months: 12,
  payment_method: "Transferencia" as const,
  late_fee: null,
  property: placeRef(id, address),
  tenant: personRef(id, tenant),
});

// Noviembre de 2026 con "hoy" = 8 de noviembre.
const month = [
  makePayment({
    id: uid(1),
    rental: uid(31),
    due_date: "2026-11-03",
    number: 3,
    rental_detail: detail(31, "Av. Italia 1420", "Camila Rojas"),
  }),
  makePayment({
    id: uid(2),
    rental: uid(32),
    due_date: "2026-11-05",
    payment_date: "2026-11-07",
    payment_method: "Efectivo",
    number: 1,
    rental_detail: detail(32, "Los Leones 2270", "Matías Soto"),
  }),
  makePayment({
    id: uid(3),
    rental: uid(33),
    due_date: "2026-11-20",
    amount: 300000,
    number: 8,
    rental_detail: detail(33, "Condell 1190", "Ana Pérez"),
  }),
];

const register = { mutateAsync: vi.fn(() => Promise.resolve({})), isPending: false };

function Ubicacion() {
  const { search } = useLocation();
  return <span data-testid="ubicacion">{search}</span>;
}
const ubicacion = () => screen.getByTestId("ubicacion").textContent;

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard/pagos" element={<PaymentsPage />} />
        <Route path="/dashboard/arriendos/:id/pagos" element={<PaymentsPage />} />
      </Routes>
      <Ubicacion />
    </MemoryRouter>,
  );

const filas = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("RF07 Pagos del mes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    vi.mocked(useMonthPayments).mockReturnValue({ data: month, isLoading: false, isError: false } as never);
    vi.mocked(useRegisterPayment).mockReturnValue(register as never);
    vi.mocked(useRental).mockReturnValue({ data: undefined, isLoading: false, isError: false } as never);
  });

  it("resume el mes y lista las cuotas con su estado", () => {
    renderAt("/dashboard/pagos");
    expect(useMonthPayments).toHaveBeenCalledWith("2026-11");
    expect(screen.getByText(/se esperan/).closest("p")).toHaveTextContent(
      "En noviembre se esperan $1.200.000 en tres cuotas. Llevas $450.000 recaudado y faltan $750.000; una cuota ya está atrasada.",
    );
    expect(screen.getByRole("img", { name: /Recaudado 38 %, atrasado 38 %, por vencer 25 %/ })).toBeInTheDocument();
    expect(filas()[0]).toHaveTextContent("03 nov");
    expect(filas()[0]).toHaveTextContent("5 días de atrasosin pago registrado");
    expect(filas()[1]).toHaveTextContent("Pagada el 07 nov2 días tarde · Efectivo");
    expect(filas()[2]).toHaveTextContent("Vence en 12 díasTransferencia");
    expect(within(filas()[1]).queryByRole("button", { name: /Registrar/ })).not.toBeInTheDocument();
  });

  it("filtra las atrasadas desde la frase y cambia de mes", async () => {
    renderAt("/dashboard/pagos");
    await userEvent.click(screen.getByRole("button", { name: "una cuota ya está atrasada" }));
    expect(filas()).toHaveLength(1);
    expect(screen.getByText("Total atrasado").nextSibling).toHaveTextContent("$450.000");

    await userEvent.click(screen.getByRole("button", { name: "‹ octubre" }));
    await waitFor(() => expect(ubicacion()).toContain("mes=2026-10"));
    expect(useMonthPayments).toHaveBeenLastCalledWith("2026-10");
    await userEvent.click(screen.getByRole("button", { name: "Volver a noviembre" }));
    await waitFor(() => expect(ubicacion()).not.toContain("mes="));
  });

  it("registra el pago de una cuota con fecha y método", async () => {
    renderAt("/dashboard/pagos");
    await userEvent.click(within(filas()[0]).getByRole("button", { name: /Registrar/ }));
    const panel = screen.getByRole("dialog");
    expect(panel).toHaveTextContent("Esta cuota venció el 3 de noviembre y lleva 5 días de atraso.");
    expect(panel).toHaveTextContent("Cuota3 de 12");
    expect(within(panel).getByLabelText("Fecha de pago")).toHaveValue("08/11/2026");
    expect(within(panel).getByLabelText("Método")).toHaveValue("Transferencia");

    await userEvent.selectOptions(within(panel).getByLabelText("Método"), "Efectivo");
    await userEvent.click(within(panel).getByRole("button", { name: "Registrar $450.000" }));
    expect(register.mutateAsync).toHaveBeenCalledWith({ id: uid(1), payment_date: "2026-11-08", payment_method: "Efectivo" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("no acepta una fecha de pago futura", async () => {
    renderAt("/dashboard/pagos");
    await userEvent.click(within(filas()[2]).getByRole("button", { name: /Registrar/ }));
    const panel = screen.getByRole("dialog");
    const fecha = within(panel).getByLabelText("Fecha de pago");
    await userEvent.clear(fecha);
    await userEvent.type(fecha, "30/11/2026");
    await userEvent.click(within(panel).getByRole("button", { name: "Registrar $300.000" }));
    expect(panel).toHaveTextContent("La fecha de pago no puede ser futura.");
    expect(register.mutateAsync).not.toHaveBeenCalled();
  });
});

describe("RF07 Pagos de un contrato", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRegisterPayment).mockReturnValue(register as never);
    const ended = { ...detail(31, "Av. Italia 1420", "Camila Rojas"), active: false, ended_on: "2026-11-01" };
    vi.mocked(useRental).mockReturnValue({
      data: makeRental({
        active: false,
        status: "ended",
        ended_on: "2026-11-01",
        installments: { total: 3, paid: 2, paid_late: 1, overdue: 0, pending: 0, voided: 1 },
      }),
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useRentalPayments).mockReturnValue({
      data: [
        makePayment({ id: uid(1), due_date: "2026-09-03", payment_date: "2026-09-03", number: 1, rental_detail: ended }),
        makePayment({ id: uid(2), due_date: "2026-10-03", payment_date: "2026-10-09", number: 2, rental_detail: ended }),
        makePayment({ id: uid(3), due_date: "2026-11-03", voided: true, number: 3, rental_detail: ended }),
      ],
      isLoading: false,
      isError: false,
    } as never);
  });

  it("DEF-31 sin ninguna pagada, la frase nombra solo las partes que tienen cuotas", () => {
    vi.mocked(useRentalPayments).mockReturnValue({
      data: [
        makePayment({ id: uid(1), due_date: "2026-09-03", number: 1, rental_detail: detail(31, "Av. Italia 1420, depto 52", "Camila Rojas") }),
        makePayment({ id: uid(2), due_date: "2026-10-03", number: 2, rental_detail: detail(31, "Av. Italia 1420, depto 52", "Camila Rojas") }),
      ],
      isLoading: false,
      isError: false,
    } as never);
    renderAt(`/dashboard/arriendos/${uid(31)}/pagos`);
    const sentence = screen.getByText(/arrendado a/).closest("p");
    expect(sentence).toHaveTextContent("De 2 cuotas hay dos atrasadas.");
    expect(sentence).not.toHaveTextContent("ninguna pagada");
  });

  it("muestra todas las cuotas, también las que quedaron sin efecto", () => {
    renderAt(`/dashboard/arriendos/${uid(31)}/pagos`);
    expect(useRentalPayments).toHaveBeenCalledWith(uid(31));
    expect(screen.getByText(/arrendado a/).closest("p")).toHaveTextContent(
      "Av. Italia 1420, depto 52, arrendado a Camila Rojas. De 2 cuotas hay dos pagadas. Una quedó sin efecto al finalizar el contrato.",
    );
    expect(filas()).toHaveLength(3);
    expect(filas()[0]).toHaveTextContent("013 sep 2026");
    expect(filas()[2]).toHaveTextContent("Sin efectocontrato finalizado el 1 nov 2026");
    expect(within(filas()[2]).queryByRole("button", { name: /Registrar/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Todos los pagos" })).toHaveAttribute("href", "/dashboard/pagos");
  });

  it("un enlace con un id numérico no consulta la API y dice que no se encontró", () => {
    renderAt("/dashboard/arriendos/62/pagos");
    expect(screen.getByText("No se encontró el contrato")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a Arriendos" })).toHaveAttribute("href", "/dashboard/arriendos");
    expect(useRental).not.toHaveBeenCalled();
    expect(useRentalPayments).not.toHaveBeenCalled();
  });

  it("un contrato que no existe o es de otra corredora muestra el mismo aviso", () => {
    vi.mocked(useRental).mockReturnValue({ data: undefined, isLoading: false, isError: true } as never);
    renderAt(`/dashboard/arriendos/${uid(99)}/pagos`);
    expect(screen.getByText("No se encontró el contrato")).toBeInTheDocument();
    expect(screen.getByText(/Puede que se haya eliminado o que el enlace no sea válido/)).toBeInTheDocument();
  });
});
