import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RentalHistory } from "./RentalHistory";
import { apiError, renderPage, useApiServer } from "../../test/msw";
import { makeProfile, uid } from "../../test/fixtures";
import type { RentalEvent } from "../../types/api";

const event = (n: number, over: Partial<RentalEvent> = {}): RentalEvent => ({
  id: `paid-${n}`,
  date: `2026-11-${String(20 - n).padStart(2, "0")}T12:00:00-03:00`,
  type: "paid",
  title: `Se registró el pago ${n}`,
  detail: "",
  user: "Ana Pérez",
  ...over,
});

const PATH = `GET api/rentals/${uid(31)}/history/`;
const api = useApiServer({
  "GET api/users/me/": makeProfile(),
  // De noche en UTC todavía es el día anterior en Chile: la fecha va en la zona del usuario.
  [PATH]: [
    event(1, { date: "2026-11-20T02:30:00Z", detail: "$520.000 el 18 de noviembre, incluye $20.000 de multa" }),
    ...[2, 3, 4, 5, 6].map((n) => event(n)),
    event(7, { type: "created", title: "Se creó el contrato", user: "" }),
  ],
});

describe("RF11 Historial del contrato", () => {
  it("muestra lo más reciente, con el detalle y quién lo hizo, y el resto a pedido", async () => {
    renderPage(<RentalHistory rentalId={uid(31)} />, "/");
    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveTextContent("19 nov 2026");
    expect(items[0]).toHaveTextContent("incluye $20.000 de multa · Ana Pérez");
    await userEvent.click(screen.getByRole("button", { name: "Ver todo el historial (7)" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    expect(within(screen.getAllByRole("listitem")[6]).getByText("Se creó el contrato")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver todo/ })).not.toBeInTheDocument();
  });

  it("si no carga, lo dice", async () => {
    api.use({ [PATH]: apiError(404, {}) });
    renderPage(<RentalHistory rentalId={uid(31)} />, "/");
    expect(await screen.findByText(/No se pudo cargar el historial/)).toBeInTheDocument();
  });
});
