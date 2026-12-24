import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettlementsSection } from "./Settlements";
import { apiError, paginated, renderPage, useApiServer } from "../../test/msw";
import { makeProfile, uid } from "../../test/fixtures";
import type { IssuedDocument, Person, SettlementPreview } from "../../types/api";

// Liquidaciones del propietario (RF08) con la red simulada: ver el mes antes de emitir, emitir y anular.

const LANDLORD = { id: uid(20), name: "Marta", surname: "Fuentes", full_name: "Marta Fuentes" } as Person;

const settlement = (over: Partial<IssuedDocument> = {}): IssuedDocument => ({
  id: uid(90),
  kind: "settlement",
  number: 1,
  code: "L-000001",
  payment: null,
  landlord: uid(20),
  month: "2026-10",
  total: 414000,
  created_at: "2026-11-02T10:00:00-03:00",
  issued_by_name: "Ana Pérez",
  void: null,
  content_hash: "0".repeat(64),
  intact: true,
  ...over,
});

const preview = (over: Partial<SettlementPreview> = {}): SettlementPreview => ({
  month: "2026-11",
  payments: [
    {
      property: "Av. Italia 1420, depto 52, Ñuñoa",
      tenant: "Camila Rojas",
      installment: "noviembre de 2026",
      date: "2026-11-18",
      rent: 500000,
      late_fee: 20000,
      commission: 40000,
      commission_percent: "8.00",
    },
  ],
  expenses: [{ property: "Av. Italia 1420", date: "2026-11-20", category: "Reparación", description: "Gasfiter", amount: 35000 }],
  totals: { rent: 500000, late_fees: 20000, commission: 40000, expenses: 35000 },
  total: 445000,
  account: { bank: "Banco Uno", type: "CUENTA CORRIENTE", last_digits: "0002" },
  blocked: null,
  ...over,
});

let list: IssuedDocument[] = [];
let profile = makeProfile({ permissions: { see_all_properties: true } });
const api = useApiServer({
  "GET api/users/me/": () => profile,
  "GET api/documents/": () => paginated(list),
  "GET api/documents/preview/": preview(),
});
const show = () => renderPage(<SettlementsSection landlord={LANDLORD} today="2026-11-25" />, "/");

describe("RF08 Liquidaciones del propietario", () => {
  beforeEach(() => {
    list = [settlement()];
    profile = makeProfile({ permissions: { see_all_properties: true } });
  });

  it("muestra cómo queda el mes y lo emite", async () => {
    api.use({
      "POST api/documents/": () => {
        list = [settlement({ id: uid(91), code: "L-000002", month: "2026-11", total: 445000 }), ...list];
        return list[0];
      },
    });
    show();
    expect(await screen.findByText("Octubre 2026")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Liquidar un mes" }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("Total a transferir")).toBeInTheDocument();
    for (const text of ["$520.000", "$20.000", "−$40.000", "−$35.000", "$445.000"]) {
      expect(within(panel).getAllByText(text, { exact: false }).length, text).toBeGreaterThan(0);
    }
    expect(panel).toHaveTextContent("Banco Uno, cuenta corriente terminada en 0002");
    await userEvent.click(within(panel).getByRole("button", { name: "Emitir liquidación" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({ landlord: uid(20), month: "2026-11" });
    expect(await screen.findByText("Noviembre 2026")).toBeInTheDocument();
  });

  it("un mes ya liquidado o sin movimientos no se puede emitir, y dice por qué", async () => {
    const blocked = "Octubre de 2026 ya está liquidado (L-000001). Para rehacerlo, anula esa liquidación.";
    api.use({
      "GET api/documents/preview/": (request: Request) =>
        new URL(request.url).searchParams.get("month") === "2026-10" ? preview({ blocked }) : preview({ payments: [], expenses: [], total: 0 }),
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Liquidar un mes" }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("No hay pagos ni gastos por liquidar en noviembre 2026.")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Emitir liquidación" })).toBeDisabled();
    await userEvent.selectOptions(within(panel).getByLabelText("Mes"), "2026-10");
    expect(await within(panel).findByText(blocked)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Emitir liquidación" })).toBeDisabled();
  });

  it("anular pide el motivo, y queda a la vista", async () => {
    let answer: unknown = apiError(400, { detail: "Este documento ya está anulado." });
    api.use({ [`POST api/documents/${uid(90)}/void/`]: () => answer });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Anular la liquidación de octubre 2026" }));
    await userEvent.click(screen.getByRole("button", { name: "Anular la liquidación" }));
    expect(screen.getByText("Escribe por qué se anula.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("¿Por qué se anula?"), "Faltó un gasto");
    await userEvent.click(screen.getByRole("button", { name: "Anular la liquidación" }));
    expect(await screen.findByText("Este documento ya está anulado.")).toBeInTheDocument();

    const voided = settlement({ void: { reason: "Faltó un gasto", created_at: "2026-11-25T10:00:00-03:00", by: "Ana Pérez" } });
    answer = voided;
    list = [voided];
    await userEvent.click(screen.getByRole("button", { name: "Anular la liquidación" }));
    expect(await screen.findByText(/anulada: Faltó un gasto/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Anular/ })).not.toBeInTheDocument();
  });

  it("descarga el PDF con la sesión y avisa si falla", async () => {
    const created = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:liquidacion");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    api.use({ [`GET api/documents/${uid(90)}/pdf/`]: { ok: true } });
    show();
    const link = await screen.findByRole("button", { name: "Descargar la liquidación de octubre 2026" });
    await userEvent.click(link);
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    api.use({ [`GET api/documents/${uid(90)}/pdf/`]: apiError(500, {}) });
    await userEvent.click(link);
    expect(await screen.findByText("No se pudo descargar el documento. Intenta de nuevo.")).toBeInTheDocument();
    created.mockRestore();
    click.mockRestore();
  });

  it("quien solo ve sus propiedades no las ve, y el invitado las consulta sin emitir", async () => {
    profile = makeProfile({ role: "GUEST", permissions: { write_portfolio: false, see_all_properties: true } });
    const { unmount } = show();
    expect(await screen.findByText("Octubre 2026")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Liquidar un mes" })).not.toBeInTheDocument());
    unmount();
    profile = makeProfile({ role: "USER", permissions: { see_all_properties: false } });
    show();
    await waitFor(() => expect(screen.queryByText("Liquidaciones")).not.toBeInTheDocument());
  });
});
