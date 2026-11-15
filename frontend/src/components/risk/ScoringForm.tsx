import React from "react";
import { MoneyField, RiskScale, Select, TextField, cn } from "../ui";
import type { ScoringInput, ScoringResult } from "../../types/api";
import type { RegionItem } from "../../services/scoringService";

/** Valores de partida del formulario de riesgo (los del simulador anterior). */
export const EMPTY_SCORING_INPUT: ScoringInput = {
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

const DURATIONS = [6, 12, 18, 24, 36];

const percent = (value: number) => `${value.toLocaleString("es-CL", { maximumFractionDigits: 1 })} %`;

/**
 * Datos del arriendo y del postulante con los campos de ScoringInput (Riesgo y el panel de riesgo
 * del nuevo contrato). Los nombres deben coincidir con ml/serializers.py.
 */
export function ScoringFields({
  input,
  setInput,
  regions,
}: {
  input: ScoringInput;
  setInput: React.Dispatch<React.SetStateAction<ScoringInput>>;
  regions: RegionItem[];
}) {
  const set = <K extends keyof ScoringInput>(key: K, value: ScoringInput[K]) =>
    setInput((current) => ({ ...current, [key]: value }));
  const comunas = regions.find((r) => r.name === input.region)?.comunas ?? [];
  // Un contrato puede durar algo que no está en la lista (p. ej. 3 meses): se agrega.
  const durations = DURATIONS.includes(input.duracion_meses)
    ? DURATIONS
    : [...DURATIONS, input.duracion_meses].sort((a, b) => a - b);

  return (
    <>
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
            {durations.map((m) => (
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
          <NumberInput label="Edad" value={input.edad_arrendatario} min={18} max={99} onChange={(v) => set("edad_arrendatario", v)} />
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

/** Resultado del modelo: nivel, puntaje, probabilidad, carga del arriendo, factores y recomendación. */
export function RiskResult({ output: r }: { output: ScoringResult }) {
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
