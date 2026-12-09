import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ActivatePage from "./ActivatePage";
import { AppThemeProvider } from "../theme/AppThemeProvider";
import { api } from "../utils/api";
import { parseActivationFragment } from "../utils/activation";

vi.mock("../utils/api", () => ({ api: { post: vi.fn(), defaults: { headers: { common: {} } } } }));
const post = vi.mocked(api.post);

const INFO = {
  mode: "activate",
  email: "rosa@fuentes.cl",
  first_name: "Rosa",
  role: "USER",
  organization: "Fuentes Propiedades",
  titular: "Carla Fuentes",
  expires_at: "2026-11-16T12:00:00Z",
};

function Ubicacion() {
  const { pathname, hash } = useLocation();
  return <span data-testid="ubicacion">{pathname + hash}</span>;
}

const renderAt = (url: string) =>
  render(
    <AppThemeProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/activar" element={<ActivatePage />} />
          <Route path="/login" element={<p>Ingreso</p>} />
        </Routes>
        <Ubicacion />
      </MemoryRouter>
    </AppThemeProvider>,
  );

describe("RF01 enlace de activación", () => {
  it("lee el uid y el token del fragmento, y rechaza lo que no tiene esa forma", () => {
    expect(parseActivationFragment("#MQ.cxyz12-abc123def")).toEqual({ uid: "MQ", token: "cxyz12-abc123def" });
    expect(parseActivationFragment("MTA.c9-zz")).toEqual({ uid: "MTA", token: "c9-zz" });
    for (const value of ["", "#", "#MQ", "#MQ.", "#.abc-def", "#MQ.sin_guion", "#M Q.abc-def", "#MQ.abc-def<script>"]) {
      expect(parseActivationFragment(value)).toBeNull();
    }
  });
});

describe("RF01 /activar", () => {
  beforeEach(() => {
    post.mockReset();
  });

  it("saluda, quita el token de la barra de direcciones y activa la cuenta", async () => {
    post.mockImplementation((url: string) =>
      Promise.resolve({ data: url.endsWith("check/") ? INFO : { detail: "ok", email: INFO.email } }),
    );
    const user = userEvent.setup();
    renderAt("/activar#MQ.cxyz12-abc123def");
    expect(await screen.findByRole("heading", { name: "Activa tu cuenta" })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("api/auth/activate/check/", { uid: "MQ", token: "cxyz12-abc123def" });
    expect(screen.getByTestId("ubicacion")).toHaveTextContent(/^\/activar$/);
    expect(screen.getByText(/Carla Fuentes te dio acceso a Fuentes Propiedades como/)).toHaveTextContent("como Corredor");
    expect(screen.getByLabelText(/Correo/)).toHaveValue("rosa@fuentes.cl");
    expect(screen.getByText(/vence el 16 de noviembre/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Activar mi cuenta" }));
    expect(screen.getByText("Escribe tu nueva contraseña.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Nueva contraseña"), "Pradera!Norte58");
    await user.type(screen.getByLabelText("Repite la contraseña"), "Pradera!Norte58");
    const rules = screen.getByRole("list", { name: "Reglas de la contraseña" });
    expect(within(rules).getByText(/coinciden/)).toHaveTextContent("Cumple.");
    await user.click(screen.getByRole("button", { name: "Activar mi cuenta" }));
    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith("api/auth/activate/", {
        uid: "MQ",
        token: "cxyz12-abc123def",
        new_password: "Pradera!Norte58",
      }),
    );
    expect(await screen.findByRole("heading", { name: "Listo" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ingresar" })).toHaveAttribute("href", "/login");
  });

  it("muestra bajo el campo por qué el servidor rechaza la contraseña", async () => {
    post.mockImplementation((url: string) =>
      url.endsWith("check/")
        ? Promise.resolve({ data: { ...INFO, mode: "reset" } })
        : Promise.reject({ response: { status: 400, data: { new_password: ["Esta contraseña es demasiado común."] } } }),
    );
    const user = userEvent.setup();
    renderAt("/activar#MQ.cxyz12-abc123def");
    expect(await screen.findByRole("heading", { name: "Crea una contraseña nueva" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Nueva contraseña"), "contrasena");
    await user.type(screen.getByLabelText("Repite la contraseña"), "contrasena");
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));
    expect(await screen.findByText("Esta contraseña es demasiado común.")).toBeInTheDocument();
  });

  it("un enlace vencido, usado o sin token explica qué hacer", async () => {
    post.mockRejectedValue({ response: { status: 400, data: { code: "link_invalid" } } });
    const { unmount } = renderAt("/activar#MQ.cxyz12-abc123def");
    expect(await screen.findByRole("heading", { name: "Este enlace ya no sirve" })).toBeInTheDocument();
    unmount();

    post.mockClear();
    renderAt("/activar");
    expect(screen.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});
