import React, { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Button,
  Card,
  Divider,
  LockIcon,
  PersonIcon,
  Select,
  Skeleton,
  Snackbar,
  Switch,
  Tabs,
  TextField,
  TuneRoundedIcon,
  cn,
} from "../components/ui";
import { api } from "../utils/api";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { DEFAULT_TIMEZONE, TIMEZONE_OPTIONS, timeZoneOffsetLabel } from "../utils/dates";

// Respuesta de GET/PATCH api/users/me/ (ProfileSerializer del backend)
interface ProfileResponse {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  timezone: string;
}

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`settings-panel-${index}`}
      aria-labelledby={`settings-tab-${index}`}
      {...other}
    >
      {value === index && <div className="p-6 sm:p-8">{children}</div>}
    </div>
  );
}

const PanelHeading: React.FC<{ title: string; description: string }> = ({ title, description }) => (
  <div className="mb-8">
    <h2 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h2>
    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
  </div>
);

// Secciones de la URL (/dashboard/configuracion/:seccion) ↔ pestañas, para enlazar desde el menú de cuenta.
const SECTIONS = ["cuenta", "seguridad", "preferencias"] as const;

const Settings: React.FC = () => {
  const { seccion } = useParams<{ seccion?: string }>();
  const navigate = useNavigate();
  const tabValue = Math.max(0, SECTIONS.indexOf((seccion ?? "cuenta") as (typeof SECTIONS)[number]));
  const setTabValue = (index: number) => navigate(`/dashboard/configuracion/${SECTIONS[index]}`, { replace: true });
  const { user, setUser } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" as "success" | "error" });

  // UI Preferences from useUIStore
  const { showCollectionAlert, setShowCollectionAlert } = useUIStore();

  // Zona horaria del usuario (se guarda en su perfil: api/users/me/)
  const [savingTimeZone, setSavingTimeZone] = useState(false);
  const currentTimeZone = user?.timezone || DEFAULT_TIMEZONE;
  // Si la zona guardada no está en la lista sugerida (se cambió por API), se agrega para mostrarla.
  const timeZoneOptions = TIMEZONE_OPTIONS.some((o) => o.value === currentTimeZone)
    ? TIMEZONE_OPTIONS
    : [...TIMEZONE_OPTIONS, { value: currentTimeZone, label: currentTimeZone }];

  const handleTimeZoneChange = async (value: string) => {
    if (!user || value === currentTimeZone) return;
    setSavingTimeZone(true);
    try {
      const res = await api.patch<ProfileResponse>("api/users/me/", { timezone: value });
      setUser({ ...user, timezone: res.data.timezone });
      const label = timeZoneOptions.find((o) => o.value === value)?.label ?? value;
      setSnackbar({ open: true, message: `Zona horaria actualizada: ${label}`, severity: "success" });
    } catch (err: any) {
      const detail = [err?.response?.data?.timezone].flat().filter(Boolean).join(" ");
      setSnackbar({
        open: true,
        message: detail ? `No se pudo cambiar la zona horaria: ${detail}` : "No se pudo cambiar la zona horaria",
        severity: "error",
      });
    } finally {
      setSavingTimeZone(false);
    }
  };

  const handleToggleAlert = (checked: boolean) => {
    setShowCollectionAlert(checked);
    setSnackbar({
      open: true,
      message: checked
        ? "Recordatorio de cobranza activado en el Dashboard"
        : "Recordatorio de cobranza ocultado del Dashboard",
      severity: "success",
    });
  };

  // Profile Form State
  const [profileForm, setProfileForm] = useState({
    firstname: "",
    lastname: "",
    email: "",
  });

  // Password Form State
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await api.get<ProfileResponse>("api/users/me/");
      setUser({
        ...user,
        id: res.data.id,
        username: res.data.username,
        email: res.data.email,
        firstname: res.data.first_name,
        lastname: res.data.last_name,
        role: res.data.role,
        timezone: res.data.timezone,
      });
      setProfileForm({
        firstname: res.data.first_name || "",
        lastname: res.data.last_name || "",
        email: res.data.email || "",
      });
    } catch (err) {
      console.error("Error fetching profile:", err);
      setSnackbar({ open: true, message: "Error al cargar el perfil", severity: "error" });
    } finally {
      setLoading(false);
    }
  };

  const handleProfileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setProfileForm({ ...profileForm, [e.target.name]: e.target.value });
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPasswordForm({ ...passwordForm, [e.target.name]: e.target.value });
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    
    setSaving(true);
    try {
      await api.patch("api/users/me/", {
        first_name: profileForm.firstname,
        last_name: profileForm.lastname,
        email: profileForm.email,
      });
      setUser({ ...user, ...profileForm });
      setSnackbar({ open: true, message: "Perfil actualizado con éxito", severity: "success" });
    } catch (err) {
      console.error("Error saving profile:", err);
      setSnackbar({ open: true, message: "Error al actualizar el perfil", severity: "error" });
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setSnackbar({ open: true, message: "Las contraseñas no coinciden", severity: "error" });
      return;
    }

    setSaving(true);
    try {
      await api.post("api/users/change-password/", {
        current_password: passwordForm.currentPassword,
        new_password: passwordForm.newPassword,
      });
      setSnackbar({ open: true, message: "Contraseña actualizada con éxito", severity: "success" });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err: any) {
      console.error("Error changing password:", err);
      const data = err?.response?.data;
      const detail = [data?.current_password, data?.new_password].flat().filter(Boolean).join(" ");
      setSnackbar({
        open: true,
        message: detail ? `No se pudo cambiar la contraseña: ${detail}` : "Error al cambiar la contraseña",
        severity: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Configuración</h1>

      <Card className="mt-6 flex min-h-[60vh] flex-col overflow-hidden md:flex-row">
        <aside className="border-slate-200 md:w-64 md:shrink-0 md:border-r dark:border-slate-800">
          <div className="p-6 text-center">
            {loading ? (
              <Skeleton variant="circular" width={80} height={80} className="mx-auto mb-4" />
            ) : (
              <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-2xl font-bold text-white shadow-lg shadow-blue-600/25">
                {user?.username?.charAt(0).toUpperCase() || <PersonIcon className="h-9 w-9" />}
              </div>
            )}
            <div className="font-semibold text-slate-900 dark:text-white">
              {loading ? <Skeleton width="60%" className="mx-auto" /> : user?.username}
            </div>
            <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {loading ? <Skeleton width="40%" className="mx-auto" /> : user?.role}
            </div>
          </div>
          <Divider />
          <Tabs
            orientation="vertical"
            idPrefix="settings"
            value={tabValue}
            onChange={setTabValue}
            items={[
              { value: 0, label: "Mi Cuenta", icon: <PersonIcon /> },
              { value: 1, label: "Seguridad", icon: <LockIcon /> },
              { value: 2, label: "Preferencias", icon: <TuneRoundedIcon /> },
            ]}
          />
        </aside>

        <div className="min-w-0 flex-1">
          <TabPanel value={tabValue} index={0}>
            <PanelHeading
              title="Datos de la Cuenta"
              description="Actualiza tu información personal y dirección de correo electrónico."
            />

            <form onSubmit={saveProfile}>
              <div className="grid gap-5 sm:grid-cols-2">
                {loading ? <Skeleton variant="rounded" height={68} /> : (
                  <TextField
                    label="Nombre"
                    name="firstname"
                    value={profileForm.firstname}
                    onChange={handleProfileChange}
                  />
                )}
                {loading ? <Skeleton variant="rounded" height={68} /> : (
                  <TextField
                    label="Apellido"
                    name="lastname"
                    value={profileForm.lastname}
                    onChange={handleProfileChange}
                    required
                  />
                )}
                <div className="sm:col-span-2">
                  {loading ? <Skeleton variant="rounded" height={68} /> : (
                    <TextField
                      label="Correo Electrónico"
                      name="email"
                      type="email"
                      value={profileForm.email}
                      onChange={handleProfileChange}
                      required
                    />
                  )}
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={saving || loading} className="mt-2">
                    {saving ? "Guardando..." : "Guardar Cambios"}
                  </Button>
                </div>
              </div>
            </form>
          </TabPanel>

          <TabPanel value={tabValue} index={1}>
            <PanelHeading title="Seguridad" description="Cambia tu contraseña para mantener tu cuenta segura." />

            <form onSubmit={changePassword} className="max-w-md space-y-5">
              <TextField
                label="Contraseña Actual"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                value={passwordForm.currentPassword}
                onChange={handlePasswordChange}
                required
              />
              <TextField
                label="Nueva Contraseña"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={passwordForm.newPassword}
                onChange={handlePasswordChange}
                required
              />
              <TextField
                label="Confirmar Nueva Contraseña"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={passwordForm.confirmPassword}
                onChange={handlePasswordChange}
                required
              />
              <Button type="submit" disabled={saving || loading} className="mt-2">
                {saving ? "Actualizando..." : "Cambiar Contraseña"}
              </Button>
            </form>
          </TabPanel>

          <TabPanel value={tabValue} index={2}>
            <PanelHeading
              title="Preferencias del Sistema"
              description="Personaliza la visualización de avisos, alertas operativas y componentes del Dashboard."
            />

            <section className="flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-6 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-white/[0.02]">
              <div className="sm:pr-4">
                <div className="mb-1.5 flex items-center gap-3">
                  <h3 id="collection-alert-label" className="font-semibold text-slate-800 dark:text-slate-100">
                    Recordatorio de cobranza en el Dashboard
                  </h3>
                  <span
                    className={cn(
                      "rounded px-2 py-0.5 text-[10px] font-bold text-white",
                      showCollectionAlert ? "bg-blue-600" : "bg-slate-400 dark:bg-slate-600",
                    )}
                  >
                    {showCollectionAlert ? "VISIBLE" : "OCULTO"}
                  </span>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Muestra la barra superior interactiva en el Dashboard informando sobre cuotas vencidas, cuotas próximas a vencer o cobranzas al día.
                </p>
              </div>
              <Switch
                aria-labelledby="collection-alert-label"
                checked={showCollectionAlert}
                onChange={(e) => handleToggleAlert(e.target.checked)}
              />
            </section>

            {/* Zona horaria del usuario: define qué día es "hoy" en el Dashboard y en las fechas por defecto. */}
            <section className="mt-4 flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-700 dark:bg-white/[0.02]">
              <div>
                <h3 className="font-semibold text-slate-800 dark:text-slate-100">Zona horaria</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Define qué día es "hoy" para ti: el mes en curso y las cuotas vencidas del Dashboard, y las fechas que se proponen al registrar pagos, gastos y contratos.
                </p>
              </div>
              <Select
                id="user-timezone"
                label="Zona horaria"
                containerClassName="max-w-md"
                value={currentTimeZone}
                disabled={savingTimeZone || loading}
                onChange={(e) => handleTimeZoneChange(e.target.value)}
                helperText={savingTimeZone ? "Guardando..." : `${currentTimeZone} · ${timeZoneOffsetLabel(currentTimeZone)}`}
              >
                {timeZoneOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </section>
          </TabPanel>
        </div>
      </Card>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        severity={snackbar.severity}
        message={snackbar.message}
      />
    </div>
  );
};

export default Settings;
