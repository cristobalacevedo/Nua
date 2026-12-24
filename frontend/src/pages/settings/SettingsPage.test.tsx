import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "./SettingsPage";
import { ToastProvider } from "../../components/ui";
import { AppThemeProvider } from "../../theme/AppThemeProvider";
import { useAuthStore } from "../../store/useAuthStore";
import { useUIStore } from "../../store/useUIStore";
import { api } from "../../utils/api";
import { makeOrganizationSummary, uid } from "../../test/fixtures";
import type { Organization, Profile, PropertyType, User } from "../../types/api";

vi.mock("../../utils/api", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn(), defaults: { headers: { common: {} } } },
}));
const mockedApi = api as unknown as Record<"get" | "patch" | "post" | "delete", ReturnType<typeof vi.fn>>;

const ADMIN: Profile = {
  id: uid(2),
  username: "aperez",
  email: "ana@nua.cl",
  first_name: "Ana",
  last_name: "Pérez",
  role: "ADMIN",
  timezone: "America/Santiago",
  last_login: "2026-11-10T09:12:41-03:00",
  is_superuser: false,
  rut: "15.234.567-4",
  permissions: {
    manage_users: true,
    manage_catalogs: true,
    manage_organization: true,
    assignable_roles: ["SUPERUSER", "USER", "GUEST"],
    transfer_ownership: false,
    assign_agents: true,
    write_portfolio: true,
    see_all_properties: true,
    view_plan: true,
  },
  organization: makeOrganizationSummary(),
};
const PLAIN: Profile = {
  ...ADMIN,
  id: uid(5),
  username: "lsoto",
  first_name: "Luis",
  last_name: "Soto",
  role: "USER",
  rut: "16.789.012-1",
  permissions: {
    manage_users: false,
    manage_catalogs: false,
    manage_organization: false,
    assignable_roles: [],
    transfer_ownership: false,
    assign_agents: false,
    write_portfolio: true,
    see_all_properties: true,
    view_plan: false,
  },
};
const TITULAR: Profile = {
  ...ADMIN,
  id: uid(1),
  username: "cfuentes",
  email: "cfuentes@nua.cl",
  first_name: "Carla",
  last_name: "Fuentes",
  role: "MASTER",
  rut: "12.345.678-5",
  permissions: { ...ADMIN.permissions, assignable_roles: ["ADMIN", "SUPERUSER", "USER", "GUEST"], transfer_ownership: true },
};

const member = (p: Partial<User> & Pick<User, "id" | "username" | "role">): User => ({
  email: `${p.username}@nua.cl`,
  first_name: "",
  last_name: "",
  timezone: "America/Santiago",
  last_login: null,
  manageable: false,
  is_superuser: false,
  rut: "",
  assigned_properties: 0,
  ...p,
});
const TEAM: User[] = [
  member({
    id: uid(5),
    username: "lsoto",
    first_name: "Luis",
    last_name: "Soto",
    role: "USER",
    rut: "16.789.012-1",
    manageable: true,
    last_login: "2026-11-03T18:40:00-03:00",
  }),
  member({ id: uid(2), username: "aperez", first_name: "Ana", last_name: "Pérez", role: "ADMIN", rut: "15.234.567-4" }),
  member({
    id: uid(1),
    username: "cfuentes",
    first_name: "Carla",
    last_name: "Fuentes",
    role: "MASTER",
    rut: "12.345.678-5",
    timezone: "America/Lima",
    assigned_properties: 3,
  }),
  member({ id: uid(9), username: "root", role: "USER", rut: "13.987.654-7", is_superuser: true }),
];
const TYPES: PropertyType[] = [
  // Departamento es global de Nua; Bodega y Loft, propios de la corredora.
  { id: uid(1), name: "Departamento", properties_count: 2, organization: null, is_global: true, created_at: "", updated_at: "" },
  { id: uid(2), name: "Bodega", properties_count: 0, organization: uid(1), is_global: false, created_at: "", updated_at: "" },
  { id: uid(3), name: "Loft", properties_count: 1, organization: uid(1), is_global: false, created_at: "", updated_at: "" },
];
const ORG: Organization = {
  id: uid(1),
  kind: "legal",
  kind_display: "Persona jurídica",
  rut: "77.345.678-5",
  legal_display: "Fuentes Propiedades SpA",
  display_name: "Fuentes Propiedades",
  first_names: "",
  last_names: "",
  legal_name: "Fuentes Propiedades SpA",
  legal_representative_name: "Carla Fuentes Arriagada",
  legal_representative_rut: "12.345.678-5",
  business_activity: "Corretaje de propiedades",
  street: "Av. Providencia",
  street_number: "1208",
  unit: "oficina 503",
  town: 101,
  town_detail: { id: 101, name: "Providencia", region: { id: 13, name: "Metropolitana" } },
  phone: "+56 2 2345 6789",
  email: "contacto@ejemplo.cl",
  billing_email: "",
  timezone: "America/Santiago",
  logo: null,
  bank: null,
  bank_account_type: null,
  bank_account_number: "",
  property_access: "all",
  remind_tenants: false,
  notify_overdue: true,
  unassigned_properties: 2,
  created_at: "2026-03-02T10:00:00-03:00",
};

