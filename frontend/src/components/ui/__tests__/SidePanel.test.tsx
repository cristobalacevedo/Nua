import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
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

describe("RNF07 SidePanel", () => {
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

  it("un panel abierto desde otro queda encima y Escape cierra solo el de arriba", async () => {
    function Anidados() {
      const [contrato, setContrato] = useState(false);
      const [persona, setPersona] = useState(false);
      return (
        <>
          <button onClick={() => setContrato(true)}>Nuevo contrato</button>
          <SidePanel open={contrato} onClose={() => setContrato(false)} label="Arriendo" title="Nuevo contrato">
            <input aria-label="Arriendo mensual" />
            <button onClick={() => setPersona(true)}>Crear arrendatario</button>
            <SidePanel open={persona} onClose={() => setPersona(false)} label="Arrendatario" title="Nuevo arrendatario">
              <input aria-label="Nombre" />
            </SidePanel>
          </SidePanel>
        </>
      );
    }
    const user = userEvent.setup();
    render(<Anidados />);
    await user.click(screen.getByText("Nuevo contrato"));
    await user.type(screen.getByLabelText("Arriendo mensual"), "450000");
    const crear = screen.getByText("Crear arrendatario");
    await user.click(crear);

    const persona = screen.getByRole("dialog", { name: "Nuevo arrendatario" });
    expect(persona).toHaveFocus();
    // Encima del contrato: su fondo (z 60) tapa al panel de abajo (z 50).
    expect(persona.style.zIndex).toBe("70");
    expect((persona.previousElementSibling as HTMLElement).style.zIndex).toBe("60");

    // Tab queda dentro del panel de arriba.
    const cerrarPersona = within(persona).getByRole("button", { name: "Cerrar" });
    within(persona).getByLabelText("Nombre").focus();
    await user.tab();
    expect(cerrarPersona).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Nuevo arrendatario" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Nuevo contrato" })).toBeInTheDocument();
    expect(screen.getByLabelText("Arriendo mensual")).toHaveValue("450000");
    expect(crear).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });
});
