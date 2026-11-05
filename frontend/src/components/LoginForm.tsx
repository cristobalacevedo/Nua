import React, { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Fade,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Link as MuiLink,
  Paper,
  TextField,
  Tooltip,
  Typography,
  Alert,
  useTheme,
} from "@mui/material";
import PersonOutlineIcon from "@mui/icons-material/PersonOutline";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import BusinessIcon from "@mui/icons-material/Business";
import PsychologyIcon from "@mui/icons-material/Psychology";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import RefreshIcon from "@mui/icons-material/Refresh";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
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
  rememberMe: z.boolean().default(false),
});

type LoginFormData = z.infer<typeof loginSchema>;

const STORAGE_REMEMBER_KEY = "nua_remembered_username";

const LoginForm: React.FC = () => {
  const theme = useTheme();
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

  return (
    <Box
      sx={{
        display: "flex",
        minHeight: "100dvh",
        bgcolor: mode === "light" ? "#f8fafc" : "#090d16",
        color: "text.primary",
        transition: "background-color 0.3s ease",
      }}
    >
      {/* Panel Izquierdo: Hero Showcase (Desktop md+) */}
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          flexDirection: "column",
          justifyContent: "space-between",
          width: { md: "46%", lg: "48%" },
          p: { md: 6, lg: 8 },
          background:
            mode === "light"
              ? "radial-gradient(ellipse at top left, #1e293b 0%, #0f172a 60%, #020617 100%)"
              : "radial-gradient(ellipse at top left, #172554 0%, #0b1120 50%, #030712 100%)",
          color: "#ffffff",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Glow ambiental decorativo */}
        <Box
          sx={{
            position: "absolute",
            top: -120,
            left: -120,
            width: 360,
            height: 360,
            borderRadius: "50%",
            bgcolor: "primary.main",
            opacity: 0.18,
            filter: "blur(90px)",
            pointerEvents: "none",
          }}
        />
        <Box
          sx={{
            position: "absolute",
            bottom: -100,
            right: -100,
            width: 300,
            height: 300,
            borderRadius: "50%",
            bgcolor: "#8b5cf6",
            opacity: 0.15,
            filter: "blur(90px)",
            pointerEvents: "none",
          }}
        />

        {/* Brand Header */}
        <Box sx={{ zIndex: 1 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 1 }}>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: "12px",
                background: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 8px 20px rgba(59, 130, 246, 0.4)",
              }}
            >
              <BusinessIcon sx={{ color: "#ffffff", fontSize: 26 }} />
            </Box>
            <Box>
              <Typography variant="h5" fontWeight="900" sx={{ letterSpacing: "1px", lineHeight: 1 }}>
                NUA
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  color: "rgba(255,255,255,0.6)",
                  textTransform: "uppercase",
                  letterSpacing: "0.15em",
                  fontSize: "0.65rem",
                  fontWeight: 600,
                }}
              >
                by Praedium
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* Hero Copy & SaaS Value Props */}
        <Box sx={{ zIndex: 1, my: "auto", py: 4 }}>
          <Chip
            label="Plataforma PropTech v1.0"
            size="small"
            sx={{
              bgcolor: "rgba(255, 255, 255, 0.1)",
              color: "#93c5fd",
              fontWeight: 600,
              mb: 3,
              border: "1px solid rgba(147, 197, 253, 0.2)",
              backdropFilter: "blur(8px)",
            }}
          />
          <Typography
            variant="h3"
            fontWeight="800"
            sx={{
              letterSpacing: "-0.02em",
              lineHeight: 1.15,
              mb: 2,
              background: "linear-gradient(180deg, #FFFFFF 0%, #cbd5e1 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            Gestión Inmobiliaria Inteligente y Rentable.
          </Typography>
          <Typography
            variant="body1"
            sx={{
              color: "rgba(255, 255, 255, 0.72)",
              fontSize: "1.05rem",
              lineHeight: 1.6,
              mb: 4,
              maxWidth: 480,
            }}
          >
            Centraliza contratos, automatiza cobros y toma decisiones basadas en datos con scoring de riesgo impulsado por IA.
          </Typography>

          {/* Value Highlights */}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2.2 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
              <Box
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: "10px",
                  bgcolor: "rgba(59, 130, 246, 0.15)",
                  border: "1px solid rgba(59, 130, 246, 0.3)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PsychologyIcon sx={{ color: "#60a5fa", fontSize: 22 }} />
              </Box>
              <Box>
                <Typography variant="subtitle2" fontWeight="700">
                  Scoring Predictivo de Inquilinos
                </Typography>
                <Typography variant="caption" sx={{ color: "rgba(255, 255, 255, 0.6)" }}>
                  Evaluación de riesgo crediticio automatizada en segundos.
                </Typography>
              </Box>
            </Box>

            <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
              <Box
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: "10px",
                  bgcolor: "rgba(16, 185, 129, 0.15)",
                  border: "1px solid rgba(16, 185, 129, 0.3)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <AccountBalanceWalletIcon sx={{ color: "#34d399", fontSize: 22 }} />
              </Box>
              <Box>
                <Typography variant="subtitle2" fontWeight="700">
                  Conciliación y Monedas Dinámicas
                </Typography>
                <Typography variant="caption" sx={{ color: "rgba(255, 255, 255, 0.6)" }}>
                  Cálculo automático en UF y CLP con actualización diaria.
                </Typography>
              </Box>
            </Box>
          </Box>
        </Box>

        {/* Hero Footer Assurance */}
        <Box
          sx={{
            zIndex: 1,
            pt: 3,
            borderTop: "1px solid rgba(255,255,255,0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <ShieldOutlinedIcon sx={{ color: "#34d399", fontSize: 18 }} />
            <Typography variant="caption" sx={{ color: "rgba(255, 255, 255, 0.65)", fontWeight: 500 }}>
              Cifrado bancario TLS 1.3 / AES-256
            </Typography>
          </Box>
          <Typography variant="caption" sx={{ color: "rgba(255, 255, 255, 0.45)" }}>
            © 2026 NUA PropTech
          </Typography>
        </Box>
      </Box>

      {/* Panel Derecho: Formulario de Inicio de Sesión */}
      <Box
        sx={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          p: { xs: 3, sm: 5, md: 6, lg: 8 },
          overflowY: "auto",
        }}
      >
        {/* Barra Superior del Formulario: API Status + Theme Toggle */}
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            maxWidth: 440,
            mx: "auto",
            mb: { xs: 4, md: 2 },
          }}
        >
          {/* Status Badge Elegante */}
          <Box sx={{ display: "flex", alignItems: "center" }}>
            {checkingApi ? (
              <Chip
                icon={<CircularProgress size={12} sx={{ color: "text.secondary" }} />}
                label="Verificando API..."
                size="small"
                variant="outlined"
                sx={{
                  borderRadius: "16px",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  bgcolor: mode === "light" ? "rgba(0,0,0,0.02)" : "rgba(255,255,255,0.05)",
                }}
              />
            ) : apiAvailable === true ? (
              <Tooltip title="El servidor backend y la API REST responden con normalidad.">
                <Chip
                  icon={
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: "#10b981",
                        ml: 0.5,
                        boxShadow: "0 0 0 3px rgba(16, 185, 129, 0.25)",
                        animation: "pulse 2s infinite",
                        "@keyframes pulse": {
                          "0%": { boxShadow: "0 0 0 0 rgba(16, 185, 129, 0.4)" },
                          "70%": { boxShadow: "0 0 0 6px rgba(16, 185, 129, 0)" },
                          "100%": { boxShadow: "0 0 0 0 rgba(16, 185, 129, 0)" },
                        },
                      }}
                    />
                  }
                  label="API en línea"
                  size="small"
                  sx={{
                    borderRadius: "16px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: "#059669",
                    bgcolor: mode === "light" ? "rgba(16, 185, 129, 0.1)" : "rgba(16, 185, 129, 0.15)",
                    border: "1px solid rgba(16, 185, 129, 0.3)",
                  }}
                />
              </Tooltip>
            ) : (
              <Tooltip title="No se pudo contactar al servidor. Haz clic para reintentar.">
                <Chip
                  icon={<ErrorOutlineIcon sx={{ fontSize: "14px !important", color: "#ef4444" }} />}
                  label="API no disponible"
                  size="small"
                  onClick={checkAPI}
                  onDelete={checkAPI}
                  deleteIcon={<RefreshIcon sx={{ fontSize: "14px !important" }} />}
                  sx={{
                    borderRadius: "16px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: "#dc2626",
                    bgcolor: mode === "light" ? "rgba(239, 68, 68, 0.1)" : "rgba(239, 68, 68, 0.18)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    cursor: "pointer",
                  }}
                />
              </Tooltip>
            )}
          </Box>

          {/* Selector de Modo Claro / Oscuro */}
          <Tooltip title={mode === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}>
            <IconButton
              onClick={toggleTheme}
              size="small"
              sx={{
                border: "1px solid",
                borderColor: mode === "light" ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.15)",
                borderRadius: "10px",
                p: 0.8,
              }}
              aria-label="Alternar tema visual"
            >
              {mode === "dark" ? (
                <LightModeIcon fontSize="small" sx={{ color: "#facc15" }} />
              ) : (
                <DarkModeIcon fontSize="small" sx={{ color: "#475569" }} />
              )}
            </IconButton>
          </Tooltip>
        </Box>

        {/* Tarjeta Central del Formulario */}
        <Box
          sx={{
            width: "100%",
            maxWidth: 440,
            mx: "auto",
            my: "auto",
          }}
        >
          {/* Logo móvil (visible solo en xs/sm) */}
          <Box
            sx={{
              display: { xs: "flex", md: "none" },
              alignItems: "center",
              gap: 1.5,
              mb: 3,
              justifyContent: "center",
            }}
          >
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: "10px",
                background: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 6px 16px rgba(59, 130, 246, 0.35)",
              }}
            >
              <BusinessIcon sx={{ color: "#ffffff", fontSize: 24 }} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight="900" sx={{ lineHeight: 1 }}>
                NUA
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: "0.7rem", fontWeight: 500 }}>
                Gestión Inmobiliaria
              </Typography>
            </Box>
          </Box>

          <Paper
            elevation={0}
            sx={{
              p: { xs: 3, sm: 4.5 },
              borderRadius: "20px",
              bgcolor: mode === "light" ? "#ffffff" : "rgba(30, 41, 59, 0.7)",
              backdropFilter: "blur(12px)",
              border: "1px solid",
              borderColor: mode === "light" ? "rgba(226, 232, 240, 0.8)" : "rgba(255, 255, 255, 0.08)",
              boxShadow:
                mode === "light"
                  ? "0 10px 30px -5px rgba(0, 0, 0, 0.04), 0 20px 40px -15px rgba(0, 0, 0, 0.07)"
                  : "0 15px 35px -5px rgba(0, 0, 0, 0.35)",
            }}
          >
            {/* Header del Formulario */}
            <Box sx={{ mb: 3.5, textAlign: { xs: "center", sm: "left" } }}>
              <Typography
                variant="h4"
                component="h1"
                fontWeight="800"
                sx={{
                  letterSpacing: "-0.03em",
                  color: "text.primary",
                  fontSize: { xs: "1.65rem", sm: "1.9rem" },
                  mb: 1,
                }}
              >
                Iniciar sesión
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: "0.925rem" }}>
                Ingresa tus credenciales para acceder a la plataforma
              </Typography>
            </Box>

            {/* Banner de Error Global */}
            {loginError && (
              <Fade in={Boolean(loginError)}>
                <Alert
                  severity="error"
                  onClose={() => setLoginError(null)}
                  sx={{
                    mb: 3,
                    borderRadius: "12px",
                    fontSize: "0.875rem",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                  }}
                >
                  {loginError}
                </Alert>
              </Fade>
            )}

            {/* Aviso si API no está disponible */}
            {apiAvailable === false && (
              <Alert
                severity="warning"
                sx={{
                  mb: 3,
                  borderRadius: "12px",
                  fontSize: "0.85rem",
                }}
                action={
                  <Button color="inherit" size="small" onClick={checkAPI}>
                    Reintentar
                  </Button>
                }
              >
                No hay comunicación con el backend. Puedes intentar ingresar, pero podría fallar.
              </Alert>
            )}

            {/* Formulario */}
            <Box
              component="form"
              onSubmit={handleSubmit(onSubmit)}
              noValidate
              sx={{ display: "flex", flexDirection: "column", gap: 2.2 }}
            >
              {/* Campo Usuario */}
              <Box>
                <TextField
                  {...register("username")}
                  fullWidth
                  id="username"
                  label="Usuario o correo"
                  placeholder="ej: admin o usuario@nua.cl"
                  autoComplete="username"
                  autoFocus
                  error={Boolean(errors.username)}
                  helperText={errors.username?.message}
                  disabled={isSubmitting}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <PersonOutlineIcon
                          fontSize="small"
                          sx={{
                            color: errors.username
                              ? "error.main"
                              : mode === "light"
                              ? "action.active"
                              : "rgba(255,255,255,0.7)",
                          }}
                        />
                      </InputAdornment>
                    ),
                  }}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      borderRadius: "12px",
                    },
                  }}
                />
              </Box>

              {/* Campo Contraseña */}
              <Box>
                <TextField
                  {...register("password")}
                  fullWidth
                  id="password"
                  label="Contraseña"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  error={Boolean(errors.password)}
                  helperText={errors.password?.message}
                  disabled={isSubmitting}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <LockOutlinedIcon
                          fontSize="small"
                          sx={{
                            color: errors.password
                              ? "error.main"
                              : mode === "light"
                              ? "action.active"
                              : "rgba(255,255,255,0.7)",
                          }}
                        />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                          onClick={() => setShowPassword(!showPassword)}
                          edge="end"
                          size="small"
                        >
                          {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      borderRadius: "12px",
                    },
                  }}
                />
              </Box>

              {/* Fila de Utilidades: Recordar usuario + Olvidé mi contraseña */}
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  mt: -0.5,
                }}
              >
                <FormControlLabel
                  control={
                    <Checkbox
                      {...register("rememberMe")}
                      size="small"
                      color="primary"
                      disabled={isSubmitting}
                    />
                  }
                  label={
                    <Typography variant="body2" sx={{ fontSize: "0.85rem", userSelect: "none" }}>
                      Recordar usuario
                    </Typography>
                  }
                />

                <MuiLink
                  component="button"
                  type="button"
                  onClick={() => setForgotPasswordOpen(true)}
                  variant="body2"
                  underline="hover"
                  sx={{
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    color: "primary.main",
                    cursor: "pointer",
                  }}
                >
                  ¿Olvidaste tu contraseña?
                </MuiLink>
              </Box>

              {/* Botón de Submit */}
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={isSubmitting}
                endIcon={!isSubmitting && <ArrowForwardIcon fontSize="small" />}
                sx={{
                  py: 1.4,
                  mt: 1,
                  borderRadius: "12px",
                  fontWeight: 700,
                  fontSize: "1rem",
                  letterSpacing: "0.01em",
                  boxShadow: "0 6px 20px rgba(25, 118, 210, 0.35)",
                  transition: "all 0.2s ease-in-out",
                  "&:hover": {
                    transform: "translateY(-1px)",
                    boxShadow: "0 8px 25px rgba(25, 118, 210, 0.45)",
                  },
                }}
              >
                {isSubmitting ? (
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                    <CircularProgress size={20} color="inherit" thickness={4} />
                    <span>Iniciando sesión...</span>
                  </Box>
                ) : (
                  "Ingresar a la plataforma"
                )}
              </Button>

              {/* Helper para demo rápido */}
              <Box sx={{ textAlign: "center", mt: 1 }}>
                <MuiLink
                  component="button"
                  type="button"
                  onClick={handleQuickDemoFill}
                  variant="caption"
                  color="text.secondary"
                  underline="hover"
                  sx={{ fontSize: "0.75rem", opacity: 0.8 }}
                >
                  ¿Credenciales de prueba? Rellenar demo (admin)
                </MuiLink>
              </Box>
            </Box>
          </Paper>

          {/* Términos y privacidad */}
          <Typography
            variant="caption"
            align="center"
            display="block"
            sx={{
              mt: 3,
              color: "text.secondary",
              fontSize: "0.75rem",
              lineHeight: 1.4,
            }}
          >
            Al ingresar, confirmas la aceptación de las políticas de seguridad y uso de datos de NUA Gestión Inmobiliaria.
          </Typography>
        </Box>

        {/* Footer móvil */}
        <Box sx={{ display: { xs: "block", md: "none" }, textAlign: "center", mt: 3 }}>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            © 2026 NUA PropTech • Cifrado TLS 1.3
          </Typography>
        </Box>
      </Box>

      {/* Modal / Diálogo: Recuperar Contraseña */}
      <Dialog
        open={forgotPasswordOpen}
        onClose={() => setForgotPasswordOpen(false)}
        PaperProps={{
          sx: {
            borderRadius: "16px",
            p: 1,
            maxWidth: 440,
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 800, pb: 1 }}>Recuperación de Contraseña</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2, fontSize: "0.95rem" }}>
            Por razones de seguridad institucional, el restablecimiento de contraseñas es gestionado por el administrador de tu cuenta.
          </DialogContentText>
          <Box
            sx={{
              p: 2,
              borderRadius: "12px",
              bgcolor: mode === "light" ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)",
              border: "1px dashed",
              borderColor: "divider",
            }}
          >
            <Typography variant="subtitle2" fontWeight="700">
              Soporte NUA PropTech:
            </Typography>
            <Typography variant="body2" color="text.secondary">
              soporte@nua-proptech.com
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Horario de atención: Lun a Vie 09:00 - 18:00 CLT
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setForgotPasswordOpen(false)} variant="contained" sx={{ borderRadius: "8px" }}>
            Entendido
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default LoginForm;