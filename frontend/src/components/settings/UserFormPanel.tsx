import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Button, RutField, Select, SidePanel, TextField, buttonClasses, linkClasses, useToast } from "../ui";
import { timeZoneOptionsFor } from "./timezones";
import { displayName } from "../../hooks/useMe";
import { useUserActions } from "../../hooks/useUsers";
import { useTransferOwnership } from "../../hooks/useOrganization";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { accessLabel, DEFAULT_TIMEZONE } from "../../utils/dates";
import { accountRoleLabel, ROLES } from "../../utils/roles";
import { countWords } from "../../utils/text";
import { teamUserSchema, type TeamUserFormData } from "../../utils/schemas";
import type { Profile, PublicId, Role, User } from "../../types/api";

interface UserFormPanelProps {
  open: boolean;
  /** null: agregar un usuario. */
  user: User | null;
  me: Profile;
  /** Todo el equipo, para elegir al nuevo titular. */
  team: User[];
  today: string;
  onClose: () => void;
}

const FIELDS: (keyof TeamUserFormData)[] = ["first_name", "last_name", "email", "rut", "role", "timezone", "password"];

/**
 * Agregar o editar un usuario de Equipo. Con una cuenta de rango igual o mayor (o la del titular), el
 * panel es de solo lectura; en la propia no se cambia el rol ni se elimina (UserAccessPolicy). El
 * titular transfiere la titularidad desde su propia cuenta.
 */
export function UserFormPanel(props: UserFormPanelProps) {
  if (!props.open) return null;
  const organization = props.me.organization;
  const limit = organization?.limits?.users ?? null;
  // Al agregar con el cupo del plan lleno, se explica qué hacer en vez del formulario (plan de la consola, 4.6).
  if (props.user == null && limit != null && (organization?.usage?.users ?? 0) >= limit)
    return (
      <UserLimitPanel
        limit={limit}
        used={organization?.usage?.users ?? 0}
        plan={organization?.subscription?.plan.name ?? null}
        canViewPlan={props.me.permissions.view_plan}
        onClose={props.onClose}
      />
    );
  return <UserForm key={props.user?.id ?? "nuevo"} {...props} />;
}

function UserLimitPanel({
  limit,
  used,
  plan,
  canViewPlan,
  onClose,
}: {
  limit: number;
  used: number;
  plan: string | null;
  canViewPlan: boolean;
  onClose: () => void;
}) {
  return (
    <SidePanel
      open
      onClose={onClose}
      label="Límite del plan"
      title="Usas todos los usuarios de tu plan"
      footer={
        <>
          {canViewPlan ? (
            <Link to="/dashboard/configuracion/plan" className={buttonClasses({ variant: "outline", color: "neutral" })}>
              Ver plan y uso
            </Link>
          ) : null}
          <Button variant="outline" color="neutral" onClick={onClose}>
            Cerrar
          </Button>
        </>
      }
    >
      <p className="mt-6 text-sm text-tinta-2">
        {plan ? `Tu plan ${plan}` : "Tu cuenta"} permite <span className="cifra">{limit}</span> usuarios y ya tienes{" "}
        <span className="cifra">{used}</span> activos. Elimina la cuenta de alguien que ya no trabaje en la corredora o escribe a
        Nua para ampliar el cupo.
      </p>
    </SidePanel>
  );
}

