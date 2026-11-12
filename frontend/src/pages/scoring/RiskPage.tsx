import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Highlight,
  MoneyField,
  PageIntro,
  RiskScale,
  SectionHeader,
  Select,
  TextField,
  cn,
  linkClasses,
  useToast,
} from "../../components/ui";
import { usePredict, useSaveAssessment, useScoringOptions } from "../../hooks/useRisk";
import { useMe } from "../../hooks/useMe";
import { useUrlState } from "../../hooks/useUrlState";
import { api } from "../../utils/api";
import { apiErrorMessage } from "../../utils/apiErrors";
import { formatAddress } from "../../utils/formatters";
import type { Paginated, Person, ScoringInput, ScoringResult, TenantSummary } from "../../types/api";

/** Ejemplos con los perfiles de /api/scoring/options/ (mismos datos que el simulador anterior). */
const EXAMPLES: { key: string; label: string }[] = [
  { key: "solvente", label: "sólido" },
  { key: "medio", label: "ajustado" },
  { key: "riesgoso", label: "riesgoso" },
];

const EMPTY: ScoringInput = {
  region: "Región Metropolitana de Santiago",
  comuna: "Santiago",
  tipo_propiedad: "Departamento",
  monto_arriendo_clp: 0,
  sueldo_liquido_clp: 0,
  duracion_meses: 12,
  edad_arrendatario: 30,
  antiguedad_laboral_meses: 12,
  morosidad_previa_dicom: 0,
  atrasos_ultimos_6m: 0,
  dias_atraso_promedio: 0,
};

const percent = (value: number) => `${value.toLocaleString("es-CL", { maximumFractionDigits: 1 })} %`;

/**
 * Riesgo con el diseño "Libro" (anexos/mockup/libro/riesgo.html): datos del arriendo y del
 * postulante con los campos de ScoringInput, resultado del modelo con nivel, puntaje, probabilidad,
 * carga del arriendo, factores y recomendación, y (B7) guardar la evaluación en la ficha de un
 * arrendatario (?arrendatario=ID lo deja elegido).
 */
/** Sin Riesgo en el plan, la página lo explica (y "Riesgo" tampoco aparece en el menú). */
export default function RiskPage(): React.ReactElement {
  const { data: me } = useMe();
  if (me && me.organization?.features?.risk === false) return <RiskNotIncluded plan={me.organization.subscription?.plan.name ?? null} />;
  return <RiskEvaluator />;
}

function RiskNotIncluded({ plan }: { plan: string | null }) {
  return (
    <PageIntro eyebrow="Evaluación de postulantes" title="Riesgo" titleId="t-riesgo">
      Riesgo no está incluido en tu plan{plan ? ` ${plan}` : ""}. Escribe a Nua para cambiar a un plan que incluya la
      estimación de riesgo de atraso.
    </PageIntro>
  );
}

