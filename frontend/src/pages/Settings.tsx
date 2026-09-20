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
} from "@mui/material";
import PersonIcon from "@mui/icons-material/Person";
import LockIcon from "@mui/icons-material/Lock";
import { api } from "../utils/api";
import { useAuthStore } from "../store/useAuthStore";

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
    if (!user?.id) return;
    setLoading(true);
    try {
      const res = await api.get(`api/users/${user.id}/`);
      setUser({ ...user, ...res.data });
      setProfileForm({
        firstname: res.data.firstname || "",
        lastname: res.data.lastname || "",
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
      await api.patch(`api/users/${user.id}/`, profileForm);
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
      await api.patch(`api/users/${user?.id}/`, { password: passwordForm.newPassword });
      setSnackbar({ open: true, message: "Contraseña actualizada con éxito", severity: "success" });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      console.error("Error changing password:", err);
      setSnackbar({ open: true, message: "Error al cambiar la contraseña", severity: "error" });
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
