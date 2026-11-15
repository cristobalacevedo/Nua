import React from "react";
import { Link } from "react-router-dom";
import { LoadingBlock, RiskScale, cn, linkClasses } from "../ui";
import { useRiskAssessments } from "../../hooks/useRisk";
import { useHasRisk } from "../../hooks/useMe";
import { formatMediumDate } from "../../utils/dates";
import type { PublicId } from "../../types/api";

/**
 * "Riesgo de atraso" en las fichas (B7): la evaluación guardada del contrato o, si no tiene, la
 * última del arrendatario. Sin evaluaciones, invita a evaluar en la página Riesgo.
 */
type RiskSectionProps = { rentalId?: PublicId | null; personId: PublicId | null };

/** Sin Riesgo en el plan de la corredora, la sección no aparece (plan de la consola, 4.6). */
export function RiskSection(props: RiskSectionProps) {
  return useHasRisk() ? <RiskSectionContent {...props} /> : null;
}

function RiskSectionContent({ rentalId = null, personId }: RiskSectionProps) {
  const byRental = useRiskAssessments({ rental: rentalId });
  const needsPerson = rentalId == null || (byRental.isSuccess && byRental.data.length === 0);
  const byPerson = useRiskAssessments({ person: needsPerson ? personId : null });
  const assessment = byRental.data?.[0] ?? byPerson.data?.[0] ?? null;
  const loading = byRental.isLoading || (needsPerson && byPerson.isLoading);
  const evaluate = `/dashboard/riesgo${personId != null ? `?arrendatario=${personId}` : ""}`;

  return (
    <section aria-label="Riesgo de atraso">
      <div className="mt-10 flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-medium">Riesgo de atraso</h3>
        <Link to={evaluate} className={cn(linkClasses, "tactil text-xs text-tinta-2")}>
          {assessment ? "Evaluar de nuevo" : "Evaluar riesgo"}
        </Link>
      </div>
      {loading ? (
        <LoadingBlock />
      ) : !assessment ? (
        <p className="mt-3 text-sm text-tinta-3">Sin evaluación guardada.</p>
      ) : (
        <>
          <p className="mt-2 flex items-baseline gap-3">
            <span className={cn("text-4xl font-light tracking-[-0.02em]", assessment.level === "Alto" && "text-ladrillo")}>
              {assessment.level}
            </span>
            <span className="text-sm text-tinta-3">
              puntaje <span className="cifra">{Math.round(assessment.score)}</span> de 100
            </span>
          </p>
          <RiskScale className="mt-4" score={assessment.score} />
          <ul className="mt-5 space-y-2 text-sm text-tinta-2">
            {assessment.factors.map((factor, i) => (
              <li key={i} className="flex gap-2">
                <span className={factor.severity === "high" ? "text-ladrillo" : "text-tinta-3"} aria-hidden="true">
                  —
                </span>
                <span>{factor.message}</span>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-xs leading-relaxed text-tinta-3">
            Evaluado el {formatMediumDate(assessment.created_at.slice(0, 10))}
            {assessment.rental == null && rentalId != null ? ", antes de este contrato," : ""} con el modelo{" "}
            <span className="cifra">{assessment.model_version}</span>. El puntaje va de 0 a 100 y más alto significa menos riesgo.
            Sirve para apoyar la decisión, no para tomarla.
          </p>
        </>
      )}
    </section>
  );
}
