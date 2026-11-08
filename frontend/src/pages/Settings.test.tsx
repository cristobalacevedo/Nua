import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Settings from "./Settings";

// Settings lee la sección de la URL (/dashboard/configuracion/:seccion) y navega al cambiar de pestaña.
const renderSettings = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard/configuracion/cuenta"]}>
      <Routes>
        <Route path="/dashboard/configuracion/:seccion" element={<Settings />} />
      </Routes>
    </MemoryRouter>,
  );
import { api } from "../utils/api";

vi.mock("../utils/api", () => ({
  api: {
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn(),
  },
}));

const authState = {
  user: { id: 7, username: "ana", email: "ana@nua.cl", role: "USER" },
  setUser: vi.fn(),
};
vi.mock("../store/useAuthStore", () => ({
  useAuthStore: vi.fn((selector?: (s: typeof authState) => unknown) =>
    selector ? selector(authState) : authState
  ),
}));

const uiState = { showCollectionAlert: true, setShowCollectionAlert: vi.fn() };
vi.mock("../store/useUIStore", () => ({
  useUIStore: vi.fn((selector?: (s: typeof uiState) => unknown) =>
    selector ? selector(uiState) : uiState
  ),
}));

const mockedApi = api as unknown as {
  get: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
};

describe("Settings (perfil y contraseña)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.get.mockResolvedValue({
      data: { id: 7, username: "ana", email: "ana@nua.cl", first_name: "Ana", last_name: "Pérez", role: "USER" },
    });
    mockedApi.patch.mockResolvedValue({ data: {} });
    mockedApi.post.mockResolvedValue({ data: { detail: "ok" } });
  });

  it("carga el perfil desde api/users/me/ con los nombres de campo de la API", async () => {
    renderSettings();
    await waitFor(() => expect(mockedApi.get).toHaveBeenCalledWith("api/users/me/"));
    expect(await screen.findByDisplayValue("Ana")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Pérez")).toBeInTheDocument();
  });

  it("guarda el perfil enviando first_name y last_name a api/users/me/", async () => {
    const user = userEvent.setup();
    renderSettings();
    const nameInput = await screen.findByDisplayValue("Ana");
    await user.clear(nameInput);
    await user.type(nameInput, "Beatriz");
    await user.click(screen.getByRole("button", { name: /Guardar Cambios/i }));

    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith("api/users/me/", {
        first_name: "Beatriz",
        last_name: "Pérez",
        email: "ana@nua.cl",
      })
    );
  });

  it("cambia la contraseña con la clave actual vía api/users/change-password/", async () => {
    const user = userEvent.setup();
    renderSettings();
    await screen.findByDisplayValue("Ana");
    await user.click(screen.getByRole("tab", { name: /Seguridad/i }));

    await user.type(screen.getByLabelText(/Contraseña Actual/i), "Actual!123");
    await user.type(screen.getByLabelText(/^Nueva Contraseña/i), "Nueva!Segura9");
    await user.type(screen.getByLabelText(/Confirmar Nueva Contraseña/i), "Nueva!Segura9");
    await user.click(screen.getByRole("button", { name: /Cambiar Contraseña/i }));

    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith("api/users/change-password/", {
        current_password: "Actual!123",
        new_password: "Nueva!Segura9",
      })
    );
    expect(mockedApi.patch).not.toHaveBeenCalled();
  });

  it("guarda la zona horaria elegida en Preferencias", async () => {
    mockedApi.patch.mockResolvedValueOnce({ data: { timezone: "America/Lima" } });
    const user = userEvent.setup();
    renderSettings();
    await screen.findByDisplayValue("Ana");
    await user.click(screen.getByRole("tab", { name: /Preferencias/i }));

    const select = screen.getByLabelText(/Zona horaria/i) as HTMLSelectElement;
    expect(select.value).toBe("America/Santiago"); // zona por defecto
    await user.selectOptions(select, "America/Lima");

    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith("api/users/me/", { timezone: "America/Lima" })
    );
    expect(authState.setUser).toHaveBeenCalledWith(expect.objectContaining({ timezone: "America/Lima" }));
    expect(await screen.findByText(/Zona horaria actualizada: Perú \(Lima\)/)).toBeInTheDocument();
  });

  it("muestra el motivo cuando el backend rechaza la nueva contraseña", async () => {
    mockedApi.post.mockRejectedValueOnce({
      response: { status: 400, data: { new_password: ["This password is too common."] } },
    });
    const user = userEvent.setup();
    renderSettings();
    await screen.findByDisplayValue("Ana");
    await user.click(screen.getByRole("tab", { name: /Seguridad/i }));

    await user.type(screen.getByLabelText(/Contraseña Actual/i), "Actual!123");
    await user.type(screen.getByLabelText(/^Nueva Contraseña/i), "password");
    await user.type(screen.getByLabelText(/Confirmar Nueva Contraseña/i), "password");
    await user.click(screen.getByRole("button", { name: /Cambiar Contraseña/i }));

    expect(await screen.findByText(/This password is too common/)).toBeInTheDocument();
  });
});
