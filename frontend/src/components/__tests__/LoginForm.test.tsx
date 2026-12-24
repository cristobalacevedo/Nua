import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import LoginForm from "../LoginForm";
import { AppThemeProvider } from "../../theme/AppThemeProvider";
import { api, apiStatus } from "../../utils/api";
import { uid } from "../../test/fixtures";

vi.mock("../../utils/api", () => ({
  api: { post: vi.fn(), defaults: { headers: { common: {} } } },
  apiStatus: vi.fn(),
}));

const setSession = vi.fn();
vi.mock("../../store/useAuthStore", () => ({
  useAuthStore: Object.assign(
    vi.fn((selector) => selector({ token: null, user: null, setSession, logout: vi.fn() })),
    { getState: () => ({ logout: vi.fn() }) },
  ),
}));

// JWT de prueba con los claims que agrega CustomTokenObtainPairSerializer.
const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const fakeJwt = `${b64({ alg: "HS256" })}.${b64({ user_id: uid(7), username: "cfuentes", role: "MASTER", timezone: "America/Santiago", exp: 4102444800 })}.firma`;

const renderLogin = (url = "/login") =>
  render(
    <AppThemeProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/login" element={<LoginForm />} />
          <Route path="/dashboard" element={<p>Resumen</p>} />
          <Route path="/dashboard/pagos" element={<p>Pagos</p>} />
        </Routes>
      </MemoryRouter>
    </AppThemeProvider>,
  );

