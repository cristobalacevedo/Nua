import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "../../App";
import { AppThemeProvider } from "../../theme/AppThemeProvider";
import { useAuthStore } from "../../store/useAuthStore";
import { uid } from "../../test/fixtures";
import { api } from "../../utils/api";

// API simulada: perfil propio, UF del día y sin avisos.
vi.mock("../../utils/api", () => ({
  api: {
    get: vi.fn((url: string) =>
      Promise.resolve({
        data: url.includes("users/me")
          ? { id: uid(1), username: "cfuentes", email: "carla@ejemplo.cl", first_name: "Carla", last_name: "Fuentes", role: "MASTER", timezone: "America/Santiago" }
          : url.includes("api/uf/")
            ? { date: "2026-11-08", value: 41290.15 }
            : [],
      }),
    ),
    post: vi.fn(() => Promise.resolve({ data: {} })),
    defaults: { headers: { common: {} } },
  },
  apiStatus: vi.fn(() => Promise.resolve(true)),
}));

// Las páginas se reemplazan por marcadores: aquí solo importan la cabecera y las rutas.
vi.mock("../../pages/Dashboard.tsx", () => ({ default: () => <p>Página Resumen</p> }));
vi.mock("../../pages/scoring/RiskPage.tsx", () => ({ default: () => <p>Página Riesgo</p> }));
vi.mock("../../pages/property/PropertiesPage.tsx", () => ({ default: () => <p>Página Propiedades</p> }));
vi.mock("../../pages/person/PeoplePage.tsx", () => ({ default: () => <p>Página Personas</p> }));
vi.mock("../../pages/settings/SettingsPage.tsx", () => ({ default: () => <p>Página Configuración</p> }));

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const tokenVigente = `${b64({ alg: "HS256" })}.${b64({ user_id: 1, exp: 4102444800 })}.firma`;
const tokenVencido = `${b64({ alg: "HS256" })}.${b64({ user_id: 1, exp: 1000 })}.firma`;

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <span data-testid="ubicacion">{pathname + search}</span>;
}

const renderEn = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppThemeProvider>
        <MemoryRouter initialEntries={[url]}>
          <AppRoutes />
          <Ubicacion />
        </MemoryRouter>
      </AppThemeProvider>
    </QueryClientProvider>,
  );

const ubicacion = () => screen.getByTestId("ubicacion").textContent;

beforeEach(() => {
  useAuthStore.setState({ token: tokenVigente, user: { id: uid(1), username: "cfuentes", email: "" }, rememberMe: false });
});

describe("RF01 cabecera del Libro", () => {
  it("muestra la navegación principal y marca la página actual", async () => {
    renderEn("/dashboard");
    expect(await screen.findByText("Página Resumen")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Principal" });
    for (const nombre of ["Resumen", "Arriendos", "Pagos", "Propiedades", "Personas", "Gastos", "Riesgo"]) {
      expect(screen.getByRole("link", { name: nombre })).toBeInTheDocument();
    }
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent("Resumen");
    // La UF de hoy viene de api/uf/ (caché diaria en el backend).
    expect(await screen.findByText("UF $41.290,15")).toBeInTheDocument();
    expect(screen.getByTitle("Valor UF del día")).toBeInTheDocument();
  });

  it("si las fuentes de la UF no responden, muestra el último valor guardado con su día", async () => {
    const get = vi.mocked(api.get);
    const original = get.getMockImplementation()!;
    get.mockImplementation(((url: string) =>
      url.includes("api/uf/")
        ? Promise.resolve({ data: { date: "2026-11-25", value: 41290.15, value_date: "2026-11-24", stale: true } })
        : original(url)) as typeof original);
    try {
      renderEn("/dashboard");
      expect(await screen.findByText("UF $41.290,15")).toBeInTheDocument();
      expect(screen.getByText("al 24 nov")).toBeInTheDocument();
      expect(screen.getByTitle("Último valor UF disponible, del 24 de noviembre")).toBeInTheDocument();
    } finally {
      get.mockImplementation(original);
    }
  });

  it("el menú de cuenta se abre con el teclado, enlaza a Configuración y Escape lo cierra", async () => {
    const user = userEvent.setup();
    renderEn("/dashboard");
    const boton = await screen.findByRole("button", { name: /Carla Fuentes/ });
    boton.focus();
    await user.keyboard("{ArrowDown}");
    const primero = await screen.findByRole("menuitem", { name: "Mi cuenta" });
    await waitFor(() => expect(primero).toHaveFocus());
    expect(screen.getByText("carla@ejemplo.cl · Titular")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: "Mi cuenta" })).not.toBeInTheDocument();
    expect(boton).toHaveFocus();

    await user.click(boton);
    await user.click(screen.getByRole("menuitem", { name: "Seguridad" }));
    await waitFor(() => expect(ubicacion()).toBe("/dashboard/configuracion/seguridad"));
  });

  it("cerrar sesión borra la sesión y vuelve al login", async () => {
    const user = userEvent.setup();
    renderEn("/dashboard");
    await user.click(await screen.findByRole("button", { name: /Carla Fuentes/ }));
    await user.click(screen.getByRole("menuitem", { name: "Cerrar sesión" }));
    await waitFor(() => expect(ubicacion()).toBe("/login"));
    expect(useAuthStore.getState().token).toBeNull();
  });
});

describe("RF01 rutas", () => {
  it.each([
    ["/dashboard/scoring-ia", "/dashboard/riesgo", "Página Riesgo"],
    ["/dashboard/propiedades/lista", "/dashboard/propiedades", "Página Propiedades"],
    ["/dashboard/personas/arrendatarios", "/dashboard/personas?tipo=arrendatarios", "Página Personas"],
    ["/dashboard/propiedades/nuevo", "/dashboard/propiedades?nueva=1", "Página Propiedades"],
    ["/dashboard/personas/propietarios/nuevo", "/dashboard/personas?tipo=propietarios&nuevo=propietario", "Página Personas"],
    ["/dashboard/personas/arrendatarios/nuevo", "/dashboard/personas?tipo=arrendatarios&nuevo=arrendatario", "Página Personas"],
    ["/dashboard/configuracion", "/dashboard/configuracion/cuenta", "Página Configuración"],
  ])("%s redirige a %s", async (antes, despues, contenido) => {
    renderEn(antes);
    expect(await screen.findByText(contenido)).toBeInTheDocument();
    await waitFor(() => expect(ubicacion()).toBe(despues));
  });

  it("DEF-25 con el token vencido manda al login avisando que la sesión expiró, y recuerda la página", async () => {
    useAuthStore.setState({ token: tokenVencido });
    renderEn("/dashboard/arriendos");
    await waitFor(() => expect(ubicacion()).toBe("/login?motivo=expirada&volver=%2Fdashboard%2Farriendos"));
    expect(await screen.findByText(/Tu sesión expiró/)).toBeInTheDocument();
  });
});
