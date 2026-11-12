import React from "react";
import { Navigate, NavLink, useParams } from "react-router-dom";
import { Alert, Highlight, LoadingBlock, PageIntro, cn } from "../../components/ui";
import { AccountSection } from "../../components/settings/AccountSection";
import { SecuritySection } from "../../components/settings/SecuritySection";
import { PreferencesSection } from "../../components/settings/PreferencesSection";
import { OrganizationSection } from "../../components/settings/OrganizationSection";
import { TeamSection } from "../../components/settings/TeamSection";
import { CatalogsSection } from "../../components/settings/CatalogsSection";
import { PlanSection } from "../../components/settings/PlanSection";
import { displayName, useMe } from "../../hooks/useMe";
import { accountRoleLabel } from "../../utils/roles";
import type { Profile } from "../../types/api";

type Slug = "cuenta" | "seguridad" | "preferencias" | "corredora" | "equipo" | "plan" | "catalogos";

interface NavGroup {
  label: string;
  items: { slug: Slug; label: string }[];
}

/** Secciones que ve cada persona: Equipo solo con permiso para administrar usuarios; Plan y uso, titular y administradores. */
function navGroups(me: Profile | undefined): NavGroup[] {
  const company: NavGroup["items"] = [{ slug: "corredora", label: "Datos de la corredora" }];
  if (me?.permissions.manage_users) company.push({ slug: "equipo", label: "Equipo" });
  if (me?.permissions.view_plan) company.push({ slug: "plan", label: "Plan y uso" });
  company.push({ slug: "catalogos", label: "Catálogos" });
  return [
    {
      label: "Tu cuenta",
      items: [
        { slug: "cuenta", label: "Mi cuenta" },
        { slug: "seguridad", label: "Seguridad" },
        { slug: "preferencias", label: "Preferencias" },
      ],
    },
    { label: me?.organization?.display_name || "Corredora", items: company },
  ];
}

const KNOWN: Slug[] = ["cuenta", "seguridad", "preferencias", "corredora", "equipo", "plan", "catalogos"];

/**
 * Configuración (anexos/mockup/consola/app-configuracion.html): tu cuenta y la de tu corredora (datos,
 * equipo y catálogos, según el rol).
 */
export default function SettingsPage() {
  const { seccion = "cuenta" } = useParams<{ seccion?: string }>();
  const { data: me, isLoading, isError } = useMe();
  const groups = navGroups(me);
  // La antigua "Datos de la empresa" (vista previa detrás de una bandera) es ahora "Datos de la corredora".
  if (seccion === "empresa") return <Navigate to="/dashboard/configuracion/corredora" replace />;
  const slug = seccion as Slug;

  // Sección desconocida, o que este rol no ve (con el perfil ya cargado): a Mi cuenta.
  const hidden = me != null && !groups.some((g) => g.items.some((i) => i.slug === slug));
  if (!KNOWN.includes(slug) || hidden) {
    return <Navigate to="/dashboard/configuracion/cuenta" replace />;
  }

  return (
    <>
      <PageIntro eyebrow="Tu cuenta y la de tu corredora" title="Configuración" titleId="t-configuracion">
        {me ? (
          <>
            Entraste como <Highlight>{displayName(me)}</Highlight>, con el rol {accountRoleLabel(me)}
            {me.organization ? ` en ${me.organization.display_name}` : ""}.{" "}
            {me.permissions.manage_users
              ? "Aquí ajustas tu cuenta y, por tu rol, también los datos de la corredora, el equipo y los catálogos."
              : "Aquí ajustas tu cuenta y ves los datos de la corredora y los catálogos."}
          </>
        ) : null}
      </PageIntro>

      <div className="mt-14 grid gap-x-12 gap-y-10 lg:grid-cols-12">
        <nav className="lg:col-span-3" aria-label="Secciones de configuración">
          <div className="space-y-4 lg:sticky lg:top-8 lg:space-y-8">
            {groups.map((group) => (
              <div key={group.label}>
                <p className="mb-1 text-xs text-tinta-3 lg:mb-2">{group.label}</p>
                <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm lg:block lg:space-y-1">
                  {group.items.map((item) => (
                    <li key={item.slug}>
                      <NavLink
                        to={`/dashboard/configuracion/${item.slug}`}
                        className={({ isActive }) =>
                          // Sin tailwind-merge: las clases del estado activo y del inactivo no se mezclan.
                          cn(
                            "decoration-1 underline-offset-[6px] transition-colors hover:text-tinta",
                            "focus-visible:underline focus-visible:outline-none",
                            "lg:-ml-3 lg:block lg:border-l-2 lg:py-1 lg:pl-3",
                            isActive
                              ? "text-tinta underline decoration-acento-vivo lg:border-acento-vivo lg:no-underline"
                              : "text-tinta-3 lg:border-transparent",
                          )
                        }
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        <div className="min-w-0 lg:col-span-9">
          {isError ? (
            <Alert severity="error">No se pudo cargar tu cuenta. Revisa tu conexión y vuelve a intentarlo.</Alert>
          ) : isLoading || !me ? (
            <LoadingBlock label="Cargando tu cuenta" />
          ) : (
            <Section slug={slug} me={me} />
          )}
        </div>
      </div>
    </>
  );
}

function Section({ slug, me }: { slug: Slug; me: Profile }): React.ReactElement {
  switch (slug) {
    case "seguridad":
      return <SecuritySection me={me} />;
    case "preferencias":
      return <PreferencesSection me={me} />;
    case "corredora":
      return <OrganizationSection me={me} />;
    case "equipo":
      return <TeamSection me={me} />;
    case "plan":
      return <PlanSection me={me} />;
    case "catalogos":
      return <CatalogsSection me={me} />;
    default:
      return <AccountSection me={me} />;
  }
}