function UserForm({ user, me, team, today, onClose }: UserFormPanelProps) {
  const isNew = user == null;
  const self = user?.id === me.id;
  const titular = user?.role === "MASTER";
  const editable = isNew || self || Boolean(user?.manageable);
  const canDelete = !isNew && !self && editable;
  const { create, update, remove } = useUserActions();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const busy = create.isPending || update.isPending || remove.isPending;

  const assignable = me.permissions.assignable_roles;
  const roles = ROLES.filter((r) => assignable.includes(r.id) || r.id === user?.role);
  const defaultRole: Role = user?.role ?? (assignable.includes("USER") ? "USER" : (assignable[assignable.length - 1] ?? "GUEST"));
  const zones = timeZoneOptionsFor(user?.timezone ?? DEFAULT_TIMEZONE);

  const { register, control, handleSubmit, formState, setError } = useForm<TeamUserFormData>({
    resolver: zodResolver(teamUserSchema(isNew ? "new" : "edit")),
    defaultValues: {
      first_name: user?.first_name ?? "",
      last_name: user?.last_name ?? "",
      email: user?.email ?? "",
      rut: user?.rut ?? "",
      role: defaultRole,
      timezone: user?.timezone ?? DEFAULT_TIMEZONE,
      password: "",
    },
  });
  const errors = formState.errors;

  if (transferring && self) return <TransferPanel me={me} team={team} onBack={() => setTransferring(false)} onDone={onClose} />;

  const save = handleSubmit(async (form) => {
    setServerError(null);
    const person = {
      first_name: form.first_name,
      last_name: form.last_name,
      email: form.email,
      rut: form.rut,
      timezone: form.timezone,
    };
    try {
      if (isNew) {
        await create.mutateAsync({
          ...person,
          role: form.role,
          password: form.password,
        });
        toast.show(`${form.first_name} ya tiene acceso: ingresa con ${form.email}.`);
      } else if (self) {
        // La cuenta propia se edita con las reglas del perfil: sin rol ni contraseña.
        await update.mutateAsync({ id: user.id, ...person });
        toast.show("Cambios guardados.");
      } else {
        await update.mutateAsync({
          id: user.id,
          ...person,
          role: form.role,
          ...(form.password ? { password: form.password } : {}),
        });
        toast.show("Cambios guardados.");
      }
      onClose();
    } catch (error) {
      const fields = apiFieldErrors(error);
      const known = FIELDS.filter((f) => fields[f]);
      known.forEach((f) => setError(f, { message: fields[f] }));
      if (!known.length) setServerError(apiErrorMessage(error, "No se pudieron guardar los cambios. Intenta de nuevo."));
    }
  });

  const destroy = async () => {
    if (!user) return;
    setServerError(null);
    try {
      await remove.mutateAsync(user.id);
      toast.show("Usuario eliminado.");
      onClose();
    } catch (error) {
      setConfirming(false);
      setServerError(apiErrorMessage(error, "No se pudo eliminar el usuario."));
    }
  };

  const assigned = user?.assigned_properties ?? 0;
  const footer = !editable ? (
    <Button variant="outline" color="neutral" onClick={onClose}>
      Cerrar
    </Button>
  ) : confirming && user ? (
    <>
      <p className="w-full text-sm text-tinta">¿Eliminar a {displayName(user)}? Perderá el acceso de inmediato.</p>
      <Button color="danger" onClick={destroy} loading={remove.isPending}>
        Eliminar
      </Button>
      <Button variant="outline" color="neutral" onClick={() => setConfirming(false)} disabled={remove.isPending}>
        Cancelar
      </Button>
    </>
  ) : (
    <>
      <Button type="submit" form="form-usuario" loading={create.isPending || update.isPending}>
        {isNew ? "Agregar" : "Guardar cambios"}
      </Button>
      <Button variant="outline" color="neutral" onClick={onClose} disabled={busy}>
        Cancelar
      </Button>
      {canDelete ? (
        <Button
          variant="outline"
          color="danger"
          className="ml-auto"
          onClick={() => setConfirming(true)}
          // Los datos son de la corredora: antes de eliminar la cuenta se reasignan sus propiedades.
          disabled={busy || assigned > 0}
        >
          Eliminar
        </Button>
      ) : null}
      {self && me.permissions.transfer_ownership ? (
        <Button variant="outline" color="neutral" className="ml-auto" onClick={() => setTransferring(true)} disabled={busy}>
          Transferir la titularidad
        </Button>
      ) : null}
      {self ? <p className="w-full text-xs text-tinta-3">No puedes eliminar tu propia cuenta ni cambiar tu rol.</p> : null}
      {canDelete && assigned > 0 && user ? (
        <p className="w-full text-xs text-tinta-3">
          Para eliminarla, primero{" "}
          <Link to={`/dashboard/propiedades?corredor=${user.id}`} className={linkClasses}>
            reasigna sus{" "}
            {countWords(assigned, "propiedad", "propiedades", {
              feminine: true,
            })}
          </Link>
          .
        </p>
      ) : null}
    </>
  );

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={busy}
      label="Usuario"
      title={isNew ? "Agregar usuario" : displayName(user)}
      subtitle={
        user
          ? `${accountRoleLabel(user)} · ${user.last_login ? `último acceso ${accessLabel(user.last_login, today)}` : "todavía no ingresa"}`
          : undefined
      }
      footer={footer}
    >
      {titular && !self ? (
        <p className="mt-6 border-l-2 border-linea pl-3 text-sm text-tinta-2">
          Es el titular: responde por la corredora ante Nua. Solo él puede transferir la titularidad desde su cuenta.
        </p>
      ) : !editable ? (
        <p className="mt-6 border-l-2 border-linea pl-3 text-sm text-tinta-2">
          Tiene un rango igual o mayor al tuyo: puedes ver su cuenta, pero no modificarla.
        </p>
      ) : null}
      <form id="form-usuario" className="mt-8 space-y-5" noValidate onSubmit={save}>
        {serverError ? <Alert severity="error">{serverError}</Alert> : null}
        <fieldset disabled={!editable || busy} className="space-y-5">
          <legend className="sr-only">Datos del usuario</legend>
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Nombre"
              {...register("first_name")}
              error={Boolean(errors.first_name)}
              helperText={errors.first_name?.message}
            />
            <TextField
              label="Apellidos"
              {...register("last_name")}
              error={Boolean(errors.last_name)}
              helperText={errors.last_name?.message}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Correo"
              type="email"
              placeholder="nombre@ejemplo.cl"
              {...register("email")}
              error={Boolean(errors.email)}
              helperText={errors.email?.message ?? "Con él ingresa a Nua."}
            />
            <Controller
              control={control}
              name="rut"
              render={({ field }) => (
                <RutField
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  className="cifra"
                  hint="Único en la corredora."
                  error={errors.rut?.message}
                />
              )}
            />
          </div>
          {self && user ? (
            <Select label="Rol" value={user.role} disabled onChange={() => {}}>
              <option value={user.role}>{accountRoleLabel(user)}</option>
            </Select>
          ) : (
            <Select
              label="Rol"
              {...register("role")}
              disabled={titular}
              error={Boolean(errors.role)}
              helperText={errors.role?.message ?? ROLES.find((r) => r.id === (user?.role ?? defaultRole))?.description}
            >
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.label}
                </option>
              ))}
            </Select>
          )}
          {user && assigned > 0 ? (
            <p className="text-sm text-tinta-2">
              A su cargo:{" "}
              <Link to={`/dashboard/propiedades?corredor=${user.id}`} className={linkClasses}>
                {countWords(assigned, "propiedad", "propiedades", {
                  feminine: true,
                })}
              </Link>
            </p>
          ) : null}
          <Select
            label="Zona horaria"
            {...register("timezone")}
            error={Boolean(errors.timezone)}
            helperText={errors.timezone?.message}
          >
            {zones.map((zone) => (
              <option key={zone.value} value={zone.value}>
                {zone.label}
              </option>
            ))}
          </Select>
          {isNew ? (
            <TextField
              label="Contraseña inicial"
              type="password"
              autoComplete="new-password"
              {...register("password")}
              error={Boolean(errors.password)}
              helperText={errors.password?.message ?? "Compártela por un canal seguro; la persona puede cambiarla en Seguridad."}
            />
          ) : editable && !self ? (
            <TextField
              label="Nueva contraseña (opcional)"
              type="password"
              autoComplete="new-password"
              {...register("password")}
              error={Boolean(errors.password)}
              helperText={errors.password?.message ?? "Déjala en blanco para mantener la actual."}
            />
          ) : null}
        </fieldset>
      </form>
    </SidePanel>
  );
}

