import React from "react";
import { Highlight } from "../ui";
import { MONTHS_ES } from "../../utils/dates";
import { formatMoney } from "../../utils/formatters";
import { capitalize } from "../../utils/text";
import type { DashboardStats } from "../../types/api";

type Month = DashboardStats["cashflow_chart"][number];

const monthName = (period: string) => MONTHS_ES[Number(period.slice(5, 7)) - 1] ?? period;
const monthYear = (period: string) => `${monthName(period)} de ${period.slice(0, 4)}`;
const sum = (months: Month[], key: "expected" | "collected") => months.reduce((total, m) => total + m[key], 0);

/**
 * Últimos 12 meses en barras de CSS: la barra es lo recaudado (por fecha de pago, en el acento) y
 * la raya horizontal lo esperado (por vencimiento). En el mes en curso, lo que falta va punteado.
 */
export function CashflowBars({ months }: { months: Month[] }) {
  if (!months.length) return null;
  const top = Math.max(1, ...months.map((m) => Math.max(m.expected, m.collected))) * 1.06;
  const height = (value: number) => `${((value / top) * 100).toFixed(2)}%`;
  const first = months[0];
  const current = months[months.length - 1];
  const previous = months.slice(0, -1);
  const expectedBefore = sum(previous, "expected");
  const rate = expectedBefore > 0 ? (sum(previous, "collected") / expectedBefore) * 100 : null;
  const lastClosed = previous[previous.length - 1] ?? first;
  // Desde el primer mes con cuotas: si la cartera partió hace poco, no dice "pasó de $0".
  const firstActive = months.find((m) => m.expected > 0) ?? first;

  return (
    <figure className="mt-6">
      <div
        className="flex h-32 items-stretch gap-1 border-b border-linea"
        role="img"
        aria-label={`Recaudado frente a esperado por mes, de ${monthYear(first.period)} a ${monthYear(current.period)}`}
      >
        {months.map((m, i) => {
          const inProgress = i === months.length - 1;
          return (
            <div
              key={m.period}
              className="relative flex-1"
              title={`${capitalize(monthYear(m.period))}: recaudado ${formatMoney(m.collected)} de ${formatMoney(m.expected)}${inProgress ? " (en curso)" : ""}`}
            >
              {m.expected > 0 ? (
                <span className="absolute inset-x-[15%] h-px bg-tinta-3" style={{ bottom: height(m.expected) }} />
              ) : null}
              <span
                className="absolute bottom-0 left-1/2 w-[28%] -translate-x-1/2 bg-acento-vivo"
                style={{ height: height(m.collected) }}
              />
              {inProgress && m.expected > m.collected ? (
                <span
                  className="absolute left-1/2 w-[28%] -translate-x-1/2 border border-b-0 border-dashed border-tinta-3"
                  style={{
                    bottom: height(m.collected),
                    height: height(m.expected - m.collected),
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1 text-[11px] text-tinta-3" aria-hidden="true">
        {months.map((m) => (
          <span key={m.period} className="flex-1 text-center">
            {monthName(m.period).charAt(0).toUpperCase()}
          </span>
        ))}
      </div>
      <figcaption className="mt-5 text-sm leading-relaxed text-tinta-2">
        {rate === null ? (
          <>
            Entre {monthName(first.period)} y {monthName(lastClosed.period)} no vencieron cuotas.
          </>
        ) : (
          <>
            Entre {monthName(first.period)} y {monthName(lastClosed.period)}{" "}
            {rate >= 99.95 ? (
              "se recaudó todo lo esperado"
            ) : (
              <>
                se recaudó el{" "}
                <Highlight>
                  {rate.toLocaleString("es-CL", { maximumFractionDigits: 1 })}
                  &nbsp;%
                </Highlight>{" "}
                de lo esperado
              </>
            )}
            ; {firstActive === first ? "la cartera" : `desde ${monthName(firstActive.period)}, la cartera`} pasó de{" "}
            {formatMoney(firstActive.expected)} a {formatMoney(current.expected)} al mes.
          </>
        )}{" "}
        {capitalize(monthName(current.period))} va en curso.
      </figcaption>
      <div className="mt-3 flex gap-5 text-xs text-tinta-3" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-1 bg-acento-vivo" />
          Recaudado
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-px w-3 bg-tinta-3" />
          Esperado
        </span>
      </div>
    </figure>
  );
}
