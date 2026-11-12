import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import PropertiesPage from "./PropertiesPage";
import {
  useProperties,
  useProperty,
  usePropertyActions,
  usePropertyHistory,
  usePropertySummary,
} from "../../hooks/useProperties";
import { useMe } from "../../hooks/useMe";
import { useAgents } from "../../hooks/useUsers";
import { makeProfile } from "../../test/fixtures";
import type { Property, PropertySummary } from "../../types/api";

vi.mock("../../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useMe")>()),
  useToday: () => "2026-11-09",
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
}));
vi.mock("../../hooks/useUsers", () => ({ useAgents: vi.fn(() => ({ data: [], isLoading: false })) }));
vi.mock("../../hooks/useDashboard", () => ({ useUf: () => ({ data: { date: "2026-11-09", value: 40000 } }) }));
vi.mock("../../hooks/useCoreData", () => ({
  usePropertyTypes: () => ({
    data: [
      { id: 1, name: "Casa" },
      { id: 2, name: "Departamento" },
    ],
  }),
  useRegions: () => ({ data: [{ id: 13, name: "Región Metropolitana de Santiago" }] }),
  useTowns: () => ({
    data: [
      { id: 101, name: "Santiago" },
      { id: 102, name: "Ñuñoa" },
    ],
  }),
  useLandlords: () => ({
    data: [{ id: 7, name: "Patricia", surname: "Valenzuela Rojas", rut: "9.876.543-3" }],
    isLoading: false,
  }),
}));
vi.mock("../../hooks/useProperties", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useProperties")>()),
  useProperties: vi.fn(),
  usePropertySummary: vi.fn(),
  useProperty: vi.fn(),
  usePropertyHistory: vi.fn(),
  usePropertyActions: vi.fn(),
}));

const base = {
  town: 101,
  town_name: "Santiago",
  town_detail: { id: 101, name: "Santiago", region: 13 },
  landlord: 7,
  landlord_name: "Patricia Valenzuela",
  property_type: 2,
  property_type_name: "Departamento",
  is_uf: true,
  price_clp: null,
  room_qty: 2,
  bath_qty: 1,
  floor: 11,
  parking_qty: 1,
  storage_qty: 0,
  active: true,
  images: [],
  rentals_count: 0,
  current_rental: null,
} as unknown as Property;

const rented: Property = {
  ...base,
  id: 3,
  street_name: "Av. Matta",
  num1: "820",
  num2: "depto 1103",
  size: 45,
  rol_sii: "0498-207",
  price_uf: "2150.00",
  available: false,
  available_since: null,
  rentals_count: 2,
  has_balcony: true,
  current_rental: {
    id: 31,
    tenant: { id: 1, full_name: "Camila Rojas" },
    price_clp: 450000,
    start_date: "2026-03-01",
    end_date: "2027-03-01",
    status: "current",
  },
};
const free: Property = {
  ...base,
  id: 4,
  street_name: "Carmen",
  num1: "1250",
  num2: null,
  size: 39,
  rol_sii: null,
  price_uf: null,
  price_clp: 76000000,
  available: true,
  available_since: "2026-10-17",
};

const summary: PropertySummary = {
  all: { count: 2, value_uf: 4050 },
  rented: { count: 1, value_uf: 2150 },
  available: { count: 1, value_uf: 1900 },
  landlords: 1,
  unassigned: { count: 0, value_uf: 0 },
  oldest_available: { id: 4, address: "Carmen 1250", available_since: "2026-10-17", days: 23 },
  uf_value: 40000,
};

const actions = {
  create: { mutateAsync: vi.fn(() => Promise.resolve({ id: 50 })), isPending: false },
  update: { mutateAsync: vi.fn(() => Promise.resolve({ id: 3 })), isPending: false },
  remove: { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false },
  addImages: { mutateAsync: vi.fn(), isPending: false },
  removeImage: { mutateAsync: vi.fn(), isPending: false },
  assignAgent: { mutateAsync: vi.fn(() => Promise.resolve({ updated: 1, agent: 5 })), isPending: false },
};

function Ubicacion() {
  const { search } = useLocation();
  return <span data-testid="ubicacion">{decodeURIComponent(search)}</span>;
}
const ubicacion = () => screen.getByTestId("ubicacion").textContent;

const renderPage = (url = "/dashboard/propiedades") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard/propiedades" element={<PropertiesPage />} />
      </Routes>
      <Ubicacion />
    </MemoryRouter>,
  );

