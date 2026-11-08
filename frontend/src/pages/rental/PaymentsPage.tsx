import React from "react";
import { Link } from "react-router-dom";
import { PageIntro, buttonClasses } from "../../components/ui";

/**
 * "Pagos" (ruta /dashboard/pagos). La vista con las cuotas del mes de toda la cartera llega en la
 * fase 4 junto con el filtro por mes del backend (B1). Mientras tanto, los pagos de cada contrato
 * siguen en Arriendos → Ver pagos (/dashboard/arriendos/:id/pagos).
 */
export default function PaymentsPage(): React.ReactElement {
  return (
    <PageIntro
      eyebrow="Cuotas y pagos recibidos"
      title="Pagos"
      titleId="t-pagos"
      actions={
        <Link to="/dashboard/arriendos" className={buttonClasses()}>
          Ir a Arriendos
        </Link>
      }
    >
      La vista con las cuotas del mes de todos los contratos todavía está en construcción. Por ahora, los pagos de cada contrato se
      registran desde Arriendos.
    </PageIntro>
  );
}
