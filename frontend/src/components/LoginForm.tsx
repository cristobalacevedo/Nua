import React, { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Checkbox, LeaderRow, Leaders, TextField, Wordmark, cn } from "./ui";
import { api, apiStatus } from "../utils/api";
import { useAuthStore, User } from "../store/useAuthStore";
import { useAppTheme } from "../theme/AppThemeProvider";
import { decodeJwt } from "../utils/jwt";

/*
 * Inicio de sesión con el diseño "Libro" (anexos/mockup/libro/login.html).
 * La lógica es la de siempre: POST api/auth/login/, decodificar el JWT, setSession con "recordar"
 * y redirigir si ya hay una sesión vigente.
 */

// Se ingresa con el correo (B11): es único en Nua y el backend lo busca sin importar mayúsculas.
const loginSchema = z.object({
  email: z.string().trim().min(1, "Escribe tu correo.").email("Revisa el correo: falta algo como nombre@corredora.cl."),
  password: z.string().min(1, "Escribe tu contraseña.").min(4, "La contraseña tiene al menos 4 caracteres."),
  rememberMe: z.boolean(),
});

type LoginFormData = z.infer<typeof loginSchema>;

const STORAGE_REMEMBER_KEY = "nua_remembered_email";

const MESSAGES = {
  credentials: "Correo o contraseña incorrectos. Revisa tus datos e intenta de nuevo.",
  offline: "No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.",
  unexpected: "No se pudo iniciar sesión por un error inesperado. Intenta de nuevo en unos minutos.",
  expired: "Tu sesión expiró. Vuelve a ingresar para seguir donde estabas.",
  cancelled: "La suscripción de tu corredora está cancelada: ya no puedes ingresar. Escribe a Nua si necesitas tus datos.",
};

// Cada cuánto se vuelve a revisar el servidor mientras no responde.
const RECHECK_MS = 5000;


