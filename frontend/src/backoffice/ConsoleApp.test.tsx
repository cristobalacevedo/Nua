import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui/Toast";
import { AppThemeProvider } from "../theme/AppThemeProvider";
import { ConsoleRoutes } from "./ConsoleApp";
import { consoleApi } from "./api";
import { useConsoleSession } from "./session";
import {
  PLANS,
  REGIONS,
  TEAM,
  makeAuditEntry,
  makeOrganization,
  makeStaffMember,
  makeStaffProfile,
  makeSummary,
} from "./test/fixtures";
import type { PlatformRole } from "./types";

vi.mock("./api", () => ({
  consoleApi: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
  signOut: vi.fn(() => Promise.resolve()),
  goToLogin: vi.fn(),
  refreshSession: vi.fn(),
}));
const get = vi.mocked(consoleApi.get);
const post = vi.mocked(consoleApi.post);

type Handler = unknown | ((params: Record<string, unknown>) => unknown);
let routes: Record<string, Handler>;

/** Respuestas de la API según la ruta; lo que no está, 404. */
function serve(role: PlatformRole, extra: Record<string, Handler> = {}) {
  routes = {
    "me/": makeStaffProfile(role),
    "summary/": makeSummary(),
    "plans/": PLANS,
    "regions/": REGIONS,
    "organizations/": { count: 1, next: null, previous: null, results: [makeOrganization()] },
    "organizations/7/": makeOrganization(),
    "organizations/7/users/": TEAM,
    "audit/": { count: 1, next: null, previous: null, results: [makeAuditEntry()] },
    "staff/": [makeStaffMember()],
    ...extra,
  };
  get.mockImplementation((url: string, config?: { params?: unknown }) => {
    const handler = routes[url];
    if (handler === undefined) return Promise.reject({ response: { status: 404, data: { detail: "No encontrado." } } });
    const data = typeof handler === "function" ? (handler as (p: Record<string, unknown>) => unknown)((config?.params ?? {}) as Record<string, unknown>) : handler;
    return Promise.resolve({ data });
  });
}

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <span data-testid="ubicacion">{pathname + search}</span>;
}

const renderConsole = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[url]}>
            <ConsoleRoutes />
            <Ubicacion />
          </MemoryRouter>
        </ToastProvider>
      </AppThemeProvider>
    </QueryClientProvider>,
  );

const location = () => screen.getByTestId("ubicacion").textContent ?? "";
/** Parámetros de la última consulta a una ruta. */
const lastParams = (path = "organizations/") => {
  const calls = get.mock.calls.filter(([url]) => url === path);
  return (calls[calls.length - 1]?.[1] as { params: Record<string, unknown> }).params;
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  vi.mocked(consoleApi.patch).mockReset();
  sessionStorage.clear();
  useConsoleSession.setState({ access: "token", refresh: "refresh", lastActivity: Date.now() });
});

describe("ingreso a la consola", () => {
  it("sin sesión lleva al ingreso", async () => {
    useConsoleSession.setState({ access: null, refresh: null });
    serve("OPERATOR");
    renderConsole("/corredoras");
    expect(await screen.findByRole("heading", { name: "Ingresar" })).toBeInTheDocument();
    await waitFor(() => expect(location()).toBe("/login"));
  });

  it("pide la clave y después el código de la app", async () => {
    useConsoleSession.setState({ access: null, refresh: null });
    serve("OPERATOR");
    post.mockImplementation((url: string) =>
      Promise.resolve({
        data: url === "auth/login/" ? { mfa_token: "mfa", step: "mfa" } : { access: "nuevo", refresh: "r-nuevo" },
      }),
    );
    const user = userEvent.setup();
    renderConsole("/login");
    await user.type(screen.getByLabelText("Correo"), "operadora@nua.cl");
    await user.type(screen.getByLabelText("Contraseña"), "una-clave");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByRole("heading", { name: "Código de verificación" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Código"), "123456");
    await user.click(screen.getByRole("button", { name: "Verificar" }));
    await waitFor(() => expect(location()).toBe("/"));
    expect(post).toHaveBeenCalledWith("auth/mfa/", { mfa_token: "mfa", code: "123456" });
    expect(useConsoleSession.getState().access).toBe("nuevo");
  });

  it("el primer ingreso enrola el MFA y muestra los códigos de recuperación una vez", async () => {
    useConsoleSession.setState({ access: null, refresh: null });
    serve("OWNER");
    post.mockImplementation((url: string, body?: unknown) => {
      if (url === "auth/login/") return Promise.resolve({ data: { mfa_token: "mfa", step: "enroll" } });
      if (url === "auth/mfa/enroll/" && !(body as { code?: string }).code)
        return Promise.resolve({ data: { secret: "ABCDEFGHIJKLMNOP", qr_svg: "<svg/>" } });
      return Promise.resolve({ data: { access: "a", refresh: "r", recovery_codes: ["aaaa-bbbb", "cccc-dddd"] } });
    });
    const user = userEvent.setup();
    renderConsole("/login");
    await user.type(screen.getByLabelText("Correo"), "owner@nua.cl");
    await user.type(screen.getByLabelText("Contraseña"), "una-clave");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByRole("heading", { name: "Activa la verificación en dos pasos" })).toBeInTheDocument();
    expect(screen.getByText("ABCD EFGH IJKL MNOP")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Escribe el código que aparece en la app/), "654321");
    await user.click(screen.getByRole("button", { name: "Activar" }));
    expect(await screen.findByRole("list", { name: "Códigos de recuperación" })).toHaveTextContent("aaaa-bbbb");
    const enter = screen.getByRole("button", { name: "Entrar a la consola" });
    expect(enter).toBeDisabled();
    await user.click(screen.getByLabelText(/Guardé los códigos/));
    await user.click(enter);
    await waitFor(() => expect(location()).toBe("/"));
  });
});

