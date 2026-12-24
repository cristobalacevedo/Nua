import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import PeoplePage from "./PeoplePage";
import { usePeople, usePeopleSummary, usePerson, usePersonActions, useTenantRentals } from "../../hooks/usePeople";
import { useLandlordProperties } from "../../hooks/useProperties";
import { makeRental, uid } from "../../test/fixtures";
import type { Person } from "../../types/api";

vi.mock("../../components/person/Settlements", () => ({ SettlementsSection: () => null }));
vi.mock("../../hooks/useRisk", () => ({ useRiskAssessments: () => ({ data: [], isLoading: false, isSuccess: true }) }));
vi.mock("../../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useMe")>()),
  useToday: () => "2026-11-09",
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
  useHasRisk: vi.fn(() => true),
}));
vi.mock("../../hooks/useCoreData", () => ({
  useBanks: () => ({
    data: [
      { id: 1, name: "Banco de Chile" },
      { id: 2, name: "BancoEstado" },
    ],
  }),
  useBankAccountTypes: () => ({
    data: [
      { id: 1, name: "Cuenta corriente" },
      { id: 2, name: "Cuenta vista" },
    ],
  }),
}));
vi.mock("../../hooks/usePeople", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/usePeople")>()),
  usePeople: vi.fn(),
  usePeopleSummary: vi.fn(),
  usePerson: vi.fn(),
  usePersonActions: vi.fn(),
  useTenantRentals: vi.fn(),
}));
vi.mock("../../hooks/useProperties", () => ({ useLandlordProperties: vi.fn() }));

const person = (overrides: Partial<Person>): Person =>
  ({
    rut: "9.876.543-3",
    email: "patricia@ejemplo.cl",
    phone: "+56 9 8123 4567",
    bank: 1,
    bank_name: "Banco de Chile",
    bank_account_type: 1,
    bank_account_type_display: "Cuenta corriente",
    account_num: "001-23456-7",
    active: true,
    next_payment_date: null,
    ...overrides,
  }) as Person;

const patricia = person({
  id: uid(7),
  name: "Patricia",
  surname: "Valenzuela Rojas",
  type: "landlord",
  summary: { properties: 2, rented: 1, monthly_rent: 480000 },
});
const jorge = person({
  id: uid(8),
  name: "Jorge",
  surname: "Contreras",
  type: "landlord",
  summary: { properties: 0, rented: 0, monthly_rent: 0 },
});
const camila = person({
  id: uid(1),
  name: "Camila",
  surname: "Rojas",
  type: "tenant",
  rut: "12.345.678-5",
  summary: {
    active_rental: {
      id: uid(31),
      property: { id: uid(1), address: "Av. Italia 1420", unit: "depto 52", town: "Ñuñoa" },
      price_clp: 450000,
      price_uf: null,
      start_date: "2026-09-03",
      end_date: "2026-12-03",
      next_installment: { id: uid(3), due_date: "2026-11-03", amount: 450000 },
    },
    rentals: 1,
  },
});
const tomas = person({
  id: uid(2),
  name: "Tomás",
  surname: "Herrera",
  type: "tenant",
  rut: "16.902.574-0",
  summary: { active_rental: null, rentals: 2 },
});

const actions = {
  create: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(60) })), isPending: false },
  update: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(7) })), isPending: false },
  remove: { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false },
};

function Ubicacion() {
  const { search } = useLocation();
  return <span data-testid="ubicacion">{decodeURIComponent(search)}</span>;
}
const ubicacion = () => screen.getByTestId("ubicacion").textContent;

const renderPage = (url = "/dashboard/personas") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard/personas" element={<PeoplePage />} />
      </Routes>
      <Ubicacion />
    </MemoryRouter>,
  );

