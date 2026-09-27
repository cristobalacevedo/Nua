import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import LoginForm from "../LoginForm";
import { AppThemeProvider } from "../../theme/AppThemeProvider";

// Mock de la API
vi.mock("../../utils/api", () => ({
  api: {
    post: vi.fn(),
    defaults: { headers: { common: {} } },
  },
  apiStatus: vi.fn().mockResolvedValue(true),
}));

// Mock del AuthStore
vi.mock("../../store/useAuthStore", () => ({
  useAuthStore: vi.fn((selector) => {
    const state = {
      token: null,
      user: null,
      setToken: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
      isAuthenticated: () => false,
    };
    return selector(state);
  }),
}));

describe("LoginForm Component (Premium SaaS)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  const renderComponent = () => {
    return render(
      <AppThemeProvider>
        <LoginForm />
      </AppThemeProvider>
    );
  };

  it("renders login elements correctly", async () => {
    renderComponent();

    // Título y branding
    expect(screen.getByRole("heading", { name: /Iniciar sesión/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Usuario o correo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Contraseña$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ingresar a la plataforma/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Recordar usuario/i)).toBeInTheDocument();
    expect(screen.getByText(/¿Olvidaste tu contraseña\?/i)).toBeInTheDocument();
  });

  it("validates required inputs on submit with empty fields", async () => {
    renderComponent();

    const submitBtn = screen.getByRole("button", { name: /Ingresar a la plataforma/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/El usuario o correo es obligatorio/i)).toBeInTheDocument();
      expect(screen.getByText(/La contraseña es obligatoria/i)).toBeInTheDocument();
    });
  });

  it("validates minimum length for username and password", async () => {
    const user = userEvent.setup();
    renderComponent();

    const usernameInput = screen.getByLabelText(/Usuario o correo/i);
    const passwordInput = screen.getByLabelText(/^Contraseña$/i);

    await user.type(usernameInput, "ab");
    await user.type(passwordInput, "12");

    const submitBtn = screen.getByRole("button", { name: /Ingresar a la plataforma/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Debe tener al menos 3 caracteres/i)).toBeInTheDocument();
      expect(screen.getByText(/La contraseña debe tener al menos 4 caracteres/i)).toBeInTheDocument();
    });
  });

  it("toggles password visibility when eye icon is clicked", async () => {
    const user = userEvent.setup();
    renderComponent();

    const passwordInput = screen.getByLabelText(/^Contraseña$/i) as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    const toggleBtn = screen.getByRole("button", { name: /Ver contraseña/i });
    await user.click(toggleBtn);

    expect(passwordInput.type).toBe("text");

    const hideBtn = screen.getByRole("button", { name: /Ocultar contraseña/i });
    await user.click(hideBtn);

    expect(passwordInput.type).toBe("password");
  });

  it("autofills demo credentials when demo button is clicked", async () => {
    const user = userEvent.setup();
    renderComponent();

    const demoBtn = screen.getByText(/Rellenar demo \(admin\)/i);
    await user.click(demoBtn);

    const usernameInput = screen.getByLabelText(/Usuario o correo/i) as HTMLInputElement;
    const passwordInput = screen.getByLabelText(/^Contraseña$/i) as HTMLInputElement;

    expect(usernameInput.value).toBe("admin");
    expect(passwordInput.value).toBe("admin");
  });

  it("opens the forgot password dialog", async () => {
    const user = userEvent.setup();
    renderComponent();

    const forgotBtn = screen.getByText(/¿Olvidaste tu contraseña\?/i);
    await user.click(forgotBtn);

    expect(screen.getByText(/Recuperación de Contraseña/i)).toBeInTheDocument();
    expect(screen.getByText(/soporte@nua-proptech.com/i)).toBeInTheDocument();
  });
});
