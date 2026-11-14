import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Checkbox, TextField } from "../../components/ui";
import { useAppTheme } from "../../theme/AppThemeProvider";
import { apiErrorMessage } from "../../utils/apiErrors";
import { consoleApi } from "../api";
import { ConsoleWordmark } from "../components/ConsoleLayout";
import { CopyCodes } from "../components/Shared";
import { useConsoleSession } from "../session";

type Step = "clave" | "codigo" | "recuperacion" | "enrolar";
type Tokens = { access: string; refresh: string };

const REASONS: Record<string, string> = {
  inactividad: "Tu sesión se cerró tras 15 minutos sin actividad. Vuelve a ingresar.",
  expirada: "Tu sesión de la consola venció. Vuelve a ingresar.",
};

/** "JBSWY3DPEHPK3PXP" → "JBSW Y3DP EHPK 3PXP", para dictarla o escribirla en la app. */
export const groupSecret = (secret: string) => secret.replace(/(.{4})(?=.)/g, "$1 ");

/**
 * Ingreso a la consola en dos pasos (anexos/mockup/consola/login.html; plan, 4.7): correo y clave, y
 * después el código de la app de autenticación, uno de recuperación o, la primera vez, el enrolamiento
 * con su QR y los 10 códigos de recuperación (se muestran una vez).
 */
