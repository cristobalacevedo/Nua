import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { subscriptionNotice } from "./SubscriptionBanner";
import { makeOrganizationSummary, makeProfile } from "../../test/fixtures";
import type { Profile, SubscriptionSummary } from "../../types/api";

const base = makeOrganizationSummary().subscription!;

function profileWith(subscription: Partial<SubscriptionSummary>, overrides: Parameters<typeof makeProfile>[0] = {}): Profile {
  return makeProfile({
    ...overrides,
    organization: makeOrganizationSummary({ subscription: { ...base, ...subscription } }),
  });
}

const textOf = (profile: Profile) => {
  const notice = subscriptionNotice(profile);
  if (!notice) return null;
  render(<MemoryRouter>{notice.text}</MemoryRouter>);
  return { ...notice, body: document.body.textContent };
};

describe("RF01 aviso de la suscripción", () => {
  it("al día no hay aviso", () => {
    expect(subscriptionNotice(makeProfile())).toBeNull();
  });

  it("en prueba: lo ven todos y solo titular y administradores tienen el enlace al plan", () => {
    const admin = textOf(profileWith({ status: "trial", trial_ends_at: "2026-11-14", trial_days_left: 3 }));
    expect(admin).toMatchObject({ label: "En prueba", signal: false });
    expect(admin?.body).toContain("Tu prueba termina el 14 de noviembre (en 3 días).");
    expect(screen.getByRole("link", { name: "revisa tu plan" })).toHaveAttribute("href", "/dashboard/configuracion/plan");
  });

  it("en prueba, un corredor no ve el enlace al plan", () => {
    const corredor = profileWith(
      { status: "trial", trial_ends_at: "2026-11-12", trial_days_left: 1 },
      { role: "USER", permissions: { view_plan: false } },
    );
    const notice = textOf(corredor);
    expect(notice?.body).toContain("(mañana)");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("pago pendiente: solo titular y administradores; el resto trabaja sin aviso", () => {
    const admin = textOf(profileWith({ status: "past_due", status_since: "2026-11-03" }));
    expect(admin).toMatchObject({ label: "Pago pendiente", signal: true });
    expect(admin?.body).toContain("pendiente desde el 3 de noviembre. Mantienes el acceso completo");
    const corredor = profileWith({ status: "past_due" }, { role: "USER", permissions: { view_plan: false } });
    expect(subscriptionNotice(corredor)).toBeNull();
  });

  it("suspendida y prueba terminada: solo lectura, con qué hacer según el rol", () => {
    const titular = textOf(profileWith({ status: "suspended", status_since: "2026-10-20" }, { role: "MASTER" }));
    expect(titular).toMatchObject({ label: "Cuenta suspendida", signal: true });
    expect(titular?.body).toBe(
      "Desde el 20 de octubre la cuenta de Fuentes Propiedades está en solo lectura: puedes consultar tu información, pero no crear ni editar. Escribe a Nua para reactivarla.",
    );
    const corredor = subscriptionNotice(profileWith({ status: "trial_expired", trial_ends_at: "2026-11-07" }, { role: "USER" }));
    expect(corredor?.label).toBe("Prueba terminada");
    expect(String(corredor?.text)).toContain("La prueba terminó el 7 de noviembre");
    expect(String(corredor?.text)).toContain("El titular puede activarla con Nua.");
  });
});
