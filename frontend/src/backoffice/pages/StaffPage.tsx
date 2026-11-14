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
import { useConsoleToday, useStaff, useStaffActions, useStaffMe } from "../hooks";
import { STAFF_ROLE } from "../labels";
import { ActionPanel } from "../components/ActionPanel";
import { OneTimeLinkView, when } from "../components/Shared";
import type { OneTimeLink, PlatformRole, StaffMember } from "../types";

const ROLES: PlatformRole[] = ["OWNER", "OPERATOR", "VIEWER"];

/** Qué puede cada rol (plan, sección 5.2). */
const MATRIX: [string, boolean, boolean, boolean][] = [
  ["Ver el Resumen, las corredoras, los planes y la auditoría", true, true, true],
  ["Ver el RUT completo de las personas naturales", true, true, false],
  ["Dar de alta y editar corredoras", true, true, false],
  ["Cambiar suscripciones y ajustar límites", true, true, false],
  ["Pasar a jurídica y transferir la titularidad", true, true, false],
  ["Enlaces de restablecimiento y cuentas de las corredoras", true, true, false],
  ["Crear y editar planes", true, false, false],
  ["Administrar el staff y restablecer su verificación", true, false, false],
];

const fullName = (s: Pick<StaffMember, "first_name" | "last_name" | "email">) => `${s.first_name} ${s.last_name}`.trim() || s.email;

