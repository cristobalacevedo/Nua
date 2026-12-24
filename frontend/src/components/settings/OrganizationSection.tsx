import React, { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  Button,
  Cifra,
  LeaderRow,
  Leaders,
  LoadingBlock,
  RutField,
  SectionHeader,
  Select,
  Switch,
  TextField,
  linkClasses,
  useToast,
} from "../ui";
import { PrivateImage } from "../PrivateFile";
import { useOrganization, useOrganizationActions } from "../../hooks/useOrganization";
import { useBankAccountTypes, useBanks, useRegions, useTowns } from "../../hooks/useCoreData";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { capitalize, countWords } from "../../utils/text";
import { organizationSchema, type OrganizationFormData } from "../../utils/schemas";
import type { Organization, Profile, PropertyAccess } from "../../types/api";

type Named = { id: number; name: string };
const byName = (a: Named, b: Named) => a.name.localeCompare(b.name, "es");

function toForm(org: Organization): OrganizationFormData {
  return {
    display_name: org.display_name,
    business_activity: org.business_activity,
    legal_representative_name: org.legal_representative_name,
    legal_representative_rut: org.legal_representative_rut,
    street: org.street,
    street_number: org.street_number,
    unit: org.unit,
    regionId: org.town_detail.region?.id ?? null,
    town: org.town,
    phone: org.phone,
    email: org.email,
    billing_email: org.billing_email,
    bank: org.bank,
    bank_account_type: org.bank_account_type,
    bank_account_number: org.bank_account_number,
  };
}

/**
 * Configuración > Corredora (anexos/mockup/consola/app-configuracion.html#corredora): los datos de la
 * corredora según su tipo. El tipo, el RUT y el nombre legal son de solo lectura (los corrige Nua);
 * el resto lo editan el titular y los administradores (permissions.manage_organization).
 */
export function OrganizationSection({ me }: { me: Profile }) {
  const { data: org, isLoading, isError } = useOrganization();
  if (isError) return <Alert severity="error">No se pudieron cargar los datos de la corredora.</Alert>;
  if (isLoading || !org) return <LoadingBlock label="Cargando la corredora" />;
  // Con la cuenta en solo lectura (suspendida o prueba vencida) nadie edita: se dice por qué.
  const readOnlyReason = me.organization?.access === "read_only" ? me.organization.read_only_reason : null;
  return <OrganizationForm org={org} editable={me.permissions.manage_organization} readOnlyReason={readOnlyReason} />;
}

const ACCESS_OPTIONS: {
  value: PropertyAccess;
  title: string;
  description: string;
}[] = [
  {
    value: "all",
    title: "Todas las propiedades",
    description: "Todo el equipo ve y trabaja toda la cartera, según su rol.",
  },
  {
    value: "assigned",
    title: "Solo las propias",
    description:
      "Cada corredor ve y trabaja solo las propiedades a su cargo, con sus propietarios, arrendatarios, contratos, pagos y gastos.",
  },
];

/**
 * Modo de acceso (solo persona jurídica): si cada corredor ve toda la cartera o solo las propiedades
 * a su cargo. Se guarda al elegir. El titular, los administradores, los supervisores y los invitados
 * ven siempre todo.
 */
