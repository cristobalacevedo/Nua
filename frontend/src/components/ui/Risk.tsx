import { cn } from "./cn";

/*
 * Riesgo de atraso con el estilo del Libro. El backend (ml/services.py) entrega `risk_score`
 * de 0 a 100 (más alto = menos riesgo) y `risk_level` "Bajo" | "Medio" | "Alto" con los cortes
 * 70 y 40. Solo el nivel alto usa ladrillo.
 */

export type RiskLevel = "bajo" | "medio" | "alto";

/** Normaliza el nivel que devuelve la API ("Bajo", "Medio", "Alto"). */
export const toRiskLevel = (level: string): RiskLevel => {
  const l = level.toLowerCase();
  return l === "alto" || l === "medio" ? l : "bajo";
};

/** Nivel según el puntaje, con los mismos cortes que ml/services.py. */
export const riskLevelFromScore = (score: number): RiskLevel => (score >= 70 ? "bajo" : score >= 40 ? "medio" : "alto");

const LABEL: Record<RiskLevel, string> = { bajo: "Bajo", medio: "Medio", alto: "Alto" };
const BARS: Record<RiskLevel, number> = { bajo: 1, medio: 2, alto: 3 };

/** Tres barras crecientes y el nombre del nivel, para tablas. */
export function RiskMeter({ level, showLabel = true, className }: { level: RiskLevel; showLabel?: boolean; className?: string }) {
  const high = level === "alto";
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden="true">
        {["h-[5px]", "h-[8px]", "h-[11px]"].map((h, i) => (
          <span key={h} className={cn("w-[3px]", h, i < BARS[level] ? (high ? "bg-ladrillo" : "bg-tinta-2") : "bg-linea")} />
        ))}
      </span>
      {showLabel ? <span className={high ? "text-ladrillo" : "text-tinta-2"}>{LABEL[level]}</span> : <span className="sr-only">Riesgo {LABEL[level]}</span>}
    </span>
  );
}

/** Escala de 0 a 100 con las zonas Alto (0–40), Medio (40–70) y Bajo (70–100) y la marca del puntaje. */
export function RiskScale({ score, className }: { score: number; className?: string }) {
  const level = riskLevelFromScore(score);
  const clamped = Math.max(0, Math.min(100, score));
  return (
    <div className={className}>
      <div className="relative h-3" role="img" aria-label={`Puntaje ${Math.round(score)} de 100: riesgo ${LABEL[level].toLowerCase()}`}>
        <span className="absolute inset-x-0 top-1/2 h-px bg-linea" />
        <span className="absolute top-0 h-3 w-px bg-linea" style={{ left: "40%" }} />
        <span className="absolute top-0 h-3 w-px bg-linea" style={{ left: "70%" }} />
        <span
          className={cn("absolute -top-1 h-5 w-[3px] -translate-x-1/2", level === "alto" ? "bg-ladrillo" : "bg-tinta")}
          style={{ left: `${clamped}%` }}
        />
      </div>
      <div className="mt-1.5 grid text-[11px] text-tinta-3" style={{ gridTemplateColumns: "40% 30% 30%" }} aria-hidden="true">
        <span>Alto</span>
        <span>Medio</span>
        <span>Bajo</span>
      </div>
    </div>
  );
}