let profile: Profile = ADMIN;

function serve(url: string) {
  if (url === "api/users/me/") return { data: profile };
  if (url === "api/users/") return { data: { count: TEAM.length, next: null, previous: null, results: TEAM } };
  if (url === "api/organization/") return { data: ORG };
  if (url.includes("towns"))
    return {
      data: [
        { id: 101, name: "Providencia" },
        { id: 102, name: "Ñuñoa" },
      ],
    };
  if (url.includes("property-types")) return { data: TYPES };
  if (url.includes("bank-account-types"))
    return {
      data: [
        { id: 1, name: "Cuenta corriente" },
        { id: 2, name: "Cuenta vista" },
      ],
    };
  if (url.includes("banks"))
    return {
      data: [
        { id: 1, name: "Banco de Chile" },
        { id: 2, name: "BancoEstado" },
      ],
    };
  if (url.includes("regions"))
    return {
      data: [
        { id: 13, name: "Metropolitana", towns_count: 52 },
        { id: 11, name: "Aysén", towns_count: 10 },
      ],
    };
  return { data: [] };
}

function Location() {
  const { pathname, search } = useLocation();
  return <span data-testid="ubicacion">{pathname + search}</span>;
}

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const SEVEN_DAYS_REFRESH = `${b64({ alg: "HS256" })}.${b64({ user_id: 2, iat: 1_762_700_000, exp: 1_762_700_000 + 7 * 86_400 })}.firma`;