const LoginForm: React.FC = () => {
  const { mode, toggleTheme } = useAppTheme();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const setSession = useAuthStore((state) => state.setSession);
  const token = useAuthStore((state) => state.token);

  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [apiAvailable, setApiAvailable] = useState<boolean | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const sessionExpired = params.get("motivo") === "expirada";
  const subscriptionCancelled = params.get("motivo") === "cancelada";

  // Con una sesión vigente no tiene sentido ver el login: ir al resumen (o limpiar si expiró).
  useEffect(() => {
    if (!token) return;
    const payload = decodeJwt(token);
    if (!payload || (typeof payload.exp === "number" && Date.now() >= payload.exp * 1000)) {
      useAuthStore.getState().logout();
      return;
    }
    navigate("/dashboard", { replace: true });
  }, [token, navigate]);

  const savedEmail = localStorage.getItem(STORAGE_REMEMBER_KEY) || "";
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: savedEmail, password: "", rememberMe: Boolean(savedEmail) },
    mode: "onTouched",
  });

  // Solo vale la última revisión: un reintento manual puede cruzarse con una automática.
  const lastCheck = useRef(0);
  const checkAPI = useCallback(async (manual = true): Promise<void> => {
    const check = ++lastCheck.current;
    if (manual) setApiAvailable(null);
    let available: boolean;
    try {
      available = await apiStatus();
    } catch {
      available = false;
    }
    if (check !== lastCheck.current) return;
    setApiAvailable(available);
    // Con el servidor de vuelta, el "no se pudo conectar" de un intento anterior ya no corresponde.
    if (available) setLoginError((current) => (current === MESSAGES.offline ? null : current));
  }, []);

  useEffect(() => {
    checkAPI();
  }, [checkAPI]);

  // Sin conexión, se vuelve a revisar sola: un backend que recién arranca (Docker lo muestra "Up" unos
  // 20 s antes de atender) aparece en línea sin tener que acertar el momento del "Reintentar".
  useEffect(() => {
    if (apiAvailable !== false) return;
    const timer = window.setInterval(() => checkAPI(false), RECHECK_MS);
    return () => window.clearInterval(timer);
  }, [apiAvailable, checkAPI]);

  const onSubmit = async (data: LoginFormData): Promise<void> => {
    setLoginError(null);
    if (data.rememberMe) localStorage.setItem(STORAGE_REMEMBER_KEY, data.email);
    else localStorage.removeItem(STORAGE_REMEMBER_KEY);

    try {
      const res = await api.post<{ access: string; refresh: string }>("api/auth/login/", {
        email: data.email,
        password: data.password,
      });
      const access = res.data.access;
      const payload = decodeJwt(access);
      const userProfile: User = {
        id: (payload?.user_id as string) ?? "",
        username: (payload?.username as string) || data.email,
        email: data.email,
        role: payload?.role as string | undefined,
        timezone: payload?.timezone as string | undefined,
      };
      setSession(access, userProfile, data.rememberMe);
      api.defaults.headers.common["Authorization"] = `Bearer ${access}`;
      navigate("/dashboard", { replace: true });
    } catch (err: unknown) {
      const error = err as { response?: { status?: number; data?: { detail?: string } } };
      // El 401 de simplejwt ("No se encontró una cuenta de usuario activa…") se cambia por uno más claro.
      if (error.response?.status === 401) setLoginError(MESSAGES.credentials);
      else if (!error.response) {
        // El indicador también pasa a "Sin conexión" y empieza a revisar solo.
        setLoginError(MESSAGES.offline);
        lastCheck.current++;
        setApiAvailable(false);
      } else setLoginError(error.response.data?.detail || MESSAGES.unexpected);
    }
  };

  const onPasswordKey = (e: React.KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState?.("CapsLock") ?? false);
  const passwordField = register("password");

  // Un solo aviso a la vez: el error del intento manda; si no, servidor caído; si no, sesión expirada.
  const notice: { text: string; severity: "error" | "info" } | null = loginError
    ? { text: loginError, severity: "error" }
    : apiAvailable === false
      ? { text: MESSAGES.offline, severity: "error" }
      : subscriptionCancelled
        ? { text: MESSAGES.cancelled, severity: "error" }
        : sessionExpired
          ? { text: MESSAGES.expired, severity: "info" }
          : null;

  return (
    <div className="flex min-h-screen flex-col bg-papel text-tinta lg:flex-row">
      {/* Qué es Nua: solo módulos que existen, sin promesas que el sistema no cumple. */}
      <section
        aria-labelledby="t-libro"
        className="order-2 flex flex-col border-t border-linea px-4 py-12 sm:px-10 lg:order-1 lg:w-[52%] lg:border-r lg:border-t-0 lg:px-16 lg:py-12"
      >
        <Wordmark className="hidden lg:block" />
        <div className="lg:my-auto lg:py-16">
          <h2 id="t-libro" className="max-w-[14ch] text-[2.4rem] font-light leading-[1.05] tracking-[-0.03em] sm:text-5xl lg:text-6xl">
            El libro de arriendos de tu corredora.
          </h2>
          <p className="mt-6 max-w-[38ch] text-lg font-light leading-snug text-tinta-2">
            Contratos, cuotas, pagos y gastos en un solo lugar, con una estimación del riesgo de atraso antes de firmar.
          </p>
          <Leaders className="mt-10 max-w-md">
            <LeaderRow label="Arriendos" labelClassName="!text-tinta" valueClassName="text-tinta-2">contratos y cuotas</LeaderRow>
            <LeaderRow label="Pagos" labelClassName="!text-tinta" valueClassName="text-tinta-2">la cobranza del mes</LeaderRow>
            <LeaderRow label="Propiedades" labelClassName="!text-tinta" valueClassName="text-tinta-2">cartera, dueños y gastos</LeaderRow>
            <LeaderRow label="Riesgo" labelClassName="!text-tinta" valueClassName="text-tinta-2">antes de firmar</LeaderRow>
          </Leaders>
        </div>
        <p className="mt-12 text-xs text-tinta-3 lg:mt-0">© 2026 Nua · Gestión de arriendos para corredoras de propiedades</p>
      </section>

      <main className="order-1 flex flex-1 flex-col px-4 py-6 sm:px-10 lg:order-2 lg:px-16 lg:py-12">
        <div className="flex items-center justify-between gap-4 text-sm">
          <Wordmark className="lg:invisible" />
          <div className="flex items-center gap-5">
            <span role="status" aria-live="polite" className={cn("flex items-center gap-2", apiAvailable === false ? "text-ladrillo" : "text-tinta-3")}>
              {apiAvailable === null ? (
                "Revisando el servidor…"
              ) : apiAvailable ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-tinta-2" aria-hidden="true" />
                  Servidor en línea
                </>
              ) : (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-ladrillo" aria-hidden="true" />
                  Sin conexión ·
                  <button type="button" onClick={() => checkAPI()}className="underline decoration-current/40 underline-offset-4 hover:decoration-current">
                    Reintentar
                  </button>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="tactil text-tinta-2 underline decoration-linea underline-offset-4 hover:decoration-acento"
              aria-label={mode === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
            >
              {mode === "dark" ? "Claro" : "Oscuro"}
            </button>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12 lg:py-0">
          <h1 className="text-[2.75rem] font-light leading-none tracking-[-0.035em]">Ingresar</h1>
          <p className="mt-4 text-sm text-tinta-2">Usa tu correo y la contraseña que creaste al activar tu cuenta.</p>

          {notice ? (
            <Alert severity={notice.severity} className="mt-6">
              {notice.text}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5" noValidate>
            <TextField
              label="Correo"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              className="!h-11"
              error={Boolean(errors.email)}
              helperText={errors.email?.message}
              {...register("email")}
            />

            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="login-password" className="mb-1.5 block text-xs text-tinta-3">
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotHelp((v) => !v)}
                  aria-expanded={showForgotHelp}
                  aria-controls="ayuda-olvido"
                  className="tactil-sobre mb-1.5 text-xs text-tinta-3 underline decoration-linea underline-offset-4 hover:decoration-acento"
                >
                  ¿La olvidaste?
                </button>
              </div>
              <TextField
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className="!h-11 pr-20"
                error={Boolean(errors.password)}
                helperText={errors.password?.message}
                {...(capsLock ? { "aria-describedby": errors.password ? "login-password-help aviso-mayus" : "aviso-mayus" } : {})}
                {...passwordField}
                onKeyDown={onPasswordKey}
                onKeyUp={onPasswordKey}
                endAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Ocultar la contraseña" : "Mostrar la contraseña"}
                    className="tactil-sobre px-2 text-xs text-tinta-2 hover:text-tinta"
                  >
                    {showPassword ? "Ocultar" : "Mostrar"}
                  </button>
                }
              />
              {capsLock ? (
                <p id="aviso-mayus" className="mt-1 text-xs text-tinta-2">
                  Las mayúsculas están activadas.
                </p>
              ) : null}
              {showForgotHelp ? (
                <p id="ayuda-olvido" className="mt-3 border-l-2 border-linea pl-3 text-sm text-tinta-2">
                  Pídele al titular o a un administrador de tu corredora que la restablezca desde Configuración. Si eres el titular o corredor independiente, escribe a Nua desde tu correo registrado.
                </p>
              ) : null}
            </div>

            <Checkbox label="Recordar mi correo en este equipo" {...register("rememberMe")} />

            <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
              {isSubmitting ? "Ingresando…" : "Ingresar"}
            </Button>
          </form>

          <p className="mt-8 text-xs leading-relaxed text-tinta-3">Si no marcas «Recordar», la sesión se cierra al cerrar el navegador.</p>
        </div>
      </main>
    </div>
  );
};

export default LoginForm;
