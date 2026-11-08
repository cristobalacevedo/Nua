import React, { lazy, Suspense } from "react";
import { FilterTabs, LoadingBlock } from "../../components/ui";
import { useUrlState } from "../../hooks/useUrlState";

const Landlord = lazy(() => import("./Landlord.tsx"));
const Renter = lazy(() => import("./Renter.tsx"));

/**
 * "Personas" (ruta /dashboard/personas?tipo=…): por ahora reúne las páginas actuales de
 * propietarios y arrendatarios bajo un mismo filtro. En la fase 5 se reemplaza por la página
 * unificada del Libro (anexos/mockup/libro/personas.html).
 */
export default function PeoplePage(): React.ReactElement {
  const [tipo, setTipo] = useUrlState("tipo", "propietarios");
  return (
    <div>
      <FilterTabs
        aria-label="Tipo de persona"
        className="mb-6"
        value={tipo === "arrendatarios" ? "arrendatarios" : "propietarios"}
        onChange={setTipo}
        options={[
          { value: "propietarios", label: "Propietarios" },
          { value: "arrendatarios", label: "Arrendatarios" },
        ]}
      />
      <Suspense fallback={<LoadingBlock />}>{tipo === "arrendatarios" ? <Renter /> : <Landlord />}</Suspense>
    </div>
  );
}
