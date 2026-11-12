import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Cifra, LeaderRow, Leaders, SectionHeader, TextField, useToast } from "../ui";
import { useToday } from "../../hooks/useMe";
import { accountRoleLabel } from "../../utils/roles";
import { useProfileActions } from "../../hooks/useUsers";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { accessLabel } from "../../utils/dates";
import { accountSchema, type AccountFormData } from "../../utils/schemas";
import type { Profile } from "../../types/api";

const FIELDS: (keyof AccountFormData)[] = ["first_name", "last_name", "email"];

/** Mi cuenta: nombre, apellidos y correo (PATCH api/users/me/); usuario, rol y último acceso, fijos. */
export function AccountSection({ me }: { me: Profile }) {
  const today = useToday();
  const toast = useToast();
  const { update } = useProfileActions();
  const { register, handleSubmit, formState, setError, reset } = useForm<AccountFormData>({
    resolver: zodResolver(accountSchema),
    defaultValues: { first_name: me.first_name, last_name: me.last_name, email: me.email },
  });
  const errors = formState.errors;

  const save = handleSubmit(async (form) => {
    try {
      const saved = await update.mutateAsync(form);
      reset({ first_name: saved.first_name, last_name: saved.last_name, email: saved.email });
      toast.show("Cambios guardados.");
    } catch (error) {
      const fields = apiFieldErrors(error);
      const known = FIELDS.filter((f) => fields[f]);
      known.forEach((f) => setError(f, { message: fields[f] }));
      if (!known.length) toast.show(apiErrorMessage(error, "No se pudieron guardar los cambios."), { tone: "signal" });
    }
  });

  return (
    <section aria-labelledby="t-cuenta">
      <SectionHeader id="t-cuenta" title="Mi cuenta" />
      <p className="mt-3 max-w-[60ch] text-sm text-tinta-2">
        Tu nombre y tu correo quedan en el historial de cada cambio que haces en la cartera.
      </p>
      <form className="mt-8 max-w-xl space-y-5" noValidate onSubmit={save}>
        <div className="grid grid-cols-2 gap-4">
          <TextField
            label="Nombre"
            autoComplete="given-name"
            {...register("first_name")}
            error={Boolean(errors.first_name)}
            helperText={errors.first_name?.message}
          />
          <TextField
            label="Apellidos"
            autoComplete="family-name"
            {...register("last_name")}
            error={Boolean(errors.last_name)}
            helperText={errors.last_name?.message}
          />
        </div>
        <TextField
          label="Correo electrónico"
          type="email"
          autoComplete="email"
          {...register("email")}
          error={Boolean(errors.email)}
          helperText={errors.email?.message ?? "Con él ingresas a Nua. Es único: nadie más puede usarlo."}
        />
        <Leaders className="border-t border-linea pt-5">
          {me.rut ? (
            <LeaderRow label="RUT">
              <Cifra>{me.rut}</Cifra>
            </LeaderRow>
          ) : null}
          {me.organization ? <LeaderRow label="Corredora">{me.organization.display_name}</LeaderRow> : null}
          <LeaderRow label="Rol">
            {accountRoleLabel(me)} <span className="text-tinta-3">· no puedes cambiar tu propio rol</span>
          </LeaderRow>
          <LeaderRow label="Último acceso">{accessLabel(me.last_login, today)}</LeaderRow>
        </Leaders>
        <div className="pt-2">
          <Button type="submit" loading={update.isPending}>
            Guardar cambios
          </Button>
        </div>
      </form>
    </section>
  );
}
