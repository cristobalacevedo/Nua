import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, LoadingBlock, TextField, buttonClasses } from "../../components/ui";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { parseActivationFragment, type ActivationLink } from "../../utils/activation";
import { passwordReady, passwordRules } from "../../utils/passwordRules";
import { consoleApi } from "../api";
import { ConsoleWordmark } from "../components/ConsoleLayout";
import { STAFF_ROLE } from "../labels";
import type { PlatformRole } from "../types";

interface StaffLink {
  email: string;
  first_name: string;
  platform_role: PlatformRole;
}

/**
 * /activar de la consola: una cuenta nueva del staff fija su clave con el enlace que emitió un Owner
 * (el token va en el fragmento y se quita de la URL). Después ingresa y se enrola en el MFA.
 */
export default function StaffActivatePage(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const link = useRef<ActivationLink | null>(parseActivationFragment(location.hash));
  const [info, setInfo] = useState<StaffLink | null>(null);
  const [state, setState] = useState<"loading" | "form" | "invalid" | "done">(link.current ? "loading" : "invalid");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (location.hash) navigate({ pathname: location.pathname }, { replace: true });
    if (!link.current) return;
    consoleApi
      .post<StaffLink>("auth/activate/check/", link.current)
      .then(({ data }) => {
        setInfo(data);
        setState("form");
      })
      .catch(() => setState("invalid"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const owner = { first_name: info?.first_name, email: info?.email };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordReady(password, repeat, owner)) {
      setError(password ? "La contraseña no cumple las reglas." : "Escribe tu nueva contraseña.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await consoleApi.post("auth/activate/", { ...link.current, new_password: password });
      setState("done");
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } }).response?.data?.code;
      if (code === "link_invalid") setState("invalid");
      else setError(apiFieldErrors(err).new_password ?? apiErrorMessage(err, "No se pudo guardar la contraseña."));
    } finally {
      setSaving(false);
    }
  };

  const title = "text-[2.25rem] font-light leading-tight tracking-[-0.025em]";
  return (
    <div className="flex min-h-screen flex-col bg-papel px-4 text-tinta sm:px-8">
      <header className="mx-auto flex h-14 w-full max-w-libro items-center">
        <ConsoleWordmark />
      </header>
      <main id="contenido" className="mx-auto my-auto w-full max-w-sm py-12">
        {state === "loading" ? <LoadingBlock label="Revisando el enlace" /> : null}
        {state === "invalid" ? (
          <section>
            <h1 className={title}>Este enlace ya no sirve</h1>
            <p className="mt-6 border-l-2 border-ladrillo pl-3 text-sm text-tinta-2">
              Venció o ya se usó. Pide un enlace nuevo a una persona con rol Owner.
            </p>
            <Link to="/login" className="tactil mt-8 inline-block text-sm underline decoration-linea underline-offset-4">
              Ir a ingresar
            </Link>
          </section>
        ) : null}
        {state === "form" && info ? (
          <section>
            <h1 className={title}>Activa tu cuenta de la consola</h1>
            <p className="mt-3 text-sm text-tinta-2">
              Hola, {info.first_name || info.email}. Tu rol es <span className="text-tinta">{STAFF_ROLE[info.platform_role].label}</span>.
              Crea tu contraseña; al entrar configurarás la verificación en dos pasos.
            </p>
            <form className="mt-8 space-y-5" noValidate onSubmit={submit}>
              {error ? <Alert severity="error">{error}</Alert> : null}
              <TextField label="Correo" type="email" autoComplete="username" value={info.email} readOnly />
              <TextField label="Nueva contraseña" type="password" autoComplete="new-password" value={password}
                onChange={(e) => setPassword(e.target.value)} />
              <TextField label="Repite la contraseña" type="password" autoComplete="new-password" value={repeat}
                onChange={(e) => setRepeat(e.target.value)} />
              <ul aria-label="Reglas de la contraseña" className="space-y-1 text-xs text-tinta-3">
                {passwordRules(password, repeat, owner).map((rule) => (
                  <li key={rule.text} className={rule.ok === false ? "text-ladrillo" : rule.ok ? "text-tinta-2" : undefined}>
                    {rule.text}
                  </li>
                ))}
              </ul>
              <Button type="submit" fullWidth loading={saving}>
                Activar mi cuenta
              </Button>
            </form>
          </section>
        ) : null}
        {state === "done" ? (
          <section>
            <h1 className={title}>Listo</h1>
            <p className="mt-3 text-sm text-tinta-2">Tu contraseña quedó guardada. Ingresa y configura tu segundo factor.</p>
            <Link to="/login" className={buttonClasses({ fullWidth: true, className: "mt-8" })}>
              Ingresar
            </Link>
          </section>
        ) : null}
      </main>
    </div>
  );
}
