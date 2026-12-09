import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { CashflowBars } from "./CashflowBars";

const periods = ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const months = (expected: number[], collected: number[]) =>
  periods.map((period, i) => ({ period, month: "x", expected: expected[i], collected: collected[i] }));

describe("RF13 Últimos 12 meses", () => {
  it("resume la tasa de los meses cerrados y el crecimiento de la cartera", () => {
    const expected = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 200].map((n) => n * 10_000);
    const collected = [100, 90, 100, 100, 100, 100, 100, 100, 100, 100, 100, 50].map((n) => n * 10_000);
    render(<CashflowBars months={months(expected, collected)} />);
    expect(screen.getByRole("img", { name: /de diciembre de 2025 a noviembre de 2026/ })).toBeInTheDocument();
    expect(screen.getByText(/Entre diciembre y octubre/).closest("figcaption")).toHaveTextContent(
      "Entre diciembre y octubre se recaudó el 99,1 % de lo esperado; la cartera pasó de $1.000.000 a $2.000.000 al mes. Noviembre va en curso.",
    );
  });

  it("si la cartera partió hace poco, cuenta desde el primer mes con cuotas", () => {
    const expected = [0, 0, 0, 0, 0, 0, 0, 0, 0, 60_000, 450_000, 450_000];
    render(<CashflowBars months={months(expected, [0, 0, 0, 0, 0, 0, 0, 0, 510_000, 0, 0, 0])} />);
    expect(screen.getByText(/Entre diciembre y octubre/).closest("figcaption")).toHaveTextContent(
      "se recaudó todo lo esperado; desde septiembre, la cartera pasó de $60.000 a $450.000 al mes.",
    );
  });
});
