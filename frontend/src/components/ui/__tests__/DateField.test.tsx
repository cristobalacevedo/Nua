import { describe, it, expect } from "vitest";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateField, maskDateText } from "../DateField";
import { formatNumericDate, parseNumericDate } from "../../../utils/dates";

function ConFecha({ inicial = "", min, max }: { inicial?: string; min?: string; max?: string }) {
  const [fecha, setFecha] = useState(inicial);
  return (
    <>
      <DateField label="Fecha de inicio" value={fecha} onChange={setFecha} today="2026-11-15" min={min} max={max} />
      <span data-testid="valor">{fecha || "vacío"}</span>
      <button>otro</button>
    </>
  );
}

const valor = () => screen.getByTestId("valor");
const calendario = () => screen.getByRole("dialog", { name: /2026|2027/ });

describe("RNF07 fechas DD/MM/AAAA", () => {
  it("convierte entre ISO y DD/MM/AAAA", () => {
    expect(formatNumericDate("2026-11-05")).toBe("05/11/2026");
    expect(formatNumericDate("")).toBe("");
    expect(parseNumericDate("5/11/2026")).toBe("2026-11-05");
    expect(parseNumericDate("31/02/2026")).toBeNull();
    expect(parseNumericDate("15/11/26")).toBeNull();
    expect(parseNumericDate("15/11/26", { shortYear: true })).toBe("2026-11-15");
  });

  it("agrega las barras al escribir y acepta otros separadores o una fecha ISO pegada", () => {
    expect(maskDateText("15112026")).toBe("15/11/2026");
    expect(maskDateText("151")).toBe("15/1");
    expect(maskDateText("15")).toBe("15");
    expect(maskDateText("1/12/2026")).toBe("1/12/2026");
    expect(maskDateText("1-12-2026")).toBe("1/12/2026");
    expect(maskDateText("15//")).toBe("15/");
    expect(maskDateText("2026-11-15")).toBe("15/11/2026");
    expect(maskDateText("15/11/20261")).toBe("15/11/2026");
  });
});

describe("RNF07 DateField", () => {
  it("muestra el valor como DD/MM/AAAA y entrega ISO al escribir", async () => {
    render(<ConFecha inicial="2026-11-08" />);
    const campo = screen.getByLabelText("Fecha de inicio");
    expect(campo).toHaveValue("08/11/2026");
    await userEvent.clear(campo);
    expect(valor()).toHaveTextContent("vacío");
    await userEvent.type(campo, "31122027");
    expect(campo).toHaveValue("31/12/2027");
    expect(valor()).toHaveTextContent("2027-12-31");
  });

  it("completa el año de dos cifras y el cero inicial al salir del campo", async () => {
    render(<ConFecha />);
    const campo = screen.getByLabelText("Fecha de inicio");
    await userEvent.type(campo, "5/3/27");
    expect(valor()).toHaveTextContent("vacío");
    await userEvent.click(screen.getByText("otro"));
    expect(campo).toHaveValue("05/03/2027");
    expect(valor()).toHaveTextContent("2027-03-05");
  });

  it("avisa al salir si la fecha está incompleta o no existe", async () => {
    render(<ConFecha />);
    const campo = screen.getByLabelText("Fecha de inicio");
    await userEvent.type(campo, "15/11");
    await userEvent.click(screen.getByText("otro"));
    expect(screen.getByText("Escribe la fecha como dd/mm/aaaa.")).toBeInTheDocument();
    expect(campo).toHaveAttribute("aria-invalid", "true");

    await userEvent.clear(campo);
    await userEvent.type(campo, "31/02/2026");
    expect(campo).not.toHaveAttribute("aria-invalid");
    await userEvent.click(screen.getByText("otro"));
    expect(screen.getByText("Esa fecha no existe.")).toBeInTheDocument();
    expect(valor()).toHaveTextContent("vacío");
  });

  it("abre un calendario en español con la semana desde el lunes y elige un día", async () => {
    render(<ConFecha inicial="2026-11-08" />);
    await userEvent.click(screen.getByLabelText("Fecha de inicio"));
    const cal = calendario();
    expect(within(cal).getByText("Noviembre 2026")).toBeInTheDocument();
    expect(within(cal).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["lu", "ma", "mi", "ju", "vi", "sá", "do"]);
    // El 1 de noviembre de 2026 es domingo: la primera semana tiene seis días vacíos.
    const primeraSemana = within(cal).getAllByRole("row")[1];
    expect(within(primeraSemana).getAllByRole("button")).toHaveLength(1);
    expect(within(cal).getByRole("button", { name: "15 de noviembre de 2026" })).toHaveAttribute("aria-current", "date");
    expect(within(cal).getByRole("button", { name: "8 de noviembre de 2026" }).closest("td")).toHaveAttribute("aria-selected", "true");

    await userEvent.click(within(cal).getByRole("button", { name: "Mes siguiente" }));
    expect(within(cal).getByText("Diciembre 2026")).toBeInTheDocument();
    await userEvent.click(within(cal).getByRole("button", { name: "24 de diciembre de 2026" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Fecha de inicio")).toHaveValue("24/12/2026");
    expect(valor()).toHaveTextContent("2026-12-24");
  });

  it("no deja elegir días fuera del rango y 'Hoy' elige la fecha de hoy", async () => {
    render(<ConFecha max="2026-11-15" />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir el calendario" }));
    const cal = calendario();
    expect(within(cal).getByRole("button", { name: "Mes siguiente" })).toBeDisabled();
    const dia16 = within(cal).getByRole("button", { name: "16 de noviembre de 2026" });
    expect(dia16).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(dia16);
    expect(valor()).toHaveTextContent("vacío");
    await userEvent.click(within(cal).getByRole("button", { name: "Hoy" }));
    expect(valor()).toHaveTextContent("2026-11-15");
  });

  it("con el teclado: ↓ abre el calendario, las flechas mueven el día y Escape vuelve al campo", async () => {
    render(<ConFecha inicial="2026-11-30" />);
    const campo = screen.getByLabelText("Fecha de inicio");
    campo.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: "30 de noviembre de 2026" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByText("Diciembre 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 de diciembre de 2026" })).toHaveFocus();
    await userEvent.keyboard("{PageDown}");
    expect(screen.getByRole("button", { name: "1 de enero de 2027" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(campo).toHaveFocus();
    expect(valor()).toHaveTextContent("2026-11-30");

    await userEvent.keyboard("{ArrowDown}{ArrowLeft}{Enter}");
    expect(campo).toHaveValue("29/11/2026");
    expect(campo).toHaveFocus();
  });
});
