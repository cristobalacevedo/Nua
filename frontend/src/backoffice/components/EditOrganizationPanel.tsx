import React, { useEffect, useState } from "react";
import { Alert, Button, SidePanel } from "../../components/ui";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { useOrganizationActions, useRegions } from "../hooks";
import { KIND } from "../labels";
import type { OrganizationDetail } from "../types";
import {
  ORGANIZATION_FIELDS,
  OrganizationFields,
  organizationPayload,
  organizationValues,
  validateOrganization,
  type OrganizationField,
  type OrganizationValues,
} from "./OrganizationFields";

/**
 * Editar los datos de una corredora desde la consola (incluidos RUT y domicilio, que la corredora no puede
 * cambiar). El tipo no se cambia aquí: para pasar a jurídica está su propia acción. Envía solo lo que cambió.
 */
export function EditOrganizationPanel({
  organization,
  onClose,
  onSaved,
}: {
  organization: OrganizationDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const regions = useRegions();
  const [initial, setInitial] = useState<OrganizationValues>(() => organizationValues(organization));
  const [values, setValues] = useState<OrganizationValues>(initial);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const { update } = useOrganizationActions();

  // La región no viene en la ficha: se deduce de la comuna cuando llega el catálogo.
  useEffect(() => {
    if (!regions.data || values.region) return;
    const region = regions.data.find((r) => r.towns.some((t) => t.id === organization.town));
    if (!region) return;
    setInitial((current) => ({ ...current, region: String(region.id) }));
    setValues((current) => ({ ...current, region: String(region.id) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regions.data]);

  const changed = new Set<OrganizationField>(ORGANIZATION_FIELDS.filter((f) => f !== "region" && values[f] !== initial[f]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateOrganization(organization.kind, values);
    setErrors(found);
    setGeneral(null);
    if (Object.keys(found).length) return;
    if (!changed.size) {
      onClose();
      return;
    }
    try {
      await update.mutateAsync({ id: organization.id, ...organizationPayload(organization.kind, values, changed) });
      onSaved();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      setGeneral(apiErrorMessage(error, "No se pudieron guardar los datos."));
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={update.isPending}
      width="wide"
      label="Editar corredora"
      title={organization.display_name}
      subtitle={KIND[organization.kind]}
      footer={
        <>
          <Button type="submit" form="form-corredora" loading={update.isPending}>
            Guardar
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={update.isPending}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id="form-corredora" className="mt-8" noValidate onSubmit={submit}>
        {general ? (
          <Alert severity="error" className="mb-6">
            {general}
          </Alert>
        ) : null}
        <OrganizationFields
          kind={organization.kind}
          values={values}
          errors={errors}
          onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
        />
        <p className="mt-6 text-xs text-tinta-3">El cambio queda en la auditoría con el valor anterior y el nuevo.</p>
      </form>
    </SidePanel>
  );
}
