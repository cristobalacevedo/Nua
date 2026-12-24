import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, LeaderRow, Leaders, SectionHeader, TextField, cn, useToast } from "../ui";
import { useToday } from "../../hooks/useMe";
import { useProfileActions } from "../../hooks/useUsers";
import { useAuthStore } from "../../store/useAuthStore";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { accessLabel } from "../../utils/dates";
import { sessionLifetimeDays } from "../../utils/jwt";
import { passwordReady, passwordRules } from "../../utils/passwordRules";
import { signOut } from "../../utils/session";
import type { Profile } from "../../types/api";

type Errors = Partial<Record<"current" | "next", string>>;

/**
 * Seguridad: cambio de contraseña (POST api/users/change-password/) con las reglas de Django
 * mostradas en vivo, y la sesión: cuánto dura, último acceso y cerrar sesión.
 */
export function SecuritySection({ me }: { me: Profile }) {
  const today = useToday();
  const toast = useToast();
  const navigate = useNavigate();
  const refresh = useAuthStore((s) => s.refresh);
  const { changePassword } = useProfileActions();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const rules = passwordRules(next, repeat, me);
  const days = sessionLifetimeDays(refresh);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: Errors = {};
    if (!current) found.current = "Falta tu contraseña actual.";
    if (!passwordReady(next, repeat, me)) found.next = "La nueva contraseña no cumple las reglas.";
    setErrors(found);
    if (found.current || found.next) return;
    try {
      await changePassword.mutateAsync({ current_password: current, new_password: next });
      setCurrent("");
      setNext("");
      setRepeat("");
      toast.show("Contraseña actualizada. Las sesiones abiertas en otros equipos se cerraron.");
    } catch (error) {
      const fields = apiFieldErrors(error);
      if (fields.current_password || fields.new_password) {
        setErrors({ current: fields.current_password, next: fields.new_password });
      } else {
        toast.show(apiErrorMessage(error, "No se pudo cambiar la contraseña."), { tone: "signal" });
      }
    }
  };

  const leave = () => {
    signOut();
    navigate("/login", { replace: true });
  };

  return (
    <section aria-labelledby="t-seguridad">
      <SectionHeader id="t-seguridad" title="Seguridad" />
      <p className="mt-3 max-w-[60ch] text-sm text-tinta-2">
        Cambia tu contraseña. Para confirmar que eres tú, se pide la actual.
      </p>
      <form className="mt-8 max-w-xl space-y-5" noValidate onSubmit={submit}>
        <TextField
          label="Contraseña actual"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          error={Boolean(errors.current)}
          helperText={errors.current}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Nueva contraseña"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            error={Boolean(errors.next)}
            helperText={errors.next}
          />
          <TextField
            label="Repite la nueva contraseña"
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
        </div>
        <ul id="reglas-clave" className="space-y-1 text-xs text-tinta-3" aria-label="Reglas de la contraseña">
          {rules.map((rule) => (
            <li key={rule.text} className="flex gap-2">
              <span
                className={rule.ok === true ? "text-tinta" : rule.ok === false ? "text-ladrillo" : undefined}
                aria-hidden="true"
              >
                {rule.ok === true ? "✓" : "·"}
              </span>
              <span className={cn(rule.ok === true && "text-tinta-2", rule.ok === false && "text-ladrillo")}>
                {rule.text}
                <span className="sr-only">{rule.ok === true ? " Cumple." : rule.ok === false ? " No cumple." : ""}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="pt-2">
          <Button type="submit" loading={changePassword.isPending}>
            Cambiar contraseña
          </Button>
        </div>
      </form>

      <div className="mt-12 max-w-xl">
        <h3 className="text-lg font-medium text-tinta">Sesión</h3>
        <Leaders className="mt-3">
          {days ? (
            <LeaderRow label="Se cierra sola tras">
              <span className="cifra">{days}</span> {days === 1 ? "día" : "días"} sin uso
            </LeaderRow>
          ) : null}
          <LeaderRow label="Último acceso">{accessLabel(me.last_login, today)}</LeaderRow>
        </Leaders>
        <Button variant="outline" color="neutral" className="mt-5" onClick={leave}>
          Cerrar sesión
        </Button>
      </div>
    </section>
  );
}