describe("Resumen", () => {
  it("muestra la frase, lo que requiere atención y la actividad", async () => {
    serve("OPERATOR");
    renderConsole("/");
    expect(await screen.findByRole("heading", { name: "Noviembre" })).toBeInTheDocument();
    const attention = screen.getByRole("table", { name: /requieren atención/ });
    expect(within(attention).getByText("Morosa")).toHaveClass("text-ladrillo");
    expect(within(attention).getByText("La prueba vence pronto")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nueva corredora" })).toHaveAttribute("href", "/corredoras?nueva=1");
    expect(screen.getByText("Marcó como morosa")).toBeInTheDocument();
  });

  it("Lectura no ve el botón de alta ni Staff en la navegación", async () => {
    serve("VIEWER");
    renderConsole("/");
    expect(await screen.findByRole("heading", { name: "Noviembre" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Nueva corredora" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Staff" })).not.toBeInTheDocument();
  });
});

describe("Corredoras", () => {
  it("los filtros quedan en la URL y llegan a la API", async () => {
    serve("OPERATOR");
    const user = userEvent.setup();
    renderConsole("/corredoras");
    expect(await screen.findByRole("button", { name: "Fuentes Propiedades" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Morosas/ }));
    await waitFor(() => expect(location()).toBe("/corredoras?estado=morosas"));
    await waitFor(() => expect(lastParams()).toMatchObject({ status: "past_due", page: 1 }));
    await user.selectOptions(screen.getByLabelText("Tipo de corredora"), "juridica");
    await waitFor(() => expect(lastParams()).toMatchObject({ kind: "legal", status: "past_due" }));
    await user.type(screen.getByLabelText("Buscar corredoras"), "7711");
    await waitFor(() => expect(location()).toContain("q=7711"));
    await waitFor(() => expect(lastParams()).toMatchObject({ search: "7711" }));
  });

  it("la ficha ofrece las acciones del estado y pide el motivo", async () => {
    serve("OPERATOR");
    post.mockResolvedValue({ data: makeOrganization({ subscription: { ...makeOrganization().subscription!, status: "suspended", effective_status: "suspended" } }) });
    const user = userEvent.setup();
    renderConsole("/corredoras?corredora=7");
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByText(/Morosa desde el/)).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Registrar pago" })).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Suspender" }));
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByRole("heading", { name: "Suspender la suscripción" })).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Suspender" }));
    expect(within(panel).getByText("Indica el motivo: queda en la auditoría.")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    await user.type(within(panel).getByLabelText("Motivo"), "Dos meses sin pagar");
    await user.click(within(panel).getByRole("button", { name: "Suspender" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("organizations/7/subscription/suspend/", expect.objectContaining({ reason: "Dos meses sin pagar" })),
    );
  });

  it("cancelar exige escribir el nombre de la corredora", async () => {
    serve("OPERATOR");
    post.mockResolvedValue({ data: makeOrganization() });
    const user = userEvent.setup();
    renderConsole("/corredoras?corredora=7");
    await user.click(await screen.findByRole("button", { name: "Cancelar la suscripción" }));
    const panel = await screen.findByRole("dialog");
    await user.type(within(panel).getByLabelText("Motivo"), "Lo pidió el titular");
    await user.type(within(panel).getByLabelText(/para confirmar/), "Fuentes");
    await user.click(within(panel).getByRole("button", { name: "Cancelar la suscripción" }));
    expect(within(panel).getByText("Escribe «Fuentes Propiedades» para confirmar.")).toBeInTheDocument();
    await user.clear(within(panel).getByLabelText(/para confirmar/));
    await user.type(within(panel).getByLabelText(/para confirmar/), "fuentes propiedades");
    await user.click(within(panel).getByRole("button", { name: "Cancelar la suscripción" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        "organizations/7/subscription/cancel/",
        expect.objectContaining({ reason: "Lo pidió el titular", confirmation: "fuentes propiedades" }),
      ),
    );
  });

  it("Lectura ve la ficha sin acciones", async () => {
    serve("VIEWER");
    renderConsole("/corredoras?corredora=7");
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByText("Tu rol es de solo lectura.")).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
    expect(within(sheet).queryByText("Más acciones")).not.toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: /Enlace de/ })).not.toBeInTheDocument();
  });

  it("el alta pide los datos del tipo, ofrece sus planes y muestra el enlace una vez", async () => {
    serve("OPERATOR");
    post.mockResolvedValue({
      data: makeOrganization({
        id: 9,
        kind: "natural",
        display_name: "Marcela Tapia",
        titular_link: { activation_link: "http://localhost:5173/activar#OQ.abc-123", expires_at: "2026-11-16T12:00:00Z", sent_to: "marcela@tapia.cl" },
      }),
    });
    const user = userEvent.setup();
    renderConsole("/corredoras?nueva=1");
    const panel = await screen.findByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Seguir" }));
    expect(within(panel).getByText("Elige el tipo de corredora.")).toBeInTheDocument();
    await user.click(within(panel).getByText("Persona natural"));
    await user.click(within(panel).getByRole("button", { name: "Seguir" }));
    expect(within(panel).queryByLabelText("Razón social")).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Seguir" }));
    expect(within(panel).getByText("Faltan los nombres.")).toBeInTheDocument();

    await user.type(within(panel).getByLabelText("Nombres"), "Marcela");
    await user.type(within(panel).getByLabelText("Apellidos"), "Tapia");
    await user.type(within(panel).getByLabelText("RUT de la persona"), "13.456.789-9");
    await user.type(within(panel).getByLabelText("Calle"), "Los Leones");
    await user.type(within(panel).getByLabelText("Número"), "120");
    await user.selectOptions(within(panel).getByLabelText("Región"), "13");
    await user.selectOptions(within(panel).getByLabelText("Comuna"), "131");
    await user.click(within(panel).getByRole("button", { name: "Seguir" }));

    expect(within(panel).getByText("Independiente")).toBeInTheDocument();
    expect(within(panel).queryByText("Corredora Pro")).not.toBeInTheDocument();
    await user.click(within(panel).getByText("Independiente"));
    await user.click(within(panel).getByRole("button", { name: "Seguir" }));
    expect(within(panel).queryByLabelText("RUT del titular")).not.toBeInTheDocument();
    await user.type(within(panel).getByLabelText("Correo del titular"), "marcela@tapia.cl");
    await user.click(within(panel).getByRole("button", { name: "Seguir" }));
    await user.click(within(panel).getByRole("button", { name: "Dar de alta" }));

    await waitFor(() => expect(post).toHaveBeenCalled());
    const [url, body] = post.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe("organizations/");
    expect(body).toMatchObject({ kind: "natural", first_names: "Marcela", town: 131, plan: 3, trial_days: 30, titular: { email: "marcela@tapia.cl" } });
    expect(body).not.toHaveProperty("legal_name");
    expect(await screen.findByTestId("enlace-una-vez")).toHaveTextContent("activar#OQ.abc-123");
    expect(screen.getByText("No se volverá a mostrar.")).toBeInTheDocument();
  });
});

