import React, { useState, useEffect } from "react";
import {
  Alert,
  AutoFixHighIcon,
  Autocomplete,
  Button,
  Card,
  CheckCircleOutlineIcon,
  Chip,
  Divider,
  ErrorOutlineIcon,
  LinearProgress,
  PsychologyIcon,
  RestartAltIcon,
  Select,
  Slider,
  SpeedIcon,
  Switch,
  TextField,
  WarningAmberIcon,
  cn,
} from "../../components/ui";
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
    : options?.comunas || ["Providencia", "Santiago"];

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

  const riskTone = result
    ? result.risk_level === "Bajo"
      ? { border: "!border-emerald-500", text: "text-emerald-600 dark:text-emerald-400", bar: "bg-emerald-500" }
      : result.risk_level === "Medio"
      ? { border: "!border-amber-500", text: "text-amber-600 dark:text-amber-400", bar: "bg-amber-500" }
      : { border: "!border-red-500", text: "text-red-600 dark:text-red-400", bar: "bg-red-500" }
    : null;

  const factorStyles = {
    high: { box: "border-red-200 bg-red-50 dark:border-red-500/20 dark:bg-red-500/10", icon: <ErrorOutlineIcon className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" /> },
    medium: { box: "border-amber-200 bg-amber-50 dark:border-amber-500/20 dark:bg-amber-500/10", icon: <WarningAmberIcon className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" /> },
    low: { box: "border-emerald-200 bg-emerald-50 dark:border-emerald-500/20 dark:bg-emerald-500/10", icon: <CheckCircleOutlineIcon className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" /> },
  };

  return (
    <div className="mx-auto w-full max-w-[1400px]">
      {/* Header */}
      <div className="mb-6">
        <div className="mb-1 flex items-center gap-3">
          <PsychologyIcon className="h-9 w-9 text-blue-600 dark:text-blue-400" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Scoring de Morosidad con IA
          </h1>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Simulador de riesgo predictivo impulsado por Machine Learning (LightGBM) calibrado con 60.000 contratos del mercado chileno.
        </p>
      </div>

      {/* Barra de Presets Rápidos */}
      <Card className="mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <span className="min-w-[160px] text-sm font-bold text-slate-900 dark:text-white">
          Perfiles de Prueba Rápida:
        </span>
        <Button
          variant="outline"
          color="success"
          size="sm"
          startIcon={<CheckCircleOutlineIcon />}
          onClick={() => loadPreset("solvente")}
        >
          Perfil Solvente (Bajo Riesgo)
        </Button>
        <Button
          variant="outline"
          color="warning"
          size="sm"
          startIcon={<WarningAmberIcon />}
          onClick={() => loadPreset("medio")}
        >
          Perfil Límite (Riesgo Moderado)
        </Button>
        <Button
          variant="outline"
          color="danger"
          size="sm"
          startIcon={<ErrorOutlineIcon />}
          onClick={() => loadPreset("riesgoso")}
        >
          Perfil Crítico (Alto Riesgo DICOM)
        </Button>
        <Button
          variant="ghost"
          color="neutral"
          size="sm"
          startIcon={<RestartAltIcon />}
          onClick={() => {
            setFormData(defaultInput);
            handlePredict(defaultInput);
          }}
        >
          Restablecer
        </Button>
      </Card>

      {error && (
        <Alert severity="error" className="mb-6">
          {error}
        </Alert>
      )}

      <div className="grid grid-cols-12 gap-6">
        {/* Columna Izquierda: Formulario de Parámetros */}
        <div className="col-span-12 lg:col-span-7">
          <Card className="p-6">
            <h2 className="mb-5 text-lg font-bold text-slate-900 dark:text-white">
              Datos del Contrato y Postulante
            </h2>

            <div className="grid grid-cols-12 gap-4">
              {/* Región */}
              <div className="col-span-12 sm:col-span-6">
                <Select
                  label="Región"
                  size="sm"
                  value={formData.region || "Región Metropolitana de Santiago"}
                  onChange={(e) => handleRegionChange(e.target.value)}
                  helperText="16 Regiones de Chile disponibles"
                >
                  {options?.regiones ? (
                    options.regiones.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))
                  ) : (
                    <option value="Región Metropolitana de Santiago">
                      Región Metropolitana de Santiago
                    </option>
                  )}
                </Select>
              </div>

              {/* Comuna con búsqueda Autocomplete */}
              <div className="col-span-12 sm:col-span-6">
                <Autocomplete
                  size="sm"
                  label="Comuna"
                  options={availableComunas}
                  value={formData.comuna}
                  onChange={(newValue) => {
                    if (newValue) handleComunaChange(newValue);
                  }}
                  disableClearable
                  helperText={`${availableComunas.length} comunas en esta región (escribe para buscar)`}
                />
              </div>

              {/* Tipo Propiedad */}
              <div className="col-span-12 sm:col-span-6">
                <Select
                  label="Tipo de Propiedad"
                  size="sm"
                  value={formData.tipo_propiedad}
                  onChange={(e) => handleChange("tipo_propiedad", e.target.value)}
                >
                  <option value="Departamento">Departamento</option>
                  <option value="Casa">Casa</option>
                </Select>
              </div>

              {/* Monto de Arriendo */}
              <div className="col-span-12 sm:col-span-6">
                <TextField
                  label="Monto del Arriendo (CLP)"
                  type="number"
                  size="sm"
                  value={formData.monto_arriendo_clp}
                  onChange={(e) => handleChange("monto_arriendo_clp", Number(e.target.value))}
                  startAdornment={<span className="text-sm font-semibold">$</span>}
                />
              </div>

              {/* Sueldo Líquido */}
              <div className="col-span-12 sm:col-span-6">
                <TextField
                  label="Sueldo Líquido Arrendatario (CLP)"
                  type="number"
                  size="sm"
                  value={formData.sueldo_liquido_clp}
                  onChange={(e) => handleChange("sueldo_liquido_clp", Number(e.target.value))}
                  startAdornment={<span className="text-sm font-semibold">$</span>}
                  helperText={
                    <span className={Number(currentRatio) > 33 ? "text-red-600 dark:text-red-400" : undefined}>
                      Ratio Arriendo/Sueldo: <strong>{currentRatio}%</strong> (Máx recomendado 30-33%)
                    </span>
                  }
                />
              </div>

              {/* Duración Contrato */}
              <div className="col-span-12 sm:col-span-4">
                <Select
                  label="Duración Contrato"
                  size="sm"
                  value={formData.duracion_meses}
                  onChange={(e) => handleChange("duracion_meses", Number(e.target.value))}
                >
                  <option value={6}>6 Meses</option>
                  <option value={12}>12 Meses (Estándar)</option>
                  <option value={24}>24 Meses</option>
                  <option value={36}>36 Meses</option>
                </Select>
              </div>

              {/* Edad */}
              <div className="col-span-12 sm:col-span-4">
                <TextField
                  label="Edad del Arrendatario"
                  type="number"
                  size="sm"
                  value={formData.edad_arrendatario}
                  onChange={(e) => handleChange("edad_arrendatario", Number(e.target.value))}
                />
              </div>

              {/* Antigüedad Laboral */}
              <div className="col-span-12 sm:col-span-4">
                <TextField
                  label="Antigüedad Laboral (Meses)"
                  type="number"
                  size="sm"
                  value={formData.antiguedad_laboral_meses}
                  onChange={(e) => handleChange("antiguedad_laboral_meses", Number(e.target.value))}
                />
              </div>

              <div className="col-span-12">
                <Divider className="my-1" />
                <h3 className="mt-4 text-sm font-bold text-blue-700 dark:text-blue-400">
                  Comportamiento e Historial Financiero
                </h3>
              </div>

              {/* Morosidad Previa DICOM */}
              <div className="col-span-12 sm:col-span-6">
                <Switch
                  color="danger"
                  checked={formData.morosidad_previa_dicom === 1}
                  onChange={(e) => handleChange("morosidad_previa_dicom", e.target.checked ? 1 : 0)}
                  label="Morosidad Previa en DICOM"
                  description={
                    formData.morosidad_previa_dicom === 1
                      ? "Registra antecedentes en Boletín Comercial"
                      : "Historial comercial limpio"
                  }
                />
              </div>

              {/* Atrasos últimos 6 meses */}
              <div className="col-span-12 sm:col-span-6">
                <Slider
                  label="Atrasos de pago en últimos 6 meses"
                  valueLabel={`${formData.atrasos_ultimos_6m} cuota(s)`}
                  value={formData.atrasos_ultimos_6m}
                  min={0}
                  max={6}
                  step={1}
                  marks={[0, 1, 2, 3, 4, 5, 6].map((v) => ({ value: v, label: v }))}
                  onChange={(val) => handleChange("atrasos_ultimos_6m", val)}
                  color={formData.atrasos_ultimos_6m > 1 ? "danger" : "primary"}
                />
              </div>

              {/* Días de atraso promedio */}
              <div className="col-span-12">
                <Slider
                  label="Días promedio de retraso al pagar"
                  valueLabel={`${formData.dias_atraso_promedio} días`}
                  value={formData.dias_atraso_promedio}
                  min={0}
                  max={30}
                  step={0.5}
                  onChange={(val) => handleChange("dias_atraso_promedio", val)}
                  color={formData.dias_atraso_promedio > 10 ? "danger" : "primary"}
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <Button
                size="lg"
                startIcon={<AutoFixHighIcon />}
                loading={loading}
                onClick={() => handlePredict()}
                className="px-8"
              >
                {loading ? "Calculando..." : "Evaluar Riesgo con IA"}
              </Button>
            </div>
          </Card>
        </div>

        {/* Columna Derecha: Tarjeta de Resultados */}
        <div className="col-span-12 lg:col-span-5">
          {result && riskTone ? (
            <Card className={cn("border-2 p-6 shadow-lg", riskTone.border)}>
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Resultado del Scoring IA
                </h2>
                <Chip
                  size="md"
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
                />
              </div>

              {/* Score y Probabilidad */}
              <div className="mb-5 rounded-xl bg-slate-50 px-6 py-4 text-center dark:bg-slate-800/50">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Puntaje de Confiabilidad (0 a 100)
                </p>
                <p className={cn("text-6xl font-black tracking-tight", riskTone.text)}>
                  {result.risk_score}
                </p>

                <LinearProgress value={result.risk_score} className="my-3 h-2.5" barClassName={riskTone.bar} />

                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Probabilidad estimada de morosidad a 6 meses:{" "}
                  <strong className={result.delinquency_percentage > 35 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>
                    {result.delinquency_percentage}%
                  </strong>
                </p>
              </div>

              {/* Recomendación Operativa */}
              <div className="mb-5">
                <h3 className="mb-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  Recomendación para el Corredor:
                </h3>
                <Alert severity={result.risk_color} variant="outlined" className="!bg-white dark:!bg-slate-900">
                  {result.recommendation}
                </Alert>
              </div>

              {/* Factores de Riesgo / Alertas */}
              <div>
                <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">
                  Factores Identificados por el Modelo:
                </h3>
                <ul className="m-0 list-none space-y-2 p-0">
                  {result.risk_factors.map((factor, idx) => {
                    const style = factorStyles[factor.severity as keyof typeof factorStyles] ?? factorStyles.low;
                    return (
                      <li key={idx} className={cn("flex items-center gap-2.5 rounded-lg border px-3 py-2.5", style.box)}>
                        {style.icon}
                        <span className="text-sm text-slate-800 dark:text-slate-200">{factor.message}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <Divider className="my-4" />

              {/* Metadatos adicionales */}
              <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Carga financiera: <strong>{result.ratio_percentage}%</strong>
                </span>
                <span>
                  Antigüedad: <strong>{result.evaluated_features.antiguedad_laboral_meses} meses</strong>
                </span>
                <span>
                  DICOM: <strong>{result.evaluated_features.morosidad_previa_dicom ? "Sí" : "No"}</strong>
                </span>
              </div>
            </Card>
          ) : (
            <Card className="p-8 text-center">
              <SpeedIcon className="mx-auto mb-2 h-16 w-16 text-slate-300 dark:text-slate-600" />
              <h2 className="text-lg font-semibold text-slate-600 dark:text-slate-300">
                Listo para evaluar
              </h2>
              <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">
                Ajusta los parámetros o selecciona un perfil predefinido y haz clic en "Evaluar Riesgo con IA".
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