function RiskEvaluator(): React.ReactElement {
  const options = useScoringOptions();
  const predict = usePredict();
  const [input, setInput] = useState<ScoringInput>(EMPTY);
  const [result, setResult] = useState<{ input: ScoringInput; output: ScoringResult } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Al cargar las opciones se parte con el ejemplo "sólido", como el simulador anterior.
  useEffect(() => {
    const preset = options.data?.presets?.solvente;
    if (preset) loadExample("solvente");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.data]);

  const loadExample = (key: string) => {
    const preset = options.data?.presets?.[key];
    if (!preset) return;
    const { nombre: _name, ...values } = preset;
    setInput({ ...EMPTY, ...values });
    setError(null);
  };

  const set = <K extends keyof ScoringInput>(key: K, value: ScoringInput[K]) =>
    setInput((current) => ({ ...current, [key]: value }));
  const regions = options.data?.regiones ?? [];
  const comunas = regions.find((r) => r.name === input.region)?.comunas ?? [];

  const evaluate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!input.monto_arriendo_clp || !input.sueldo_liquido_clp) {
      setError("Falta el arriendo o el sueldo.");
      return;
    }
    try {
      const output = await predict.mutateAsync(input);
      setResult({ input, output });
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo evaluar. Revisa los datos e intenta de nuevo."));
    }
  };

  return (
    <>
      <PageIntro eyebrow="Evaluación de postulantes" title="Riesgo" titleId="t-riesgo">
        Antes de firmar, estima qué tan probable es que un postulante se atrase. El modelo usa los datos del arriendo y del
        postulante; <Highlight>sirve para apoyar la decisión, no para tomarla.</Highlight>
      </PageIntro>

      <div className="mt-14 grid gap-x-12 gap-y-14 lg:grid-cols-12">
        <section className="lg:col-span-7" aria-labelledby="t-datos">
          <SectionHeader
            id="t-datos"
            title="Datos"
            aside={
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-tinta-3">
                Ejemplos:
                {EXAMPLES.map((e) => (
                  <button
                    key={e.key}
                    type="button"
                    className={cn(linkClasses, "tactil text-tinta-2")}
                    onClick={() => loadExample(e.key)}
                  >
                    {e.label}
                  </button>
                ))}
              </span>
            }
          />
          <form className="mt-6 space-y-10" noValidate onSubmit={evaluate}>
            <fieldset className="space-y-5">
              <legend className="mb-4 text-sm font-medium">El arriendo</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  label="Región"
                  value={input.region ?? ""}
                  onChange={(e) => {
                    const region = regions.find((r) => r.name === e.target.value);
                    setInput((current) => ({ ...current, region: e.target.value, comuna: region?.comunas[0] ?? "" }));
                  }}
                >
                  {regions.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </Select>
                <Select label="Comuna" value={input.comuna} onChange={(e) => set("comuna", e.target.value)}>
                  {comunas.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Select
                  label="Tipo de propiedad"
                  value={input.tipo_propiedad}
                  onChange={(e) => set("tipo_propiedad", e.target.value as ScoringInput["tipo_propiedad"])}
                >
                  <option value="Departamento">Departamento</option>
                  <option value="Casa">Casa</option>
                </Select>
                <MoneyField
                  label="Arriendo mensual"
                  value={input.monto_arriendo_clp || null}
                  onChange={(v) => set("monto_arriendo_clp", v ?? 0)}
                />
                <Select
                  label="Duración del contrato"
                  value={input.duracion_meses}
                  onChange={(e) => set("duracion_meses", Number(e.target.value))}
                >
                  {[6, 12, 18, 24, 36].map((m) => (
                    <option key={m} value={m}>
                      {m} meses
                    </option>
                  ))}
                </Select>
              </div>
            </fieldset>
            <fieldset className="space-y-5">
              <legend className="mb-4 text-sm font-medium">El postulante</legend>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <MoneyField
                  label="Sueldo líquido"
                  value={input.sueldo_liquido_clp || null}
                  onChange={(v) => set("sueldo_liquido_clp", v ?? 0)}
                />
                <NumberInput
                  label="Edad"
                  value={input.edad_arrendatario}
                  min={18}
                  max={99}
                  onChange={(v) => set("edad_arrendatario", v)}
                />
                <NumberInput
                  label="Meses en su empleo"
                  value={input.antiguedad_laboral_meses}
                  min={0}
                  onChange={(v) => set("antiguedad_laboral_meses", v)}
                />
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <fieldset>
                  <legend className="mb-1.5 text-xs text-tinta-3">Morosidad en DICOM</legend>
                  <div className="flex h-10 items-center gap-5 text-sm">
                    {[
                      [0, "No"],
                      [1, "Sí"],
                    ].map(([value, label]) => (
                      <label key={value} className="tactil flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="morosidad_previa_dicom"
                          className="h-4 w-4 accent-acento"
                          checked={input.morosidad_previa_dicom === value}
                          onChange={() => set("morosidad_previa_dicom", value as number)}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <NumberInput
                  label="Cuotas con atraso (6 meses)"
                  value={input.atrasos_ultimos_6m}
                  min={0}
                  max={6}
                  onChange={(v) => set("atrasos_ultimos_6m", v)}
                />
                <NumberInput
                  label="Días promedio de atraso"
                  value={input.dias_atraso_promedio}
                  min={0}
                  step={0.5}
                  onChange={(v) => set("dias_atraso_promedio", v)}
                />
              </div>
              <p className="text-xs text-tinta-3">
                El historial de atrasos es el del postulante en arriendos anteriores. Si no tiene historial, deja 0.
              </p>
            </fieldset>
            {error ? <Alert severity="error">{error}</Alert> : null}
            <div className="flex items-center gap-4">
              <Button type="submit" loading={predict.isPending} disabled={options.isLoading}>
                Evaluar
              </Button>
              {options.isError ? (
                <span className="text-sm text-ladrillo">No se pudieron cargar las regiones y comunas del modelo.</span>
              ) : null}
            </div>
          </form>
        </section>

        <section className="lg:col-span-5" aria-labelledby="t-resultado">
          <div className="lg:sticky lg:top-8">
            <SectionHeader
              id="t-resultado"
              title="Resultado"
              aside={result ? <span className="text-xs text-tinta-3">modelo de morosidad</span> : null}
            />
            {result ? (
              <>
                <Result output={result.output} />
                <SaveAssessment input={result.input} />
              </>
            ) : (
              <p className="mt-4 text-sm text-tinta-3">Completa los datos y presiona Evaluar.</p>
            )}
          </div>
        </section>
      </div>
    </>
  );
}

function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  step,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <TextField
      label={label}
      type="number"
      className="cifra"
      min={min}
      max={max}
      step={step}
      value={Number.isNaN(value) ? "" : value}
      onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
    />
  );
}

function Result({ output: r }: { output: ScoringResult }) {
  const high = r.risk_level === "Alto";
  const ratio = r.ratio_arriendo_sueldo * 100;
  const pos = (v: number) => `${(Math.min(v, 60) / 60) * 100}%`;
  return (
    <div aria-live="polite">
      <p className="mt-4 flex items-baseline gap-3">
        <span className={cn("text-6xl font-light tracking-[-0.03em]", high && "text-ladrillo")}>{r.risk_level}</span>
        <span className="text-sm text-tinta-3">
          puntaje <span className="cifra">{Math.round(r.risk_score)}</span> de 100
        </span>
      </p>
      <p className="mt-2 text-sm text-tinta-2">
        Probabilidad estimada de atraso:{" "}
        <span className="cifra text-tinta">{percent(Math.round(r.delinquency_probability * 100))}</span>
      </p>
      <RiskScale className="mt-5" score={r.risk_score} />

      <div className="mt-10 flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-medium">Carga del arriendo</h3>
        <span className={cn("cifra", ratio > 40 && "text-ladrillo")}>{percent(ratio)}</span>
      </div>
      <p className="mt-1 text-sm text-tinta-3">del sueldo líquido. Lo recomendable es hasta 30 %.</p>
      <div className="relative mt-4 h-4" aria-hidden="true">
        <span className="absolute inset-x-0 top-1/2 h-px bg-linea" />
        <span
          className={cn("absolute left-0 top-1/2 h-[3px] -translate-y-1/2", ratio > 40 ? "bg-ladrillo" : "bg-tinta-2")}
          style={{ width: pos(ratio) }}
        />
        <span className="absolute top-0 h-4 w-px bg-tinta-3" style={{ left: pos(30) }} />
        <span className="absolute top-0 h-4 w-px bg-ladrillo/60" style={{ left: pos(40) }} />
      </div>
      <div className="relative mt-1 h-4 text-[11px] text-tinta-3" aria-hidden="true">
        <span className="absolute -translate-x-1/2" style={{ left: pos(30) }}>
          30 %
        </span>
        <span className="absolute -translate-x-1/2 text-ladrillo" style={{ left: pos(40) }}>
          40 %
        </span>
      </div>

      <h3 className="mt-10 text-lg font-medium">Factores</h3>
      <ul className="mt-3 space-y-2 text-sm text-tinta-2">
        {r.risk_factors.map((factor, i) => (
          <li key={i} className="flex gap-2">
            <span className={factor.severity === "high" ? "text-ladrillo" : "text-tinta-3"} aria-hidden="true">
              —
            </span>
            <span>{factor.message}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-10 text-lg font-medium">Recomendación</h3>
      <p className="mt-3 text-sm leading-relaxed text-tinta-2">{r.recommendation}</p>
      <p className="mt-10 border-t border-linea pt-4 text-xs leading-relaxed text-tinta-3">
        El modelo se entrenó con datos sintéticos y todavía no alcanza la precisión comprometida. Úsalo como una señal más junto a
        la liquidación de sueldo, las referencias y el informe comercial.
      </p>
    </div>
  );
}

/** B7: guardar la evaluación en la ficha de un arrendatario (y de su contrato vigente). */
function SaveAssessment({ input }: { input: ScoringInput }) {
  const [tenantParam] = useUrlState("arrendatario", "");
  const tenants = useQuery({
    queryKey: ["tenants-all"],
    queryFn: async () => (await api.get<Paginated<Person>>("api/tenants/", { params: { page_size: 1000 } })).data.results,
  });
  const save = useSaveAssessment();
  const toast = useToast();
  const [tenantId, setTenantId] = useState<number | null>(/^\d+$/.test(tenantParam) ? Number(tenantParam) : null);
  const [withRental, setWithRental] = useState(true);
  const list = tenants.data ?? [];
  const tenant = list.find((t) => t.id === tenantId) ?? null;
  const activeRental = (tenant?.summary as TenantSummary | null)?.active_rental ?? null;

  const submit = async () => {
    if (!tenant) return;
    try {
      await save.mutateAsync({ inputs: input, person: tenant.id, rental: withRental && activeRental ? activeRental.id : null });
      toast.show(`Evaluación guardada en la ficha de ${tenant.name} ${tenant.surname}.`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo guardar la evaluación."), { tone: "signal" });
    }
  };

  return (
    <div className="mt-10 border-t border-acento-vivo pt-3">
      <h3 className="text-lg font-medium">Guardar en una ficha</h3>
      <p className="mt-1 text-sm text-tinta-3">
        Queda en la ficha del arrendatario y, si se elige, en la de su contrato; al crear un contrato para él se asocia sola.
      </p>
      <div className="mt-4 space-y-4">
        <Autocomplete<Person>
          label="Arrendatario"
          options={list}
          loading={tenants.isLoading}
          value={tenant}
          getOptionLabel={(t) => `${t.name} ${t.surname} · ${t.rut}`}
          getOptionKey={(t) => t.id}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          noOptionsText="No hay arrendatarios."
          onChange={(t) => setTenantId(t?.id ?? null)}
          helperText={
            <>
              ¿Todavía no está registrado?{" "}
              <Link to="/dashboard/personas?tipo=arrendatarios&nuevo=arrendatario" className={linkClasses}>
                Crear arrendatario
              </Link>
            </>
          }
        />
        {activeRental ? (
          <Checkbox
            label={`También en su contrato vigente (${formatAddress(activeRental.property)})`}
            checked={withRental}
            onChange={(e) => setWithRental(e.target.checked)}
          />
        ) : null}
        <Button variant="outline" color="neutral" onClick={submit} disabled={!tenant} loading={save.isPending}>
          Guardar evaluación
        </Button>
      </div>
    </div>
  );
}
