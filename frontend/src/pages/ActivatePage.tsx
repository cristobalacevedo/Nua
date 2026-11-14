import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, LoadingBlock, TextField, Wordmark, buttonClasses } from "../components/ui";
import { useAppTheme } from "../theme/AppThemeProvider";
import { api } from "../utils/api";
import { apiErrorMessage, apiFieldErrors } from "../utils/apiErrors";
import { parseActivationFragment, type ActivationLink } from "../utils/activation";
import { formatDayMonth } from "../utils/dates";
import { passwordReady, passwordRules } from "../utils/passwordRules";
import { roleLabel } from "../utils/roles";
import type { Role } from "../types/api";

interface LinkInfo {
  mode: "activate" | "reset";
  email: string;
  first_name: string;
  role: Role;
  organization: string | null;
  titular: string | null;
  expires_at: string | null;
}

type Stage = { kind: "loading" } | { kind: "invalid" } | { kind: "form"; info: LinkInfo } | { kind: "done"; info: LinkInfo };

/**
 * /activar (anexos/mockup/consola/app-activar.html): activar la cuenta o crear una contraseña nueva con
 * el enlace que emite Nua o la corredora. El enlace sirve una sola vez y vence a las 72 horas.
 */
export default function ActivatePage(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const { mode, toggleTheme } = useAppTheme();
  // El token se lee una vez del fragmento y se quita de la barra de direcciones.
  const link = useRef<ActivationLink | null>(parseActivationFragment(location.hash));
  const [stage, setStage] = useState<Stage>(link.current ? { kind: "loading" } : { kind: "invalid" });

  useEffect(() => {
    if (location.hash) navigate({ pathname: location.pathname, search: location.search }, { replace: true });
    const current = link.current;
    if (!current) return;
    let active = true;
    api
      .post<LinkInfo>("api/auth/activate/check/", current)
      .then(({ data }) => active && setStage({ kind: "form", info: data }))
      .catch(() => active && setStage({ kind: "invalid" }));
    return () => {
      active = false;
    };
    // Solo al entrar: el fragmento ya se leyó.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-papel px-4 text-tinta sm:px-8">
      <header className="mx-auto flex h-14 w-full max-w-libro items-center justify-between">
        <Wordmark />
        <button
          type="button"
          onClick={toggleTheme}
          className="tactil text-sm text-tinta-2 underline decoration-linea underline-offset-4 hover:decoration-acento"
        >
          {mode === "dark" ? "Claro" : "Oscuro"}
        </button>
      </header>
      <main id="contenido" className="mx-auto my-auto w-full max-w-sm py-12">
        {stage.kind === "loading" ? <LoadingBlock label="Revisando el enlace" /> : null}
        {stage.kind === "invalid" ? <InvalidLink /> : null}
        {stage.kind === "form" && link.current ? (
          <PasswordForm
            link={link.current}
            info={stage.info}
            onDone={() => setStage({ kind: "done", info: stage.info })}
            onInvalid={() => setStage({ kind: "invalid" })}
          />
        ) : null}
        {stage.kind === "done" ? <Done info={stage.info} /> : null}
      </main>
    </div>
  );
}

function PasswordForm({
  link,
  info,
  onDone,
  onInvalid,
}: {
  link: ActivationLink;
  info: LinkInfo;
  onDone: () => void;
  onInvalid: () => void;
}) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const owner = { first_name: info.first_name, email: info.email };
  const rules = passwordRules(password, repeat, owner);
  const reset = info.mode === "reset";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldError(null);
    if (!passwordReady(password, repeat, owner)) {
      setFieldError(password ? "La contraseña no cumple las reglas." : "Escribe tu nueva contraseña.");
      return;
    }
    setSaving(true);
    try {
      await api.post("api/auth/activate/", { ...link, new_password: password });
      onDone();
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: { code?: string } } }).response;
      if (response?.data?.code === "link_invalid") onInvalid();
      else if (response?.status === 429) setError("Hiciste muchos intentos seguidos. Espera un minuto y vuelve a intentarlo.");
      else if (apiFieldErrors(err).new_password) setFieldError(apiFieldErrors(err).new_password);
      else setError(apiErrorMessage(err, "No se pudo guardar la contraseña. Intenta de nuevo."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="t-activar">
      {info.organization ? <p className="text-sm text-tinta-3">{info.organization}</p> : null}
      <h1 id="t-activar" className="mt-2 text-[2.25rem] font-light leading-tight tracking-[-0.025em]">
        {reset ? "Crea una contraseña nueva" : "Activa tu cuenta"}
      </h1>
      <p className="mt-3 text-sm text-tinta-2">
        {reset ? (
          <>Hola, {info.first_name || info.email}. La contraseña anterior deja de servir apenas guardes la nueva.</>
        ) : (
          <>
            Hola, {info.first_name || info.email}. {info.titular ? `${info.titular} te dio acceso` : "Tienes acceso"}
            {info.organization ? ` a ${info.organization}` : ""} como <span className="text-tinta">{roleLabel(info.role)}</span>.
            Crea tu contraseña para entrar.
          </>
        )}
      </p>
      <form className="mt-8 space-y-5" noValidate onSubmit={submit}>
        {error ? <Alert severity="error">{error}</Alert> : null}
        <TextField
          label={
            <>
              Correo <span className="text-tinta-3">· con él ingresarás</span>
            </>
          }
          type="email"
          autoComplete="username"
          value={info.email}
          readOnly
        />
        <TextField
          label="Nueva contraseña"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={Boolean(fieldError)}
          helperText={fieldError ?? undefined}
        />
        <TextField
          label="Repite la contraseña"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
        <ul aria-label="Reglas de la contraseña" className="space-y-1 text-xs text-tinta-3">
          {rules.map((rule) => (
            <li key={rule.text} className={rule.ok === false ? "text-ladrillo" : rule.ok ? "text-tinta-2" : undefined}>
              {rule.text} <span className="sr-only">{rule.ok === null ? "" : rule.ok ? "Cumple." : "No cumple."}</span>
            </li>
          ))}
        </ul>
        <Button type="submit" fullWidth loading={saving}>
          {reset ? "Guardar contraseña" : "Activar mi cuenta"}
        </Button>
      </form>
      <p className="mt-6 text-xs text-tinta-3">
        El enlace sirve una sola vez{info.expires_at ? ` y vence el ${formatDayMonth(info.expires_at.slice(0, 10))}` : ""}.
      </p>
    </section>
  );
}

