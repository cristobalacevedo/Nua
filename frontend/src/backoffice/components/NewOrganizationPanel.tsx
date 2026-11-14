import React, { useState } from "react";
import { Alert, Button, LeaderRow, Leaders, RutField, SidePanel, Stepper, TextField, cn } from "../../components/ui";
import { apiErrorMessage } from "../../utils/apiErrors";
import { formatMediumDate } from "../../utils/dates";
import { validateRUT } from "../../utils/RUTValidator";
import type { OrganizationKind } from "../../types/api";
import { useOrganizationActions, usePlans, useRegions } from "../hooks";
import { KIND, formatUf } from "../labels";
import type { OrganizationDetail } from "../types";
import {
  OrganizationFields,
  emptyOrganization,
  organizationPayload,
  validateOrganization,
  type OrganizationField,
  type OrganizationValues,
} from "./OrganizationFields";
import { OneTimeLinkView } from "./Shared";

const STEPS = ["Tipo", "Datos", "Plan y prueba", "Titular", "Revisión"];

interface Titular {
  first_name: string;
  last_name: string;
  email: string;
  rut: string;
}

const limitText = (n: number | null, unit: string) => (n == null ? `${unit} sin límite` : `${n.toLocaleString("es-CL")} ${unit}`);

/**
 * Alta de una corredora (plan, 3.1 y 4.12): tipo, datos según el tipo, plan del tipo y días de prueba,
 * titular y revisión. La API la crea en una transacción con su suscripción y el titular sin clave, y
 * responde el enlace de activación, que se muestra esta única vez.
 */
