import { useState, useEffect } from "react";
import { api, apiStatus } from "../utils/api";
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

export default function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [apiAvailable, setApiAvailable] = useState(null); // null = cargando
  const [error, setError] = useState(null);

  async function handleLogin(e) { // Async porque usa await, y recibe el evento del form
  e.preventDefault();
  setError(null);

  if (!username || !password) {
    setError("Todos los campos son obligatorios");
    return;
  }

  setLoading(true); // activar loading al iniciar
  try {
    const res = await api.post("api/auth/login/", { username, password });
    sessionStorage.setItem("token", res.data.access); // guarda el token en sessionStorage
    api.defaults.headers.common["Authorization"] = `Bearer ${res.data.access}`; // setea el token en axios, lo que significa que todas las futuras peticiones tendrán el token
    window.location.href = "/dashboard"; // redirigir si es exitoso
  } catch (err) {
    setError("Usuario o contraseña incorrectos");
    setLoading(false); // desactivar loading si hay error
  }
}

  const [loading, setLoading] = useState(false);
  function handleClick() {
    setLoading(true);
  }

  useEffect(() => {
    async function checkAPI() {
      try {
        const status = await apiStatus();
        setApiAvailable(status);
      } catch {
        setApiAvailable(false);
      }
    }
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
            onChange={(e) => setUsername(e.target.value)}
            fullWidth
            required
          />

          <TextField
            label="Ingrese su contraseña"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            fullWidth
            required
          />

        {/*Botón de ingresar con MUI, que al momento de clickear, salga "ingresando" (tipo loading), validando campos vacíos*/}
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
          </Typography>*/}

        </Box>
      </Paper>
    </Container>
  );
}
