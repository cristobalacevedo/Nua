import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Highlight,
  PageIntro,
  SectionHeader,
  cn,
  linkClasses,
  useToast,
} from "../../components/ui";
import { EMPTY_SCORING_INPUT as EMPTY, RiskResult, ScoringFields } from "../../components/risk/ScoringForm";
import { PersonFormPanel } from "../../components/person/PersonFormPanel";
import { usePredict, useSaveAssessment, useScoringOptions } from "../../hooks/useRisk";
import { useCanWrite, useMe } from "../../hooks/useMe";
import { useUrlState } from "../../hooks/useUrlState";
import { api } from "../../utils/api";
import { apiErrorMessage } from "../../utils/apiErrors";
import { scoringInputError } from "../../utils/scoring";
import { formatAddress } from "../../utils/formatters";
import type { Paginated, Person, PublicId, ScoringInput, ScoringResult, TenantSummary } from "../../types/api";
import { parsePublicId } from "../../utils/publicId";

/** Ejemplos con los perfiles de /api/scoring/options/ (mismos datos que el simulador anterior). */
const EXAMPLES: { key: string; label: string }[] = [
  { key: "solvente", label: "sólido" },
  { key: "medio", label: "ajustado" },
  { key: "riesgoso", label: "riesgoso" },
];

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

  const regions = options.data?.regiones ?? [];

  const evaluate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const invalid = scoringInputError(input);
    if (invalid) {
      setError(invalid.message);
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
            <ScoringFields input={input} setInput={setInput} regions={regions} />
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
                <RiskResult output={result.output} />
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

/** B7: guardar la evaluación en la ficha de un arrendatario (y de su contrato vigente). */
function SaveAssessment({ input }: { input: ScoringInput }) {
  const [tenantParam] = useUrlState("arrendatario", "");
  const tenants = useQuery({
    queryKey: ["tenants-all"],
    queryFn: async () => (await api.get<Paginated<Person>>("api/tenants/", { params: { page_size: 1000 } })).data.results,
  });
  const save = useSaveAssessment();
  const toast = useToast();
  const [tenantId, setTenantId] = useState<PublicId | null>(parsePublicId(tenantParam));
  const [withRental, setWithRental] = useState(true);
  // "Crear arrendatario" abre su formulario aquí mismo, sin perder la evaluación.
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Person | null>(null);
  const list =
    created && !tenants.data?.some((t) => t.id === created.id) ? [created, ...(tenants.data ?? [])] : (tenants.data ?? []);
  const tenant = list.find((t) => t.id === tenantId) ?? null;
  const activeRental = (tenant?.summary as TenantSummary | null)?.active_rental ?? null;
  // En solo lectura (Invitado o cuenta suspendida) se calcula, pero no se guarda (DEF-26).
  const { canWrite, reason } = useCanWrite();

  const submit = async () => {
    if (!tenant) return;
    try {
      await save.mutateAsync({ inputs: input, person: tenant.id, rental: withRental && activeRental ? activeRental.id : null });
      toast.show(`Evaluación guardada en la ficha de ${tenant.name} ${tenant.surname}.`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo guardar la evaluación."), { tone: "signal" });
    }
  };

  if (!canWrite)
    return (
      <div className="mt-10 border-t border-acento-vivo pt-3">
        <h3 className="text-lg font-medium">Guardar en una ficha</h3>
        <p className="mt-1 text-sm text-tinta-3">{reason} La evaluación se puede calcular, pero no guardar en una ficha.</p>
      </div>
    );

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
              <button type="button" className={cn(linkClasses, "tactil-sobre")} onClick={() => setCreating(true)}>
                Crear arrendatario
              </button>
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
      <PersonFormPanel
        open={creating}
        kind="arrendatarios"
        subtitle="Al crearlo queda elegido para guardar la evaluación."
        onClose={() => setCreating(false)}
        onSaved={(id, person) => {
          setCreated(person);
          setTenantId(id);
          setCreating(false);
        }}
      />
    </div>
  );
}
