import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, LeaderRow, Leaders, LoadingBlock, PageIntro, SectionHeader, TextField, useToast } from "../../components/ui";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { decodeJwt } from "../../utils/jwt";
import { passwordReady, passwordRules } from "../../utils/passwordRules";
import { signOut } from "../api";
import { useAccountActions, useConsoleToday, useStaffMe } from "../hooks";
import { STAFF_ROLE } from "../labels";
import { useConsoleSession } from "../session";
import { CopyCodes, when } from "../components/Shared";
import type { StaffProfile } from "../types";

function PasswordForm({ me }: { me: StaffProfile }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { changePassword } = useAccountActions();
  const toast = useToast();
  const owner = { first_name: me.first_name, last_name: me.last_name, email: me.email };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!current) found.current_password = "Escribe tu contraseña actual.";
    if (!passwordReady(password, repeat, owner)) found.new_password = password ? "La contraseña no cumple las reglas." : "Escribe la nueva contraseña.";
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      await changePassword.mutateAsync({ current_password: current, new_password: password });
      setCurrent("");
      setPassword("");
      setRepeat("");
      toast.show("Contraseña cambiada.");
    } catch (error) {
      const fields = apiFieldErrors(error);
      setErrors(Object.keys(fields).length ? fields : { general: apiErrorMessage(error, "No se pudo cambiar la contraseña.") });
    }
  };

  return (
    <form className="mt-6 max-w-md space-y-5" noValidate onSubmit={submit}>
      {errors.general ? <Alert severity="error">{errors.general}</Alert> : null}
      <input type="email" autoComplete="username" value={me.email} readOnly hidden />
      <TextField label="Contraseña actual" type="password" autoComplete="current-password" value={current}
        onChange={(e) => setCurrent(e.target.value)} error={Boolean(errors.current_password)} helperText={errors.current_password} />
      <TextField label="Nueva contraseña" type="password" autoComplete="new-password" value={password}
        onChange={(e) => setPassword(e.target.value)} error={Boolean(errors.new_password)} helperText={errors.new_password} />
      <TextField label="Repite la nueva contraseña" type="password" autoComplete="new-password" value={repeat}
        onChange={(e) => setRepeat(e.target.value)} />
      <ul aria-label="Reglas de la contraseña" className="space-y-1 text-xs text-tinta-3">
        {passwordRules(password, repeat, owner).map((rule) => (
          <li key={rule.text} className={rule.ok === false ? "text-ladrillo" : rule.ok ? "text-tinta-2" : undefined}>
            {rule.text}
          </li>
        ))}
      </ul>
      <Button type="submit" loading={changePassword.isPending}>
        Cambiar la contraseña
      </Button>
    </form>
  );
}

function RecoveryCodes({ me }: { me: StaffProfile }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const { recoveryCodes } = useAccountActions();

  if (codes) {
    return (
      <div className="mt-6 max-w-md border-l-2 border-acento-vivo pl-4">
        <p className="text-sm text-tinta-2">
          Tus códigos nuevos. Los anteriores ya no sirven. <strong className="font-medium text-tinta">No se volverán a mostrar.</strong>
        </p>
        <CopyCodes codes={codes} />
        <Button size="sm" className="ml-3 mt-5" onClick={() => setCodes(null)}>
          Listo, los guardé
        </Button>
      </div>
    );
  }
  if (!open) {
    return (
      <Button variant="outline" color="neutral" className="mt-6" onClick={() => setOpen(true)}>
        Generar códigos nuevos
      </Button>
    );
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Escribe los seis dígitos de tu aplicación.");
      return;
    }
    setError(null);
    try {
      const result = await recoveryCodes.mutateAsync(code.trim());
      setCodes(result.recovery_codes);
      setOpen(false);
      setCode("");
    } catch (err) {
      setError(apiFieldErrors(err).code ?? apiErrorMessage(err, "El código no es válido."));
    }
  };
  return (
    <form className="mt-6 max-w-xs space-y-4" noValidate onSubmit={submit}>
      <TextField label="Código de tu aplicación" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} error={Boolean(error)}
        helperText={error ?? `Reemplaza los ${me.recovery_codes_left} códigos que te quedan.`} className="cifra" />
      <div className="flex gap-3">
        <Button type="submit" loading={recoveryCodes.isPending}>
          Generar
        </Button>
        <Button variant="outline" color="neutral" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/** Mi cuenta en la consola (anexos/mockup/consola/cuenta.html): datos, contraseña, verificación y sesión. */
