import React, { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AccountBalanceWalletIcon,
  Alert,
  ArrowForwardIcon,
  BusinessIcon,
  Button,
  Checkbox,
  DarkModeIcon,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  ErrorOutlineIcon,
  IconButton,
  LightModeIcon,
  LockOutlinedIcon,
  PersonOutlineIcon,
  PsychologyIcon,
  RefreshIcon,
  ShieldOutlinedIcon,
  Spinner,
  TextField,
  Tooltip,
  VisibilityIcon,
  VisibilityOffIcon,
  cn,
} from "./ui";
import { api, apiStatus } from "../utils/api";
import { useAuthStore, User } from "../store/useAuthStore";
import { useAppTheme } from "../theme/AppThemeProvider";

// Schema de validación con Zod
const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, "El usuario o correo es obligatorio")
    .min(3, "Debe tener al menos 3 caracteres"),
  password: z
    .string()
    .min(1, "La contraseña es obligatoria")
    .min(4, "La contraseña debe tener al menos 4 caracteres"),
  rememberMe: z.boolean(),
});

type LoginFormData = z.infer<typeof loginSchema>;

const STORAGE_REMEMBER_KEY = "nua_remembered_username";

const LoginForm: React.FC = () => {
  const { mode, toggleTheme } = useAppTheme();
  const setSession = useAuthStore((state) => state.setSession);
  const token = useAuthStore((state) => state.token);

  // Si ya existe sesión activa no expirada, redirigir automáticamente al dashboard
  useEffect(() => {
    if (token) {
      try {
        const base64Url = token.split(".")[1];
        if (base64Url) {
          const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
          const payload = JSON.parse(atob(base64));
          if (payload.exp && Date.now() >= payload.exp * 1000) {
            useAuthStore.getState().logout();
            return;
          }
        }
      } catch {
        useAuthStore.getState().logout();
        return;
      }
      window.location.href = "/dashboard";
    }
  }, [token]);

  // Estados locales
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [apiAvailable, setApiAvailable] = useState<boolean | null>(null);
  const [checkingApi, setCheckingApi] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState<boolean>(false);

  // Inicializar react-hook-form con Zod
  const defaultSavedUsername = localStorage.getItem(STORAGE_REMEMBER_KEY) || "";
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: defaultSavedUsername,
      password: "",
      rememberMe: Boolean(defaultSavedUsername),
    },
    mode: "onTouched",
  });

  // Verificación de API status
  const checkAPI = async (): Promise<void> => {
    setCheckingApi(true);
    try {
      const status = await apiStatus();
      setApiAvailable(status);
    } catch {
      setApiAvailable(false);
    } finally {
      setCheckingApi(false);
    }
  };

  useEffect(() => {
    checkAPI();
  }, []);

  // Manejador del login
  const onSubmit = async (data: LoginFormData): Promise<void> => {
    setLoginError(null);

    // Persistencia de recordar usuario
    if (data.rememberMe) {
      localStorage.setItem(STORAGE_REMEMBER_KEY, data.username);
    } else {
      localStorage.removeItem(STORAGE_REMEMBER_KEY);
    }

    try {
      const res = await api.post<{ access: string; refresh: string }>("api/auth/login/", {
        username: data.username,
        password: data.password,
      });

      const token = res.data.access;

      let userProfile: User = {
        id: 1,
        username: data.username,
        email: "",
      };

      // Decodificación segura del JWT
      try {
        const base64Url = token.split(".")[1];
        if (base64Url) {
          const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
          const jsonPayload = decodeURIComponent(
            atob(base64)
              .split("")
              .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
              .join("")
          );
          const decoded = JSON.parse(jsonPayload);
          userProfile = {
            id: decoded.user_id,
            username: data.username,
            email: decoded.email || "",
            role: decoded.role,
            timezone: decoded.timezone,
          };
        }
      } catch (decodeErr) {
        // Fallback si no se puede decodificar payload
      }

      setSession(token, userProfile, data.rememberMe);
      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
      window.location.href = "/dashboard";
    } catch (err: any) {
      console.error("Login failure:", err);
      if (err.response?.data?.detail) {
        setLoginError(err.response.data.detail);
      } else if (err.response?.status === 401) {
        setLoginError("Usuario o contraseña incorrectos. Revisa tus credenciales.");
      } else if (!err.response) {
        setLoginError("No se pudo conectar con el servidor. Revisa tu conexión de red.");
      } else {
        setLoginError("Ocurrió un error al intentar iniciar sesión. Intenta nuevamente.");
      }
    }
  };

  // Autocompletar demo para desarrollo rápido
  const handleQuickDemoFill = () => {
    setValue("username", "admin", { shouldValidate: true });
    setValue("password", "admin", { shouldValidate: true });
  };

  const brandMark = (size: "lg" | "md") => (
    <div
      className={cn(
        "flex items-center justify-center bg-gradient-to-br from-blue-500 to-blue-700 text-white",
        size === "lg" ? "h-11 w-11 rounded-xl shadow-lg shadow-blue-500/40" : "h-10 w-10 rounded-[10px] shadow-md shadow-blue-500/35",
      )}
    >
      <BusinessIcon className={size === "lg" ? "h-[26px] w-[26px]" : "h-6 w-6"} />
    </div>
  );

  const statusPill = "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold";

  return (
    <div className="flex min-h-[100dvh] bg-slate-50 text-slate-900 transition-colors duration-300 dark:bg-[#090d16] dark:text-slate-100">
      {/* Panel Izquierdo: Hero Showcase (Desktop md+) */}
      <section
        className={cn(
          "relative hidden flex-col justify-between overflow-hidden p-12 text-white md:flex md:w-[46%] lg:w-[48%] lg:p-16",
          "bg-[radial-gradient(ellipse_at_top_left,#1e293b_0%,#0f172a_60%,#020617_100%)]",
          "dark:bg-[radial-gradient(ellipse_at_top_left,#172554_0%,#0b1120_50%,#030712_100%)]",
        )}
      >
        {/* Glow ambiental decorativo */}
        <div className="pointer-events-none absolute -left-[120px] -top-[120px] h-[360px] w-[360px] rounded-full bg-blue-600 opacity-[0.18] blur-[90px]" />
        <div className="pointer-events-none absolute -bottom-[100px] -right-[100px] h-[300px] w-[300px] rounded-full bg-violet-500 opacity-[0.15] blur-[90px]" />

        {/* Brand Header */}
        <div className="relative z-[1] flex items-center gap-3">
          {brandMark("lg")}
          <div>
            <p className="text-2xl font-black leading-none tracking-[1px]">NUA</p>
            <p className="mt-1 text-[0.65rem] font-semibold uppercase tracking-[0.15em] text-white/60">by Praedium</p>
          </div>
        </div>

        {/* Hero Copy & SaaS Value Props */}
        <div className="relative z-[1] my-auto py-8">
          <span className="mb-6 inline-flex rounded-full border border-blue-300/20 bg-white/10 px-3 py-1 text-xs font-semibold text-blue-300 backdrop-blur-md">
            Plataforma PropTech v1.0
          </span>
          <p className="mb-4 bg-gradient-to-b from-white to-slate-300 bg-clip-text text-5xl font-extrabold leading-[1.15] tracking-tight text-transparent">
            Gestión Inmobiliaria Inteligente y Rentable.
          </p>
          <p className="mb-8 max-w-[480px] text-[1.05rem] leading-relaxed text-white/70">
            Centraliza contratos, automatiza cobros y toma decisiones basadas en datos con scoring de riesgo impulsado por IA.
          </p>

          {/* Value Highlights */}
          <ul className="m-0 flex list-none flex-col gap-5 p-0">
            <li className="flex items-center gap-4">
              <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-blue-500/30 bg-blue-500/15">
                <PsychologyIcon className="h-[22px] w-[22px] text-blue-400" />
              </span>
              <div>
                <p className="text-sm font-bold">Scoring Predictivo de Inquilinos</p>
                <p className="text-xs text-white/60">Evaluación de riesgo crediticio automatizada en segundos.</p>
              </div>
            </li>
            <li className="flex items-center gap-4">
              <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-emerald-500/30 bg-emerald-500/15">
                <AccountBalanceWalletIcon className="h-[22px] w-[22px] text-emerald-400" />
              </span>
              <div>
                <p className="text-sm font-bold">Conciliación y Monedas Dinámicas</p>
                <p className="text-xs text-white/60">Cálculo automático en UF y CLP con actualización diaria.</p>
              </div>
            </li>
          </ul>
        </div>

        {/* Hero Footer Assurance */}
        <div className="relative z-[1] flex items-center justify-between border-t border-white/10 pt-6">
          <div className="flex items-center gap-2">
            <ShieldOutlinedIcon className="h-[18px] w-[18px] text-emerald-400" />
            <span className="text-xs font-medium text-white/65">Cifrado bancario TLS 1.3 / AES-256</span>
          </div>
          <span className="text-xs text-white/45">© 2026 NUA PropTech</span>
        </div>
      </section>

      {/* Panel Derecho: Formulario de Inicio de Sesión */}
      <main className="flex flex-1 flex-col justify-between overflow-y-auto p-6 sm:p-10 md:p-12 lg:p-16">
        {/* Barra Superior del Formulario: API Status + Theme Toggle */}
        <div className="mx-auto mb-8 flex w-full max-w-[440px] items-center justify-between md:mb-4">
          {/* Status Badge Elegante */}
          <div className="flex items-center">
            {checkingApi ? (
              <span className={cn(statusPill, "border-slate-200 bg-black/[0.02] text-slate-500 dark:border-slate-700 dark:bg-white/5 dark:text-slate-400")}>
                <Spinner label={null} className="h-3 w-3" />
                Verificando API...
              </span>
            ) : apiAvailable === true ? (
              <Tooltip title="El servidor backend y la API REST responden con normalidad." placement="bottom">
                <span tabIndex={0} className={cn(statusPill, "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400")}>
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  API en línea
                </span>
              </Tooltip>
            ) : (
              <Tooltip title="No se pudo contactar al servidor. Haz clic para reintentar." placement="bottom">
                <button
                  type="button"
                  onClick={checkAPI}
                  className={cn(statusPill, "cursor-pointer border-red-500/30 bg-red-500/10 text-red-600 transition hover:bg-red-500/15 dark:bg-red-500/[0.18] dark:text-red-400")}
                >
                  <ErrorOutlineIcon className="h-3.5 w-3.5" />
                  API no disponible
                  <RefreshIcon className="h-3.5 w-3.5" />
                </button>
              </Tooltip>
            )}
          </div>

          {/* Selector de Modo Claro / Oscuro */}
          <IconButton
            label="Alternar tema visual"
            title={mode === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            onClick={toggleTheme}
            size="sm"
            className="border border-black/10 dark:border-white/15"
          >
            {mode === "dark" ? (
              <LightModeIcon className="text-yellow-400" />
            ) : (
              <DarkModeIcon className="text-slate-600" />
            )}
          </IconButton>
        </div>

        {/* Tarjeta Central del Formulario */}
        <div className="mx-auto my-auto w-full max-w-[440px]">
          {/* Logo móvil (visible solo en xs/sm) */}
          <div className="mb-6 flex items-center justify-center gap-3 md:hidden">
            {brandMark("md")}
            <div>
              <p className="text-xl font-black leading-none">NUA</p>
              <p className="mt-1 text-[0.7rem] font-medium text-slate-500 dark:text-slate-400">Gestión Inmobiliaria</p>
            </div>
          </div>

          <div
            className={cn(
              "rounded-[20px] border border-slate-200/80 bg-white p-6 shadow-[0_10px_30px_-5px_rgba(0,0,0,0.04),0_20px_40px_-15px_rgba(0,0,0,0.07)] backdrop-blur-md sm:p-9",
              "dark:border-white/[0.08] dark:bg-slate-800/70 dark:shadow-[0_15px_35px_-5px_rgba(0,0,0,0.35)]",
            )}
          >
            {/* Header del Formulario */}
            <div className="mb-7 text-center sm:text-left">
              <h1 className="mb-2 text-[1.65rem] font-extrabold tracking-tight text-slate-900 sm:text-[1.9rem] dark:text-white">
                Iniciar sesión
              </h1>
              <p className="text-[0.925rem] text-slate-500 dark:text-slate-400">
                Ingresa tus credenciales para acceder a la plataforma
              </p>
            </div>

            {/* Banner de Error Global */}
            {loginError && (
              <Alert severity="error" onClose={() => setLoginError(null)} className="mb-6 animate-fade-in">
                {loginError}
              </Alert>
            )}

            {/* Aviso si API no está disponible */}
            {apiAvailable === false && (
              <Alert
                severity="warning"
                className="mb-6"
                action={
                  <Button variant="ghost" color="warning" size="sm" onClick={checkAPI}>
                    Reintentar
                  </Button>
                }
              >
                No hay comunicación con el backend. Puedes intentar ingresar, pero podría fallar.
              </Alert>
            )}

            {/* Formulario */}
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
              {/* Campo Usuario */}
              <TextField
                {...register("username")}
                id="username"
                label="Usuario o correo"
                placeholder="ej: admin o usuario@nua.cl"
                autoComplete="username"
                autoFocus
                error={Boolean(errors.username)}
                helperText={errors.username?.message}
                disabled={isSubmitting}
                startAdornment={<PersonOutlineIcon className={errors.username ? "text-red-500" : undefined} />}
              />

              {/* Campo Contraseña */}
              <TextField
                {...register("password")}
                id="password"
                label="Contraseña"
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                autoComplete="current-password"
                error={Boolean(errors.password)}
                helperText={errors.password?.message}
                disabled={isSubmitting}
                startAdornment={<LockOutlinedIcon className={errors.password ? "text-red-500" : undefined} />}
                endAdornment={
                  <IconButton
                    label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                    onClick={() => setShowPassword(!showPassword)}
                    size="sm"
                  >
                    {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                  </IconButton>
                }
              />

              {/* Fila de Utilidades: Recordar usuario + Olvidé mi contraseña */}
              <div className="-mt-1 flex flex-wrap items-center justify-between gap-2">
                <Checkbox {...register("rememberMe")} label="Recordar usuario" disabled={isSubmitting} />

                <button
                  type="button"
                  onClick={() => setForgotPasswordOpen(true)}
                  className="text-sm font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>

              {/* Botón de Submit */}
              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={isSubmitting}
                endIcon={<ArrowForwardIcon />}
                className="mt-1 text-base font-bold shadow-lg shadow-blue-600/30 hover:-translate-y-px hover:shadow-xl hover:shadow-blue-600/40"
              >
                {isSubmitting ? "Iniciando sesión..." : "Ingresar a la plataforma"}
              </Button>

              {/* Helper para demo rápido */}
              <div className="mt-1 text-center">
                <button
                  type="button"
                  onClick={handleQuickDemoFill}
                  className="text-xs text-slate-500 opacity-80 hover:underline dark:text-slate-400"
                >
                  ¿Credenciales de prueba? Rellenar demo (admin)
                </button>
              </div>
            </form>
          </div>

          {/* Términos y privacidad */}
          <p className="mt-6 text-center text-xs leading-snug text-slate-500 dark:text-slate-400">
            Al ingresar, confirmas la aceptación de las políticas de seguridad y uso de datos de NUA Gestión Inmobiliaria.
          </p>
        </div>

        {/* Footer móvil */}
        <div className="mt-6 text-center md:hidden">
          <span className="text-xs text-slate-500 dark:text-slate-400">© 2026 NUA PropTech • Cifrado TLS 1.3</span>
        </div>
      </main>

      {/* Modal / Diálogo: Recuperar Contraseña */}
      <Dialog open={forgotPasswordOpen} onClose={() => setForgotPasswordOpen(false)} size="xs">
        <DialogTitle showClose>Recuperación de Contraseña</DialogTitle>
        <DialogContent>
          <p className="mb-4 text-[0.95rem] leading-relaxed text-slate-600 dark:text-slate-300">
            Por razones de seguridad institucional, el restablecimiento de contraseñas es gestionado por el administrador de tu cuenta.
          </p>
          <div className="rounded-xl border border-dashed border-slate-300 bg-black/[0.03] p-4 dark:border-slate-700 dark:bg-white/5">
            <p className="text-sm font-bold text-slate-900 dark:text-white">Soporte NUA PropTech:</p>
            <p className="text-sm text-slate-600 dark:text-slate-300">soporte@nua-proptech.com</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Horario de atención: Lun a Vie 09:00 - 18:00 CLT</p>
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setForgotPasswordOpen(false)}>Entendido</Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

export default LoginForm;