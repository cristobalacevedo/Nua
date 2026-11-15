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
import { makeOrganizationSummary, makeProfile, uid } from "../../test/fixtures";
import type { Property, PropertySummary } from "../../types/api";

vi.mock("../../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useMe")>()),
  useToday: () => "2026-11-09",
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
  useHasRisk: vi.fn(() => true),
}));
vi.mock("../../hooks/useUsers", () => ({ useAgents: vi.fn(() => ({ data: [], isLoading: false })) }));
vi.mock("../../hooks/useDashboard", () => ({ useUf: () => ({ data: { date: "2026-11-09", value: 40000 } }) }));
vi.mock("../../hooks/useCoreData", () => ({
  usePropertyTypes: () => ({
    data: [
      { id: uid(1), name: "Casa" },
      { id: uid(2), name: "Departamento" },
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
    data: [{ id: uid(7), name: "Patricia", surname: "Valenzuela Rojas", rut: "9.876.543-3" }],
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
  landlord: uid(7),
  landlord_name: "Patricia Valenzuela",
  property_type: uid(2),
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
  id: uid(3),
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
    id: uid(31),
    tenant: { id: uid(1), full_name: "Camila Rojas" },
    price_clp: 450000,
    start_date: "2026-03-01",
    end_date: "2027-03-01",
    status: "current",
  },
};
const free: Property = {
  ...base,
  id: uid(4),
  street_name: "Carmen",
  num1: "1250",
  num2: null,
  size: 39,
  rol_sii: null,
  // Ingresada en pesos; price_uf quedó calculado con la UF del día en que se guardó.
  is_uf: false,
  price_uf: "1950.00",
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
  archived: { count: 0, value_uf: 0 },
  oldest_available: { id: uid(4), address: "Carmen 1250", available_since: "2026-10-17", days: 23 },
  uf_value: 40000,
};

const actions = {
  create: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(50) })), isPending: false },
  update: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(3) })), isPending: false },
  remove: { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false },
  addImages: { mutateAsync: vi.fn(), isPending: false },
  removeImage: { mutateAsync: vi.fn(), isPending: false },
  archive: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(4) })), isPending: false },
  unarchive: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(4) })), isPending: false },
  assignAgent: { mutateAsync: vi.fn(() => Promise.resolve({ updated: 1, agent: uid(5) })), isPending: false },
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
    vi.mocked(useProperty).mockImplementation(((id: string | null) => ({
      data: id === uid(3) ? rented : id === uid(4) ? free : undefined,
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
    // Ingresada en pesos: se convierte con la UF de hoy (76.000.000 / 40.000), no con la UF guardada.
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
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Tipo de propiedad" }), uid(1));
    expect(useProperties).toHaveBeenLastCalledWith({ filter: "disponibles", search: "", type: uid(1), agent: "", page: 1 });
    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar propiedades" }), "matta");
    await waitFor(() =>
      expect(useProperties).toHaveBeenLastCalledWith({ filter: "disponibles", search: "matta", type: uid(1), agent: "", page: 1 }),
    );
    expect(usePropertySummary).toHaveBeenCalledWith({ search: "matta", type: uid(1), agent: "" });
  });

  it("la ficha no deja eliminar una propiedad con contratos y explica por qué", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Av. Matta 820, depto 1103" }));
    expect(ubicacion()).toBe(`?propiedad=${uid(3)}`);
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
    renderPage(`/dashboard/propiedades?propiedad=${uid(4)}`);
    const ficha = screen.getByRole("dialog");
    // El valor se muestra como se ingresó (en pesos) y la UF, con la de hoy.
    expect(ficha).toHaveTextContent("Valor$76.000.000");
    expect(ficha).toHaveTextContent("En UF, a la UF de hoyUF 1.900");
    expect(within(ficha).getByRole("link", { name: "Nuevo arriendo" })).toHaveAttribute(
      "href",
      `/dashboard/arriendos?nuevo=1&propiedad=${uid(4)}`,
    );
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(actions.remove.mutateAsync).toHaveBeenCalledWith(uid(4));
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
    await user.selectOptions(within(panel).getByLabelText("Tipo de propiedad"), uid(2));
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
        property_type: uid(2),
        size: 42,
        room_qty: 1,
        has_storage: true,
        is_uf: true,
        price_uf: "2300.00",
        price_clp: 92000000,
        landlord: uid(7),
      }),
    );
    await waitFor(() => expect(ubicacion()).toBe(`?propiedad=${uid(50)}`));
  });

  it("edita una propiedad desde su ficha sin reenviar el valor si no cambió", async () => {
    const user = userEvent.setup();
    renderPage(`/dashboard/propiedades?propiedad=${uid(3)}`);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Editar" }));
    const panel = await screen.findByRole("dialog", { name: "Editar Av. Matta 820, depto 1103" });
    expect(within(panel).getByLabelText("Calle")).toHaveValue("Av. Matta");
    await user.clear(within(panel).getByLabelText("Calle"));
    await user.type(within(panel).getByLabelText("Calle"), "Av. Matta Oriente");
    await user.click(within(panel).getByRole("button", { name: /4 Revisión/ }));
    await user.click(within(panel).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(actions.update.mutateAsync).toHaveBeenCalled());
    const [{ id, data }] = actions.update.mutateAsync.mock.calls[0] as unknown as [{ id: number; data: Record<string, unknown> }];
    expect(id).toBe(uid(3));
    expect(data.street_name).toBe("Av. Matta Oriente");
    expect("price_uf" in data).toBe(false);
  });
});

