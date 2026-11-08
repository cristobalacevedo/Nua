import { describe, it, expect } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useUrlState } from "./useUrlState";

function Sonda() {
  const [filtro, setFiltro] = useUrlState("filtro", "todo");
  const location = useLocation();
  return (
    <div>
      <span data-testid="valor">{filtro}</span>
      <span data-testid="url">{location.search}</span>
      <button onClick={() => setFiltro("atrasadas")}>atrasadas</button>
      <button onClick={() => setFiltro("todo")}>todo</button>
    </div>
  );
}

const renderCon = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Sonda />
    </MemoryRouter>,
  );

describe("useUrlState", () => {
  it("lee el valor de la URL o usa el valor por defecto", () => {
    renderCon("/arriendos?filtro=terminar");
    expect(screen.getByTestId("valor")).toHaveTextContent("terminar");
  });

  it("escribe el valor en la URL y lo quita al volver al valor por defecto", () => {
    renderCon("/arriendos?mes=2026-10");
    expect(screen.getByTestId("valor")).toHaveTextContent("todo");
    act(() => screen.getByText("atrasadas").click());
    expect(screen.getByTestId("url")).toHaveTextContent("?mes=2026-10&filtro=atrasadas");
    act(() => screen.getByText("todo").click());
    // Conserva los demás parámetros.
    expect(screen.getByTestId("url")).toHaveTextContent("?mes=2026-10");
    expect(screen.getByTestId("url")).not.toHaveTextContent("filtro");
  });
});