function StaffFormPanel({ member, meId, onClose }: { member?: StaffMember; meId?: number; onClose: () => void }) {
  const [values, setValues] = useState({
    email: member?.email ?? "",
    first_name: member?.first_name ?? "",
    last_name: member?.last_name ?? "",
    platform_role: member?.platform_role ?? ("OPERATOR" as PlatformRole),
    is_active: member?.is_active ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [link, setLink] = useState<OneTimeLink | null>(null);
  const [resetting, setResetting] = useState(false);
  const { create, update, resetMfa } = useStaffActions();
  const toast = useToast();
  const self = member?.id === meId;
  const saving = create.isPending || update.isPending;
  const set = <K extends keyof typeof values>(field: K, value: (typeof values)[K]) => setValues((c) => ({ ...c, [field]: value }));

  if (resetting && member) {
    return (
      <ActionPanel
        title="Restablecer la verificación en dos pasos"
        description={
          <p>
            Se borran el secreto y los códigos de recuperación de {fullName(member)}. En su próximo ingreso tendrá que volver a
            configurar la verificación. Hazlo solo si perdió el teléfono y los códigos, después de verificar que es la persona.
          </p>
        }
        confirmLabel="Restablecer"
        danger
        onClose={() => setResetting(false)}
        onSubmit={async (v) => {
          await resetMfa.mutateAsync({ id: member.id, reason: v.reason });
          toast.show(`${fullName(member)} configurará su verificación al ingresar.`);
          setResetting(false);
        }}
      />
    );
  }

  if (link) {
    return (
      <SidePanel open onClose={onClose} label="Staff" title={fullName(values)} subtitle={STAFF_ROLE[values.platform_role].label}
        footer={<Button onClick={onClose}>Listo</Button>}>
        <p className="mt-6 text-sm text-tinta-2">La cuenta quedó creada sin contraseña. La crea con este enlace y, al ingresar, configura la verificación en dos pasos.</p>
        <div className="mt-6">
          <OneTimeLinkView link={link} intro="Copia el enlace de activación y envíalo solo a" />
        </div>
      </SidePanel>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!member && !/^\S+@\S+\.\S+$/.test(values.email.trim())) found.email = "Escribe un correo válido.";
    if (!values.first_name.trim()) found.first_name = "Falta el nombre.";
    setErrors(found);
    setGeneral(null);
    if (Object.keys(found).length) return;
    try {
      if (member) {
        await update.mutateAsync({
          id: member.id,
          first_name: values.first_name.trim(),
          last_name: values.last_name.trim(),
          ...(self ? {} : { platform_role: values.platform_role, is_active: values.is_active }),
        });
        toast.show("Cuenta del staff guardada.");
        onClose();
      } else {
        const created = await create.mutateAsync({
          email: values.email.trim(),
          first_name: values.first_name.trim(),
          last_name: values.last_name.trim(),
          platform_role: values.platform_role,
        });
        setLink({ activation_link: created.activation_link, expires_at: created.expires_at, sent_to: created.email });
      }
    } catch (error) {
      setErrors(apiFieldErrors(error));
      setGeneral(apiErrorMessage(error, "No se pudo guardar la cuenta."));
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={saving}
      label="Staff"
      title={member ? fullName(member) : "Agregar al staff"}
      subtitle={member ? member.email : "La cuenta recibe un enlace para crear su contraseña."}
      footer={
        <>
          <Button type="submit" form="form-staff" loading={saving}>
            {member ? "Guardar" : "Crear la cuenta"}
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id="form-staff" className="mt-8 space-y-5" noValidate onSubmit={submit}>
        {general ? <Alert severity="error">{general}</Alert> : null}
        {!member ? (
          <TextField label="Correo" type="email" autoComplete="off" placeholder="nombre@nua.cl" value={values.email}
            onChange={(e) => set("email", e.target.value)} error={Boolean(errors.email)} helperText={errors.email} />
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Nombre" value={values.first_name} onChange={(e) => set("first_name", e.target.value)}
            error={Boolean(errors.first_name)} helperText={errors.first_name} />
          <TextField label="Apellidos" value={values.last_name} onChange={(e) => set("last_name", e.target.value)} />
        </div>
        <Select label="Rol" value={values.platform_role} disabled={self}
          onChange={(e) => set("platform_role", e.target.value as PlatformRole)}
          helperText={self ? "No puedes cambiar tu propio rol." : STAFF_ROLE[values.platform_role].description}>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {STAFF_ROLE[role].label}
            </option>
          ))}
        </Select>
        {member && !self ? (
          <Checkbox label="Cuenta activa" description="Una cuenta desactivada no puede ingresar a la consola."
            checked={values.is_active} onChange={(e) => set("is_active", e.target.checked)} />
        ) : null}
        {member ? (
          <div className="border-t border-linea pt-5 text-sm">
            <p className="text-tinta-2">
              Verificación en dos pasos: {member.mfa_enabled ? "configurada" : <span className="text-tinta-3">pendiente (se configura al ingresar)</span>}.
            </p>
            {member.mfa_enabled && !self ? (
              <button type="button" className="tactil mt-2 text-ladrillo underline decoration-linea underline-offset-4" onClick={() => setResetting(true)}>
                Restablecer la verificación en dos pasos
              </button>
            ) : null}
          </div>
        ) : null}
      </form>
    </SidePanel>
  );
}

/** Staff de la consola (anexos/mockup/consola/staff.html): solo el Owner lo administra. */
export default function StaffPage(): React.ReactElement {
  const me = useStaffMe();
  const today = useConsoleToday();
  const isOwner = Boolean(me.data?.permissions.manage_staff);
  const staff = useStaff({ enabled: isOwner });
  const [param, open, close] = useUrlPanel("persona");
  const member = staff.data?.find((s) => String(s.id) === param);

  if (me.data && !isOwner) {
    return (
      <PageIntro eyebrow="Personas con acceso a la consola" title="Staff" titleId="t-pagina">
        Solo una persona con rol Owner administra el staff.
      </PageIntro>
    );
  }
  const active = (staff.data ?? []).filter((s) => s.is_active);

  return (
    <>
      <PageIntro
        eyebrow="Personas con acceso a la consola"
        title="Staff"
        titleId="t-pagina"
        actions={<Button onClick={() => open("nueva")}>Agregar al staff</Button>}
      >
        {staff.data ? (
          <>
            {active.length} {active.length === 1 ? "persona tiene" : "personas tienen"} acceso:{" "}
            {ROLES.map((r) => `${active.filter((s) => s.platform_role === r).length} ${STAFF_ROLE[r].label}`).join(", ")}. Todas
            ingresan con verificación en dos pasos.
          </>
        ) : null}
      </PageIntro>

      <section className="mt-14" aria-labelledby="t-lista">
        <SectionHeader id="t-lista" title="Personas con acceso" />
        {staff.isLoading ? <LoadingBlock /> : null}
        {staff.isError ? <Alert severity="error" className="mt-6">No se pudo cargar el staff.</Alert> : null}
        {staff.data ? (
          <Table className="mt-4">
            <caption className="sr-only">Cuentas del staff. Selecciona una para editarla.</caption>
            <THead>
              <tr className="text-left">
                <TH>Nombre</TH>
                <TH>Rol</TH>
                <TH className="hidden sm:table-cell">Verificación en dos pasos</TH>
                <TH align="right" className="hidden md:table-cell">
                  Último ingreso
                </TH>
              </tr>
            </THead>
            <TBody>
              {staff.data.map((s) => (
                <TR key={s.id} onClick={() => open(s.id)}>
                  <TD>
                    <button type="button" className="text-left decoration-linea underline-offset-4 hover:underline"
                      onClick={(e) => { e.stopPropagation(); open(s.id); }}>
                      {fullName(s)}
                    </button>
                    {s.id === me.data?.id ? <span className="text-xs text-tinta-3"> · tú</span> : null}
                    {!s.is_active ? <span className="text-xs text-tinta-3"> · desactivada</span> : null}
                    <div className="mt-0.5 break-all text-xs text-tinta-3">{s.email}</div>
                  </TD>
                  <TD className="text-tinta-2">{STAFF_ROLE[s.platform_role].label}</TD>
                  <TD className="hidden sm:table-cell">
                    {s.mfa_enabled ? <span className="text-tinta-2">Configurada</span> : <span className="text-tinta-3">Pendiente</span>}
                  </TD>
                  <TD align="right" className="hidden whitespace-nowrap text-tinta-2 md:table-cell">
                    {when(s.last_login, today)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        ) : null}
      </section>

      <section className="mt-16" aria-labelledby="t-permisos">
        <SectionHeader id="t-permisos" title="Qué puede cada rol" />
        <Table className="mt-4">
          <caption className="sr-only">Permisos de cada rol del staff.</caption>
          <THead>
            <tr className="text-left">
              <TH>Acción</TH>
              {ROLES.map((r) => (
                <TH key={r} align="center">
                  {STAFF_ROLE[r].label}
                </TH>
              ))}
            </tr>
          </THead>
          <TBody>
            {MATRIX.map(([label, ...allowed]) => (
              <TR key={label} hover={false}>
                <TD className="text-tinta-2">{label}</TD>
                {allowed.map((ok, i) => (
                  <TD key={ROLES[i]} align="center">
                    {ok ? <><span aria-hidden="true">✓</span><span className="sr-only">Sí</span></> : <><span className="text-tinta-3" aria-hidden="true">—</span><span className="sr-only">No</span></>}
                  </TD>
                ))}
              </TR>
            ))}
          </TBody>
        </Table>
      </section>

      {param === "nueva" || member ? <StaffFormPanel key={param} member={member} meId={me.data?.id} onClose={close} /> : null}
    </>
  );
}
