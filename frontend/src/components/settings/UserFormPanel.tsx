import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Button, Select, SidePanel, TextField, useToast } from "../ui";
import { timeZoneOptionsFor } from "./timezones";
import { displayName } from "../../hooks/useMe";
import { useUserActions } from "../../hooks/useUsers";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { accessLabel, DEFAULT_TIMEZONE } from "../../utils/dates";
import { accountRoleLabel, ROLES } from "../../utils/roles";
import { teamUserSchema, type TeamUserFormData } from "../../utils/schemas";
import type { Profile, Role, User } from "../../types/api";

interface UserFormPanelProps {
  open: boolean;
  /** null: agregar un usuario. */
  user: User | null;
  me: Profile;
  today: string;
  onClose: () => void;
}

const FIELDS: (keyof TeamUserFormData)[] = ["first_name", "last_name", "email", "username", "role", "timezone", "password"];

/**
 * Agregar o editar un usuario de Equipo. Con una cuenta de rango igual o mayor, el panel es de solo
 * lectura; en la propia no se cambian el usuario ni el rol, ni se elimina (UserAccessPolicy).
 */
export function UserFormPanel(props: UserFormPanelProps) {
  if (!props.open) return null;
  return <UserForm key={props.user?.id ?? "nuevo"} {...props} />;
}

function UserForm({ user, me, today, onClose }: UserFormPanelProps) {
  const isNew = user == null;
  const self = user?.id === me.id;
  const editable = isNew || self || Boolean(user?.manageable);
  const canDelete = !isNew && !self && editable;
  const { create, update, remove } = useUserActions();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const busy = create.isPending || update.isPending || remove.isPending;

  const assignable = me.permissions.assignable_roles;
  const roles = ROLES.filter((r) => assignable.includes(r.id) || r.id === user?.role);
  const defaultRole: Role = user?.role ?? (assignable.includes("USER") ? "USER" : (assignable[assignable.length - 1] ?? "GUEST"));
  const zones = timeZoneOptionsFor(user?.timezone ?? DEFAULT_TIMEZONE);

  const { register, handleSubmit, formState, setError } = useForm<TeamUserFormData>({
    resolver: zodResolver(teamUserSchema(isNew ? "new" : "edit")),
    defaultValues: {
      first_name: user?.first_name ?? "",
      last_name: user?.last_name ?? "",
      email: user?.email ?? "",
      username: user?.username ?? "",
      role: defaultRole,
      timezone: user?.timezone ?? DEFAULT_TIMEZONE,
      password: "",
    },
  });
  const errors = formState.errors;

  const save = handleSubmit(async (form) => {
    setServerError(null);
    const person = { first_name: form.first_name, last_name: form.last_name, email: form.email, timezone: form.timezone };
    try {
      if (isNew) {
        await create.mutateAsync({ ...person, username: form.username, role: form.role, password: form.password });
        toast.show(`${form.first_name} ya tiene acceso.`);
      } else if (self) {
        // La cuenta propia se edita con las reglas del perfil: sin usuario, rol ni contraseña.
        await update.mutateAsync({ id: user.id, ...person });
        toast.show("Cambios guardados.");
      } else {
        await update.mutateAsync({
          id: user.id,
          ...person,
          username: form.username,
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
        <Button variant="outline" color="danger" className="ml-auto" onClick={() => setConfirming(true)} disabled={busy}>
          Eliminar
        </Button>
      ) : null}
      {self ? <p className="w-full text-xs text-tinta-3">No puedes eliminar tu propia cuenta.</p> : null}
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
      {!editable ? (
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
          <TextField
            label="Correo electrónico"
            type="email"
            placeholder="nombre@ejemplo.cl"
            {...register("email")}
            error={Boolean(errors.email)}
            helperText={errors.email?.message}
          />
          {self && user ? (
            // Sin registrar en el formulario: los valores quedan los de la cuenta y no se envían.
            <div className="grid grid-cols-2 gap-4">
              <TextField label="Usuario" className="cifra" value={user.username} disabled readOnly />
              <Select label="Rol" value={user.role} disabled onChange={() => {}}>
                <option value={user.role}>{accountRoleLabel(user)}</option>
              </Select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <TextField
                label="Usuario"
                className="cifra"
                autoComplete="off"
                {...register("username")}
                error={Boolean(errors.username)}
                helperText={errors.username?.message}
              />
              <Select label="Rol" {...register("role")} error={Boolean(errors.role)} helperText={errors.role?.message}>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.label}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {self ? <p className="text-xs text-tinta-3">No puedes cambiar tu propio usuario ni tu rol.</p> : null}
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