function AccessMode({ org, editable }: { org: Organization; editable: boolean }) {
  const toast = useToast();
  const { update } = useOrganizationActions();
  const unassigned = org.unassigned_properties;
  const change = async (value: PropertyAccess) => {
    try {
      await update.mutateAsync({ property_access: value });
      toast.show(
        value === "assigned"
          ? "Desde ahora cada corredor ve solo sus propiedades."
          : "Desde ahora todo el equipo ve todas las propiedades.",
      );
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo cambiar el modo de acceso."), { tone: "signal" });
    }
  };
  const assignLink = (
    <Link to="/dashboard/propiedades?filtro=sin-corredor" className={linkClasses}>
      Asignarlas
    </Link>
  );
  const pending = capitalize(
    countWords(unassigned, "propiedad no tiene", "propiedades no tienen", {
      feminine: true,
    }),
  );

  return (
    <div id="acceso" className="mt-14 max-w-2xl">
      <h3 id="t-acceso" className="text-lg font-medium text-tinta">
        Acceso a las propiedades
      </h3>
      <p className="mt-1 text-sm text-tinta-2">
        Define qué propiedades ve cada corredor. El titular, los administradores, los supervisores y los invitados ven siempre
        todas.
      </p>
      <div role="radiogroup" aria-labelledby="t-acceso" className="mt-5 space-y-2">
        {ACCESS_OPTIONS.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 border border-linea p-4 has-[:checked]:border-tinta has-[:disabled]:cursor-default"
          >
            <input
              type="radio"
              name="acceso"
              value={option.value}
              checked={org.property_access === option.value}
              disabled={!editable || update.isPending}
              onChange={() => change(option.value)}
              className="mt-1 h-4 w-4 cursor-pointer accent-acento disabled:cursor-default"
            />
            <span>
              <span className="font-medium text-tinta">{option.title}</span>
              <span className="mt-1 block text-sm text-tinta-2">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
      {unassigned > 0 ? (
        org.property_access === "assigned" ? (
          <p className="mt-4 text-sm">
            <span className="text-ladrillo">{pending} corredor a cargo</span>: solo las ven quienes ven todo. {assignLink}
          </p>
        ) : (
          <p className="mt-4 text-sm text-tinta-3">
            {pending} corredor a cargo. Si cambias a «Solo las propias», solo las verán quienes ven todo. {assignLink}
          </p>
        )
      ) : null}
    </div>
  );
}

/** Avisos de pago por correo (RF12). Se envían una vez al día y cada cuota se avisa una sola vez. */
function PaymentNotices({ org, editable }: { org: Organization; editable: boolean }) {
  const toast = useToast();
  const { update } = useOrganizationActions();
  const change = async (data: Partial<Pick<Organization, "remind_tenants" | "notify_overdue">>) => {
    try {
      await update.mutateAsync(data);
      toast.show("Avisos de pago guardados.");
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."), { tone: "signal" });
    }
  };
  return (
    <div className="mt-14 max-w-2xl" id="avisos">
      <h3 className="text-lg font-medium text-tinta">Avisos de pago</h3>
      <p className="mt-1 text-sm text-tinta-2">Correos automáticos, una vez al día. Cada cuota se avisa una sola vez.</p>
      <div className="mt-5 space-y-5">
        <Switch
          label="Recordar el vencimiento a los arrendatarios"
          description={`Tres días antes, con el monto, la cuenta para transferir y el código de pago. Las respuestas llegan a ${org.email || "tu correo de contacto"}.`}
          checked={org.remind_tenants}
          disabled={!editable || update.isPending}
          onChange={(e) => change({ remind_tenants: e.target.checked })}
        />
        <Switch
          label="Avisar las cuotas atrasadas"
          description="Al corredor a cargo de la propiedad o, si no tiene, al titular."
          checked={org.notify_overdue}
          disabled={!editable || update.isPending}
          onChange={(e) => change({ notify_overdue: e.target.checked })}
        />
      </div>
    </div>
  );
}

const FIELDS = [
  "display_name",
  "business_activity",
  "legal_representative_name",
  "legal_representative_rut",
  "street",
  "street_number",
  "unit",
  "town",
  "phone",
  "email",
  "billing_email",
  "bank",
  "bank_account_type",
  "bank_account_number",
] as const;

function OrganizationForm({
  org,
  editable,
  readOnlyReason = null,
}: {
  org: Organization;
  editable: boolean;
  readOnlyReason?: string | null;
}) {
  const legal = org.kind === "legal";
  const toast = useToast();
  const { update, uploadLogo } = useOrganizationActions();
  const regions = useRegions();
  const banks = useBanks();
  const accountTypes = useBankAccountTypes();
  const { control, handleSubmit, watch, setValue, setError, reset, formState } = useForm<OrganizationFormData>({
    resolver: zodResolver(organizationSchema(org.kind)),
    defaultValues: toForm(org),
  });
  const errors = formState.errors;
  const regionId = watch("regionId");
  const towns = useTowns(regionId ?? undefined);
  const regionList = [...((regions.data ?? []) as Named[])];
  const townList = [...((towns.data ?? []) as Named[])].sort(byName);
  const bankList = [...((banks.data ?? []) as Named[])].sort(byName);
  const accountList = (accountTypes.data ?? []) as Named[];

  // Al cambiar de región, la comuna anterior ya no corresponde.
  const firstRegion = useRef(regionId);
  useEffect(() => {
    if (regionId !== firstRegion.current) {
      firstRegion.current = regionId;
      setValue("town", null);
    }
  }, [regionId, setValue]);

  const save = handleSubmit(async (form) => {
    const { regionId: _region, ...data } = form;
    try {
      const saved = await update.mutateAsync(data as Partial<Organization>);
      reset(toForm(saved));
      toast.show("Datos de la corredora guardados.");
    } catch (error) {
      const fields = apiFieldErrors(error);
      const known = FIELDS.filter((f) => fields[f]);
      known.forEach((f) => setError(f, { message: fields[f] }));
      if (!known.length) toast.show(apiErrorMessage(error, "No se pudieron guardar los datos."), { tone: "signal" });
    }
  });

  const onLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await uploadLogo.mutateAsync(file);
      toast.show("Logo actualizado.");
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo subir el logo."), {
        tone: "signal",
      });
    }
  };

  const text = (name: (typeof FIELDS)[number], label: React.ReactNode, props: React.ComponentProps<typeof TextField> = {}) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <TextField
          label={label}
          {...props}
          name={field.name}
          ref={field.ref}
          value={(field.value as string | null) ?? ""}
          onChange={field.onChange}
          onBlur={field.onBlur}
          error={Boolean(errors[name])}
          helperText={errors[name]?.message ?? props.helperText}
        />
      )}
    />
  );
  const numberSelect = (
    name: "town" | "bank" | "bank_account_type" | "regionId",
    label: string,
    options: Named[],
    placeholder: string,
  ) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select
          label={label}
          placeholder={placeholder}
          name={field.name}
          ref={field.ref}
          value={field.value == null ? "" : String(field.value)}
          onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : null)}
          onBlur={field.onBlur}
          error={Boolean(errors[name])}
          helperText={errors[name]?.message}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      )}
    />
  );

  return (
    <section aria-labelledby="t-corredora">
      <SectionHeader
        id="t-corredora"
        title="Datos de la corredora"
        aside={
          <span className="text-xs text-tinta-3">
            {legal ? "los editan el titular y los administradores" : "solo tú los editas"}
          </span>
        }
      />

      <Leaders className="mt-6 max-w-2xl">
        <LeaderRow label="Tipo">{legal ? "Persona jurídica" : "Persona natural · corredor independiente"}</LeaderRow>
        <LeaderRow label="RUT">
          <Cifra>{org.rut}</Cifra>
        </LeaderRow>
        <LeaderRow label={legal ? "Razón social" : "Nombre"}>{org.legal_display}</LeaderRow>
      </Leaders>
      <p className="mt-3 max-w-2xl text-xs text-tinta-3">
        Son la identidad legal de la corredora: para corregirlos, escribe a Nua.
      </p>

      {!editable ? (
        <p className="mt-8 max-w-2xl border-l-2 border-linea pl-3 text-sm text-tinta-2">
          {readOnlyReason ?? "Solo el titular y los administradores editan estos datos."}
        </p>
      ) : null}

      <form className="mt-8 max-w-2xl" noValidate onSubmit={save}>
        <fieldset disabled={!editable} className="space-y-5">
          <legend className="sr-only">Datos de la corredora</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("display_name", "Nombre que ven tus clientes")}
            {text(
              "business_activity",
              legal ? (
                "Giro"
              ) : (
                <>
                  Giro <span className="text-tinta-3">· si tienes inicio de actividades</span>
                </>
              ),
            )}
          </div>
          {legal ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {text("legal_representative_name", "Representante legal")}
              <Controller
                control={control}
                name="legal_representative_rut"
                render={({ field }) => (
                  <RutField
                    label="RUT del representante"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    className="cifra"
                    error={errors.legal_representative_rut?.message}
                  />
                )}
              />
            </div>
          ) : null}

          <fieldset className="space-y-4 border-t border-linea pt-5">
            <legend className="pr-3 text-sm font-medium text-tinta">
              Domicilio <span className="font-normal text-tinta-3">· obligatorio</span>
            </legend>
            <div className="grid gap-4 sm:grid-cols-[1fr_7rem_9rem]">
              {text("street", "Calle")}
              {text("street_number", "Número", { className: "cifra" })}
              {text("unit", "Depto u oficina")}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {numberSelect("regionId", "Región", regionList, "Elige la región")}
              {numberSelect("town", "Comuna", townList, regionId ? "Elige la comuna" : "Primero, la región")}
            </div>
          </fieldset>

          <fieldset className="space-y-4 border-t border-linea pt-5">
            <legend className="pr-3 text-sm font-medium text-tinta">Contacto</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {text("phone", "Teléfono", {
                className: "cifra",
                placeholder: "+56 2 2345 6789",
              })}
              {text("email", "Correo de contacto", { type: "email" })}
            </div>
            {text(
              "billing_email",
              <>
                Correo de facturación <span className="text-tinta-3">· donde Nua envía los cobros</span>
              </>,
              { type: "email" },
            )}
          </fieldset>

          <fieldset className="space-y-4 border-t border-linea pt-5">
            <legend className="pr-3 text-sm font-medium text-tinta">
              Cuenta para recibir arriendos <span className="font-normal text-tinta-3">· opcional, va en los recordatorios de pago</span>
            </legend>
            {numberSelect("bank", "Banco", bankList, "Sin cuenta")}
            <div className="grid gap-4 sm:grid-cols-2">
              {numberSelect("bank_account_type", "Tipo de cuenta", accountList, "Elige el tipo")}
              {text("bank_account_number", "Número de cuenta", {
                className: "cifra",
              })}
            </div>
          </fieldset>

          {editable ? (
            <div className="pt-2">
              <Button type="submit" loading={update.isPending}>
                Guardar datos de la corredora
              </Button>
            </div>
          ) : null}
        </fieldset>
      </form>

      {legal ? <AccessMode org={org} editable={editable} /> : null}
      <PaymentNotices org={org} editable={editable} />

      <div className="mt-12 max-w-2xl border-t border-linea pt-5">
        <h3 className="text-sm font-medium text-tinta">
          Logo <span className="font-normal text-tinta-3">· aparece en los comprobantes</span>
        </h3>
        <div className="mt-4 flex flex-wrap items-center gap-5">
          {org.logo ? (
            <PrivateImage src={org.logo} alt={`Logo de ${org.display_name}`} className="h-16 w-16 border border-linea object-contain" />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center border border-dashed border-linea text-xs text-tinta-3">
              Sin logo
            </div>
          )}
          {editable ? (
            <label className="text-sm">
              <span className="sr-only">Subir logo</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                onChange={onLogo}
                disabled={uploadLogo.isPending}
                className="block text-xs text-tinta-2 file:mr-3 file:rounded-sm file:border file:border-linea file:bg-papel file:px-3 file:py-1.5 file:text-xs file:text-tinta"
              />
            </label>
          ) : null}
        </div>
      </div>
    </section>
  );
}