const filas = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("Propiedades", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useProperties).mockReturnValue({
      data: { count: 2, next: null, previous: null, results: [rented, free] },
      isLoading: false,
    } as never);
    vi.mocked(usePropertySummary).mockReturnValue({ data: summary } as never);
    vi.mocked(useProperty).mockImplementation(((id: number | null) => ({
      data: id === 3 ? rented : id === 4 ? free : undefined,
      isLoading: false,
      isError: false,
    })) as never);
    vi.mocked(usePropertyHistory).mockReturnValue({
      rentals: { data: [], isLoading: false },
      expenses: { data: [], isLoading: false },
    } as never);
    vi.mocked(usePropertyActions).mockReturnValue(actions as never);
  });

  it("resume la cartera y lista las propiedades con estado y valor", () => {
    renderPage();
    expect(screen.getByText(/Administras/).closest("p")).toHaveTextContent(
      "Administras dos propiedades de un propietario. 1 está arrendada y 1 disponible; Carmen 1250 lleva 23 días sin arrendatario.",
    );
    expect(filas()[0]).toHaveTextContent("Av. Matta 820, depto 1103");
    expect(filas()[0]).toHaveTextContent("Depto. · 45 m² · 2D 1B");
    expect(filas()[0]).toHaveTextContent("ArrendadaCamila Rojas · hasta 1 mar 2027");
    expect(filas()[0]).toHaveTextContent("UF 2.150");
    // Solo con valor en pesos: se convierte con la UF de hoy (76.000.000 / 40.000).
    expect(filas()[1]).toHaveTextContent("Disponiblehace 23 días");
    expect(filas()[1]).toHaveTextContent("UF 1.900");
    expect(screen.getByText("Valor total").nextSibling).toHaveTextContent("UF 4.050");
  });

  it("si ninguna o todas están arrendadas lo dice con palabras, sin un 0 suelto", () => {
    const none = { ...summary, rented: { count: 0, value_uf: 0 }, available: { count: 2, value_uf: 4050 } };
    vi.mocked(usePropertySummary).mockReturnValue({ data: none } as never);
    const { unmount } = renderPage();
    expect(screen.getByText(/Administras/).closest("p")).toHaveTextContent(
      "Administras dos propiedades de un propietario. Ninguna está arrendada; Carmen 1250 lleva 23 días sin arrendatario.",
    );
    unmount();

    const all = { ...summary, rented: { count: 2, value_uf: 4050 }, available: { count: 0, value_uf: 0 }, oldest_available: null };
    vi.mocked(usePropertySummary).mockReturnValue({ data: all } as never);
    renderPage();
    expect(screen.getByText(/Administras/).closest("p")).toHaveTextContent(
      "Administras dos propiedades de un propietario. Todas están arrendadas.",
    );
  });

  it("filtra por estado, tipo y búsqueda", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Disponibles 1" }));
    expect(ubicacion()).toBe("?filtro=disponibles");
    expect(screen.getByText("Valor total").nextSibling).toHaveTextContent("UF 1.900");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Tipo de propiedad" }), "1");
    expect(useProperties).toHaveBeenLastCalledWith({ filter: "disponibles", search: "", type: "1", agent: "", page: 1 });
    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar propiedades" }), "matta");
    await waitFor(() =>
      expect(useProperties).toHaveBeenLastCalledWith({ filter: "disponibles", search: "matta", type: "1", agent: "", page: 1 }),
    );
    expect(usePropertySummary).toHaveBeenCalledWith({ search: "matta", type: "1", agent: "" });
  });

  it("la ficha no deja eliminar una propiedad con contratos y explica por qué", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Av. Matta 820, depto 1103" }));
    expect(ubicacion()).toBe("?propiedad=3");
    const ficha = screen.getByRole("dialog");
    expect(ficha).toHaveTextContent("Arrendada a Camila Rojas hasta el 1 de marzo de 2027.");
    expect(ficha).toHaveTextContent("ValorUF 2.150");
    expect(ficha).toHaveTextContent("En pesos, a la UF de hoy$86.000.000");
    expect(ficha).toHaveTextContent("Balcón");
    expect(within(ficha).getByRole("button", { name: "Eliminar" })).toBeDisabled();
    expect(ficha).toHaveTextContent("No se puede eliminar: tiene 2 contratos asociados.");
    expect(within(ficha).queryByRole("link", { name: "Nuevo arriendo" })).not.toBeInTheDocument();
  });

  it("una propiedad disponible ofrece un nuevo arriendo y se puede eliminar", async () => {
    renderPage("/dashboard/propiedades?propiedad=4");
    const ficha = screen.getByRole("dialog");
    expect(within(ficha).getByRole("link", { name: "Nuevo arriendo" })).toHaveAttribute(
      "href",
      "/dashboard/arriendos?nuevo=1&propiedad=4",
    );
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(actions.remove.mutateAsync).toHaveBeenCalledWith(4);
  });

  it("crea una propiedad en cuatro pasos y abre su ficha", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Nueva propiedad" }));
    const panel = screen.getByRole("dialog", { name: "Nueva propiedad" });

    await user.click(within(panel).getByRole("button", { name: "Siguiente" }));
    expect(await within(panel).findByText("Elige la comuna.")).toBeInTheDocument();
    expect(within(panel).getByText("Falta el valor de la propiedad.")).toBeInTheDocument();

    await user.selectOptions(within(panel).getByLabelText("Comuna"), "101");
    await user.type(within(panel).getByLabelText("Calle"), "Lira");
    await user.type(within(panel).getByLabelText("Número"), "340");
    await user.selectOptions(within(panel).getByLabelText("Tipo de propiedad"), "2");
    await user.type(within(panel).getByLabelText("Valor de la propiedad"), "2300");
    await user.type(within(panel).getByLabelText("Superficie (m²)"), "42");
    expect(within(panel).getByText("$92.000.000 con la UF de hoy")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Siguiente" }));

    await user.type(within(panel).getByLabelText("Dormitorios"), "1");
    await user.click(within(panel).getByRole("checkbox", { name: "Bodega" }));
    await user.click(within(panel).getByRole("button", { name: "Siguiente" }));

    await user.click(within(panel).getByRole("combobox", { name: "Propietario" }));
    await user.click(await screen.findByRole("option", { name: /Valenzuela Rojas, Patricia/ }));
    await user.click(within(panel).getByRole("button", { name: "Siguiente" }));

    expect(panel).toHaveTextContent("DirecciónLira 340");
    expect(panel).toHaveTextContent("ValorUF 2.300");
    expect(panel).toHaveTextContent("TieneBodega");
    await user.click(within(panel).getByRole("button", { name: "Crear propiedad" }));
    await waitFor(() => expect(actions.create.mutateAsync).toHaveBeenCalled());
    expect(actions.create.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        town: 101,
        street_name: "Lira",
        num1: "340",
        property_type: 2,
        size: 42,
        room_qty: 1,
        has_storage: true,
        is_uf: true,
        price_uf: "2300.00",
        price_clp: 92000000,
        landlord: 7,
      }),
    );
    await waitFor(() => expect(ubicacion()).toBe("?propiedad=50"));
  });

  it("edita una propiedad desde su ficha sin reenviar el valor si no cambió", async () => {
    const user = userEvent.setup();
    renderPage("/dashboard/propiedades?propiedad=3");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Editar" }));
    const panel = await screen.findByRole("dialog", { name: "Editar Av. Matta 820, depto 1103" });
    expect(within(panel).getByLabelText("Calle")).toHaveValue("Av. Matta");
    await user.clear(within(panel).getByLabelText("Calle"));
    await user.type(within(panel).getByLabelText("Calle"), "Av. Matta Oriente");
    await user.click(within(panel).getByRole("button", { name: /4 Revisión/ }));
    await user.click(within(panel).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(actions.update.mutateAsync).toHaveBeenCalled());
    const [{ id, data }] = actions.update.mutateAsync.mock.calls[0] as unknown as [{ id: number; data: Record<string, unknown> }];
    expect(id).toBe(3);
    expect(data.street_name).toBe("Av. Matta Oriente");
    expect("price_uf" in data).toBe(false);
  });
});