describe("Auditoría y staff", () => {
  it("la auditoría filtra por acción y abre el detalle", async () => {
    serve("VIEWER");
    const user = userEvent.setup();
    renderConsole("/auditoria");
    await user.click(await screen.findByRole("button", { name: "Marcó como morosa" }));
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText("No pagó la cuota de octubre")).toBeInTheDocument();
    expect(within(panel).getByText("Estado")).toBeInTheDocument();
    expect(within(panel).getByText(/→ Morosa/)).toHaveTextContent("Al día → Morosa"); // el estado con su nombre
    await user.click(within(panel).getAllByRole("button", { name: "Cerrar" })[0]);
    await user.selectOptions(screen.getByLabelText("Acción"), "subscription.");
    await waitFor(() => expect(location()).toBe("/auditoria?accion=subscription."));
    expect(lastParams("audit/")).toMatchObject({ action__startswith: "subscription." });
  });

  it("solo el Owner administra el staff", async () => {
    serve("OPERATOR");
    renderConsole("/staff");
    expect(await screen.findByText("Solo una persona con rol Owner administra el staff.")).toBeInTheDocument();
    expect(get.mock.calls.some(([url]) => url === "staff/")).toBe(false);
  });

  it("el Owner agrega a alguien y ve su enlace de activación", async () => {
    serve("OWNER");
    post.mockResolvedValue({
      data: { ...makeStaffMember({ id: 5, email: "nueva@nua.cl", platform_role: "VIEWER" }), activation_link: "http://localhost:5175/activar#NQ.x-1", expires_at: null },
    });
    const user = userEvent.setup();
    renderConsole("/staff");
    await user.click(await screen.findByRole("button", { name: "Agregar al staff" }));
    const panel = await screen.findByRole("dialog");
    await user.type(within(panel).getByLabelText("Correo"), "nueva@nua.cl");
    await user.type(within(panel).getByLabelText("Nombre"), "Ana");
    await user.selectOptions(within(panel).getByLabelText("Rol"), "VIEWER");
    await user.click(within(panel).getByRole("button", { name: "Crear la cuenta" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("staff/", expect.objectContaining({ email: "nueva@nua.cl", platform_role: "VIEWER" })),
    );
    expect(await screen.findByTestId("enlace-una-vez")).toHaveTextContent("activar#NQ.x-1");
  });
});