describe("RF01 LoginForm (Libro)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(apiStatus).mockResolvedValue(true);
  });

  it("muestra el formulario y el estado del servidor", async () => {
    renderLogin();
    expect(screen.getByRole("heading", { name: "Ingresar" })).toBeInTheDocument();
    expect(screen.getByLabelText("Correo")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
    expect(screen.getByLabelText("Recordar mi correo en este equipo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ingresar" })).toBeInTheDocument();
    expect(await screen.findByText("Servidor en línea")).toBeInTheDocument();
    // Sin las promesas que el sistema no cumple.
    expect(screen.queryByText(/AES-256/)).not.toBeInTheDocument();
  });

  it("valida los campos con las reglas del loginSchema", async () => {
    const user = userEvent.setup();
    renderLogin();
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    expect(await screen.findByText("Escribe tu correo.")).toBeInTheDocument();
    expect(screen.getByText("Escribe tu contraseña.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Correo"), "carla@");
    await user.type(screen.getByLabelText("Contraseña"), "12");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    expect(await screen.findByText("Revisa el correo: falta algo como nombre@corredora.cl.")).toBeInTheDocument();
    expect(screen.getByText("La contraseña tiene al menos 4 caracteres.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("muestra y oculta la contraseña", async () => {
    const user = userEvent.setup();
    renderLogin();
    const clave = screen.getByLabelText("Contraseña") as HTMLInputElement;
    expect(clave.type).toBe("password");
    await user.click(screen.getByRole("button", { name: "Mostrar la contraseña" }));
    expect(clave.type).toBe("text");
    await user.click(screen.getByRole("button", { name: "Ocultar la contraseña" }));
    expect(clave.type).toBe("password");
  });

  it("explica cómo recuperar la contraseña sin diálogos ni correos ficticios", async () => {
    const user = userEvent.setup();
    renderLogin();
    await user.click(screen.getByRole("button", { name: "¿La olvidaste?" }));
    expect(screen.getByText(/Pídele al titular o a un administrador de tu corredora/)).toBeInTheDocument();
  });

  it("con datos correctos guarda la sesión y va al resumen", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValue({ data: { access: fakeJwt, refresh: "r" } });
    renderLogin();
    await user.type(screen.getByLabelText("Correo"), "carla@fuentes.cl");
    await user.type(screen.getByLabelText("Contraseña"), "una-clave");
    await user.click(screen.getByLabelText("Recordar mi correo en este equipo"));
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    expect(await screen.findByText("Resumen")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("api/auth/login/", { email: "carla@fuentes.cl", password: "una-clave" });
    expect(setSession).toHaveBeenCalledWith(
      fakeJwt,
      expect.objectContaining({ id: uid(7), username: "cfuentes", email: "carla@fuentes.cl", role: "MASTER", timezone: "America/Santiago" }),
      true,
      "r",
    );
    expect(localStorage.getItem("nua_remembered_email")).toBe("carla@fuentes.cl");
  });

  it("DEF-25 tras una sesión expirada vuelve a la página donde estaba, y nunca a otro sitio", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValue({ data: { access: fakeJwt, refresh: "r" } });
    renderLogin("/login?motivo=expirada&volver=%2Fdashboard%2Fpagos");
    expect(screen.getByText(/seguir donde estabas/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Correo"), "carla@fuentes.cl");
    await user.type(screen.getByLabelText("Contraseña"), "una-clave");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    expect(await screen.findByText("Pagos")).toBeInTheDocument();
  });

  it("DEF-25 un ?volver= a otro sitio se ignora y va al resumen", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValue({ data: { access: fakeJwt, refresh: "r" } });
    renderLogin("/login?volver=https%3A%2F%2Fotro.cl%2Fdashboard");
    await user.type(screen.getByLabelText("Correo"), "carla@fuentes.cl");
    await user.type(screen.getByLabelText("Contraseña"), "una-clave");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    expect(await screen.findByText("Resumen")).toBeInTheDocument();
  });

  it("con un 401 muestra el mensaje en español, no el detalle en inglés de simplejwt", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockRejectedValue({ response: { status: 401, data: { detail: "No active account found with the given credentials" } } });
    renderLogin();
    await user.type(screen.getByLabelText("Correo"), "carla@fuentes.cl");
    await user.type(screen.getByLabelText("Contraseña"), "mala-clave");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    expect(await screen.findByText(/Correo o contraseña incorrectos/)).toBeInTheDocument();
    expect(screen.queryByText(/No active account/)).not.toBeInTheDocument();
  });

  it("si el servidor no responde lo avisa y permite reintentar", async () => {
    const user = userEvent.setup();
    vi.mocked(apiStatus).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    renderLogin();
    expect(await screen.findByText(/No se pudo conectar con el servidor/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Servidor en línea")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/No se pudo conectar con el servidor/)).not.toBeInTheDocument());
  });

  it("sin conexión vuelve a revisar sola cada 5 s, sin tener que apretar Reintentar (DEF-12)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      // Un backend que recién arranca: Docker lo da por "Up", pero aún no atiende.
      vi.mocked(apiStatus).mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      renderLogin();
      expect(await screen.findByText(/No se pudo conectar con el servidor/)).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(screen.getByText(/Sin conexión/)).toBeInTheDocument();
      // La revisión automática no parpadea "Revisando el servidor…".
      expect(screen.queryByText("Revisando el servidor…")).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(await screen.findByText("Servidor en línea")).toBeInTheDocument();
      expect(screen.queryByText(/No se pudo conectar con el servidor/)).not.toBeInTheDocument();
      // En línea deja de revisar.
      const calls = vi.mocked(apiStatus).mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(15000));
      expect(vi.mocked(apiStatus).mock.calls.length).toBe(calls);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el ingreso falla por la red, el aviso se va cuando el servidor vuelve", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      vi.mocked(api.post).mockRejectedValue(new Error("Network Error"));
      renderLogin();
      expect(await screen.findByText("Servidor en línea")).toBeInTheDocument();
      await user.type(screen.getByLabelText("Correo"), "carla@fuentes.cl");
      await user.type(screen.getByLabelText("Contraseña"), "una-clave");
      await user.click(screen.getByRole("button", { name: "Ingresar" }));
      expect(await screen.findByText(/No se pudo conectar con el servidor/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(await screen.findByText("Servidor en línea")).toBeInTheDocument();
      expect(screen.queryByText(/No se pudo conectar con el servidor/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("avisa cuando la sesión expiró (?motivo=expirada)", async () => {
    renderLogin("/login?motivo=expirada");
    expect(await screen.findByText(/Tu sesión expiró/)).toBeInTheDocument();
  });

  it("con la corredora cancelada muestra el motivo, al ingresar y al perder la sesión", async () => {
    const user = userEvent.setup();
    const detail = "La suscripción de tu corredora está cancelada: ya no puedes ingresar. Escribe a Nua si necesitas tus datos.";
    vi.mocked(api.post).mockRejectedValue({ response: { status: 403, data: { detail, code: "organization_cancelled" } } });
    const { unmount } = renderLogin();
    await user.type(screen.getByLabelText("Correo"), "carla@fuentes.cl");
    await user.type(screen.getByLabelText("Contraseña"), "una-clave");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    expect(await screen.findByText(detail)).toBeInTheDocument();
    unmount();

    // Con la sesión abierta, la API lleva a /login?motivo=cancelada (utils/api.ts).
    renderLogin("/login?motivo=cancelada");
    expect(await screen.findByText(detail)).toBeInTheDocument();
  });
});
