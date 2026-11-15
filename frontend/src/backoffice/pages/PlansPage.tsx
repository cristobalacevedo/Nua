import React, { useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  LoadingBlock,
  PageIntro,
  SectionHeader,
  Select,
  SidePanel,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  TextField,
  useToast,
} from "../../components/ui";
import { useUrlPanel } from "../../hooks/useUrlState";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import type { OrganizationKind } from "../../types/api";
import { usePlanActions, usePlans, useStaffMe } from "../hooks";
import { KIND, formatUf } from "../labels";
import type { Plan } from "../types";

const limit = (n: number | null, format = (x: number) => x.toLocaleString("es-CL")) =>
  n == null ? <span className="text-tinta-3">sin límite</span> : <span className="cifra">{format(n)}</span>;
const storage = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toLocaleString("es-CL", { maximumFractionDigits: 1 })} GB` : `${mb} MB`);

type PlanValues = {
  code: string;
  name: string;
  organization_kind: OrganizationKind;
  price_uf: string;
  max_properties: string;
  max_users: string;
  max_storage_mb: string;
  includes_risk: boolean;
  is_offered: boolean;
};

const toValues = (plan?: Plan, kind: OrganizationKind = "legal"): PlanValues => ({
  code: plan?.code ?? "",
  name: plan?.name ?? "",
  organization_kind: plan?.organization_kind ?? kind,
  price_uf: plan?.price_uf ?? "",
  max_properties: plan?.max_properties == null ? "" : String(plan.max_properties),
  max_users: plan?.max_users == null ? "" : String(plan.max_users),
  max_storage_mb: plan?.max_storage_mb == null ? "" : String(plan.max_storage_mb),
  includes_risk: plan?.includes_risk ?? true,
  is_offered: plan?.is_offered ?? true,
});

/** Crear o editar un plan (solo el Owner). Un plan con suscripciones no cambia de tipo ni se borra: se retira. */
function PlanFormPanel({ plan, onClose }: { plan?: Plan; onClose: () => void }) {
  const [values, setValues] = useState<PlanValues>(() => toValues(plan));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const { create, update } = usePlanActions();
  const toast = useToast();
  const saving = create.isPending || update.isPending;
  const set = <K extends keyof PlanValues>(field: K, value: PlanValues[K]) => setValues((current) => ({ ...current, [field]: value }));
  const natural = values.organization_kind === "natural";
  const locked = Boolean(plan?.subscriptions_count);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!values.name.trim()) found.name = "Falta el nombre.";
    if (!plan && !/^[a-z0-9-]+$/.test(values.code)) found.code = "Solo minúsculas, números y guiones.";
    if (!/^\d+([.,]\d{1,2})?$/.test(values.price_uf.trim())) found.price_uf = "Un valor en UF, con hasta dos decimales.";
    setErrors(found);
    setGeneral(null);
    if (Object.keys(found).length) return;
    const number = (x: string) => (x.trim() === "" ? null : Number(x));
    const payload = {
      name: values.name.trim(),
      price_uf: values.price_uf.trim().replace(",", "."),
      max_properties: number(values.max_properties),
      max_users: natural ? null : number(values.max_users),
      max_storage_mb: number(values.max_storage_mb),
      includes_risk: values.includes_risk,
      is_offered: values.is_offered,
    } as Partial<Plan>;
    try {
      if (plan) await update.mutateAsync({ id: plan.id, ...payload });
      else await create.mutateAsync({ ...payload, code: values.code, organization_kind: values.organization_kind });
      toast.show(plan ? "Plan guardado." : "Plan creado.");
      onClose();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      setGeneral(apiErrorMessage(error, "No se pudo guardar el plan."));
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={saving}
      label={plan ? "Editar plan" : "Nuevo plan"}
      title={plan ? plan.name : "Nuevo plan"}
      subtitle={plan ? `${KIND[plan.organization_kind]} · ${plan.subscriptions_count} corredoras` : undefined}
      footer={
        <>
          <Button type="submit" form="form-plan" loading={saving}>
            {plan ? "Guardar" : "Crear el plan"}
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id="form-plan" className="mt-8 space-y-5" noValidate onSubmit={submit}>
        {general ? <Alert severity="error">{general}</Alert> : null}
        {!plan ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Tipo de corredora" value={values.organization_kind}
              onChange={(e) => set("organization_kind", e.target.value as OrganizationKind)}>
              <option value="legal">Persona jurídica</option>
              <option value="natural">Persona natural</option>
            </Select>
            <TextField label="Código" value={values.code} onChange={(e) => set("code", e.target.value)} error={Boolean(errors.code)}
              helperText={errors.code ?? "Interno y fijo, p. ej. corredora-pro."} />
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <TextField label="Nombre" value={values.name} onChange={(e) => set("name", e.target.value)} error={Boolean(errors.name)} helperText={errors.name} />
          <TextField label="Precio al mes (UF)" inputMode="decimal" value={values.price_uf} onChange={(e) => set("price_uf", e.target.value)}
            error={Boolean(errors.price_uf)} helperText={errors.price_uf} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Propiedades" type="number" min={0} value={values.max_properties} onChange={(e) => set("max_properties", e.target.value)}
            error={Boolean(errors.max_properties)} helperText={errors.max_properties ?? "Vacío: sin límite."} />
          <TextField label="Usuarios" type="number" min={1} value={natural ? "" : values.max_users} disabled={natural}
            onChange={(e) => set("max_users", e.target.value)} error={Boolean(errors.max_users)}
            helperText={errors.max_users ?? (natural ? "Persona natural: siempre uno." : "Vacío: sin límite.")} />
          <TextField label="Almacenamiento (MB)" type="number" min={0} value={values.max_storage_mb}
            onChange={(e) => set("max_storage_mb", e.target.value)} error={Boolean(errors.max_storage_mb)}
            helperText={errors.max_storage_mb ?? "Vacío: sin límite."} />
        </div>
        {/* Una debajo de la otra: el Checkbox del kit es inline y, seguidas, quedaban en la misma línea. */}
        <div className="flex flex-col gap-4">
          <Checkbox
            label="Incluye la evaluación de riesgo"
            description="Las corredoras con este plan pueden evaluar el riesgo de sus postulantes."
            checked={values.includes_risk}
            onChange={(e) => set("includes_risk", e.target.checked)}
          />
          <Checkbox
            label="Disponible para nuevas corredoras"
            description={
              values.is_offered
                ? "Se puede elegir al dar de alta una corredora o al cambiarle el plan."
                : "No disponible: nadie nuevo puede elegirlo, pero las corredoras que ya lo tienen lo conservan."
            }
            checked={values.is_offered}
            onChange={(e) => set("is_offered", e.target.checked)}
          />
        </div>
        {locked ? (
          <p className="text-xs text-tinta-3">
            Lo usan {plan!.subscriptions_count} corredoras: no cambia de tipo ni se borra. Bajar un límite no borra nada; esas corredoras
            solo dejan de poder crear más.
          </p>
        ) : null}
      </form>
    </SidePanel>
  );
}

/** Planes de la consola (anexos/mockup/consola/planes.html): todos los leen; solo el Owner los crea y edita. */
export default function PlansPage(): React.ReactElement {
  const plans = usePlans();
  const me = useStaffMe();
  const canManage = Boolean(me.data?.permissions.manage_plans);
  const [planParam, openPlan, closePlan] = useUrlPanel("plan");
  const editing = plans.data?.find((p) => String(p.id) === planParam);

  return (
    <>
      <PageIntro
        eyebrow="Oferta de Nua"
        title="Planes"
        titleId="t-pagina"
        actions={canManage ? <Button onClick={() => openPlan("nuevo")}>Nuevo plan</Button> : null}
      >
        Cada corredora tiene un plan de su tipo, con precio en UF y límites de propiedades, usuarios y almacenamiento.
        {canManage ? "" : " Solo un Owner los crea y edita."}
      </PageIntro>

      {plans.isLoading ? <LoadingBlock /> : null}
      {plans.isError ? <Alert severity="error" className="mt-10">No se pudieron cargar los planes.</Alert> : null}

      {(["natural", "legal"] as const).map((kind) => {
        const list = (plans.data ?? []).filter((p) => p.organization_kind === kind);
        if (!plans.data) return null;
        return (
          <section key={kind} className="mt-14" aria-labelledby={`t-${kind}`}>
            <SectionHeader id={`t-${kind}`} title={KIND[kind]} />
            <Table className="mt-4">
              <caption className="sr-only">Planes para {KIND[kind].toLowerCase()}.</caption>
              <THead>
                <tr className="text-left">
                  <TH>Plan</TH>
                  <TH align="right">Al mes</TH>
                  <TH align="right" className="hidden sm:table-cell">Propiedades</TH>
                  {kind === "legal" ? <TH align="right" className="hidden md:table-cell">Usuarios</TH> : null}
                  <TH align="right" className="hidden md:table-cell">Almacenamiento</TH>
                  <TH className="hidden lg:table-cell">Riesgo</TH>
                  <TH align="right">Corredoras</TH>
                </tr>
              </THead>
              <TBody>
                {list.map((p) => (
                  <TR key={p.id} onClick={canManage ? () => openPlan(p.id) : undefined} hover={canManage}>
                    <TD>
                      {canManage ? (
                        <button type="button" className="text-left decoration-linea underline-offset-4 hover:underline"
                          onClick={(e) => { e.stopPropagation(); openPlan(p.id); }}>
                          {p.name}
                        </button>
                      ) : (
                        p.name
                      )}
                      <div className="mt-0.5 text-xs text-tinta-3">
                        <span className="cifra">{p.code}</span>
                        {p.is_offered ? "" : " · no disponible"}
                      </div>
                    </TD>
                    <TD align="right" className="cifra whitespace-nowrap">{formatUf(p.price_uf)}</TD>
                    <TD align="right" className="hidden sm:table-cell">{limit(p.max_properties)}</TD>
                    {kind === "legal" ? <TD align="right" className="hidden md:table-cell">{limit(p.max_users)}</TD> : null}
                    <TD align="right" className="hidden md:table-cell">{limit(p.max_storage_mb, storage)}</TD>
                    <TD className="hidden text-tinta-2 lg:table-cell">{p.includes_risk ? "Incluido" : <span className="text-tinta-3">No</span>}</TD>
                    <TD align="right" className="cifra">{p.subscriptions_count}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </section>
        );
      })}

      <section className="mt-16 max-w-3xl" aria-labelledby="t-reglas">
        <SectionHeader id="t-reglas" title="Cómo se aplican" />
        <ul className="mt-4 space-y-2 text-sm text-tinta-2">
          {[
            "El límite de cada corredora es el de su plan, salvo que la consola lo haya ajustado en su ficha.",
            "Las propiedades archivadas no cuentan. En persona natural el usuario es siempre uno, sin importar el plan.",
            "Bajar un límite por debajo del uso no borra nada: la corredora solo deja de poder crear más.",
            "Un plan con suscripciones no se borra: deja de estar disponible para nuevas corredoras y las que lo tienen lo conservan.",
            "Sin «Riesgo», la corredora no ve esa página y la API responde que su plan no la incluye.",
          ].map((rule) => (
            <li key={rule} className="flex gap-2">
              <span className="text-tinta-3" aria-hidden="true">
                —
              </span>
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </section>

      {canManage && (planParam === "nuevo" || editing) ? <PlanFormPanel key={planParam} plan={editing} onClose={closePlan} /> : null}
    </>
  );
}
