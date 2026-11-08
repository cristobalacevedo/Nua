import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SidePanel } from "../SidePanel";

function Pantalla({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir ficha</button>
      <SidePanel
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        label="Ficha del arriendo"
        title="Av. Irarrázaval 2940, depto 304"
        subtitle="Ñuñoa"
        footer={<button>Ver pagos</button>}
      >
        <input aria-label="Nota" />
      </SidePanel>
    </>
  );
}

describe("SidePanel", () => {
  it("es un diálogo con el título como nombre y recibe el foco al abrirse", async () => {
    render(<Pantalla />);
    await userEvent.click(screen.getByText("Abrir ficha"));
    const panel = screen.getByRole("dialog", { name: "Av. Irarrázaval 2940, depto 304" });
    expect(panel).toHaveAttribute("aria-modal", "true");
    expect(panel).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("atrapa el foco: Tab desde el último elemento vuelve al primero y Shift+Tab al revés", async () => {
    render(<Pantalla />);
    await userEvent.click(screen.getByText("Abrir ficha"));
    const cerrar = screen.getByRole("button", { name: "Cerrar" });
    const verPagos = screen.getByRole("button", { name: "Ver pagos" });
    verPagos.focus();
    await userEvent.tab();
    expect(cerrar).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(verPagos).toHaveFocus();
  });

  it("cierra con Escape y devuelve el foco a quien lo abrió", async () => {
    const onClose = vi.fn();
    render(<Pantalla onClose={onClose} />);
    const abrir = screen.getByText("Abrir ficha");
    await userEvent.click(abrir);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(abrir).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("cierra con el botón Cerrar", async () => {
    render(<Pantalla />);
    await userEvent.click(screen.getByText("Abrir ficha"));
    await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
