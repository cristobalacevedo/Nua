import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FilterTabs } from "../FilterTabs";

const opciones = [
  { value: "vigentes", label: "Vigentes", count: 21 },
  { value: "terminar", label: "Por terminar", count: 2 },
  { value: "todos", label: "Todos" },
] as const;

describe("RNF07 FilterTabs", () => {
  it("es un grupo con nombre y marca el filtro activo con aria-pressed", () => {
    render(<FilterTabs aria-label="Filtrar contratos" options={[...opciones]} value="vigentes" onChange={() => {}} />);
    expect(screen.getByRole("group", { name: "Filtrar contratos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vigentes 21" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Por terminar 2" })).toHaveAttribute("aria-pressed", "false");
    // Sin conteo, solo la etiqueta.
    expect(screen.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "false");
  });

  it("avisa el filtro elegido", async () => {
    const onChange = vi.fn();
    render(<FilterTabs aria-label="Filtrar contratos" options={[...opciones]} value="vigentes" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Por terminar 2" }));
    expect(onChange).toHaveBeenCalledWith("terminar");
  });
});