export default function LoginPage(): React.ReactElement {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const setTokens = useConsoleSession((s) => s.setTokens);
  const { mode, toggleTheme } = useAppTheme();
  const [step, setStep] = useState<Step>("clave");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mfaToken, setMfaToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enrollment, setEnrollment] = useState<{ secret: string; qr_svg: string } | null>(null);
  const [done, setDone] = useState<{ codes: string[]; tokens: Tokens } | null>(null);
  const [saved, setSaved] = useState(false);
  const notice = REASONS[params.get("motivo") ?? ""];

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: { code?: string } } }).response;
      if (response?.data?.code === "mfa_token_invalid") {
        setStep("clave");
        setCode("");
      }
      setError(
        response?.status === 429
          ? "Hiciste muchos intentos seguidos. Espera un minuto y vuelve a intentarlo."
          : apiErrorMessage(err, "No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo."),
      );
    } finally {
      setBusy(false);
    }
  };

  const enter = (tokens: Tokens) => {
    setTokens(tokens);
    navigate("/", { replace: true });
  };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Escribe tu correo y tu contraseña.");
      return;
    }
    run(async () => {
      const { data } = await consoleApi.post<{ mfa_token: string; step: "mfa" | "enroll" }>("auth/login/", {
        email: email.trim(),
        password,
      });
      setMfaToken(data.mfa_token);
      setCode("");
      if (data.step === "mfa") setStep("codigo");
      else {
        const start = await consoleApi.post<{ secret: string; qr_svg: string }>("auth/mfa/enroll/", { mfa_token: data.mfa_token });
        setEnrollment(start.data);
        setStep("enrolar");
      }
    });
  };

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    const field = step === "recuperacion" ? "recovery_code" : "code";
    if (!code.trim()) {
      setError(step === "recuperacion" ? "Escribe un código de recuperación." : "Escribe el código de 6 dígitos.");
      return;
    }
    run(async () => {
      const { data } = await consoleApi.post<Tokens>("auth/mfa/", { mfa_token: mfaToken, [field]: code.trim() });
      enter(data);
    });
  };

  const submitEnrollment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError("Escribe el código que muestra tu app.");
      return;
    }
    run(async () => {
      const { data } = await consoleApi.post<Tokens & { recovery_codes: string[] }>("auth/mfa/enroll/", {
        mfa_token: mfaToken,
        code: code.trim(),
      });
      setDone({ codes: data.recovery_codes, tokens: { access: data.access, refresh: data.refresh } });
    });
  };

  const back = (to: Step) => {
    setError(null);
    setCode("");
    setStep(to);
  };

  const title = "text-[2.25rem] font-light leading-tight tracking-[-0.025em]";

  return (
    <div className="flex min-h-screen flex-col bg-papel text-tinta lg:flex-row">
      <section
        className="order-2 flex flex-col bg-tinta px-4 py-12 text-papel sm:px-10 lg:order-1 lg:w-[46%] lg:px-16"
        aria-labelledby="t-consola"
      >
        <span className="hidden lg:flex">
          <ConsoleWordmark inverted />
        </span>
        <div className="lg:my-auto lg:py-16">
          <h2 id="t-consola" className="max-w-[14ch] text-[2.4rem] font-light leading-[1.05] tracking-[-0.03em] sm:text-5xl">
            Consola de plataforma.
          </h2>
          <p className="mt-6 max-w-[38ch] text-lg font-light leading-snug text-papel/80">
            Uso interno del equipo de Nua. Aquí se administran las corredoras suscritas; la cartera de cada una no se ve desde
            aquí.
          </p>
          <ul className="mt-10 max-w-md space-y-2 text-sm text-papel/80">
            <li>Verificación en dos pasos obligatoria.</li>
            <li>La sesión se cierra a los 15 minutos sin uso.</li>
            <li>Cada acción queda en la auditoría.</li>
          </ul>
        </div>
      </section>

      <main id="contenido" className="order-1 flex flex-1 flex-col px-4 py-6 sm:px-10 lg:order-2 lg:px-16 lg:py-12">
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="lg:invisible">
            <ConsoleWordmark />
          </span>
          <button type="button" onClick={toggleTheme} className="tactil text-tinta-2 underline decoration-linea underline-offset-4">
            {mode === "dark" ? "Claro" : "Oscuro"}
          </button>
        </div>
        <div className="mx-auto my-auto w-full max-w-sm py-12">
          {notice && step === "clave" && !error ? <Alert severity="info" className="mb-8">{notice}</Alert> : null}
          {error ? (
            <Alert severity="error" className="mb-6">
              {error}
            </Alert>
          ) : null}

          {step === "clave" ? (
            <section aria-labelledby="t-clave">
              <h1 id="t-clave" className={title}>
                Ingresar
              </h1>
              <p className="mt-2 text-sm text-tinta-3">Con tu cuenta del equipo de Nua.</p>
              <form className="mt-8 space-y-5" noValidate onSubmit={submitPassword}>
                <TextField label="Correo" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
                <TextField
                  label="Contraseña"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Button type="submit" fullWidth loading={busy}>
                  Continuar
                </Button>
              </form>
              <p className="mt-6 text-xs text-tinta-3">
                ¿Olvidaste tu clave o perdiste tu teléfono? La restablece una persona con rol Owner, que verifica tu identidad.
              </p>
            </section>
          ) : null}

          {step === "codigo" || step === "recuperacion" ? (
            <section aria-labelledby="t-codigo">
              <h1 id="t-codigo" className={title}>
                {step === "codigo" ? "Código de verificación" : "Código de recuperación"}
              </h1>
              <p className="mt-2 text-sm text-tinta-2">
                {step === "codigo" ? (
                  <>
                    Escribe el código de 6 dígitos que muestra tu app de autenticación para{" "}
                    <span className="text-tinta">{email}</span>.
                  </>
                ) : (
                  "Usa uno de los 10 códigos que guardaste al activar la verificación. Cada uno sirve una sola vez."
                )}
              </p>
              <form className="mt-8 space-y-5" noValidate onSubmit={submitCode}>
                <TextField
                  label={step === "codigo" ? "Código" : "Código de recuperación"}
                  inputMode={step === "codigo" ? "numeric" : "text"}
                  autoComplete={step === "codigo" ? "one-time-code" : "off"}
                  maxLength={step === "codigo" ? 6 : 9}
                  className="cifra tracking-[0.2em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
                <Button type="submit" fullWidth loading={busy}>
                  {step === "codigo" ? "Verificar" : "Entrar"}
                </Button>
              </form>
              <div className="mt-6 flex flex-wrap justify-between gap-3 text-sm">
                <button
                  type="button"
                  className="tactil text-tinta-2 underline decoration-linea underline-offset-4"
                  onClick={() => back(step === "codigo" ? "recuperacion" : "codigo")}
                >
                  {step === "codigo" ? "Usar un código de recuperación" : "Usar el código de la app"}
                </button>
                <button type="button" className="tactil text-tinta-3 underline decoration-linea underline-offset-4" onClick={() => back("clave")}>
                  Volver
                </button>
              </div>
              <p className="mt-6 text-xs text-tinta-3">Este paso vence a los 5 minutos; después hay que volver a escribir la clave.</p>
            </section>
          ) : null}

          {step === "enrolar" && enrollment ? (
            <section aria-labelledby="t-enrolar">
              <h1 id="t-enrolar" className={title}>
                Activa la verificación en dos pasos
              </h1>
              <p className="mt-2 text-sm text-tinta-2">Es obligatoria para entrar a la consola. Lo haces una sola vez.</p>
              {done ? (
                <div>
                  <p className="mt-8 border-l-2 border-linea pl-3 text-sm text-tinta-2">
                    Listo: la verificación quedó activa. Guarda estos códigos de recuperación; sirven si pierdes tu teléfono.{" "}
                    <strong className="font-medium text-tinta">No se volverán a mostrar.</strong>
                  </p>
                  <CopyCodes codes={done.codes} />
                  <Checkbox
                    containerClassName="mt-8"
                    label="Guardé los códigos en un lugar seguro, fuera de este computador."
                    checked={saved}
                    onChange={(e) => setSaved(e.target.checked)}
                  />
                  <Button className="mt-6" fullWidth disabled={!saved} onClick={() => enter(done.tokens)}>
                    Entrar a la consola
                  </Button>
                </div>
              ) : (
                <ol className="mt-8 space-y-8 text-sm">
                  <li>
                    <p>
                      <span className="cifra text-tinta-3">1</span> Escanea este código con tu app de autenticación (Google
                      Authenticator, 1Password, Authy u otra).
                    </p>
                    <div className="mt-4 inline-block bg-white p-4">
                      <img
                        src={`data:image/svg+xml;utf8,${encodeURIComponent(enrollment.qr_svg)}`}
                        alt="Código QR para configurar la app de autenticación"
                        width={148}
                        height={148}
                      />
                    </div>
                    <p className="mt-3 text-xs text-tinta-3">¿No puedes escanearlo? Escribe esta clave en la app:</p>
                    <p className="cifra mt-1 text-sm tracking-[0.12em]">{groupSecret(enrollment.secret)}</p>
                  </li>
                  <li>
                    <form className="space-y-4" noValidate onSubmit={submitEnrollment}>
                      <TextField
                        label={
                          <>
                            <span className="cifra">2</span> Escribe el código que aparece en la app
                          </>
                        }
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        className="cifra tracking-[0.2em]"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                      />
                      <Button type="submit" fullWidth loading={busy}>
                        Activar
                      </Button>
                    </form>
                  </li>
                </ol>
              )}
            </section>
          ) : null}
        </div>
      </main>
    </div>
  );
}
