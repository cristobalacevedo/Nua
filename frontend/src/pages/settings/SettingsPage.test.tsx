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
import type { Organization, Profile, PropertyType, User } from "../../types/api";

vi.mock("../../utils/api", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn(), defaults: { headers: { common: {} } } },
}));
const mockedApi = api as unknown as Record<"get" | "patch" | "post" | "delete", ReturnType<typeof vi.fn>>;

const ADMIN: Profile = {
  id: 2,
  username: "aperez",
  email: "ana@nua.cl",
  first_name: "Ana",
  last_name: "Pérez",
  role: "ADMIN",
  timezone: "America/Santiago",
  last_login: "2026-11-10T09:12:41-03:00",
  is_superuser: false,
  rut: "",
  permissions: {
    manage_users: true,
    manage_catalogs: true,
    manage_organization: true,
    assignable_roles: ["SUPERUSER", "USER", "GUEST"],
  },
  organization: { id: 1, kind: "legal", display_name: "Fuentes Propiedades" },
};
const PLAIN: Profile = {
  ...ADMIN,
  id: 5,
  username: "lsoto",
  first_name: "Luis",
  last_name: "Soto",
  role: "USER",
  permissions: { manage_users: false, manage_catalogs: false, manage_organization: false, assignable_roles: [] },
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
  ...p,
});
const TEAM: User[] = [
  member({
    id: 5,
    username: "lsoto",
    first_name: "Luis",
    last_name: "Soto",
    role: "USER",
    manageable: true,
    last_login: "2026-11-03T18:40:00-03:00",
  }),
  member({ id: 2, username: "aperez", first_name: "Ana", last_name: "Pérez", role: "ADMIN" }),
  member({ id: 1, username: "cfuentes", first_name: "Carla", last_name: "Fuentes", role: "MASTER", timezone: "America/Lima" }),
  member({ id: 9, username: "root", role: "USER", is_superuser: true }),
];
const TYPES: PropertyType[] = [
  // Departamento es global de Nua; Bodega y Loft, propios de la corredora.
  { id: 1, name: "Departamento", properties_count: 2, organization: null, is_global: true, created_at: "", updated_at: "" },
  { id: 2, name: "Bodega", properties_count: 0, organization: 1, is_global: false, created_at: "", updated_at: "" },
  { id: 3, name: "Loft", properties_count: 1, organization: 1, is_global: false, created_at: "", updated_at: "" },
];
const ORG: Organization = {
  id: 1,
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
const SEVEN_DAYS_TOKEN = `${b64({ alg: "HS256" })}.${b64({ user_id: 2, iat: 1_762_700_000, exp: 1_762_700_000 + 7 * 86_400 })}.firma`;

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
  useAuthStore.getState().setSession(SEVEN_DAYS_TOKEN, { id: 2, username: "aperez", email: "ana@nua.cl" });
  useUIStore.setState({ showCollectionAlert: true });
  localStorage.removeItem("themeMode");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Configuración: tu cuenta", () => {
  it("presenta a la persona y su rol, y muestra los datos fijos de la cuenta", async () => {
    renderAt("cuenta");
    expect(await screen.findByText(/Entraste como/)).toHaveTextContent(
      "Entraste como Ana Pérez, con el rol Admin en Fuentes Propiedades.",
    );
    expect(screen.getByText("Corredora").parentElement).toHaveTextContent("Fuentes Propiedades");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Ana");
    expect(screen.getByText("aperez")).toBeInTheDocument();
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
    expect(await screen.findByText("Contraseña actualizada.")).toBeInTheDocument();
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

  it("dice cuánto dura la sesión según el token y la cierra", async () => {
    const user = userEvent.setup();
    renderAt("seguridad");
    expect(await screen.findByText("Duración de la sesión")).toBeInTheDocument();
    expect(screen.getByText("días").parentElement).toHaveTextContent("7 días");
    await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(screen.getByTestId("ubicacion")).toHaveTextContent("/login");
    expect(useAuthStore.getState().token).toBeNull();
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

describe("Configuración: equipo", () => {
  it("solo Master y Admin ven Equipo: a los demás la dirección los lleva a Mi cuenta", async () => {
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
    // Encabezado y luego Master, el superusuario de Django (alcance de Master), Admin y Usuario.
    expect(rows.slice(1).map((r) => within(r).getAllByRole("cell")[2].textContent)).toEqual([
      "Master",
      "Master (superusuario)",
      "Admin",
      "Usuario",
    ]);
    expect(within(rows[3]).getByText("(tú)")).toBeInTheDocument();
    expect(within(rows[1]).getByText("todavía no ingresa")).toBeInTheDocument();
    expect(within(rows[4]).getByText("3 nov 2026, 18:40")).toBeInTheDocument();
    expect(screen.getByText(/Cuatro personas tienen acceso a Nua/)).toHaveTextContent(
      "Como Admin, puedes administrar a quienes tienen un rango menor al tuyo.",
    );
    expect(screen.getByText(/El superusuario de Django tiene el alcance de Master/)).toBeInTheDocument();
  });

  it("una cuenta de rango igual o mayor se ve, pero no se modifica", async () => {
    const user = userEvent.setup();
    renderAt("equipo");
    await user.click(await screen.findByRole("button", { name: "Carla Fuentes" }));
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText(/puedes ver su cuenta, pero no modificarla/)).toBeInTheDocument();
    expect(within(panel).getByLabelText("Nombre")).toBeDisabled();
    expect(within(panel).queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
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
    ).toEqual(["Superuser", "Usuario", "Invitado"]);
    await user.selectOptions(role, "GUEST");
    await user.click(within(panel).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith("api/users/5/", {
        first_name: "Luis",
        last_name: "Soto",
        email: "lsoto@nua.cl",
        timezone: "America/Santiago",
        username: "lsoto",
        role: "GUEST",
      }),
    );
    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
  });

  it("elimina una cuenta después de confirmar", async () => {
    const user = userEvent.setup();
    renderAt("equipo?usuario=5");
    const panel = await screen.findByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Eliminar" }));
    expect(within(panel).getByText("¿Eliminar a Luis Soto? Perderá el acceso de inmediato.")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith("api/users/5/"));
    expect(await screen.findByText("Usuario eliminado.")).toBeInTheDocument();
  });

  it("en la cuenta propia no se cambian usuario ni rol, ni se elimina", async () => {
    renderAt("equipo?usuario=2");
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByLabelText("Usuario")).toBeDisabled();
    expect(within(panel).getByLabelText("Rol")).toBeDisabled();
    expect(within(panel).getByText("No puedes eliminar tu propia cuenta.")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
  });

  it("agrega un usuario con contraseña inicial y muestra los errores del backend bajo cada campo", async () => {
    mockedApi.post.mockRejectedValueOnce({
      response: { status: 400, data: { username: ["Ya existe un usuario con este nombre."] } },
    });
    const user = userEvent.setup();
    renderAt("equipo");
    await user.click(await screen.findByRole("button", { name: "Agregar usuario" }));
    const panel = await screen.findByRole("dialog");
    await user.type(within(panel).getByLabelText("Nombre"), "Rosa");
    await user.type(within(panel).getByLabelText("Apellidos"), "Díaz");
    await user.type(within(panel).getByLabelText("Correo electrónico"), "rosa@nua.cl");
    await user.type(within(panel).getByLabelText("Usuario"), "lsoto");
    await user.click(within(panel).getByRole("button", { name: "Agregar" }));
    expect(await within(panel).findByText("La contraseña inicial debe tener al menos 8 caracteres.")).toBeInTheDocument();

    await user.type(within(panel).getByLabelText("Contraseña inicial"), "Inicial!2026");
    await user.click(within(panel).getByRole("button", { name: "Agregar" }));
    expect(await within(panel).findByText("Ya existe un usuario con este nombre.")).toBeInTheDocument();

    const username = within(panel).getByLabelText("Usuario");
    await user.clear(username);
    await user.type(username, "rdiaz");
    await user.click(within(panel).getByRole("button", { name: "Agregar" }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenLastCalledWith("api/users/", {
        first_name: "Rosa",
        last_name: "Díaz",
        email: "rosa@nua.cl",
        timezone: "America/Santiago",
        username: "rdiaz",
        role: "USER",
        password: "Inicial!2026",
      }),
    );
    expect(await screen.findByText("Rosa ya tiene acceso.")).toBeInTheDocument();
  });
});

describe("Configuración: datos de la corredora", () => {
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

  it("la antigua sección «empresa» lleva a la corredora", async () => {
    renderAt("empresa");
    await waitFor(() => expect(screen.getByTestId("ubicacion")).toHaveTextContent("/dashboard/configuracion/corredora"));
    const nav = screen.getByRole("navigation", { name: "Secciones de configuración" });
    expect(await within(nav).findByText("Fuentes Propiedades")).toBeInTheDocument();
  });
});

describe("Configuración: catálogos", () => {
  it("muestra el uso de cada tipo y solo deja quitar los propios que no se usan", async () => {
    const user = userEvent.setup();
    renderAt("catalogos");
    expect(await screen.findByText("dos propiedades")).toBeInTheDocument();
    // Departamento es de Nua: no se quita desde la corredora.
    expect(screen.queryByRole("button", { name: "Quitar Departamento" })).not.toBeInTheDocument();
    expect(screen.getByText("de Nua")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar Loft" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Quitar Bodega" }));
    await waitFor(() => expect(mockedApi.delete).toHaveBeenCalledWith("api/property-types/2/"));
    expect(await screen.findByText("Se quitó «Bodega».")).toBeInTheDocument();
    expect(screen.getByText(/regiones y/).textContent).toContain("2 regiones y 62 comunas de Chile");
  });

  it("agrega un tipo nuevo y avisa si ya existe", async () => {
    mockedApi.post.mockResolvedValueOnce({ data: { id: 9, name: "Galpón", properties_count: 0 } });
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
