import { useState, useEffect } from "react";
import { api, apiStatus } from "../utils/api.ts";
import { useAuthStore } from "../store/useAuthStore.ts";
import {
  Container,
  Box,
  Typography,
  TextField,
  Button,
  Alert,
  CircularProgress,
  Paper,
} from "@mui/material";

// Interfaces
interface LoginResponse {
  access: string;
  refresh: string;
}

const LoginForm: React.FC = () => {
  const setToken = useAuthStore((state) => state.setToken);
  const setUser = useAuthStore((state) => state.setUser);
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [apiAvailable, setApiAvailable] = useState<boolean | null>(null); // null = cargando
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError(null);

    if (!username || !password) {
      setError("Todos los campos son obligatorios");
      return;
    }

    setLoading(true);
    try {
      const res = await api.post<any>("api/auth/login/", { username, password });
      
      const token = res.data.access;
      setToken(token);
      
      // Decodificar el token para obtener info del usuario inicial si es posible
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
          return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      const decoded = JSON.parse(jsonPayload);
      
      setUser({
          id: decoded.user_id,
          username: username,
          email: "", // Will be updated on first profile fetch or we can fetch it now
      });

      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
      window.location.href = "/dashboard";
    } catch (err) {
      setError("Usuario o contraseña incorrectos");
      setLoading(false);
    }
  };

  const handleClick = (): void => {
    setLoading(true);
  };

  useEffect(() => {
    const checkAPI = async (): Promise<void> => {
      try {
        const status = await apiStatus();
        setApiAvailable(status);
      } catch {
        setApiAvailable(false);
      }
    };
    checkAPI();
  }, []);

  // Mientras revisa API
  if (apiAvailable === null) {
    return (
      <Box
        sx={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "100dvh",
        }}
      >
        <CircularProgress />
      </Box>
    );
  }

  // Si API no está disponible, muestra mensaje de error, con el texto centrado
  if (!apiAvailable) {
    return (
      <Container maxWidth="sm">
        <Box sx={{ mt: 4 }}>
          <Alert variant="filled" severity="error" sx={{ mt: 4, textAlign: "center" }}>
            API no disponible
          </Alert>
        </Box>
      </Container>
    );
  }

  // Si API está disponible
  return (
    <Container
      maxWidth="sm"
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100dvh",
      }}
    >
      <Paper elevation={3} sx={{ p: 4, width: "100%" }}>
        <Typography variant="h5" align="center" gutterBottom>
          Iniciar Sesión
        </Typography>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Box
          component="form"
          noValidate
          onSubmit={handleLogin}
          sx={{ display: "flex", flexDirection: "column", gap: 2 }}
        >
          {/* Mensaje de API disponible dentro del box, con el texto centrado, y arriba */}
          <Box sx={{ mt: 4, position: "absolute", top: "20dvh", width: "25%" }}>
            <Alert severity="success" sx={{ mt: 4, textAlign: "center" }}>
              API disponible
            </Alert>
          </Box>

          <TextField
            label="Ingrese su usuario"
            value={username}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUsername(e.target.value)}
            fullWidth
            required
          />

          <TextField
            label="Ingrese su contraseña"
            type="password"
            value={password}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
            fullWidth
            required
          />

          {/* Botón de ingresar con MUI, que al momento de clickear, salga "ingresando" (tipo loading), validando campos vacíos */}
          <Box sx={{ position: "relative" }}>
            <Button
              type="submit"
              variant="contained"
              color="primary"
              fullWidth
              disabled={loading || !username || !password}
            >
              {loading ? "Ingresando..." : "Ingresar"}
            </Button>
          </Box>

          {/* <Typography variant="body2" align="center" sx={{ mt: 2 }}>
            ¿No tienes una cuenta?
          </Typography> */}
        </Box>
      </Paper>
    </Container>
  );
};

export default LoginForm;