export function NewOrganizationPanel({ onClose, onOpen }: { onClose: () => void; onOpen: (id: number) => void }) {
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<OrganizationKind | null>(null);
  const [values, setValues] = useState<OrganizationValues>(emptyOrganization);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [plan, setPlan] = useState<number | null>(null);
  const [trialDays, setTrialDays] = useState("30");
  const [titular, setTitular] = useState<Titular>({ first_name: "", last_name: "", email: "", rut: "" });
  const [general, setGeneral] = useState<string | null>(null);
  const [created, setCreated] = useState<OrganizationDetail | null>(null);
  const plans = usePlans();
  const regions = useRegions();
  const { create } = useOrganizationActions();

  const offered = (plans.data ?? []).filter((p) => p.is_offered && p.organization_kind === kind);
  const chosenPlan = offered.find((p) => p.id === plan);
  const set = (field: OrganizationField, value: string) => setValues((current) => ({ ...current, [field]: value }));
  const setT = (field: keyof Titular, value: string) => setTitular((current) => ({ ...current, [field]: value }));

  const checkStep = (n: number): Record<string, string> => {
    if (n === 0 && !kind) return { kind: "Elige el tipo de corredora." };
    if (n === 1 && kind) return validateOrganization(kind, values) as Record<string, string>;
    if (n === 2) {
      const days = Number(trialDays);
      const e: Record<string, string> = {};
      if (!chosenPlan) e.plan = "Elige un plan.";
      if (!/^\d+$/.test(trialDays) || days > 90) e.trial_days = "Entre 0 y 90 días.";
      return e;
    }
    if (n === 3) {
      const e: Record<string, string> = {};
      if (!/^\S+@\S+\.\S+$/.test(titular.email.trim())) e.email = "Escribe un correo válido.";
      if (kind === "legal") {
        if (!titular.first_name.trim()) e.first_name = "Falta el nombre del titular.";
        if (!titular.rut) e.titular_rut = "Falta el RUT del titular.";
        else if (!validateRUT(titular.rut)) e.titular_rut = "El dígito verificador no corresponde.";
      }
      return e;
    }
    return {};
  };

  const next = () => {
    const e = checkStep(step);
    setErrors(e);
    if (!Object.keys(e).length) setStep(step + 1);
  };

  // Un error de la API se lleva al paso donde está el campo.
  const stepFor = (field: string) =>
    field === "plan" || field === "trial_days" ? 2 : field === "titular" ? 3 : field === "kind" ? 0 : 1;

  const submit = async () => {
    if (!kind || !chosenPlan) return;
    setGeneral(null);
    try {
      const org = await create.mutateAsync({
        kind,
        ...organizationPayload(kind, values),
        plan: chosenPlan.id,
        trial_days: Number(trialDays),
        titular:
          kind === "natural"
            ? { email: titular.email.trim() }
            : { first_name: titular.first_name.trim(), last_name: titular.last_name.trim(), email: titular.email.trim(), rut: titular.rut },
      });
      setCreated(org);
    } catch (error) {
      const data = (error as { response?: { data?: Record<string, unknown> } }).response?.data;
      if (data && typeof data === "object" && !("detail" in data)) {
        const flat: Record<string, string> = {};
        Object.entries(data).forEach(([field, value]) => {
          if (field === "titular" && value && typeof value === "object" && !Array.isArray(value)) {
            Object.entries(value as Record<string, string[]>).forEach(([k, v]) => {
              flat[k === "rut" ? "titular_rut" : k] = Array.isArray(v) ? v[0] : String(v);
            });
          } else flat[field] = Array.isArray(value) ? String(value[0]) : String(value);
        });
        setErrors(flat);
        const first = Object.keys(data)[0];
        if (first) setStep(stepFor(first));
      }
      setGeneral(apiErrorMessage(error, "No se pudo dar de alta la corredora. Revisa los datos."));
    }
  };

  if (created) {
    return (
      <SidePanel open onClose={onClose} label="Nueva corredora" title={created.display_name}
        subtitle={`${KIND[created.kind]} · ${created.subscription?.trial_ends_at ? `en prueba hasta el ${formatMediumDate(created.subscription.trial_ends_at)}` : "al día"}`}
        footer={
          <>
            <Button onClick={() => onOpen(created.id)}>Ver la ficha</Button>
            <Button variant="outline" color="neutral" onClick={onClose}>
              Cerrar
            </Button>
          </>
        }
      >
        <p className="mt-6 text-sm text-tinta-2">
          La corredora quedó creada con su suscripción y el titular sin contraseña: la crea con este enlace.
        </p>
        {created.titular_link ? (
          <div className="mt-6">
            <OneTimeLinkView link={created.titular_link} intro="Copia el enlace de activación y envíalo solo a" />
          </div>
        ) : null}
      </SidePanel>
    );
  }

  const town = regions.data?.flatMap((r) => r.towns.map((t) => ({ ...t, region: r.name }))).find((t) => String(t.id) === values.town);
  const name =
    values.display_name.trim() ||
    (kind === "natural" ? `${values.first_names} ${values.last_names}`.trim() : values.legal_name.trim());

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={create.isPending}
      width="wide"
      label="Nueva corredora"
      title="Dar de alta una corredora"
      footer={
        <>
          {step < STEPS.length - 1 ? (
            <Button onClick={next}>Seguir</Button>
          ) : (
            <Button onClick={submit} loading={create.isPending}>
              Dar de alta
            </Button>
          )}
          {step > 0 ? (
            <Button variant="outline" color="neutral" onClick={() => setStep(step - 1)} disabled={create.isPending}>
              Atrás
            </Button>
          ) : null}
          <button type="button" className="tactil ml-auto text-sm text-tinta-2 underline-offset-4 hover:underline" onClick={onClose}>
            Cancelar
          </button>
        </>
      }
    >
      <Stepper steps={STEPS} activeStep={step} className="mt-4" />
      <div className="mt-8">
        {general ? (
          <Alert severity="error" className="mb-6">
            {general}
          </Alert>
        ) : null}

        {step === 0 ? (
          <fieldset>
            <legend className="text-sm text-tinta-2">¿Quién contrata Nua?</legend>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["natural", "Persona natural", "Un corredor independiente con su RUT. Un solo usuario: su titular."],
                  ["legal", "Persona jurídica", "Una empresa con razón social y equipo: titular, administradores y corredores."],
                ] as const
              ).map(([value, label, text]) => (
                <label
                  key={value}
                  className={cn(
                    "tactil block cursor-pointer border p-4 transition-colors",
                    kind === value ? "border-acento-vivo bg-hoja" : "border-linea hover:border-tinta-3",
                  )}
                >
                  <input
                    type="radio"
                    name="tipo"
                    value={value}
                    className="sr-only"
                    checked={kind === value}
                    onChange={() => {
                      setKind(value);
                      setPlan(null);
                      setErrors({});
                    }}
                  />
                  <span className="block text-tinta">{label}</span>
                  <span className="mt-1 block text-sm text-tinta-3">{text}</span>
                </label>
              ))}
            </div>
            {errors.kind ? <p className="mt-3 text-sm text-ladrillo">{errors.kind}</p> : null}
          </fieldset>
        ) : null}

        {step === 1 && kind ? <OrganizationFields kind={kind} values={values} errors={errors} onChange={set} /> : null}

        {step === 2 ? (
          <div className="space-y-6">
            <fieldset>
              <legend className="text-sm text-tinta-2">Planes para {kind === "natural" ? "personas naturales" : "personas jurídicas"}</legend>
              <ul className="mt-4 space-y-3">
                {offered.map((p) => (
                  <li key={p.id}>
                    <label
                      className={cn(
                        "tactil flex cursor-pointer items-baseline justify-between gap-4 border p-4 transition-colors",
                        plan === p.id ? "border-acento-vivo bg-hoja" : "border-linea hover:border-tinta-3",
                      )}
                    >
                      <span>
                        <input type="radio" name="plan" className="sr-only" checked={plan === p.id} onChange={() => setPlan(p.id)} />
                        <span className="block text-tinta">{p.name}</span>
                        <span className="mt-1 block text-sm text-tinta-3">
                          {limitText(p.max_properties, "propiedades")}
                          {kind === "legal" ? ` · ${limitText(p.max_users, "usuarios")}` : ""}
                          {p.includes_risk ? " · con riesgo" : " · sin riesgo"}
                        </span>
                      </span>
                      <span className="cifra shrink-0 text-tinta">{formatUf(p.price_uf)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {errors.plan ? <p className="mt-3 text-sm text-ladrillo">{errors.plan}</p> : null}
            </fieldset>
            <div className="max-w-[12rem]">
              <TextField
                label="Días de prueba"
                type="number"
                min={0}
                max={90}
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                error={Boolean(errors.trial_days)}
                helperText={errors.trial_days ?? "0 a 90; 0 la deja al día desde hoy."}
              />
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-5">
            <p className="text-sm text-tinta-2">
              {kind === "natural"
                ? "En persona natural, el titular es la misma persona: su nombre y su RUT son los de la corredora. Solo falta su correo."
                : "La cuenta del titular de la corredora. Después podrá invitar a su equipo."}
            </p>
            {kind === "legal" ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label="Nombre" value={titular.first_name} onChange={(e) => setT("first_name", e.target.value)}
                    error={Boolean(errors.first_name)} helperText={errors.first_name} />
                  <TextField label="Apellidos" value={titular.last_name} onChange={(e) => setT("last_name", e.target.value)} />
                </div>
                <RutField label="RUT del titular" value={titular.rut} onChange={(v) => setT("rut", v)} error={errors.titular_rut} />
              </>
            ) : null}
            <TextField label="Correo del titular" type="email" autoComplete="off" value={titular.email}
              onChange={(e) => setT("email", e.target.value)} error={Boolean(errors.email)}
              helperText={errors.email ?? "Ingresa con este correo. Recibe el enlace para crear su contraseña."} />
          </div>
        ) : null}

        {step === 4 && kind ? (
          <div className="space-y-8 text-sm">
            <Leaders>
              <LeaderRow label="Tipo">{KIND[kind]}</LeaderRow>
              <LeaderRow label="Nombre">{name}</LeaderRow>
              {kind === "legal" ? <LeaderRow label="Razón social">{values.legal_name}</LeaderRow> : null}
              <LeaderRow label="RUT" mono>{values.rut}</LeaderRow>
              <LeaderRow label="Domicilio">
                {values.street} {values.street_number}
                {values.unit ? `, ${values.unit}` : ""}
                {town ? `, ${town.name}` : ""}
              </LeaderRow>
              <LeaderRow label="Plan">
                {chosenPlan?.name} · <span className="cifra">{chosenPlan ? formatUf(chosenPlan.price_uf) : ""}</span> al mes
              </LeaderRow>
              <LeaderRow label="Prueba">{Number(trialDays) ? `${trialDays} días` : "sin prueba: al día desde hoy"}</LeaderRow>
              <LeaderRow label="Titular">
                {kind === "natural" ? name : `${titular.first_name} ${titular.last_name}`.trim()} · {titular.email}
              </LeaderRow>
            </Leaders>
            <p className="text-tinta-3">
              Al dar de alta se crea la corredora con su suscripción y la cuenta del titular sin contraseña. El enlace de
              activación se muestra una sola vez.
            </p>
          </div>
        ) : null}
      </div>
    </SidePanel>
  );
}
