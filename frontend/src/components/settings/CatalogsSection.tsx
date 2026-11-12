import React, { useState } from "react";
import { Alert, Button, LoadingBlock, SectionHeader, TextField, cn, signalLinkClasses, useToast } from "../ui";
import { useBankAccountTypes, useBanks, usePropertyTypeActions, usePropertyTypes, useRegions } from "../../hooks/useCoreData";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";
import { countWords, plural } from "../../utils/text";
import type { Bank, BankAccountType, Profile, PropertyType, Region } from "../../types/api";

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "es");

/**
 * Catálogos: las listas que usan los formularios. Los de Nua (bancos, tipos de cuenta, regiones y
 * comunas, y los tipos de propiedad globales) son iguales para todas las corredoras y aquí son de solo
 * lectura. Los tipos de propiedad propios los agregan o quitan el titular y los administradores; uno
 * con propiedades no se quita.
 */
export function CatalogsSection({ me }: { me: Profile }) {
  const canEdit = me.permissions.manage_catalogs;
  const propertyTypes = usePropertyTypes();
  const accountTypes = useBankAccountTypes();
  const banks = useBanks();
  const regions = useRegions();

  const types = [...((propertyTypes.data as PropertyType[] | undefined) ?? [])].sort(byName);
  const accounts = [...((accountTypes.data as BankAccountType[] | undefined) ?? [])].sort(byName);
  const bankList = [...((banks.data as Bank[] | undefined) ?? [])].sort(byName);
  const regionList = (regions.data as Region[] | undefined) ?? [];
  const towns = regionList.reduce((sum, r) => sum + (r.towns_count ?? 0), 0);

  return (
    <section aria-labelledby="t-catalogos">
      <SectionHeader
        id="t-catalogos"
        title="Catálogos"
        aside={<span className="text-xs text-tinta-3">los tipos propios los editan el titular y los administradores</span>}
      />
      <p className="mt-3 max-w-[60ch] text-sm text-tinta-2">
        Las listas que usan los formularios. Las de Nua son iguales para todas las corredoras y no se editan aquí; si falta
        un banco, escríbenos.{" "}
        {canEdit ? "Puedes agregar tipos de propiedad propios de tu corredora." : "Puedes verlas, pero no cambiarlas."}
      </p>

      <div className="mt-8 grid gap-x-12 gap-y-12 md:grid-cols-2">
        <div>
          <CatalogHeading title="Tipos de propiedad" count={propertyTypes.data ? types.length : null} />
          {propertyTypes.isLoading ? <LoadingBlock /> : <PropertyTypeList types={types} canEdit={canEdit} />}
        </div>

        <div className="space-y-12">
          <div>
            <CatalogHeading title="Tipos de cuenta bancaria" count={accountTypes.data ? accounts.length : null} />
            <ul className="mt-3 text-sm">
              {accounts.map((t) => (
                <li key={t.id} className="border-b border-linea-2 py-2.5 text-tinta">
                  {t.name}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <CatalogHeading title="Regiones y comunas" />
            {regions.data ? (
              <p className="mt-3 text-sm text-tinta-2">
                <span className="cifra">{regionList.length}</span> {plural(regionList.length, "región", "regiones")} y{" "}
                <span className="cifra">{towns}</span> {plural(towns, "comuna", "comunas")} de Chile, cargadas con los datos
                iniciales. No se editan desde aquí.
              </p>
            ) : null}
          </div>
        </div>

        <div className="md:col-span-2">
          <CatalogHeading title="Bancos" count={banks.data ? bankList.length : null} />
          <ul className="mt-3 columns-1 gap-x-12 text-sm sm:columns-2 lg:columns-3">
            {bankList.map((b) => (
              <li key={b.id} className="break-inside-avoid border-b border-linea-2 py-2 text-tinta">
                {b.name}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function CatalogHeading({ title, count }: { title: string; count?: number | null }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h3 className="text-lg font-medium text-tinta">{title}</h3>
      {count != null ? <span className="cifra text-sm text-tinta-3">{count}</span> : null}
    </div>
  );
}

function PropertyTypeList({ types, canEdit }: { types: PropertyType[]; canEdit: boolean }) {
  const toast = useToast();
  const { create, remove } = usePropertyTypeActions();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) {
      setError("Escribe el nombre del tipo.");
      return;
    }
    if (types.some((t) => t.name.toLowerCase() === value.toLowerCase())) {
      setError(`Ya existe el tipo «${value}».`);
      return;
    }
    setError(null);
    try {
      const created = await create.mutateAsync(value);
      setName("");
      toast.show(`Se agregó «${created.name}».`);
    } catch (err) {
      setError(apiFieldErrors(err).name ?? apiErrorMessage(err, "No se pudo agregar el tipo."));
    }
  };

  const drop = async (type: PropertyType) => {
    setRemoveError(null);
    try {
      await remove.mutateAsync(type.id);
      toast.show(`Se quitó «${type.name}».`);
    } catch (err) {
      setRemoveError(apiErrorMessage(err, `No se pudo quitar «${type.name}».`));
    }
  };

  return (
    <>
      {removeError ? (
        <Alert severity="error" className="mt-3">
          {removeError}
        </Alert>
      ) : null}
      <ul className="mt-3 text-sm">
        {types.map((type) => {
          const used = type.properties_count;
          const usage = used ? countWords(used, "propiedad", "propiedades", { feminine: true }) : "sin uso";
          return (
            <li key={type.id} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
              <span className="text-tinta">
                {type.name}
                {type.is_global ? <span className="ml-2 text-xs text-tinta-3">de Nua</span> : null}
              </span>
              <span className="flex items-baseline gap-4">
                <span className="text-xs text-tinta-3">{usage}</span>
                {canEdit && !type.is_global ? (
                  <button
                    type="button"
                    className={cn("tactil text-xs", used ? "cursor-not-allowed text-tinta-3/50" : signalLinkClasses)}
                    disabled={Boolean(used) || remove.isPending}
                    title={used ? `Lo ${plural(used, "usa", "usan")} ${usage}` : undefined}
                    aria-label={`Quitar ${type.name}`}
                    onClick={() => drop(type)}
                  >
                    Quitar
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {canEdit ? (
        <form className="mt-4 flex items-start gap-2" noValidate onSubmit={add}>
          <TextField
            aria-label="Nuevo tipo de propiedad"
            placeholder="Nuevo tipo, por ejemplo: Loft"
            containerClassName="flex-1"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            error={Boolean(error)}
            helperText={error ?? undefined}
          />
          <Button type="submit" variant="outline" color="neutral" loading={create.isPending}>
            Agregar
          </Button>
        </form>
      ) : null}
    </>
  );
}
