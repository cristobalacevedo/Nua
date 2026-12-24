import React, { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UfField } from "./MoneyField";

function Harness({ onValue, initial = null }: { onValue?: (value: number | null) => void; initial?: number | null }) {
  const [value, setValue] = useState<number | null>(initial);
  return (
    <>
      <UfField
        label="Canon"
        value={value}
        onChange={(next) => {
          setValue(next);
          onValue?.(next);
        }}
      />
      <button type="button" onClick={() => setValue(null)}>
        Limpiar
      </button>
    </>
  );
}

describe("RF05 UfField", () => {
  it("acepta coma o punto decimal, separa los miles y entrega un número con dos decimales", async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    const input = screen.getByLabelText("Canon");
    await userEvent.type(input, "1234,567");
    expect(input).toHaveValue("1.234,56");
    expect(onValue).toHaveBeenLastCalledWith(1234.56);
    await userEvent.clear(input);
    expect(onValue).toHaveBeenLastCalledWith(null);
    await userEvent.type(input, "18.5");
    expect(onValue).toHaveBeenLastCalledWith(18.5);
  });

  it("al salir muestra el valor con formato y sigue los cambios de fuera", async () => {
    render(<Harness initial={20} />);
    const input = screen.getByLabelText("Canon");
    expect(input).toHaveValue("20");
    await userEvent.type(input, ",");
    await userEvent.tab();
    expect(input).toHaveValue("20");
    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(input).toHaveValue("");
  });
});
