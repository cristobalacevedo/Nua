import React, { useState, useEffect } from "react";
import {
  Box,
  Typography,
  Grid,
  Paper,
  TextField,
  Button,
  MenuItem,
  FormControlLabel,
  Switch,
  Slider,
  CircularProgress,
  Alert,
  Chip,
  Card,
  CardContent,
  Divider,
  Stack,
  Tooltip,
  LinearProgress,
  Autocomplete,
} from "@mui/material";
import PsychologyIcon from "@mui/icons-material/Psychology";
import SpeedIcon from "@mui/icons-material/Speed";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import { scoringService, ScoringInput, ScoringResult, ScoringOptions } from "../../services/scoringService";

const defaultInput: ScoringInput = {
  comuna: "Providencia",
  region: "Región Metropolitana de Santiago",
  tipo_propiedad: "Departamento",
  monto_arriendo_clp: 650000,
  sueldo_liquido_clp: 2600000,
  duracion_meses: 12,
  edad_arrendatario: 34,
  antiguedad_laboral_meses: 36,
  morosidad_previa_dicom: 0,
  atrasos_ultimos_6m: 0,
  dias_atraso_promedio: 0.0,
};

export default function ScoringSimulator(): React.ReactElement {
  const [formData, setFormData] = useState<ScoringInput>(defaultInput);
  const [options, setOptions] = useState<ScoringOptions | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScoringResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Cargar catálogo de opciones y presets
  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const opts = await scoringService.getOptions();
        setOptions(opts);
      } catch (err) {
        console.error("Error al cargar opciones de scoring", err);
      }
    };
    fetchOptions();
  }, []);

  // Ejecutar predicción inicial
  useEffect(() => {
    handlePredict(formData);
  }, []);

  const selectedRegionObj = options?.regiones?.find(
    (r) => r.name === formData.region
  );

  const availableComunas = selectedRegionObj
    ? selectedRegionObj.comunas
    : options?.comunas || ["Providencia", "Santiago Centro"];

  const handleRegionChange = (newRegion: string) => {
    setFormData((prev) => {
      const regObj = options?.regiones?.find((r) => r.name === newRegion);
      const firstComuna = regObj && regObj.comunas.length > 0 ? regObj.comunas[0] : prev.comuna;
      const keepCurrent = regObj && regObj.comunas.includes(prev.comuna);
      return {
        ...prev,
        region: newRegion,
        comuna: keepCurrent ? prev.comuna : firstComuna,
      };
    });
  };

  const handleComunaChange = (newComuna: string) => {
    setFormData((prev) => {
      const detectedRegion = options?.comuna_region_map[newComuna] || prev.region;
      return {
        ...prev,
        comuna: newComuna,
        region: detectedRegion,
      };
    });
  };

  const handleChange = (field: keyof ScoringInput, value: any) => {
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === "comuna" && options?.comuna_region_map[value]) {
        updated.region = options.comuna_region_map[value];
      }
      return updated;
    });
  };

  const handlePredict = async (dataToPredict = formData) => {
    setLoading(true);
    setError(null);
    try {
      const res = await scoringService.predict(dataToPredict);
      setResult(res);
    } catch (err: any) {
      if (err?.response?.data) {
        const data = err.response.data;
        if (typeof data === "string") {
          setError(data);
        } else if (data.detail) {
          setError(data.detail);
        } else if (typeof data === "object") {
          const messages = Object.entries(data)
            .map(([field, msgs]: [string, any]) => {
              const msgText = Array.isArray(msgs) ? msgs.join(", ") : String(msgs);
              return `${field}: ${msgText}`;
            })
            .join(" | ");
          setError(messages);
        } else {
          setError("Error al calcular el scoring predictivo.");
        }
      } else {
        setError("Error de conexión al calcular el scoring predictivo.");
      }
    } finally {
      setLoading(false);
    }
  };

  const loadPreset = (presetKey: "solvente" | "medio" | "riesgoso") => {
    if (!options?.presets || !options.presets[presetKey]) return;
    const preset = options.presets[presetKey];
    const newForm: ScoringInput = {
      comuna: preset.comuna,
      region: preset.region || options.comuna_region_map[preset.comuna] || "Región Metropolitana de Santiago",
      tipo_propiedad: preset.tipo_propiedad,
      monto_arriendo_clp: preset.monto_arriendo_clp,
      sueldo_liquido_clp: preset.sueldo_liquido_clp,
      duracion_meses: preset.duracion_meses,
      edad_arrendatario: preset.edad_arrendatario,
      antiguedad_laboral_meses: preset.antiguedad_laboral_meses,
      morosidad_previa_dicom: preset.morosidad_previa_dicom,
      atrasos_ultimos_6m: preset.atrasos_ultimos_6m,
      dias_atraso_promedio: preset.dias_atraso_promedio,
    };
    setFormData(newForm);
    handlePredict(newForm);
  };

  const currentRatio =
    formData.sueldo_liquido_clp > 0
      ? ((formData.monto_arriendo_clp / formData.sueldo_liquido_clp) * 100).toFixed(1)
      : "0";

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: "auto" }}>
      {/* Header */}
      <Box sx={{ mb: 3 }}>
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 1 }}>
          <PsychologyIcon color="primary" sx={{ fontSize: 36 }} />
          <Typography variant="h4" fontWeight="bold">
            Scoring de Morosidad con IA
          </Typography>
        </Stack>
        <Typography variant="body1" color="text.secondary">
          Simulador de riesgo predictivo impulsado por Machine Learning (LightGBM) calibrado con 60.000 contratos del mercado chileno.
        </Typography>
      </Box>

      {/* Barra de Presets Rápidos */}
      <Paper sx={{ p: 2, mb: 3, bgcolor: "background.paper", borderRadius: 2 }} elevation={2}>
        <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ sm: "center" }} spacing={1.5}>
          <Typography variant="subtitle2" fontWeight="bold" sx={{ minWidth: 160 }}>
            Perfiles de Prueba Rápida:
          </Typography>
          <Button
            variant="outlined"
            color="success"
            size="small"
            startIcon={<CheckCircleOutlineIcon />}
            onClick={() => loadPreset("solvente")}
          >
            Perfil Solvente (Bajo Riesgo)
          </Button>
          <Button
            variant="outlined"
            color="warning"
            size="small"
            startIcon={<WarningAmberIcon />}
            onClick={() => loadPreset("medio")}
          >
            Perfil Límite (Riesgo Moderado)
          </Button>
          <Button
            variant="outlined"
            color="error"
            size="small"
            startIcon={<ErrorOutlineIcon />}
            onClick={() => loadPreset("riesgoso")}
          >
            Perfil Crítico (Alto Riesgo DICOM)
          </Button>
          <Button
            variant="text"
            color="inherit"
            size="small"
            startIcon={<RestartAltIcon />}
            onClick={() => {
              setFormData(defaultInput);
              handlePredict(defaultInput);
            }}
          >
            Restablecer
          </Button>
        </Stack>
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={3}>
        {/* Columna Izquierda: Formulario de Parámetros */}
        <Grid item xs={12} lg={7}>
          <Paper sx={{ p: 3, borderRadius: 2 }} elevation={2}>
            <Typography variant="h6" fontWeight="bold" sx={{ mb: 2 }}>
              Datos del Contrato y Postulante
            </Typography>

            <Grid container spacing={2}>
              {/* Región */}
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  fullWidth
                  label="Región"
                  value={formData.region || "Región Metropolitana de Santiago"}
                  onChange={(e) => handleRegionChange(e.target.value)}
                  size="small"
                  helperText="16 Regiones de Chile disponibles"
                >
                  {options?.regiones ? (
                    options.regiones.map((r) => (
                      <MenuItem key={r.id} value={r.name}>
                        {r.name}
                      </MenuItem>
                    ))
                  ) : (
                    <MenuItem value="Región Metropolitana de Santiago">
                      Región Metropolitana de Santiago
                    </MenuItem>
                  )}
                </TextField>
              </Grid>

              {/* Comuna con búsqueda Autocomplete */}
              <Grid item xs={12} sm={6}>
                <Autocomplete
                  size="small"
                  options={availableComunas}
                  value={formData.comuna}
                  onChange={(_, newValue) => {
                    if (newValue) handleComunaChange(newValue);
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Comuna"
                      helperText={`${availableComunas.length} comunas en esta región (escribe para buscar)`}
                    />
                  )}
                />
              </Grid>

              {/* Tipo Propiedad */}
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  fullWidth
                  label="Tipo de Propiedad"
                  value={formData.tipo_propiedad}
                  onChange={(e) => handleChange("tipo_propiedad", e.target.value)}
                  size="small"
                >
                  <MenuItem value="Departamento">Departamento</MenuItem>
                  <MenuItem value="Casa">Casa</MenuItem>
                </TextField>
              </Grid>

              {/* Monto de Arriendo */}
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Monto del Arriendo (CLP)"
                  type="number"
                  value={formData.monto_arriendo_clp}
                  onChange={(e) => handleChange("monto_arriendo_clp", Number(e.target.value))}
                  size="small"
                  InputProps={{
                    startAdornment: <Typography sx={{ mr: 1 }}>$</Typography>,
                  }}
                />
              </Grid>

              {/* Sueldo Líquido */}
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Sueldo Líquido Arrendatario (CLP)"
                  type="number"
                  value={formData.sueldo_liquido_clp}
                  onChange={(e) => handleChange("sueldo_liquido_clp", Number(e.target.value))}
                  size="small"
                  InputProps={{
                    startAdornment: <Typography sx={{ mr: 1 }}>$</Typography>,
                  }}
                  helperText={
                    <Typography
                      component="span"
                      variant="caption"
                      color={Number(currentRatio) > 33 ? "error.main" : "text.secondary"}
                    >
                      Ratio Arriendo/Sueldo: <strong>{currentRatio}%</strong> (Máx recomendado 30-33%)
                    </Typography>
                  }
                />
              </Grid>

              {/* Duración Contrato */}
              <Grid item xs={12} sm={4}>
                <TextField
                  select
                  fullWidth
                  label="Duración Contrato"
                  value={formData.duracion_meses}
                  onChange={(e) => handleChange("duracion_meses", Number(e.target.value))}
                  size="small"
                >
                  <MenuItem value={6}>6 Meses</MenuItem>
                  <MenuItem value={12}>12 Meses (Estándar)</MenuItem>
                  <MenuItem value={24}>24 Meses</MenuItem>
                  <MenuItem value={36}>36 Meses</MenuItem>
                </TextField>
              </Grid>

              {/* Edad */}
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Edad del Arrendatario"
                  type="number"
                  value={formData.edad_arrendatario}
                  onChange={(e) => handleChange("edad_arrendatario", Number(e.target.value))}
                  size="small"
                />
              </Grid>

              {/* Antigüedad Laboral */}
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Antigüedad Laboral (Meses)"
                  type="number"
                  value={formData.antiguedad_laboral_meses}
                  onChange={(e) => handleChange("antiguedad_laboral_meses", Number(e.target.value))}
                  size="small"
                />
              </Grid>

              <Grid item xs={12}>
                <Divider sx={{ my: 1 }} />
                <Typography variant="subtitle2" color="primary" fontWeight="bold" sx={{ mb: 1.5 }}>
                  Comportamiento e Historial Financiero
                </Typography>
              </Grid>

              {/* Morosidad Previa DICOM */}
              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={formData.morosidad_previa_dicom === 1}
                      onChange={(e) => handleChange("morosidad_previa_dicom", e.target.checked ? 1 : 0)}
                      color="error"
                    />
                  }
                  label={
                    <Box>
                      <Typography variant="body2" fontWeight="medium">
                        Morosidad Previa en DICOM
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {formData.morosidad_previa_dicom === 1
                          ? "Registra antecedentes en Boletín Comercial"
                          : "Historial comercial limpio"}
                      </Typography>
                    </Box>
                  }
                />
              </Grid>

              {/* Atrasos últimos 6 meses */}
              <Grid item xs={12} sm={6}>
                <Typography variant="caption" color="text.secondary" gutterBottom>
                  Atrasos de pago en últimos 6 meses: <strong>{formData.atrasos_ultimos_6m} cuota(s)</strong>
                </Typography>
                <Slider
                  value={formData.atrasos_ultimos_6m}
                  min={0}
                  max={6}
                  step={1}
                  marks
                  valueLabelDisplay="auto"
                  onChange={(_, val) => handleChange("atrasos_ultimos_6m", val as number)}
                  color={formData.atrasos_ultimos_6m > 1 ? "error" : "primary"}
                />
              </Grid>

              {/* Días de atraso promedio */}
              <Grid item xs={12}>
                <Typography variant="caption" color="text.secondary" gutterBottom>
                  Días promedio de retraso al pagar: <strong>{formData.dias_atraso_promedio} días</strong>
                </Typography>
                <Slider
                  value={formData.dias_atraso_promedio}
                  min={0}
                  max={30}
                  step={0.5}
                  valueLabelDisplay="auto"
                  onChange={(_, val) => handleChange("dias_atraso_promedio", val as number)}
                  color={formData.dias_atraso_promedio > 10 ? "error" : "primary"}
                />
              </Grid>
            </Grid>

            <Box sx={{ mt: 3, display: "flex", justifyContent: "flex-end" }}>
              <Button
                variant="contained"
                size="large"
                startIcon={loading ? <CircularProgress size={20} color="inherit" /> : <AutoFixHighIcon />}
                disabled={loading}
                onClick={() => handlePredict()}
                sx={{ px: 4, py: 1.2, fontWeight: "bold" }}
              >
                {loading ? "Calculando..." : "Evaluar Riesgo con IA"}
              </Button>
            </Box>
          </Paper>
        </Grid>

        {/* Columna Derecha: Tarjeta de Resultados */}
        <Grid item xs={12} lg={5}>
          {result ? (
            <Card
              sx={{
                borderRadius: 2,
                border: "2px solid",
                borderColor:
                  result.risk_level === "Bajo"
                    ? "success.main"
                    : result.risk_level === "Medio"
                    ? "warning.main"
                    : "error.main",
              }}
              elevation={3}
            >
              <CardContent sx={{ p: 3 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Typography variant="h6" fontWeight="bold">
                    Resultado del Scoring IA
                  </Typography>
                  <Chip
                    label={`Riesgo ${result.risk_level}`}
                    color={result.risk_color}
                    icon={
                      result.risk_level === "Bajo" ? (
                        <CheckCircleOutlineIcon />
                      ) : result.risk_level === "Medio" ? (
                        <WarningAmberIcon />
                      ) : (
                        <ErrorOutlineIcon />
                      )
                    }
                    sx={{ fontWeight: "bold", fontSize: "0.9rem", px: 1 }}
                  />
                </Stack>

                {/* Score y Probabilidad */}
                <Box
                  sx={{
                    textAlign: "center",
                    py: 2,
                    px: 3,
                    bgcolor: "action.hover",
                    borderRadius: 2,
                    mb: 2.5,
                  }}
                >
                  <Typography variant="overline" color="text.secondary" fontWeight="bold">
                    Puntaje de Confiabilidad (0 a 100)
                  </Typography>
                  <Typography
                    variant="h2"
                    fontWeight="900"
                    color={
                      result.risk_level === "Bajo"
                        ? "success.main"
                        : result.risk_level === "Medio"
                        ? "warning.main"
                        : "error.main"
                    }
                  >
                    {result.risk_score}
                  </Typography>

                  <LinearProgress
                    variant="determinate"
                    value={result.risk_score}
                    color={result.risk_color}
                    sx={{ height: 10, borderRadius: 5, my: 1.5 }}
                  />

                  <Typography variant="body2" color="text.secondary">
                    Probabilidad estimada de morosidad a 6 meses:{" "}
                    <strong style={{ color: result.delinquency_percentage > 35 ? "#d32f2f" : "#2e7d32" }}>
                      {result.delinquency_percentage}%
                    </strong>
                  </Typography>
                </Box>

                {/* Recomendación Operativa */}
                <Box sx={{ mb: 2.5 }}>
                  <Typography variant="subtitle2" fontWeight="bold" sx={{ mb: 0.5 }}>
                    Recomendación para el Corredor:
                  </Typography>
                  <Alert
                    severity={result.risk_color}
                    variant="outlined"
                    sx={{ bgcolor: "background.paper" }}
                  >
                    {result.recommendation}
                  </Alert>
                </Box>

                {/* Factores de Riesgo / Alertas */}
                <Box>
                  <Typography variant="subtitle2" fontWeight="bold" sx={{ mb: 1 }}>
                    Factores Identificados por el Modelo:
                  </Typography>
                  <Stack spacing={1}>
                    {result.risk_factors.map((factor, idx) => (
                      <Paper
                        key={idx}
                        variant="outlined"
                        sx={{
                          p: 1.2,
                          display: "flex",
                          alignItems: "center",
                          gap: 1,
                          bgcolor:
                            factor.severity === "high"
                              ? "error.50"
                              : factor.severity === "medium"
                              ? "warning.50"
                              : "success.50",
                        }}
                      >
                        {factor.severity === "high" ? (
                          <ErrorOutlineIcon color="error" fontSize="small" />
                        ) : factor.severity === "medium" ? (
                          <WarningAmberIcon color="warning" fontSize="small" />
                        ) : (
                          <CheckCircleOutlineIcon color="success" fontSize="small" />
                        )}
                        <Typography variant="body2" color="text.primary">
                          {factor.message}
                        </Typography>
                      </Paper>
                    ))}
                  </Stack>
                </Box>

                <Divider sx={{ my: 2 }} />

                {/* Metadatos adicionales */}
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="caption" color="text.secondary">
                    Carga financiera: <strong>{result.ratio_percentage}%</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Antigüedad: <strong>{result.evaluated_features.antiguedad_laboral_meses} meses</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    DICOM: <strong>{result.evaluated_features.morosidad_previa_dicom ? "Sí" : "No"}</strong>
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          ) : (
            <Paper sx={{ p: 4, textAlign: "center", borderRadius: 2 }} elevation={2}>
              <SpeedIcon sx={{ fontSize: 60, color: "text.disabled", mb: 1 }} />
              <Typography variant="h6" color="text.secondary">
                Listo para evaluar
              </Typography>
              <Typography variant="body2" color="text.disabled">
                Ajusta los parámetros o selecciona un perfil predefinido y haz clic en "Evaluar Riesgo con IA".
              </Typography>
            </Paper>
          )}
        </Grid>
      </Grid>
    </Box>
  );
}