describe("Propiedades: corredor a cargo y roles", () => {
  const AGENTS = [
    { id: 2, full_name: "Ana Pérez", role: "ADMIN" as const },
    { id: 5, full_name: "Luis Soto", role: "USER" as const },
  ];
  const withAgent: Property = { ...rented, agent: 5, agent_detail: AGENTS[1] };
  const withoutAgent: Property = { ...free, agent: null, agent_detail: null };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useProperties).mockReturnValue({
      data: { count: 2, next: null, previous: null, results: [withAgent, withoutAgent] },
      isLoading: false,
    } as never);
    vi.mocked(usePropertySummary).mockReturnValue({ data: { ...summary, unassigned: { count: 1, value_uf: 1900 } } } as never);
    vi.mocked(useProperty).mockImplementation(((id: number | null) => ({
      data: id === 3 ? withAgent : id === 4 ? withoutAgent : undefined,
      isLoading: false,
      isError: false,
    })) as never);
    vi.mocked(usePropertyHistory).mockReturnValue({
      rentals: { data: [], isLoading: false },
      expenses: { data: [], isLoading: false },
    } as never);
    vi.mocked(usePropertyActions).mockReturnValue(actions as never);
    vi.mocked(useAgents).mockReturnValue({ data: AGENTS, isLoading: false } as never);
    vi.mocked(useMe).mockReturnValue({ data: makeProfile() } as never);
  });

  it("una administradora ve el corredor a cargo, las que no tienen y reasigna en lote", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByText(/Administras/).closest("p")).toHaveTextContent("Una no tiene corredor a cargo: asígnalas.");
    expect(filas()[0]).toHaveTextContent("Luis Soto");
    expect(filas()[1]).toHaveTextContent("Sin corredor a cargo");

    await user.click(within(filas()[1]).getByRole("checkbox", { name: "Seleccionar Carmen 1250" }));
    const lote = screen.getByRole("region", { name: "Reasignar en lote" });
    expect(lote).toHaveTextContent("una seleccionada");
    expect(within(lote).getByRole("button", { name: "Reasignar" })).toBeDisabled();
    await user.selectOptions(within(lote).getByRole("combobox", { name: "Reasignar a" }), "5");
    await user.click(within(lote).getByRole("button", { name: "Reasignar" }));
    await waitFor(() => expect(actions.assignAgent.mutateAsync).toHaveBeenCalledWith({ properties: [4], agent: 5 }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Reasignar en lote" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "asígnalas" }));
    expect(ubicacion()).toBe("?filtro=sin-corredor");
    expect(screen.getByRole("button", { name: "Sin corredor 1" })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Corredor a cargo" }), "5");
    expect(ubicacion()).toBe("?filtro=sin-corredor&corredor=5");
    expect(useProperties).toHaveBeenLastCalledWith({ filter: "sin-corredor", search: "", type: "", agent: "5", page: 1 });
  });

  it("la ficha cambia el corredor a cargo", async () => {
    const user = userEvent.setup();
    renderPage("/dashboard/propiedades?propiedad=4");
    const ficha = screen.getByRole("dialog");
    const select = within(ficha).getByRole("combobox", { name: "Corredor a cargo" });
    expect(select).toHaveValue("");
    await user.selectOptions(select, "2");
    await waitFor(() => expect(actions.update.mutateAsync).toHaveBeenCalledWith({ id: 4, data: { agent: 2 } }));
  });

  it("el invitado solo consulta: sin altas, ediciones ni casillas", () => {
    vi.mocked(useMe).mockReturnValue({
      data: makeProfile({
        role: "GUEST",
        permissions: { manage_users: false, manage_catalogs: false, manage_organization: false, assign_agents: false, write_portfolio: false },
      }),
    } as never);
    renderPage("/dashboard/propiedades?propiedad=4");
    expect(screen.queryByRole("button", { name: "Nueva propiedad" })).not.toBeInTheDocument();
    expect(screen.getByText("Tu rol es Invitado: solo puedes consultar.")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Seleccionar/ })).not.toBeInTheDocument();
    const ficha = screen.getByRole("dialog");
    expect(within(ficha).queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
    expect(within(ficha).queryByText("Agregar fotos")).not.toBeInTheDocument();
    expect(ficha).toHaveTextContent("Corredor a cargoSin corredor a cargo");
  });

  it("un corredor con «solo las propias» no ve la columna ni el filtro del corredor", () => {
    vi.mocked(useMe).mockReturnValue({
      data: makeProfile({
        id: 5,
        role: "USER",
        organization: { id: 1, kind: "legal", display_name: "Fuentes Propiedades", property_access: "assigned" },
        permissions: { manage_users: false, manage_organization: false, assign_agents: false, see_all_properties: false },
      }),
    } as never);
    renderPage();
    expect(screen.queryByRole("combobox", { name: "Corredor a cargo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sin corredor/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/no tiene corredor a cargo/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nueva propiedad" })).toBeInTheDocument();
  });
});
