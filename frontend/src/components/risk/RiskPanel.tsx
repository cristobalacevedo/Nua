import React, { useEffect, useId, useState } from "react";
import { Alert, Button, SidePanel, useToast } from "../ui";
import { EMPTY_SCORING_INPUT, RiskResult, ScoringFields } from "./ScoringForm";
import { usePredict, useSaveAssessment, useScoringOptions } from "../../hooks/useRisk";
import { apiErrorMessage } from "../../utils/apiErrors";
import { scoringInputError } from "../../utils/scoring";
import { scrollToSection } from "../../utils/motion";
import type { Person, Property, PublicId, ScoringInput, ScoringResult } from "../../types/api";
import type { RegionItem } from "../../services/scoringService";

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Lo que el contrato ya sabe del arriendo: monto, duración y la comuna y el tipo de la propiedad. */
export function contractScoringInput(
  { property, rent, durationMonths }: { property: Property | null; rent: number | null; durationMonths: number },
  regions: RegionItem[],
): { values: Partial<ScoringInput>; comunaMissing: boolean } {
  const values: Partial<ScoringInput> = { duracion_meses: durationMonths };
  if (rent) values.monto_arriendo_clp = rent;
  let comunaMissing = false;
  if (property) {
    const town = normalize(property.town_name ?? "");
    const region = regions.find((r) => r.comunas.some((c) => normalize(c) === town));
    if (region) {
      values.region = region.name;
      values.comuna = region.comunas.find((c) => normalize(c) === town);
    } else comunaMissing = regions.length > 0 && town !== "";
    const type = normalize(property.property_type_name ?? "");
    if (type.includes("casa")) values.tipo_propiedad = "Casa";
    else if (type.includes("depart")) values.tipo_propiedad = "Departamento";
  }
  return { values, comunaMissing };
}

interface RiskPanelProps {
  open: boolean;
  onClose: () => void;
  /** Arrendatario elegido en el contrato: la evaluación se guarda en su ficha. */
  tenant: Person | null;
  property: Property | null;
  rent: number | null;
  durationMonths: number;
}

/**
 * Evaluar el riesgo del postulante encima del nuevo contrato, sin perder lo escrito en él. Parte con
 * los datos del contrato; lo del postulante se mantiene al cerrar y volver a abrir (mientras el
 * contrato siga abierto). Guardada en la ficha del arrendatario, se asocia al contrato al crearlo.
 */
export function RiskPanel({ open, onClose, tenant, property, rent, durationMonths }: RiskPanelProps) {
  const options = useScoringOptions(open);
  const predict = usePredict();
  const save = useSaveAssessment();
  const toast = useToast();
  const resultId = useId();
  const [input, setInput] = useState<ScoringInput>(EMPTY_SCORING_INPUT);
  const [result, setResult] = useState<{ input: ScoringInput; output: ScoringResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedFor, setSavedFor] = useState<PublicId | null>(null);
  const regions = options.data?.regiones ?? [];
  const contract = contractScoringInput({ property, rent, durationMonths }, regions);

  // Al abrir (y cuando llegan las comunas del modelo) lo del contrato pisa lo del arriendo.
  useEffect(() => {
    if (open) setInput((current) => ({ ...current, ...contract.values }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, regions.length]);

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
      setSavedFor(null);
      requestAnimationFrame(() => scrollToSection(resultId));
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo evaluar. Revisa los datos e intenta de nuevo."));
    }
  };

  const saveToTenant = async () => {
    if (!result || !tenant) return;
    try {
      await save.mutateAsync({ inputs: result.input, person: tenant.id, rental: null });
      setSavedFor(tenant.id);
      toast.show(`Evaluación guardada en la ficha de ${tenant.name} ${tenant.surname}. Se asocia al contrato al crearlo.`);
    } catch (err) {
      toast.show(apiErrorMessage(err, "No se pudo guardar la evaluación."), { tone: "signal" });
    }
  };

  const tenantName = tenant ? `${tenant.name} ${tenant.surname}`.trim() : null;

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      width="wide"
      disableDismiss={predict.isPending || save.isPending}
      label="Riesgo"
      title="Evaluar el riesgo"
      subtitle={tenantName ? `De ${tenantName}, con los datos del contrato.` : "Con los datos del contrato."}
      footer={
        <>
          <Button type="submit" form="form-riesgo-contrato" loading={predict.isPending} disabled={options.isLoading}>
            Evaluar
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={predict.isPending || save.isPending}>
            Volver al contrato
          </Button>
        </>
      }
    >
      <form id="form-riesgo-contrato" className="mt-8 space-y-10" noValidate onSubmit={evaluate}>
        <ScoringFields input={input} setInput={setInput} regions={regions} />
        {contract.comunaMissing && property ? (
          <p className="-mt-6 text-xs text-tinta-3">
            {property.town_name} no está entre las comunas del modelo: elige la más parecida.
          </p>
        ) : null}
        {error ? <Alert severity="error">{error}</Alert> : null}
        {options.isError ? (
          <Alert severity="error">No se pudieron cargar las regiones y comunas del modelo.</Alert>
        ) : null}
      </form>

      <section id={resultId} className="mt-12 scroll-mt-4" aria-label="Resultado">
        <h3 className="border-b border-linea pb-2 text-lg font-medium">Resultado</h3>
        {result ? (
          <>
            <RiskResult output={result.output} />
            <div className="mt-8 border-t border-acento-vivo pt-3">
              <h3 className="text-lg font-medium">Guardar en la ficha</h3>
              {tenant ? (
                <>
                  <p className="mt-1 text-sm text-tinta-3">
                    Queda en la ficha de {tenantName} y se asocia sola al contrato cuando lo crees.
                  </p>
                  <Button
                    className="mt-4"
                    variant="outline"
                    color="neutral"
                    onClick={saveToTenant}
                    loading={save.isPending}
                    disabled={savedFor === tenant.id}
                  >
                    {savedFor === tenant.id ? "Guardada en su ficha" : `Guardar en la ficha de ${tenantName}`}
                  </Button>
                </>
              ) : (
                <p className="mt-1 text-sm text-tinta-3">
                  Para guardarla, elige o crea el arrendatario en el contrato y vuelve a «Evaluar su riesgo»: lo que escribiste
                  aquí se mantiene.
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="mt-4 text-sm text-tinta-3">Completa los datos del postulante y presiona Evaluar.</p>
        )}
      </section>
    </SidePanel>
  );
}