/** El titular entrega la titularidad a alguien activo del equipo y pasa a Administrador (plan 4.2). */
function TransferPanel({ me, team, onBack, onDone }: { me: Profile; team: User[]; onBack: () => void; onDone: () => void }) {
  const transfer = useTransferOwnership();
  const toast = useToast();
  const candidates = team.filter((u) => u.id !== me.id && u.last_login != null);
  const [target, setTarget] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{
    new_titular?: string;
    password?: string;
    general?: string;
  }>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!target) next.new_titular = "Elige al nuevo titular.";
    if (!password) next.password = "Escribe tu contraseña para confirmar que eres tú.";
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      const result = await transfer.mutateAsync({
        new_titular: target,
        password,
      });
      toast.show(`${result.detail} Tú quedaste como Administrador.`);
      onDone();
    } catch (error) {
      const fields = apiFieldErrors(error);
      setErrors({
        new_titular: fields.new_titular,
        password: fields.password,
        general:
          fields.new_titular || fields.password ? undefined : apiErrorMessage(error, "No se pudo transferir la titularidad."),
      });
    }
  };

  return (
    <SidePanel
      open
      onClose={onDone}
      disableDismiss={transfer.isPending}
      label="Titularidad"
      title="Transferir la titularidad"
      footer={
        <>
          <Button type="submit" form="form-transferir" loading={transfer.isPending}>
            Transferir
          </Button>
          <Button variant="outline" color="neutral" onClick={onBack} disabled={transfer.isPending}>
            Volver
          </Button>
        </>
      }
    >
      <p className="mt-6 text-sm text-tinta-2">
        El titular responde por {me.organization?.display_name ?? "la corredora"} ante Nua y es el único que puede transferir este
        rol. Tú pasarás a ser Administrador.
      </p>
      <form id="form-transferir" className="mt-8 space-y-5" noValidate onSubmit={submit}>
        {errors.general ? <Alert severity="error">{errors.general}</Alert> : null}
        <Select
          label="Nuevo titular"
          placeholder={candidates.length ? "Elige a alguien del equipo" : "Nadie más ha ingresado todavía"}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          error={Boolean(errors.new_titular)}
          helperText={errors.new_titular ?? "Solo personas con la cuenta activa que ya ingresaron."}
        >
          {candidates.map((u) => (
            <option key={u.id} value={u.id}>
              {displayName(u)} · {accountRoleLabel(u)}
            </option>
          ))}
        </Select>
        <TextField
          label="Tu contraseña"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={Boolean(errors.password)}
          helperText={errors.password ?? "Para confirmar que eres tú."}
        />
      </form>
    </SidePanel>
  );
}
