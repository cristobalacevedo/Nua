import React, { useState, useEffect } from "react";
import {
  Box,
  Typography,
  Paper,
  Tabs,
  Tab,
  TextField,
  Button,
  Grid,
  Alert,
  Snackbar,
  CircularProgress,
  Avatar,
  Divider,
  Skeleton,
  Switch,
  FormControlLabel,
} from "@mui/material";
import PersonIcon from "@mui/icons-material/Person";
import LockIcon from "@mui/icons-material/Lock";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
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
      id={`settings-tabpanel-${index}`}
      aria-labelledby={`settings-tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box sx={{ p: 3 }}>
          {children}
        </Box>
      )}
    </div>
  );
}

const Settings: React.FC = () => {
  const [tabValue, setTabValue] = useState(0);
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

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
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
    <Box sx={{ p: 4 }}>
      <Typography variant="h4" gutterBottom>
        Configuración
      </Typography>
      
      <Paper sx={{ mt: 3, display: 'flex', flexDirection: { xs: 'column', md: 'row' }, minHeight: '60vh' }}>
        <Box sx={{ borderRight: { md: 1 }, borderColor: 'divider', minWidth: 200 }}>
          <Box sx={{ p: 3, textAlign: 'center' }}>
            {loading ? (
              <Skeleton variant="circular" width={80} height={80} sx={{ mx: 'auto', mb: 2 }} />
            ) : (
              <Avatar 
                sx={{ width: 80, height: 80, mx: 'auto', mb: 2, bgcolor: 'primary.main' }}
              >
                {user?.username?.charAt(0).toUpperCase() || <PersonIcon fontSize="large" />}
              </Avatar>
            )}
            <Typography variant="h6">{loading ? <Skeleton width="60%" sx={{ mx: 'auto' }} /> : user?.username}</Typography>
            <Typography variant="body2" color="textSecondary">{loading ? <Skeleton width="40%" sx={{ mx: 'auto' }} /> : user?.role}</Typography>
          </Box>
          <Divider />
          <Tabs
            orientation="vertical"
            value={tabValue}
            onChange={handleTabChange}
            sx={{ borderRight: 0 }}
          >
            <Tab icon={<PersonIcon />} iconPosition="start" label="Mi Cuenta" sx={{ justifyContent: 'flex-start', px: 3 }} />
            <Tab icon={<LockIcon />} iconPosition="start" label="Seguridad" sx={{ justifyContent: 'flex-start', px: 3 }} />
            <Tab icon={<TuneRoundedIcon />} iconPosition="start" label="Preferencias" sx={{ justifyContent: 'flex-start', px: 3 }} />
          </Tabs>
        </Box>

        <Box sx={{ flexGrow: 1 }}>
          <TabPanel value={tabValue} index={0}>
            <Typography variant="h5" gutterBottom>Datos de la Cuenta</Typography>
            <Typography variant="body2" color="textSecondary" sx={{ mb: 4 }}>
              Actualiza tu información personal y dirección de correo electrónico.
            </Typography>
            
            <Box component="form" onSubmit={saveProfile}>
              <Grid container spacing={3}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  {loading ? <Skeleton variant="rectangular" height={56} /> : (
                    <TextField
                      fullWidth
                      label="Nombre"
                      name="firstname"
                      value={profileForm.firstname}
                      onChange={handleProfileChange}
                    />
                  )}
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  {loading ? <Skeleton variant="rectangular" height={56} /> : (
                    <TextField
                      fullWidth
                      label="Apellido"
                      name="lastname"
                      value={profileForm.lastname}
                      onChange={handleProfileChange}
                      required
                    />
                  )}
                </Grid>
                <Grid size={{ xs: 12 }}>
                  {loading ? <Skeleton variant="rectangular" height={56} /> : (
                    <TextField
                      fullWidth
                      label="Correo Electrónico"
                      name="email"
                      type="email"
                      value={profileForm.email}
                      onChange={handleProfileChange}
                      required
                    />
                  )}
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Button 
                    variant="contained" 
                    type="submit" 
                    disabled={saving || loading}
                    sx={{ mt: 2 }}
                  >
                    {saving ? "Guardando..." : "Guardar Cambios"}
                  </Button>
                </Grid>
              </Grid>
            </Box>
          </TabPanel>

          <TabPanel value={tabValue} index={1}>
            <Typography variant="h5" gutterBottom>Seguridad</Typography>
            <Typography variant="body2" color="textSecondary" sx={{ mb: 4 }}>
              Cambia tu contraseña para mantener tu cuenta segura.
            </Typography>
            
            <Box component="form" onSubmit={changePassword} sx={{ maxWidth: 400 }}>
              <Grid container spacing={3}>
                <Grid size={{ xs: 12 }}>
                  <TextField
                    fullWidth
                    label="Contraseña Actual"
                    name="currentPassword"
                    type="password"
                    value={passwordForm.currentPassword}
                    onChange={handlePasswordChange}
                    required
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <TextField
                    fullWidth
                    label="Nueva Contraseña"
                    name="newPassword"
                    type="password"
                    value={passwordForm.newPassword}
                    onChange={handlePasswordChange}
                    required
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <TextField
                    fullWidth
                    label="Confirmar Nueva Contraseña"
                    name="confirmPassword"
                    type="password"
                    value={passwordForm.confirmPassword}
                    onChange={handlePasswordChange}
                    required
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Button 
                    variant="contained" 
                    color="primary" 
                    type="submit"
                    disabled={saving || loading}
                    sx={{ mt: 2 }}
                  >
                    {saving ? "Actualizando..." : "Cambiar Contraseña"}
                  </Button>
                </Grid>
              </Grid>
            </Box>
          </TabPanel>

          <TabPanel value={tabValue} index={2}>
            <Typography variant="h5" gutterBottom>Preferencias del Sistema</Typography>
            <Typography variant="body2" color="textSecondary" sx={{ mb: 4 }}>
              Personaliza la visualización de avisos, alertas operativas y componentes del Dashboard.
            </Typography>

            <Paper
              variant="outlined"
              sx={{
                p: 3,
                borderRadius: 2,
                display: "flex",
                flexDirection: { xs: "column", sm: "row" },
                justifyContent: "space-between",
                alignItems: { xs: "flex-start", sm: "center" },
                gap: 2,
                bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : 'grey.50',
              }}
            >
              <Box sx={{ pr: { sm: 2 } }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 0.75 }}>
                  <Typography variant="subtitle1" fontWeight={600}>
                    Recordatorio de cobranza en el Dashboard
                  </Typography>
                  <Box
                    component="span"
                    sx={{
                      px: 1,
                      py: 0.25,
                      borderRadius: 1,
                      fontWeight: 700,
                      fontSize: "0.68rem",
                      bgcolor: showCollectionAlert ? "primary.main" : "text.disabled",
                      color: "#ffffff",
                    }}
                  >
                    {showCollectionAlert ? "VISIBLE" : "OCULTO"}
                  </Box>
                </Box>
                <Typography variant="body2" color="textSecondary">
                  Muestra la barra superior interactiva en el Dashboard informando sobre cuotas vencidas, cuotas próximas a vencer o cobranzas al día.
                </Typography>
              </Box>
              <FormControlLabel
                control={
                  <Switch
                    checked={showCollectionAlert}
                    onChange={(e) => handleToggleAlert(e.target.checked)}
                    color="primary"
                  />
                }
                label=""
                sx={{ m: 0 }}
              />
            </Paper>

            {/* Zona horaria del usuario: define qué día es "hoy" en el Dashboard y en las fechas por defecto. */}
            <section className="mt-4 p-6 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/[0.02] flex flex-col gap-4">
              <div>
                <label htmlFor="user-timezone" className="block text-base font-semibold text-slate-800 dark:text-slate-100">
                  Zona horaria
                </label>
                <p id="user-timezone-help" className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Define qué día es "hoy" para ti: el mes en curso y las cuotas vencidas del Dashboard, y las fechas que se proponen al registrar pagos, gastos y contratos.
                </p>
              </div>
              <div className="flex flex-col gap-1 w-full max-w-md">
                <select
                  id="user-timezone"
                  aria-describedby="user-timezone-help"
                  value={currentTimeZone}
                  disabled={savingTimeZone || loading}
                  onChange={(e) => handleTimeZoneChange(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                >
                  {timeZoneOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {savingTimeZone ? "Guardando..." : `${currentTimeZone} · ${timeZoneOffsetLabel(currentTimeZone)}`}
                </span>
              </div>
            </section>
          </TabPanel>
        </Box>
      </Paper>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
      >
        <Alert severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default Settings;
