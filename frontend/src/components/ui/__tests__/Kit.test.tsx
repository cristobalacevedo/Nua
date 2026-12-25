import { describe, it, expect, vi, afterEach } from "vitest";
import { useRef, useState } from "react";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Autocomplete,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  GuardedActions,
  LinearProgress,
  Menu,
  MenuItem,
  Pagination,
  Stepper,
  Switch,
  Tabs,
  ToastProvider,
  Tooltip,
  riskLevelFromScore,
  toRiskLevel,
  useToast,
} from "..";
import { axeViolations } from "../../../test/axe";

// Componentes del kit sin prueba propia (anexos/plan-pruebas-automatizadas.md, sección 4.2): teclado, ARIA y
// axe sin fallas.

const COMUNAS = ["Ñuñoa", "Providencia", "Las Condes", "La Florida", "Maipú"];

function Comuna({ initial = null as string | null, onChange = (_: string | null) => {} }) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <Autocomplete
      label="Comuna"
      options={COMUNAS}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

describe("RNF07 Autocomplete", () => {
  it("busca sin distinguir tildes ni mayúsculas y elige con el teclado", async () => {
    const onChange = vi.fn();
    render(<Comuna onChange={onChange} />);
    const input = screen.getByRole("combobox", { name: "Comuna" });
    await userEvent.type(input, "NUNO");
    const list = screen.getByRole("listbox");
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["Ñuñoa"]);
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("Ñuñoa");
    expect(input).toHaveValue("Ñuñoa");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("flechas mueven la opción activa sin salirse de la lista, y Escape cierra sin elegir", async () => {
    const onChange = vi.fn();
    render(<Comuna onChange={onChange} />);
    const input = screen.getByRole("combobox", { name: "Comuna" });
    input.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(input).toHaveAttribute("aria-activedescendant", expect.stringMatching(/-0$/));
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", expect.stringMatching(/-0$/));
    for (let i = 0; i < 10; i++) await userEvent.keyboard("{ArrowDown}");
    expect(input).toHaveAttribute("aria-activedescendant", expect.stringMatching(/-4$/));
    await userEvent.keyboard("{Escape}");
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("al abrir con un valor elegido, la opción activa es la elegida", async () => {
    render(<Comuna initial="Las Condes" />);
    const input = screen.getByRole("combobox", { name: "Comuna" });
    input.focus();
    await userEvent.keyboard("{ArrowDown}");
    const active = document.getElementById(input.getAttribute("aria-activedescendant")!);
    expect(active).toHaveTextContent("Las Condes");
    expect(active).toHaveAttribute("aria-selected", "true");
  });

  it("sin coincidencias avisa y Enter no elige nada; borrar el texto limpia el valor", async () => {
    const onChange = vi.fn();
    render(<Comuna initial="Maipú" onChange={onChange} />);
    const input = screen.getByRole("combobox", { name: "Comuna" });
    await userEvent.clear(input);
    expect(onChange).toHaveBeenLastCalledWith(null);
    await userEvent.type(input, "zzz");
    expect(screen.getByRole("listbox")).toHaveTextContent("Sin opciones");
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("el botón Limpiar quita el valor y deja el foco en el campo", async () => {
    const onChange = vi.fn();
    render(<Comuna initial="Ñuñoa" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("combobox", { name: "Comuna" })).toHaveFocus();
  });

  it("se abre con el clic aunque esté dentro de un panel que se anima (DEF-08: la lista queda en el documento)", async () => {
    render(
      <div style={{ transform: "translateX(40px)" }}>
        <Comuna />
      </div>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const list = screen.getByRole("listbox");
    // Va en un portal en <body>, fuera del panel que se transforma: su posición no depende de la animación.
    expect(list.parentElement).toBe(document.body);
    expect(within(list).getAllByRole("option")).toHaveLength(COMUNAS.length);
  });

  it("no tiene fallas de accesibilidad, abierto o cerrado", async () => {
    const { container } = render(<Comuna />);
    expect(await axeViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

function MenuDemo() {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={anchor} onClick={() => setOpen((o) => !o)}>
        Acciones
      </button>
      <button>Afuera</button>
      <Menu anchorEl={anchor.current} open={open} onClose={() => setOpen(false)} aria-label="Acciones">
        <MenuItem>Editar</MenuItem>
        <MenuItem disabled>Archivar</MenuItem>
        <MenuItem danger>Eliminar</MenuItem>
      </Menu>
    </>
  );
}

describe("RNF07 Menu", () => {
  it("las flechas recorren los ítems habilitados en círculo", async () => {
    render(<MenuDemo />);
    await userEvent.click(screen.getByRole("button", { name: "Acciones" }));
    const menu = screen.getByRole("menu", { name: "Acciones" });
    await userEvent.keyboard("{ArrowDown}");
    expect(within(menu).getByRole("menuitem", { name: "Editar" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(within(menu).getByRole("menuitem", { name: "Eliminar" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(within(menu).getByRole("menuitem", { name: "Editar" })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(within(menu).getByRole("menuitem", { name: "Eliminar" })).toHaveFocus();
  });

  it("Escape cierra y devuelve el foco al botón; un clic afuera también cierra", async () => {
    render(<MenuDemo />);
    const trigger = screen.getByRole("button", { name: "Acciones" });
    await userEvent.click(trigger);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: "Afuera" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

function DialogDemo({ nested = false, onCloseOuter = () => {}, onCloseInner = () => {} }) {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <button onClick={() => setOuter(true)}>Eliminar contrato</button>
      <Dialog
        open={outer}
        onClose={() => {
          onCloseOuter();
          setOuter(false);
        }}
      >
        <DialogTitle>¿Eliminar el contrato?</DialogTitle>
        <DialogContent>Se borran sus cuotas sin pagar.</DialogContent>
        <DialogActions>
          <button onClick={() => setOuter(false)}>Cancelar</button>
          {nested ? <button onClick={() => setInner(true)}>Ver detalle</button> : null}
          <button>Eliminar</button>
        </DialogActions>
        <Dialog
          open={inner}
          onClose={() => {
            onCloseInner();
            setInner(false);
          }}
        >
          <DialogTitle>Detalle</DialogTitle>
          <DialogActions>
            <button>Entendido</button>
          </DialogActions>
        </Dialog>
      </Dialog>
    </>
  );
}

describe("RNF07 Dialog", () => {
  it("es un diálogo con nombre, atrapa el foco y al cerrar lo devuelve al botón", async () => {
    render(<DialogDemo />);
    const trigger = screen.getByRole("button", { name: "Eliminar contrato" });
    await userEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "¿Eliminar el contrato?" });
    expect(document.body.style.overflow).toBe("hidden");
    within(dialog).getByRole("button", { name: "Eliminar" }).focus();
    await userEvent.tab();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(within(dialog).getByRole("button", { name: "Eliminar" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("DEF-29 con uno abierto dentro de otro, Escape cierra solo el de arriba", async () => {
    const onCloseOuter = vi.fn();
    const onCloseInner = vi.fn();
    render(<DialogDemo nested onCloseOuter={onCloseOuter} onCloseInner={onCloseInner} />);
    await userEvent.click(screen.getByRole("button", { name: "Eliminar contrato" }));
    await userEvent.click(screen.getByRole("button", { name: "Ver detalle" }));
    await userEvent.keyboard("{Escape}");
    expect(onCloseInner).toHaveBeenCalledTimes(1);
    expect(onCloseOuter).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "¿Eliminar el contrato?" })).toBeInTheDocument();
  });

  it("no tiene fallas de accesibilidad", async () => {
    render(<DialogDemo />);
    await userEvent.click(screen.getByRole("button", { name: "Eliminar contrato" }));
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("RNF07 Tabs", () => {
  function TabsDemo({ orientation = "horizontal" as "horizontal" | "vertical" }) {
    const [value, setValue] = useState("cuenta");
    return (
      <Tabs
        value={value}
        onChange={setValue}
        orientation={orientation}
        idPrefix="cfg"
        items={[
          { value: "cuenta", label: "Mi cuenta" },
          { value: "seguridad", label: "Seguridad" },
          { value: "equipo", label: "Equipo" },
        ]}
      />
    );
  }

  it("horizontal: izquierda y derecha cambian de pestaña en círculo y mueven el foco (tabindex itinerante)", async () => {
    render(<TabsDemo />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    tabs[0].focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Equipo" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Equipo" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Mi cuenta" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("tab", { name: "Mi cuenta" })).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("aria-controls", "cfg-panel-seguridad");
  });

  it("vertical: arriba y abajo", async () => {
    render(<TabsDemo orientation="vertical" />);
    expect(screen.getByRole("tablist")).toHaveAttribute("aria-orientation", "vertical");
    screen.getAllByRole("tab")[0].focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("tab", { name: "Seguridad" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Seguridad" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("RNF07 Pagination", () => {
  it.each([
    [0, 0, "0–0 de 0", [true, true]],
    [0, 7, "1–7 de 7", [true, true]],
    [0, 25, "1–10 de 25", [true, false]],
    [1, 25, "11–20 de 25", [false, false]],
    [2, 25, "21–25 de 25", [false, true]],
    [0, 10, "1–10 de 10", [true, true]],
  ] as const)("página %i de %i registros: «%s»", (page, count, text, [prevDisabled, nextDisabled]) => {
    const onPageChange = vi.fn();
    render(<Pagination page={page} count={count} rowsPerPage={10} onPageChange={onPageChange} />);
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === text)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página anterior" })).toHaveProperty("disabled", prevDisabled);
    expect(screen.getByRole("button", { name: "Página siguiente" })).toHaveProperty("disabled", nextDisabled);
  });

  it("avanza y retrocede una página", async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} count={25} rowsPerPage={10} onPageChange={onPageChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    await userEvent.click(screen.getByRole("button", { name: "Página anterior" }));
    expect(onPageChange.mock.calls).toEqual([[2], [0]]);
  });
});

describe("RNF07 Toast", () => {
  afterEach(() => vi.useRealTimers());

  function Avisar({ tone }: { tone?: "ink" | "signal" }) {
    const { show } = useToast();
    return <button onClick={() => show(tone === "signal" ? "No se pudo guardar" : "Pago registrado", { tone, duration: 1000 })}>Avisar</button>;
  }

  it("anuncia en una región viva, uno a la vez, y se va solo", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <ToastProvider>
        <Avisar />
      </ToastProvider>,
    );
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    await userEvent.click(screen.getByRole("button", { name: "Avisar" }));
    await userEvent.click(screen.getByRole("button", { name: "Avisar" }));
    expect(within(region).getAllByText("Pago registrado")).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1100));
    expect(region).toBeEmptyDOMElement();
  });
});

describe("RNF07 piezas simples", () => {
  it("GuardedActions muestra la razón bajo los botones solo si la hay", () => {
    const { rerender } = render(
      <GuardedActions reason={null}>
        <button>Nueva propiedad</button>
      </GuardedActions>,
    );
    expect(screen.queryByText(/solo puedes consultar/)).not.toBeInTheDocument();
    rerender(
      <GuardedActions reason="Tu rol es Invitado: solo puedes consultar.">
        <button disabled>Nueva propiedad</button>
      </GuardedActions>,
    );
    expect(screen.getByText("Tu rol es Invitado: solo puedes consultar.")).toBeVisible();
  });

  it("Stepper marca el paso actual", () => {
    render(<Stepper steps={["Dirección", "Características", "Propietario"]} activeStep={1} />);
    expect(screen.getByText("Características").closest("li")).toHaveAttribute("aria-current", "step");
    expect(screen.getByText("Dirección").closest("li")).not.toHaveAttribute("aria-current");
  });

  it("Tooltip describe al elemento y sin título no agrega nada", () => {
    const { rerender } = render(
      <Tooltip title="Exporta en CSV">
        <button>Exportar</button>
      </Tooltip>,
    );
    expect(screen.getByRole("button", { name: "Exportar" })).toHaveAccessibleDescription("Exporta en CSV");
    rerender(
      <Tooltip title="">
        <button>Exportar</button>
      </Tooltip>,
    );
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("LinearProgress acota el valor y sin valor es indeterminado", () => {
    const { rerender } = render(<LinearProgress value={150.4} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "150");
    expect((screen.getByRole("progressbar").firstChild as HTMLElement).style.width).toBe("100%");
    rerender(<LinearProgress value={-5} />);
    expect((screen.getByRole("progressbar").firstChild as HTMLElement).style.width).toBe("0%");
    rerender(<LinearProgress />);
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  });

  it("Checkbox y Switch se marcan con el teclado y tienen nombre", async () => {
    const onChange = vi.fn();
    render(
      <>
        <Checkbox label="Recordar mi correo" onChange={onChange} />
        <Switch label="Mostrar pendientes" />
      </>,
    );
    const box = screen.getByRole("checkbox", { name: "Recordar mi correo" });
    box.focus();
    await userEvent.keyboard(" ");
    expect(box).toBeChecked();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("switch", { name: "Mostrar pendientes" })).not.toBeChecked();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("niveles de riesgo con los cortes de ml/services.py", () => {
    expect([100, 70, 69.9, 40, 39.9, 0].map(riskLevelFromScore)).toEqual(["bajo", "bajo", "medio", "medio", "alto", "alto"]);
    expect(["Bajo", "MEDIO", "alto", "otro", ""].map(toRiskLevel)).toEqual(["bajo", "medio", "alto", "bajo", "bajo"]);
  });
});
