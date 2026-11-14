import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, GuardedActions, LoadingBlock, SectionHeader, Table, TableContainer, TBody, TD, TH, THead, TR, linkClasses } from "../ui";
import { UserFormPanel } from "./UserFormPanel";
import { shortZoneLabel } from "./timezones";
import { displayName, useToday, writeAccess } from "../../hooks/useMe";
import { useUsers } from "../../hooks/useUsers";
import { useUrlPanel } from "../../hooks/useUrlState";
import { accessLabel, timeZoneOffsetLabel } from "../../utils/dates";
import { accountRank, accountRoleLabel, ROLES } from "../../utils/roles";
import { capitalize, countWords, plural } from "../../utils/text";
import type { Profile, User } from "../../types/api";

const RULES = [
  "Solo el titular y los administradores agregan, editan y eliminan usuarios.",
  "Un administrador solo modifica cuentas de rango menor al suyo y no puede asignar un rol igual o mayor.",
  "El titular es uno solo: no se asigna ni se elimina desde Equipo; él mismo transfiere la titularidad desde su cuenta.",
  "Nadie puede eliminar su propia cuenta ni cambiar su propio rol.",
  "Las propiedades son de la corredora: antes de eliminar una cuenta se reasignan las que tiene a cargo.",
];

const SUPERUSER_RULE = "El superusuario de Django tiene el alcance del titular, sea cual sea su rol.";

/** Por rango (de mayor a menor) y luego por apellido, como en el mockup. */
const byRankAndName = (a: User, b: User) =>
  accountRank(b) - accountRank(a) ||
  (a.last_name || a.username).localeCompare(b.last_name || b.username, "es") ||
  a.first_name.localeCompare(b.first_name, "es");

/**
 * Equipo (titular y administradores de una persona jurídica): usuarios con su rol, propiedades a
 * cargo, zona y último acceso; alta, edición y eliminación en el panel (?usuario=ID o ?usuario=nuevo).
 * El backend aplica las reglas de rango.
 */
export function TeamSection({ me }: { me: Profile }) {
  const today = useToday();
  const users = useUsers();
  const [panel, openPanel, closePanel] = useUrlPanel("usuario");
  const list = useMemo(() => [...(users.data ?? [])].sort(byRankAndName), [users.data]);
  const selected = panel && panel !== "nuevo" ? (list.find((u) => String(u.id) === panel) ?? null) : null;
  const top = me.role === "MASTER" || me.is_superuser;
  const ownOnly = me.organization?.property_access === "assigned";
  // Cuenta en solo lectura (suspendida o prueba vencida): se ve el equipo, pero no se agrega a nadie.
  const { reason } = writeAccess(me);
  const readOnly = me.organization?.access === "read_only";
  const userLimit = me.organization?.limits?.users ?? null;
  const usersUsed = me.organization?.usage?.users ?? list.length;
  const planName = me.organization?.subscription?.plan.name;

  return (
    <section aria-labelledby="t-equipo">
      <SectionHeader
        id="t-equipo"
        title="Equipo"
        aside={
          <GuardedActions reason={readOnly ? reason : null}>
            <Button size="sm" onClick={() => openPanel("nuevo")} disabled={readOnly}>
              Agregar usuario
            </Button>
          </GuardedActions>
        }
      />
      {users.data ? (
        <p className="mt-3 max-w-[60ch] text-sm text-tinta-2">
          {capitalize(
            countWords(list.length, "persona tiene", "personas tienen", {
              feminine: true,
            }),
          )}{" "}
          acceso a Nua
          {userLimit != null ? (
            <>
              : usas <span className="cifra">{usersUsed}</span> de los <span className="cifra">{userLimit}</span> usuarios de tu
              plan{planName ? ` ${planName}` : ""}
            </>
          ) : null}
          . Como {accountRoleLabel(me)}, puedes administrar a {top ? "todo el equipo" : "quienes tienen un rango menor al tuyo"}.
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
                <TH>Rol</TH>
                <TH align="right" className="hidden sm:table-cell">
                  A cargo
                </TH>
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
                    <div className="mt-0.5 text-xs text-tinta-3">{user.email}</div>
                  </TD>
                  <TD className="whitespace-nowrap">{accountRoleLabel(user)}</TD>
                  <TD align="right" className="hidden text-tinta-2 sm:table-cell">
                    {user.assigned_properties ? (
                      <Link
                        to={`/dashboard/propiedades?corredor=${user.id}`}
                        className={linkClasses}
                        onClick={(e) => e.stopPropagation()}
                        // El nombre accesible empieza con la cifra visible (WCAG 2.5.3, la etiqueta incluye el texto).
                        aria-label={`${user.assigned_properties} ${plural(user.assigned_properties, "propiedad", "propiedades")} a cargo de ${displayName(user)}`}
                      >
                        <span className="cifra">{user.assigned_properties}</span>
                      </Link>
                    ) : (
                      <span className="text-tinta-3">—</span>
                    )}
                  </TD>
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
              <li key={rule} className="flex gap-2">
                <span className="text-tinta-3" aria-hidden="true">
                  —
                </span>
                <span>{rule}</span>
              </li>
            ))}
            <li className="flex gap-2">
              <span className="text-tinta-3" aria-hidden="true">
                —
              </span>
              <span>
                {ownOnly
                  ? "Cada corredor ve y trabaja solo las propiedades a su cargo; el titular, los administradores, los supervisores y los invitados ven toda la cartera."
                  : "Todo el equipo ve y trabaja toda la cartera; el invitado solo consulta."}{" "}
                {me.permissions.manage_organization ? (
                  <Link to="/dashboard/configuracion/corredora" className={linkClasses}>
                    Cambiar el modo de acceso
                  </Link>
                ) : null}
              </span>
            </li>
          </ul>
        </div>
      </div>

      <UserFormPanel
        open={panel === "nuevo" || selected != null}
        user={selected}
        me={me}
        team={list}
        today={today}
        onClose={closePanel}
      />
    </section>
  );
}
