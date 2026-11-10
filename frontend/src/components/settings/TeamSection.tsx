import React, { useMemo } from "react";
import { Alert, Button, LoadingBlock, SectionHeader, Table, TableContainer, TBody, TD, TH, THead, TR } from "../ui";
import { UserFormPanel } from "./UserFormPanel";
import { shortZoneLabel } from "./timezones";
import { displayName, useToday } from "../../hooks/useMe";
import { useUsers } from "../../hooks/useUsers";
import { useUrlPanel } from "../../hooks/useUrlState";
import { accessLabel, timeZoneOffsetLabel } from "../../utils/dates";
import { accountRank, accountRoleLabel, ROLES } from "../../utils/roles";
import { capitalize, countWords } from "../../utils/text";
import type { Profile, User } from "../../types/api";

const RULES: { text: string; signal?: boolean }[] = [
  { text: "Solo Master y Admin agregan, editan y eliminan usuarios." },
  { text: "Un Admin solo modifica cuentas de rango menor al suyo y no puede asignar un rol igual o mayor." },
  { text: "Nadie puede eliminar su propia cuenta ni cambiar su propio rol." },
  {
    text: "Hoy los roles no limitan el trabajo con la cartera: cualquier usuario puede crear o editar propiedades, contratos y pagos.",
    signal: true,
  },
];

const SUPERUSER_RULE: (typeof RULES)[number] = {
  text: "El superusuario de Django tiene el alcance de Master, sea cual sea su rol.",
};

/** Por rango (de mayor a menor) y luego por apellido, como en el mockup. */
const byRankAndName = (a: User, b: User) =>
  accountRank(b) - accountRank(a) ||
  (a.last_name || a.username).localeCompare(b.last_name || b.username, "es") ||
  a.first_name.localeCompare(b.first_name, "es");

/**
 * Equipo (solo Master y Admin): usuarios con su rol, zona y último acceso; alta, edición y
 * eliminación en el panel (?usuario=ID o ?usuario=nuevo). El backend aplica las reglas de rango.
 */
export function TeamSection({ me }: { me: Profile }) {
  const today = useToday();
  const users = useUsers();
  const [panel, openPanel, closePanel] = useUrlPanel("usuario");
  const list = useMemo(() => [...(users.data ?? [])].sort(byRankAndName), [users.data]);
  const selected = panel && panel !== "nuevo" ? (list.find((u) => String(u.id) === panel) ?? null) : null;
  const top = me.permissions.assignable_roles.includes("MASTER");

  return (
    <section aria-labelledby="t-equipo">
      <SectionHeader
        id="t-equipo"
        title="Equipo"
        aside={
          <Button size="sm" onClick={() => openPanel("nuevo")}>
            Agregar usuario
          </Button>
        }
      />
      {users.data ? (
        <p className="mt-3 max-w-[60ch] text-sm text-tinta-2">
          {capitalize(countWords(list.length, "persona tiene", "personas tienen", { feminine: true }))} acceso a Nua. Como{" "}
          {accountRoleLabel(me)}, puedes administrar a {top ? "todo el equipo" : "quienes tienen un rango menor al tuyo"}.
        </p>
      ) : null}

      {users.isError ? (
        <Alert severity="error" className="mt-6">
          No se pudo cargar el equipo. Revisa tu conexión y vuelve a intentarlo.
        </Alert>
      ) : users.isLoading ? (
        <LoadingBlock label="Cargando el equipo" />
      ) : (
        <TableContainer className="mt-4">
          <Table>
            <caption className="sr-only">Usuarios del equipo. Selecciona una fila para ver o editar la cuenta.</caption>
            <THead>
              <tr>
                <TH>Nombre</TH>
                <TH className="hidden sm:table-cell">Usuario</TH>
                <TH>Rol</TH>
                <TH className="hidden md:table-cell">Zona horaria</TH>
                <TH align="right" className="hidden sm:table-cell">
                  Último acceso
                </TH>
              </tr>
            </THead>
            <TBody>
              {list.map((user) => (
                <TR key={user.id} onClick={() => openPanel(user.id)}>
                  <TD>
                    <button
                      type="button"
                      className="text-left decoration-linea underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
                    >
                      {displayName(user)}
                    </button>
                    {user.id === me.id ? <span className="text-xs text-tinta-3"> (tú)</span> : null}
                    <div className="mt-0.5 text-xs text-tinta-3">{user.email || "sin correo"}</div>
                  </TD>
                  <TD className="cifra hidden text-tinta-2 sm:table-cell">{user.username}</TD>
                  <TD className="whitespace-nowrap">{accountRoleLabel(user)}</TD>
                  <TD className="hidden text-tinta-2 md:table-cell">
                    {shortZoneLabel(user.timezone)}
                    <div className="mt-0.5 text-xs text-tinta-3">{timeZoneOffsetLabel(user.timezone)}</div>
                  </TD>
                  <TD align="right" className="hidden whitespace-nowrap text-tinta-2 sm:table-cell">
                    {accessLabel(user.last_login, today)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableContainer>
      )}

      <div className="mt-12 grid gap-10 md:grid-cols-2">
        <div>
          <h3 className="text-lg font-medium text-tinta">Roles</h3>
          <dl className="mt-3 text-sm">
            {ROLES.map((role) => (
              <div key={role.id} className="border-b border-linea-2 py-2.5 last:border-b-0">
                <dt className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-tinta">{role.label}</span>
                  <span className="text-xs text-tinta-3">
                    rango <span className="cifra">{role.rank}</span>
                  </span>
                </dt>
                <dd className="mt-0.5 text-tinta-3">{role.description}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className="text-lg font-medium text-tinta">Reglas</h3>
          <ul className="mt-3 space-y-2 text-sm text-tinta-2">
            {(list.some((u) => u.is_superuser) ? [SUPERUSER_RULE, ...RULES] : RULES).map((rule) => (
              <li key={rule.text} className="flex gap-2">
                <span className={rule.signal ? "text-ladrillo" : "text-tinta-3"} aria-hidden="true">
                  —
                </span>
                <span>{rule.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <UserFormPanel open={panel === "nuevo" || selected != null} user={selected} me={me} today={today} onClose={closePanel} />
    </section>
  );
}