export default function AccountPage(): React.ReactElement {
  const me = useStaffMe();
  const today = useConsoleToday();
  const refresh = useConsoleSession((s) => s.refresh);
  const navigate = useNavigate();
  if (me.isLoading || !me.data) return me.isError ? <Alert severity="error">No se pudo cargar tu cuenta.</Alert> : <LoadingBlock />;
  const data = me.data;
  const exp = refresh ? (decodeJwt(refresh)?.exp as number | undefined) : undefined;
  const ends = exp ? new Date(exp * 1000) : null;
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <>
      <PageIntro eyebrow="Staff de Nua" title="Mi cuenta" titleId="t-pagina">
        {`${data.first_name} ${data.last_name}`.trim() || data.email}, tu rol es {STAFF_ROLE[data.platform_role].label}.
      </PageIntro>

      <div className="mt-14 grid gap-x-12 gap-y-14 lg:grid-cols-2">
        <section aria-labelledby="t-datos">
          <SectionHeader id="t-datos" title="Datos" />
          <Leaders className="mt-6 max-w-xl text-sm">
            <LeaderRow label="Nombre">{`${data.first_name} ${data.last_name}`.trim() || "—"}</LeaderRow>
            <LeaderRow label="Correo">{data.email}</LeaderRow>
            <LeaderRow label="Rol">{STAFF_ROLE[data.platform_role].label}</LeaderRow>
            <LeaderRow label="Zona horaria">{data.timezone}</LeaderRow>
          </Leaders>
          <p className="mt-4 text-xs text-tinta-3">{STAFF_ROLE[data.platform_role].description} Tu nombre y rol los cambia un Owner.</p>
        </section>

        <section aria-labelledby="t-mfa">
          <SectionHeader id="t-mfa" title="Verificación en dos pasos" />
          <p className="mt-6 text-sm text-tinta-2">
            {data.mfa_enabled ? "Configurada con una aplicación de autenticación." : "Aún no configurada."}{" "}
            {data.mfa_enabled ? (
              <>
                Te quedan{" "}
                <span className={data.recovery_codes_left <= 2 ? "cifra text-ladrillo" : "cifra text-tinta"}>{data.recovery_codes_left}</span>{" "}
                {data.recovery_codes_left === 1 ? "código" : "códigos"} de recuperación.
              </>
            ) : null}
          </p>
          {data.mfa_enabled ? <RecoveryCodes me={data} /> : null}
          <p className="mt-4 text-xs text-tinta-3">Si pierdes el teléfono y los códigos, pide a un Owner que restablezca tu verificación.</p>
        </section>

        <section aria-labelledby="t-clave">
          <SectionHeader id="t-clave" title="Contraseña" />
          <PasswordForm me={data} />
        </section>

        <section aria-labelledby="t-sesion">
          <SectionHeader id="t-sesion" title="Sesión" />
          <Leaders className="mt-6 max-w-xl text-sm">
            <LeaderRow label="Ingresaste">{when(data.last_login, today)}</LeaderRow>
            <LeaderRow label="Termina a más tardar">{ends ? `${ends.toDateString() === new Date().toDateString() ? "hoy" : ends.toLocaleDateString("es-CL")}, ${pad(ends.getHours())}:${pad(ends.getMinutes())}` : "—"}</LeaderRow>
            <LeaderRow label="Sin actividad">se cierra a los 15 minutos</LeaderRow>
          </Leaders>
          <p className="mt-4 text-xs text-tinta-3">La sesión dura 8 horas como máximo y vive solo en esta pestaña.</p>
          <Button
            variant="outline"
            color="neutral"
            className="mt-6"
            onClick={async () => {
              await signOut();
              navigate("/login", { replace: true });
            }}
          >
            Cerrar sesión
          </Button>
        </section>
      </div>
    </>
  );
}
