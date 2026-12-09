import { describe, it, expect } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RutField } from "../RutField";
import { MoneyField } from "../MoneyField";

function ConRut({ error }: { error?: string }) {
  const [rut, setRut] = useState("");
  return (
    <>
      <RutField value={rut} onChange={setRut} error={error} />
      <span data-testid="valor">{rut}</span>
      <button>otro</button>
    </>
  );
}

function ConMonto() {
  const [monto, setMonto] = useState<number | null>(null);
  return (
    <>
      <MoneyField label="Arriendo mensual" value={monto} onChange={setMonto} />
      <span data-testid="valor">{monto === null ? "vacío" : monto}</span>
      <button>otro</button>
    </>
  );
}

describe("RNF07 RutField", () => {
  it("con un RUT válido lo formatea al salir del campo y lo confirma", async () => {
    render(<ConRut />);
    const campo = screen.getByLabelText("RUT");
    await userEvent.type(campo, "184562316");
    await userEvent.click(screen.getByText("otro"));
    expect(campo).toHaveValue("18.456.231-6");
    expect(screen.getByTestId("valor")).toHaveTextContent("18.456.231-6");
    expect(screen.getByText("RUT válido.")).toBeInTheDocument();
    expect(campo).not.toHaveAttribute("aria-invalid");
  });

  it("no marca error mientras se escribe, pero sí al salir con un dígito incorrecto", async () => {
    render(<ConRut />);
    const campo = screen.getByLabelText("RUT");
    await userEvent.type(campo, "184562315");
    expect(screen.queryByText("El dígito verificador no corresponde.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("otro"));
    expect(screen.getByText("El dígito verificador no corresponde.")).toBeInTheDocument();
    expect(campo).toHaveAttribute("aria-invalid", "true");
  });

  it("muestra el error que viene de fuera con prioridad", () => {
    render(<ConRut error="Ya existe un propietario con este RUT." />);
    expect(screen.getByText("Ya existe un propietario con este RUT.")).toBeInTheDocument();
    expect(screen.getByLabelText("RUT")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("RNF07 MoneyField", () => {
  it("entrega un número entero y muestra el monto con formato al salir", async () => {
    render(<ConMonto />);
    const campo = screen.getByLabelText("Arriendo mensual");
    await userEvent.type(campo, "450.000");
    expect(screen.getByTestId("valor")).toHaveTextContent("450000");
    await userEvent.click(screen.getByText("otro"));
    expect(campo).toHaveValue("$450.000");
  });

  it("al borrar todo entrega null", async () => {
    render(<ConMonto />);
    const campo = screen.getByLabelText("Arriendo mensual");
    await userEvent.type(campo, "12");
    await userEvent.clear(campo);
    expect(screen.getByTestId("valor")).toHaveTextContent("vacío");
  });
});