const renderAt = (section: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/dashboard/configuracion/${section}`]}>
            <Routes>
              <Route path="/dashboard/configuracion/:seccion" element={<SettingsPage />} />
              <Route path="/login" element={<p>Ingreso</p>} />
            </Routes>
            <Location />
          </MemoryRouter>
        </ToastProvider>
      </AppThemeProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  // Solo el reloj: "hoy" es el 10 de noviembre de 2026 en Santiago; los timers siguen reales.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-10T15:00:00Z"));
  profile = ADMIN;
  mockedApi.get.mockImplementation((url: string) => Promise.resolve(serve(url)));
  mockedApi.patch.mockImplementation((url: string, body: object) =>
    Promise.resolve({ data: url === "api/organization/" ? { ...ORG, ...body } : { ...profile, ...body } }),
  );
  mockedApi.post.mockResolvedValue({ data: {} });
  mockedApi.delete.mockResolvedValue({ data: null });
  useAuthStore.getState().setSession("access", { id: uid(2), username: "aperez", email: "ana@nua.cl" }, false, SEVEN_DAYS_REFRESH);
  useUIStore.setState({ showCollectionAlert: true });
  localStorage.removeItem("themeMode");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RF01 Configuración: tu cuenta", () => {
  it("presenta a la persona y su rol, y muestra los datos fijos de la cuenta", async () => {
    renderAt("cuenta");
    expect(await screen.findByText(/Entraste como/)).toHaveTextContent(
      "Entraste como Ana Pérez, con el rol Administrador en Fuentes Propiedades.",
    );
    expect(screen.getByText("Corredora").parentElement).toHaveTextContent("Fuentes Propiedades");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Ana");
    expect(screen.getByText("RUT").parentElement).toHaveTextContent("15.234.567-4");
    expect(screen.getByText("Con él ingresas a Nua. Es único: nadie más puede usarlo.")).toBeInTheDocument();
    expect(screen.getByText(/no puedes cambiar tu propio rol/)).toBeInTheDocument();
    expect(screen.getByText("hoy, 09:12")).toBeInTheDocument();
  });

  it("guarda nombre, apellidos y correo en api/users/me/", async () => {
    const user = userEvent.setup();
    renderAt("cuenta");
    const name = await screen.findByLabelText("Nombre");
    await user.clear(name);
    await user.type(name, "Beatriz");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith("api/users/me/", {
        first_name: "Beatriz",
        last_name: "Pérez",
        email: "ana@nua.cl",
      }),
    );
    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
    expect(useAuthStore.getState().user?.firstname).toBe("Beatriz");
  });

  it("no envía un correo inválido y muestra el error bajo el campo", async () => {
    const user = userEvent.setup();
    renderAt("cuenta");
    const email = await screen.findByLabelText("Correo electrónico");
    await user.clear(email);
    await user.type(email, "ana@");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("El correo no es válido.")).toBeInTheDocument();
    expect(mockedApi.patch).not.toHaveBeenCalled();
  });

  it("muestra las reglas de la contraseña en vivo y la cambia con la actual", async () => {
    const user = userEvent.setup();
    renderAt("seguridad");
    const next = await screen.findByLabelText("Nueva contraseña");
    const rules = screen.getByRole("list", { name: "Reglas de la contraseña" });
    await user.type(next, "12345678");
    expect(within(rules).getByText(/No puede ser solo números/)).toHaveTextContent("No cumple.");
    expect(within(rules).getByText(/Al menos 8 caracteres/)).toHaveTextContent("Cumple.");

    await user.click(screen.getByRole("button", { name: "Cambiar contraseña" }));
    expect(await screen.findByText("Falta tu contraseña actual.")).toBeInTheDocument();
    expect(screen.getByText("La nueva contraseña no cumple las reglas.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Contraseña actual"), "Actual!123");
    await user.clear(next);
    await user.type(next, "Nueva!Segura9");
    await user.type(screen.getByLabelText("Repite la nueva contraseña"), "Nueva!Segura9");
    expect(within(rules).getByText(/coinciden/)).toHaveTextContent("Cumple.");
    await user.click(screen.getByRole("button", { name: "Cambiar contraseña" }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith("api/users/change-password/", {
        current_password: "Actual!123",
        new_password: "Nueva!Segura9",
      }),
    );
    expect(await screen.findByText(/^Contraseña actualizada\./)).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña actual")).toHaveValue("");
  });

  it("muestra bajo el campo el motivo con que el backend rechaza la contraseña", async () => {
    mockedApi.post.mockRejectedValueOnce({
      response: { status: 400, data: { new_password: ["Esta contraseña es demasiado común."] } },
    });
    const user = userEvent.setup();
    renderAt("seguridad");
    await user.type(await screen.findByLabelText("Contraseña actual"), "Actual!123");
    await user.type(screen.getByLabelText("Nueva contraseña"), "contrasena");
    await user.type(screen.getByLabelText("Repite la nueva contraseña"), "contrasena");
    await user.click(screen.getByRole("button", { name: "Cambiar contraseña" }));
    expect(await screen.findByText("Esta contraseña es demasiado común.")).toBeInTheDocument();
  });

  it("DEF-20 dice cuánto dura la sesión sin uso y la cierra también en el servidor", async () => {
    const user = userEvent.setup();
    renderAt("seguridad");
    expect(await screen.findByText("Se cierra sola tras")).toBeInTheDocument();
    expect(screen.getByText("Se cierra sola tras").parentElement).toHaveTextContent("7 días sin uso");
    await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(screen.getByTestId("ubicacion")).toHaveTextContent("/login");
    expect(useAuthStore.getState().token).toBeNull();
    expect(mockedApi.post).toHaveBeenCalledWith("api/auth/logout/", { refresh: SEVEN_DAYS_REFRESH });
  });

  it("cambia el tema, el recordatorio de cobranza y la zona horaria", async () => {
    const user = userEvent.setup();
    renderAt("preferencias");
    await user.click(await screen.findByRole("radio", { name: "Oscuro" }));
    expect(localStorage.getItem("themeMode")).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");

    await user.click(screen.getByRole("switch", { name: /Recordatorio de cobranza/ }));
    expect(useUIStore.getState().showCollectionAlert).toBe(false);
    expect(await screen.findByText("El resumen ya no mostrará los pendientes.")).toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "Zona horaria" }), "America/Lima");
    await waitFor(() => expect(mockedApi.patch).toHaveBeenCalledWith("api/users/me/", { timezone: "America/Lima" }));
    expect(await screen.findByText("Zona horaria actualizada: Perú (Lima)")).toBeInTheDocument();
    expect(useAuthStore.getState().user?.timezone).toBe("America/Lima");
  });
});

describe("RF01 Configuración: equipo", () => {
  it("solo el titular y los administradores ven Equipo: a los demás la dirección los lleva a Mi cuenta", async () => {
    profile = PLAIN;
    renderAt("equipo");
    await waitFor(() => expect(screen.getByTestId("ubicacion")).toHaveTextContent("/dashboard/configuracion/cuenta"));
    const nav = screen.getByRole("navigation", { name: "Secciones de configuración" });
    expect(within(nav).queryByRole("link", { name: "Equipo" })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Catálogos" })).toBeInTheDocument();
    expect(mockedApi.get).not.toHaveBeenCalledWith("api/users/", expect.anything());
  });

  it("lista el equipo por rango, con el último acceso y la frase según el rol", async () => {
    renderAt("equipo");
    const rows = await screen.findAllByRole("row");
    // Encabezado y luego el titular, el superusuario de Django (alcance de titular), Administrador y Corredor.
    expect(rows.slice(1).map((r) => within(r).getAllByRole("cell")[1].textContent)).toEqual([
      "Titular",
      "Corredor (superusuario)",
      "Administrador",
      "Corredor",
    ]);
    // Propiedades a cargo, con enlace a la lista filtrada.
    expect(within(rows[1]).getByRole("link", { name: "3 propiedades a cargo de Carla Fuentes" })).toHaveAttribute(
      "href",
      `/dashboard/propiedades?corredor=${uid(1)}`,
    );
    expect(within(rows[3]).getByText("(tú)")).toBeInTheDocument();
    expect(within(rows[1]).getByText("todavía no ingresa")).toBeInTheDocument();
    expect(within(rows[4]).getByText("3 nov 2026, 18:40")).toBeInTheDocument();
    expect(screen.getByText(/Cuatro personas tienen acceso a Nua/)).toHaveTextContent(
      "Como Administrador, puedes administrar a quienes tienen un rango menor al tuyo.",
    );
    expect(screen.getByText(/El superusuario de Django tiene el alcance del titular/)).toBeInTheDocument();
    expect(screen.getByText(/Todo el equipo ve y trabaja toda la cartera/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cambiar el modo de acceso" })).toHaveAttribute(
      "href",
      "/dashboard/configuracion/corredora",
    );
  });

  it("el titular y una cuenta de rango mayor se ven, pero no se modifican", async () => {
    const user = userEvent.setup();
    renderAt("equipo");
    await user.click(await screen.findByRole("button", { name: "Carla Fuentes" }));
    let panel = await screen.findByRole("dialog");
    expect(within(panel).getByText(/Es el titular: responde por la corredora ante Nua/)).toBeInTheDocument();
    expect(within(panel).getByLabelText("Nombre")).toBeDisabled();
    expect(within(panel).queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "root" }));
    panel = await screen.findByRole("dialog");
    expect(within(panel).getByText(/puedes ver su cuenta, pero no modificarla/)).toBeInTheDocument();
    expect(within(panel).getByLabelText("Nombre")).toBeDisabled();
  });

  it("edita una cuenta de rango menor ofreciendo solo los roles que puede asignar", async () => {
    const user = userEvent.setup();
    renderAt("equipo");
    await user.click(await screen.findByRole("button", { name: "Luis Soto" }));
    const panel = await screen.findByRole("dialog");
    const role = within(panel).getByLabelText("Rol");
    expect(
      within(role)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Supervisor", "Corredor", "Invitado"]);
    await user.selectOptions(role, "GUEST");
    await user.click(within(panel).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith(`api/users/${uid(5)}/`, {
        first_name: "Luis",
        last_name: "Soto",
        email: "lsoto@nua.cl",
        rut: "16.789.012-1",
        timezone: "America/Santiago",
        role: "GUEST",
      }),
    );
    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
  });

  it("elimina una cuenta después de confirmar", async () => {
    const user = userEvent.setup();
    renderAt(`equipo?usuario=${uid(5)}`);
    const panel = await screen.findByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Eliminar" }));
    expect(within(panel).getByText("¿Eliminar a Luis Soto? Perderá el acceso de inmediato.")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith(`api/users/${uid(5)}/`));
    expect(await screen.findByText("Usuario eliminado.")).toBeInTheDocument();
  });

  it("en la cuenta propia no se cambia el rol ni se elimina", async () => {
    renderAt(`equipo?usuario=${uid(2)}`);
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByLabelText("Rol")).toBeDisabled();
    expect(within(panel).getByText("No puedes eliminar tu propia cuenta ni cambiar tu rol.")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
    // Solo el titular transfiere la titularidad.
    expect(within(panel).queryByRole("button", { name: "Transferir la titularidad" })).not.toBeInTheDocument();
  });

  it("una cuenta con propiedades a cargo no se elimina hasta reasignarlas", async () => {
    profile = TITULAR;
    renderAt(`equipo?usuario=${uid(1)}`);
    // El titular ve su propia cuenta: no la elimina, pero sí ofrece transferir la titularidad.
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByRole("link", { name: "tres propiedades" })).toHaveAttribute(
      "href",
      `/dashboard/propiedades?corredor=${uid(1)}`,
    );
    expect(within(panel).getByRole("button", { name: "Transferir la titularidad" })).toBeInTheDocument();
  });

  it("el titular transfiere la titularidad a alguien que ya ingresó, con su contraseña", async () => {
    profile = TITULAR;
    mockedApi.post.mockResolvedValueOnce({ data: { titular: uid(5), detail: "Luis Soto es el nuevo titular." } });
    const user = userEvent.setup();
    renderAt(`equipo?usuario=${uid(1)}`);
    const panel = await screen.findByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Transferir la titularidad" }));
    const transfer = await screen.findByRole("dialog");
    const target = within(transfer).getByLabelText("Nuevo titular");
    // Solo quienes ya ingresaron (Ana y root no han ingresado).
    expect(within(target).getByRole("option", { name: "Luis Soto · Corredor" })).toBeInTheDocument();
    expect(within(target).queryByRole("option", { name: /Ana Pérez/ })).not.toBeInTheDocument();
    await user.click(within(transfer).getByRole("button", { name: "Transferir" }));
    expect(await within(transfer).findByText("Elige al nuevo titular.")).toBeInTheDocument();
    expect(within(transfer).getByText("Escribe tu contraseña para confirmar que eres tú.")).toBeInTheDocument();

    await user.selectOptions(target, uid(5));
    await user.type(within(transfer).getByLabelText("Tu contraseña"), "Actual!123");
    await user.click(within(transfer).getByRole("button", { name: "Transferir" }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith("api/organization/transfer-ownership/", {
        new_titular: uid(5),
        password: "Actual!123",
      }),
    );
    expect(await screen.findByText("Luis Soto es el nuevo titular. Tú quedaste como Administrador.")).toBeInTheDocument();
  });

  it("agrega un usuario con correo, RUT y contraseña inicial, y muestra los errores del backend bajo cada campo", async () => {
    mockedApi.post.mockRejectedValueOnce({
      response: { status: 400, data: { email: ["Ese correo ya está en uso en Nua. Usa otro."] } },
    });
    const user = userEvent.setup();
    renderAt("equipo");
    await user.click(await screen.findByRole("button", { name: "Agregar usuario" }));
    const panel = await screen.findByRole("dialog");
    await user.type(within(panel).getByLabelText("Nombre"), "Rosa");
    await user.type(within(panel).getByLabelText("Apellidos"), "Díaz");
    await user.type(within(panel).getByLabelText("Correo"), "lsoto@nua.cl");
    await user.click(within(panel).getByRole("button", { name: "Agregar" }));
    expect(await within(panel).findByText("Falta el RUT.")).toBeInTheDocument();
    expect(within(panel).getByText("La contraseña inicial debe tener al menos 8 caracteres.")).toBeInTheDocument();

    await user.type(within(panel).getByLabelText("RUT"), "174561230");
    await user.type(within(panel).getByLabelText("Contraseña inicial"), "Inicial!2026");
    await user.click(within(panel).getByRole("button", { name: "Agregar" }));
    expect(await within(panel).findByText("Ese correo ya está en uso en Nua. Usa otro.")).toBeInTheDocument();

    const email = within(panel).getByLabelText("Correo");
    await user.clear(email);
    await user.type(email, "rosa@nua.cl");
    await user.click(within(panel).getByRole("button", { name: "Agregar" }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenLastCalledWith("api/users/", {
        first_name: "Rosa",
        last_name: "Díaz",
        email: "rosa@nua.cl",
        rut: "17.456.123-0",
        timezone: "America/Santiago",
        role: "USER",
        password: "Inicial!2026",
      }),
    );
    expect(await screen.findByText("Rosa ya tiene acceso: ingresa con rosa@nua.cl.")).toBeInTheDocument();
  });
});

describe("RF01 Configuración: datos de la corredora", () => {
  it("muestra la identidad legal fija y guarda el resto en api/organization/", async () => {
    const user = userEvent.setup();
    renderAt("corredora");
    expect(await screen.findByText("77.345.678-5")).toBeInTheDocument();
    expect(screen.getByText("Razón social").parentElement).toHaveTextContent("Fuentes Propiedades SpA");
    expect(screen.queryByLabelText("RUT de la empresa")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Comuna")).toHaveValue("101"));

    const name = screen.getByLabelText("Nombre que ven tus clientes");
    await user.clear(name);
    await user.type(name, "Fuentes & Asociados");
    await user.click(screen.getByRole("button", { name: "Guardar datos de la corredora" }));
    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith(
        "api/organization/",
        expect.objectContaining({ display_name: "Fuentes & Asociados", town: 101, unit: "oficina 503" }),
      ),
    );
    expect(mockedApi.patch.mock.calls[0][1]).not.toHaveProperty("regionId");
    expect(await screen.findByText("Datos de la corredora guardados.")).toBeInTheDocument();
  });

  it("en persona jurídica exige el giro y el representante legal", async () => {
    const user = userEvent.setup();
    renderAt("corredora");
    await user.clear(await screen.findByLabelText("Giro"));
    await user.clear(screen.getByLabelText("Representante legal"));
    await user.click(screen.getByRole("button", { name: "Guardar datos de la corredora" }));
    expect(await screen.findByText("Falta el giro de la empresa.")).toBeInTheDocument();
    expect(screen.getByText("Falta el nombre del representante legal.")).toBeInTheDocument();
    expect(mockedApi.patch).not.toHaveBeenCalled();
  });

  it("al cambiar de región pide elegir la comuna de nuevo", async () => {
    const user = userEvent.setup();
    renderAt("corredora");
    await waitFor(() => expect(screen.getByLabelText("Comuna")).toHaveValue("101"));
    await user.selectOptions(screen.getByLabelText("Región"), "11");
    await user.click(screen.getByRole("button", { name: "Guardar datos de la corredora" }));
    expect(await screen.findByText("Elige la comuna.")).toBeInTheDocument();
  });

  it("sin permiso, los datos se ven pero no se editan", async () => {
    profile = PLAIN;
    renderAt("corredora");
    expect(await screen.findByText("Solo el titular y los administradores editan estos datos.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre que ven tus clientes")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar datos de la corredora" })).not.toBeInTheDocument();
  });

  it("el modo de acceso se guarda al elegirlo y avisa de las propiedades sin corredor a cargo", async () => {
    const user = userEvent.setup();
    renderAt("corredora");
    const all = await screen.findByRole("radio", { name: /Todas las propiedades/ });
    expect(all).toBeChecked();
    expect(screen.getByText(/Dos propiedades no tienen corredor a cargo. Si cambias a «Solo las propias»/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Asignarlas" })).toHaveAttribute(
      "href",
      "/dashboard/propiedades?filtro=sin-corredor",
    );
    await user.click(screen.getByRole("radio", { name: /Solo las propias/ }));
    await waitFor(() => expect(mockedApi.patch).toHaveBeenCalledWith("api/organization/", { property_access: "assigned" }));
    expect(await screen.findByText("Desde ahora cada corredor ve solo sus propiedades.")).toBeInTheDocument();
    expect(await screen.findByText(/solo las ven quienes ven todo/)).toBeInTheDocument();
  });

  it("RF12 los avisos de pago por correo se guardan al cambiarlos", async () => {
    const user = userEvent.setup();
    renderAt("corredora");
    const tenants = await screen.findByRole("switch", { name: /Recordar el vencimiento a los arrendatarios/ });
    expect(tenants).not.toBeChecked();
    expect(screen.getByRole("switch", { name: /Avisar las cuotas atrasadas/ })).toBeChecked();
    expect(screen.getByText(/Las respuestas llegan a contacto@ejemplo.cl/)).toBeInTheDocument();
    await user.click(tenants);
    await waitFor(() => expect(mockedApi.patch).toHaveBeenCalledWith("api/organization/", { remind_tenants: true }));
    expect(await screen.findByText("Avisos de pago guardados.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("switch", { name: /Recordar el vencimiento/ })).toBeChecked());
  });

  it("una persona natural no tiene modo de acceso", async () => {
    profile = {
      ...TITULAR,
      organization: makeOrganizationSummary({ id: uid(3), kind: "natural", display_name: "Marcela Tapia Propiedades" }),
    };
    mockedApi.get.mockImplementation((url: string) =>
      Promise.resolve(
        url === "api/organization/" ? { data: { ...ORG, kind: "natural", legal_display: "Marcela Tapia" } } : serve(url),
      ),
    );
    renderAt("corredora");
    expect(await screen.findByText("Persona natural · corredor independiente")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Solo las propias/ })).not.toBeInTheDocument();
  });

  it("la antigua sección «empresa» lleva a la corredora", async () => {
    renderAt("empresa");
    await waitFor(() => expect(screen.getByTestId("ubicacion")).toHaveTextContent("/dashboard/configuracion/corredora"));
    const nav = screen.getByRole("navigation", { name: "Secciones de configuración" });
    expect(await within(nav).findByText("Fuentes Propiedades")).toBeInTheDocument();
  });
});

describe("RF01 Configuración: plan y uso", () => {
  it("el titular y los administradores ven el plan, el estado y el uso contra los límites", async () => {
    renderAt("plan");
    expect(await screen.findByRole("heading", { name: "Plan y uso" })).toBeInTheDocument();
    expect(screen.getByText("Plan").parentElement).toHaveTextContent("Corredora · 2,5 UF al mes");
    expect(screen.getByText("Estado").parentElement).toHaveTextContent("Al día");
    expect(screen.getByText("Próximo cobro").parentElement).toHaveTextContent("10 dic 2026");
    expect(screen.getByRole("progressbar", { name: "Propiedades usadas del plan" })).toHaveAttribute("aria-valuenow", "16");
    expect(screen.getByText(/más dos archivadas/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Usuarios usados del plan" })).toHaveAttribute("aria-valuenow", "67");
    expect(screen.getByText("850 MB")).toBeInTheDocument();
  });

  it("sin permiso, la sección no aparece y lleva a Mi cuenta", async () => {
    profile = PLAIN;
    renderAt("plan");
    await waitFor(() => expect(screen.getByTestId("ubicacion")).toHaveTextContent("/dashboard/configuracion/cuenta"));
  });

  it("con los usuarios del plan agotados, agregar explica qué hacer", async () => {
    profile = {
      ...ADMIN,
      organization: makeOrganizationSummary({ usage: { ...makeOrganizationSummary().usage, users: 6 } }),
    };
    const user = userEvent.setup();
    renderAt("equipo");
    expect(await screen.findByText(/Cuatro personas tienen acceso a Nua/)).toHaveTextContent("usas 6 de los 6 usuarios de tu plan Corredora");
    await user.click(screen.getByRole("button", { name: "Agregar usuario" }));
    const panel = await screen.findByRole("dialog", { name: "Usas todos los usuarios de tu plan" });
    expect(panel).toHaveTextContent("Tu plan Corredora permite 6 usuarios y ya tienes 6 activos.");
    expect(within(panel).queryByLabelText("Correo")).not.toBeInTheDocument();
  });

  it("con la cuenta suspendida, Equipo y los datos de la corredora quedan en solo lectura con la razón", async () => {
    const reason = "La cuenta de la corredora está suspendida: solo lectura.";
    profile = {
      ...ADMIN,
      organization: makeOrganizationSummary({ access: "read_only", read_only_reason: reason }),
      permissions: { ...ADMIN.permissions, manage_organization: false, manage_catalogs: false, assignable_roles: [] },
    };
    const { unmount } = renderAt("equipo");
    expect(await screen.findByRole("button", { name: "Agregar usuario" })).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
    unmount();

    renderAt("corredora");
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre que ven tus clientes")).toBeDisabled();
  });
});

describe("RF01 Configuración: catálogos", () => {
  it("muestra el uso de cada tipo y solo deja quitar los propios que no se usan", async () => {
    const user = userEvent.setup();
    renderAt("catalogos");
    expect(await screen.findByText("dos propiedades")).toBeInTheDocument();
    // Departamento es de Nua: no se quita desde la corredora.
    expect(screen.queryByRole("button", { name: "Quitar Departamento" })).not.toBeInTheDocument();
    expect(screen.getByText("de Nua")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar Loft" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Quitar Bodega" }));
    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith(`api/property-types/${uid(2)}/`));
    expect(await screen.findByText("Se quitó «Bodega».")).toBeInTheDocument();
    expect(screen.getByText(/regiones y/).textContent).toContain("2 regiones y 62 comunas de Chile");
  });

  it("agrega un tipo nuevo y avisa si ya existe", async () => {
    mockedApi.post.mockResolvedValueOnce({ data: { id: uid(9), name: "Galpón", properties_count: 0 } });
    const user = userEvent.setup();
    renderAt("catalogos");
    const input = await screen.findByRole("textbox", { name: "Nuevo tipo de propiedad" });
    // Tampoco puede repetir un tipo de Nua.
    await user.type(input, "departamento");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    expect(await screen.findByText("Ya existe el tipo «departamento».")).toBeInTheDocument();
    expect(mockedApi.post).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, "Galpón");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(mockedApi.post).toHaveBeenCalledWith("api/property-types/", { name: "Galpón" }));
    expect(await screen.findByText("Se agregó «Galpón».")).toBeInTheDocument();
  });

  it("sin permiso de administración, los catálogos son de solo lectura", async () => {
    profile = PLAIN;
    renderAt("catalogos");
    expect(await screen.findByText("Departamento")).toBeInTheDocument();
    expect(screen.getByText(/Puedes verlas, pero no cambiarlas/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quitar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Nuevo tipo de propiedad" })).not.toBeInTheDocument();
  });
});