describe("Propiedades: corredor a cargo y roles", () => {
  const AGENTS = [
    { id: uid(2), full_name: "Ana Pérez", role: "ADMIN" as const },
    { id: uid(5), full_name: "Luis Soto", role: "USER" as const },
  ];
  const withAgent: Property = { ...rented, agent: uid(5), agent_detail: AGENTS[1] };
  const withoutAgent: Property = { ...free, agent: null, agent_detail: null };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useProperties).mockReturnValue({
      data: { count: 2, next: null, previous: null, results: [withAgent, withoutAgent] },
      isLoading: false,
    } as never);
    vi.mocked(usePropertySummary).mockReturnValue({ data: { ...summary, unassigned: { count: 1, value_uf: 1900 } } } as never);
    vi.mocked(useProperty).mockImplementation(((id: string | null) => ({
      data: id === uid(3) ? withAgent : id === uid(4) ? withoutAgent : undefined,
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
    await user.selectOptions(within(lote).getByRole("combobox", { name: "Reasignar a" }), uid(5));
    await user.click(within(lote).getByRole("button", { name: "Reasignar" }));
    await waitFor(() => expect(actions.assignAgent.mutateAsync).toHaveBeenCalledWith({ properties: [uid(4)], agent: uid(5) }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Reasignar en lote" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "asígnalas" }));
    expect(ubicacion()).toBe("?filtro=sin-corredor");
    expect(screen.getByRole("button", { name: "Sin corredor 1" })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Corredor a cargo" }), uid(5));
    expect(ubicacion()).toBe(`?filtro=sin-corredor&corredor=${uid(5)}`);
    expect(useProperties).toHaveBeenLastCalledWith({ filter: "sin-corredor", search: "", type: "", agent: uid(5), page: 1 });
  });

  it("la ficha cambia el corredor a cargo", async () => {
    const user = userEvent.setup();
    renderPage(`/dashboard/propiedades?propiedad=${uid(4)}`);
    const ficha = screen.getByRole("dialog");
    const select = within(ficha).getByRole("combobox", { name: "Corredor a cargo" });
    expect(select).toHaveValue("");
    await user.selectOptions(select, uid(2));
    await waitFor(() => expect(actions.update.mutateAsync).toHaveBeenCalledWith({ id: uid(4), data: { agent: uid(2) } }));
  });

  it("el invitado solo consulta: sin altas, ediciones ni casillas", () => {
    vi.mocked(useMe).mockReturnValue({
      data: makeProfile({
        role: "GUEST",
        permissions: { manage_users: false, manage_catalogs: false, manage_organization: false, assign_agents: false, write_portfolio: false },
      }),
    } as never);
    renderPage(`/dashboard/propiedades?propiedad=${uid(4)}`);
    // Deshabilitado y con la razón a la vista (mockup de avisos), no escondido.
    expect(screen.getByRole("button", { name: "Nueva propiedad" })).toBeDisabled();
    expect(screen.getAllByText("Tu rol es Invitado: solo puedes consultar.").length).toBeGreaterThan(0);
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
        id: uid(5),
        role: "USER",
        organization: makeOrganizationSummary({ property_access: "assigned" }),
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

describe("Propiedades: archivar y límites del plan", () => {
  const archived: Property = {
    ...free,
    id: uid(7),
    street_name: "Bellavista",
    num1: "0112",
    archived_at: "2026-08-30T10:00:00-03:00",
    archive_reason: "El propietario la vendió",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useProperties).mockReturnValue({
      data: { count: 2, next: null, previous: null, results: [rented, free] },
      isLoading: false,
    } as never);
    vi.mocked(usePropertySummary).mockReturnValue({ data: { ...summary, archived: { count: 1, value_uf: 3300 } } } as never);
    vi.mocked(useProperty).mockImplementation(((id: string | null) => ({
      data: id === uid(3) ? rented : id === uid(4) ? free : id === uid(7) ? archived : undefined,
      isLoading: false,
      isError: false,
    })) as never);
    vi.mocked(usePropertyHistory).mockReturnValue({
      rentals: { data: [], isLoading: false },
      expenses: { data: [], isLoading: false },
    } as never);
    vi.mocked(usePropertyActions).mockReturnValue(actions as never);
    vi.mocked(useMe).mockReturnValue({ data: makeProfile() } as never);
  });

  it("archiva una propiedad sin contrato, con motivo, y no deja archivar una arrendada", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage(`/dashboard/propiedades?propiedad=${uid(3)}`);
    const arrendada = screen.getByRole("dialog");
    expect(within(arrendada).getByRole("button", { name: "Archivar" })).toBeDisabled();
    expect(arrendada).toHaveTextContent("No se puede archivar: tiene un contrato vigente hasta el 1 mar 2027.");
    unmount();

    renderPage(`/dashboard/propiedades?propiedad=${uid(4)}`);
    const ficha = screen.getByRole("dialog");
    await user.click(within(ficha).getByRole("button", { name: "Archivar" }));
    expect(ficha).toHaveTextContent("Sale de las listas y deja de contar para el límite de tu plan.");
    await user.type(within(ficha).getByLabelText(/Motivo/), "El propietario la vendió");
    await user.click(within(ficha).getByRole("button", { name: "Archivar" }));
    expect(actions.archive.mutateAsync).toHaveBeenCalledWith({ id: uid(4), reason: "El propietario la vendió" });
  });

  it("una archivada se lista aparte, no se edita y se desarchiva", async () => {
    const user = userEvent.setup();
    renderPage(`/dashboard/propiedades?filtro=archivadas&propiedad=${uid(7)}`);
    expect(screen.getByRole("button", { name: "Archivadas 1" })).toBeInTheDocument();
    expect(useProperties).toHaveBeenLastCalledWith({ filter: "archivadas", search: "", type: "", agent: "", page: 1 });
    const ficha = screen.getByRole("dialog");
    expect(ficha).toHaveTextContent("Archivada el 30 de agosto de 2026: El propietario la vendió. No aparece en las listas");
    expect(within(ficha).queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(within(ficha).queryByText("Agregar fotos")).not.toBeInTheDocument();
    await user.click(within(ficha).getByRole("button", { name: "Desarchivar" }));
    expect(actions.unarchive.mutateAsync).toHaveBeenCalledWith(uid(7));
  });

  it("al llegar al límite del plan, «Nueva propiedad» explica qué hacer en vez de abrir el formulario", async () => {
    const user = userEvent.setup();
    const organization = makeOrganizationSummary({
      kind: "natural",
      limits: { properties: 25, users: 1, storage_mb: 2048 },
      usage: { properties: 25, archived_properties: 2, users: 1, storage_bytes: 0 },
      subscription: {
        ...makeOrganizationSummary().subscription!,
        plan: { code: "independiente", name: "Independiente", includes_risk: false, price_uf: "0.80" },
      },
    });
    vi.mocked(useMe).mockReturnValue({ data: makeProfile({ role: "MASTER", organization }) } as never);
    renderPage();
    // Persona natural: el cupo del plan va en la frase.
    expect(screen.getByText(/Administras/).closest("p")).toHaveTextContent("Tu plan Independiente permite 25; las archivadas no cuentan.");
    await user.click(screen.getByRole("button", { name: "Nueva propiedad" }));
    const panel = screen.getByRole("dialog", { name: "Llegaste al límite de tu plan" });
    expect(panel).toHaveTextContent("Tu plan Independiente permite 25 propiedades y ya administras 25.");
    expect(within(panel).getByRole("link", { name: "Ver tu plan y uso" })).toHaveAttribute("href", "/dashboard/configuracion/plan");
    await user.click(within(panel).getByRole("button", { name: /Ver las disponibles/ }));
    expect(ubicacion()).toBe("?filtro=disponibles");
    expect(screen.queryByRole("dialog", { name: "Nueva propiedad" })).not.toBeInTheDocument();
  });

  it("con la cuenta suspendida, crear y editar quedan deshabilitados con la razón a la vista", () => {
    vi.mocked(useMe).mockReturnValue({
      data: makeProfile({
        role: "MASTER",
        organization: makeOrganizationSummary({
          access: "read_only",
          read_only_reason: "La cuenta de la corredora está suspendida: solo lectura.",
        }),
        permissions: { write_portfolio: false, assign_agents: false },
      }),
    } as never);
    renderPage(`/dashboard/propiedades?propiedad=${uid(4)}`);
    expect(screen.getByRole("button", { name: "Nueva propiedad" })).toBeDisabled();
    expect(screen.getAllByText("La cuenta de la corredora está suspendida: solo lectura.").length).toBe(2);
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Archivar" })).not.toBeInTheDocument();
  });
});