function Done({ info }: { info: LinkInfo }) {
  return (
    <section aria-labelledby="t-listo">
      <h1 id="t-listo" className="text-[2.25rem] font-light leading-tight tracking-[-0.025em]">
        Listo
      </h1>
      <p className="mt-3 text-sm text-tinta-2">
        {info.mode === "reset" ? "Tu contraseña quedó guardada." : "Tu cuenta está activa."} Ingresa con{" "}
        <span className="text-tinta">{info.email}</span> y tu nueva contraseña.
      </p>
      <Link to="/login" className={buttonClasses({ fullWidth: true, className: "mt-8" })}>
        Ingresar
      </Link>
    </section>
  );
}

function InvalidLink() {
  return (
    <section aria-labelledby="t-vencido">
      <h1 id="t-vencido" className="text-[2.25rem] font-light leading-tight tracking-[-0.025em]">
        Este enlace ya no sirve
      </h1>
      <p className="mt-6 border-l-2 border-ladrillo pl-3 text-sm text-tinta-2">
        Venció o ya se usó. Por seguridad, cada enlace sirve una sola vez y dura <span className="cifra">72</span> horas.
      </p>
      <ul className="mt-6 space-y-2 text-sm text-tinta-2">
        <li className="flex gap-2">
          <span className="text-tinta-3" aria-hidden="true">
            —
          </span>
          <span>Si eres parte de un equipo, pide un enlace nuevo al titular o a un administrador de tu corredora.</span>
        </li>
        <li className="flex gap-2">
          <span className="text-tinta-3" aria-hidden="true">
            —
          </span>
          <span>Si eres el titular o corredor independiente, escribe a Nua desde tu correo registrado.</span>
        </li>
      </ul>
      <Link
        to="/login"
        className="tactil mt-8 inline-block text-sm underline decoration-linea underline-offset-4 hover:decoration-acento"
      >
        Ir a ingresar
      </Link>
    </section>
  );
}