const filas = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("RF03 Personas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePeopleSummary).mockReturnValue({
      data: { landlords: 2, tenants: 2, tenants_with_rental: 1, tenants_overdue: 1 },
    } as never);
    vi.mocked(usePeople).mockImplementation((({ kind }: { kind: string }) => ({
      data: { count: 2, next: null, previous: null, results: kind === "propietarios" ? [patricia, jorge] : [camila, tomas] },
      isLoading: false,
    })) as never);
    vi.mocked(usePerson).mockImplementation(((_kind: string, id: string | null) => ({
      data: [patricia, jorge, camila, tomas].find((p) => p.id === id),
      isLoading: false,
      isError: false,
    })) as never);
    vi.mocked(usePersonActions).mockReturnValue(actions as never);
    vi.mocked(useLandlordProperties).mockReturnValue({ data: [], isLoading: false } as never);
    vi.mocked(useTenantRentals).mockReturnValue({ data: [makeRental()], isLoading: false } as never);
  });

  it("resume el directorio y lista propietarios con sus propiedades y cuenta", () => {
    renderPage();
    expect(screen.getByText(/Tienes/).closest("p")).toHaveTextContent(
      "Tienes dos propietarios y dos arrendatarios, 1 de ellos con contrato vigente. Un arrendatario debe cuotas atrasadas.",
    );
    expect(filas()[0]).toHaveTextContent("Valenzuela Rojas, Patricia");
    expect(filas()[0]).toHaveTextContent("2 propiedades1 arrendada");
    expect(filas()[0]).toHaveTextContent("Banco de ChileCuenta corriente · 001-23456-7");
    expect(filas()[0]).toHaveTextContent("$480.000");
    expect(filas()[1]).toHaveTextContent("Sin propiedades");
  });

  it("cambia a arrendatarios y muestra su arriendo y próxima cuota", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Arrendatarios 2" }));
    await waitFor(() => expect(ubicacion()).toBe("?tipo=arrendatarios"));
    expect(usePeople).toHaveBeenLastCalledWith({ kind: "arrendatarios", search: "", page: 1 });
    expect(filas()[0]).toHaveTextContent("Av. Italia 1420, depto 52Ñuñoa");
    expect(filas()[0]).toHaveTextContent("03 nov6 días de atraso");
    expect(filas()[1]).toHaveTextContent("Sin arriendo vigente");
  });

  it("las fichas bloquean eliminar con la razón real", async () => {
    renderPage(`/dashboard/personas?tipo=propietarios&persona=${uid(7)}`);
    let ficha = screen.getByRole("dialog");
    expect(ficha).toHaveTextContent("Datos bancariospara liquidaciones");
    expect(within(ficha).getByRole("button", { name: "Eliminar" })).toBeDisabled();
    expect(ficha).toHaveTextContent("No se puede eliminar: tiene 2 propiedades a su nombre.");
    await userEvent.click(within(ficha).getByRole("button", { name: "Cerrar" }));

    renderPage(`/dashboard/personas?tipo=arrendatarios&persona=${uid(2)}`);
    const dialogs = screen.getAllByRole("dialog");
    ficha = dialogs[dialogs.length - 1];
    expect(ficha).toHaveTextContent("No se puede eliminar: tiene contratos en su historial.");
  });

  it("muestra el arriendo vigente del arrendatario con sus cuotas", () => {
    renderPage(`/dashboard/personas?tipo=arrendatarios&persona=${uid(1)}`);
    const ficha = screen.getByRole("dialog");
    expect(ficha).toHaveTextContent("No se puede eliminar: tiene un contrato vigente.");
    expect(within(ficha).getByRole("link", { name: "Av. Italia 1420, depto 52" })).toHaveAttribute(
      "href",
      `/dashboard/arriendos?arriendo=${uid(31)}`,
    );
    expect(ficha).toHaveTextContent("Próxima cuota03 nov · 6 días de atraso");
    expect(ficha).toHaveTextContent("2 de 3 pagadas · 1 impaga");
  });

  it("elimina a un propietario sin propiedades después de confirmar", async () => {
    renderPage(`/dashboard/personas?tipo=propietarios&persona=${uid(8)}`);
    const ficha = screen.getByRole("dialog");
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(ficha).toHaveTextContent("¿Eliminar a Jorge Contreras?");
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(actions.remove.mutateAsync).toHaveBeenCalledWith(uid(8));
  });

  it("crea un propietario con RUT validado y abre su ficha", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Nuevo propietario" }));
    await waitFor(() => expect(ubicacion()).toBe("?nuevo=propietario"));
    const panel = screen.getByRole("dialog", { name: "Nuevo propietario" });

    await user.click(within(panel).getByRole("button", { name: "Crear" }));
    expect(await within(panel).findByText("Falta el nombre.")).toBeInTheDocument();
    expect(within(panel).getByText("Elige el banco.")).toBeInTheDocument();

    await user.type(within(panel).getByLabelText("Nombre"), "Ana Luisa");
    await user.type(within(panel).getByLabelText("Apellidos"), "Cortés Peña");
    await user.type(within(panel).getByLabelText("RUT"), "103456789");
    await user.tab();
    expect(within(panel).getByLabelText("RUT")).toHaveValue("10.345.678-9");
    await user.type(within(panel).getByLabelText("Email"), "ana@ejemplo.cl");
    await user.type(within(panel).getByLabelText("Teléfono"), "+56 9 5678 9123");
    await user.selectOptions(within(panel).getByLabelText("Banco"), "2");
    await user.selectOptions(within(panel).getByLabelText("Tipo de cuenta"), "2");
    await user.type(within(panel).getByLabelText("Número de cuenta"), "123456");
    await user.click(within(panel).getByRole("button", { name: "Crear" }));

    await waitFor(() =>
      expect(actions.create.mutateAsync).toHaveBeenCalledWith({
        name: "Ana Luisa",
        surname: "Cortés Peña",
        rut: "10.345.678-9",
        email: "ana@ejemplo.cl",
        phone: "+56 9 5678 9123",
        bank: 2,
        bank_account_type: 2,
        account_num: "123456",
      }),
    );
    expect(usePersonActions).toHaveBeenCalledWith("propietarios");
    await waitFor(() => expect(ubicacion()).toBe(`?tipo=propietarios&persona=${uid(60)}`));
  });

  it("muestra el RUT repetido en su campo", async () => {
    actions.create.mutateAsync.mockRejectedValueOnce({
      response: { data: { rut: ["Ya existe un arrendatario registrado con este RUT."] } },
    });
    const user = userEvent.setup();
    renderPage("/dashboard/personas?tipo=arrendatarios&nuevo=arrendatario");
    const panel = screen.getByRole("dialog", { name: "Nuevo arrendatario" });
    await user.type(within(panel).getByLabelText("Nombre"), "Camila");
    await user.type(within(panel).getByLabelText("Apellidos"), "Rojas");
    await user.type(within(panel).getByLabelText("RUT"), "12.345.678-5");
    await user.type(within(panel).getByLabelText("Email"), "camila@ejemplo.cl");
    await user.type(within(panel).getByLabelText("Teléfono"), "+56911111111");
    await user.selectOptions(within(panel).getByLabelText("Banco"), "1");
    await user.selectOptions(within(panel).getByLabelText("Tipo de cuenta"), "1");
    await user.type(within(panel).getByLabelText("Número de cuenta"), "1");
    await user.click(within(panel).getByRole("button", { name: "Crear" }));
    expect(await within(panel).findByText("Ya existe un arrendatario registrado con este RUT.")).toBeInTheDocument();
  });
});
