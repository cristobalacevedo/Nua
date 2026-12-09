import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { InstallmentGrid } from "../Installments";
import { paymentStatus } from "../../../utils/installments";

describe("RF05 RF07 paymentStatus", () => {
  const hoy = "2026-11-09";
  it("distingue pagada a tiempo, con atraso, impaga y por vencer", () => {
    expect(paymentStatus({ due_date: "2026-10-03", payment_date: "2026-10-03" }, hoy)).toBe("ok");
    expect(paymentStatus({ due_date: "2026-10-03", payment_date: "2026-10-01" }, hoy)).toBe("ok");
    expect(paymentStatus({ due_date: "2026-10-03", payment_date: "2026-10-12" }, hoy)).toBe("late");
    expect(paymentStatus({ due_date: "2026-11-03", payment_date: null }, hoy)).toBe("overdue");
    // La que vence hoy todavía está por vencer.
    expect(paymentStatus({ due_date: "2026-11-09", payment_date: null }, hoy)).toBe("pending");
    expect(paymentStatus({ due_date: "2026-12-03", payment_date: null }, hoy)).toBe("pending");
  });
});

describe("RF05 RF07 InstallmentGrid", () => {
  it("describe cada cuota para lectores de pantalla y muestra sus etiquetas", () => {
    render(
      <InstallmentGrid
        aria-label="Cuotas del contrato"
        items={[
          { key: 1, status: "ok", label: "Abr", description: "Cuota 1, 3 abr 2026" },
          { key: 2, status: "late", label: "May", description: "Cuota 2, 3 may 2026" },
          { key: 3, status: "overdue", label: "Jun", description: "Cuota 3, 3 jun 2026" },
          { key: 4, status: "pending", label: "Jul", description: "Cuota 4, 3 jul 2026" },
        ]}
      />,
    );
    const lista = screen.getByRole("list", { name: "Cuotas del contrato" });
    expect(lista.querySelectorAll("li")).toHaveLength(4);
    expect(screen.getByLabelText("Cuota 1, 3 abr 2026: pagada a tiempo")).toBeInTheDocument();
    expect(screen.getByLabelText("Cuota 2, 3 may 2026: pagada con atraso")).toBeInTheDocument();
    expect(screen.getByLabelText("Cuota 3, 3 jun 2026: impaga")).toBeInTheDocument();
    expect(screen.getByLabelText("Cuota 4, 3 jul 2026: por vencer")).toBeInTheDocument();
    expect(screen.getByText("Jun")).toBeInTheDocument();
  });
});
