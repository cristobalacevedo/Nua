import React from "react";
import { Controller } from "react-hook-form";
import PropertyTypeComboBox from "../../../components/PropertyTypeAutocomplete.tsx";
import RegionSelect from "../../../components/RegionSelect.tsx";
import TownAutocomplete from "../../../components/TownAutocomplete.tsx";
import { Switch, TextField, cn } from "../../../components/ui";
import { formatCLP, formatUF, parseCLP, parseUF } from "../../../utils/formatters.ts";

interface Props {
  control: any;
  errors: any;
  propertyTypes: any[];
  towns: any[];
  isUfPrimary: boolean;
  setIsUfPrimary: (val: boolean) => void;
  ufValue: number | null;
  handlePriceChange: (val: number, type: "clp" | "uf") => void;
  formData: any;
  setValue: any;
  ufInputVal?: string;
  handleClpChange?: (valStr: string, onChange: (val: number) => void) => void;
  handleUfChange?: (valStr: string, onChange: (val: number) => void) => void;
}

const AddressAndTypeStep: React.FC<Props> = ({
  control,
  errors,
  propertyTypes,
  towns,
  isUfPrimary,
  setIsUfPrimary,
  ufValue,
  handlePriceChange,
  formData,
  setValue,
  ufInputVal,
  handleClpChange,
  handleUfChange,
}) => {
  const currencyLabel = (active: boolean) =>
    cn("text-sm", active ? "font-bold text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400");

  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 md:col-span-6">
        <Controller
          name="propertyTypeId"
          control={control}
          render={({ field }) => (
            <PropertyTypeComboBox
              value={propertyTypes.find((t) => t.id === field.value) || null}
              onChange={(val) => field.onChange(val?.id || 0)}
            />
          )}
        />
      </div>

      <div className="col-span-12 md:col-span-6">
        <Controller
          name="rol_sii"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Rol SII" />
          )}
        />
      </div>

      <div className="col-span-12">
        <div className="rounded-2xl border border-dashed border-blue-400/70 bg-blue-50/40 p-4 dark:border-blue-500/40 dark:bg-blue-500/5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className={currencyLabel(!isUfPrimary)}>Ingresar en CLP</span>
            <Switch
              aria-label="Ingresar el valor en UF"
              checked={isUfPrimary}
              onChange={(e) => setIsUfPrimary(e.target.checked)}
            />
            <span className={currencyLabel(isUfPrimary)}>Ingresar en UF</span>
            {ufValue && (
              <span className="ml-auto text-xs italic text-slate-500 dark:text-slate-400">
                Valor UF hoy: ${ufValue.toLocaleString("es-CL")}
              </span>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Controller
              name="price"
              control={control}
              render={({ field }) => (
                <TextField
                  label="Valor Propiedad (CLP)"
                  disabled={isUfPrimary}
                  value={formatCLP(field.value)}
                  onChange={(e) => {
                    if (handleClpChange) {
                      handleClpChange(e.target.value, field.onChange);
                    } else {
                      const num = parseCLP(e.target.value);
                      field.onChange(num);
                      handlePriceChange(num, "clp");
                    }
                  }}
                  helperText={!isUfPrimary ? "Escriba aquí para calcular UF" : "Calculado automáticamente"}
                />
              )}
            />
            <Controller
              name="price_uf"
              control={control}
              render={({ field }) => (
                <TextField
                  label="Valor Propiedad (UF)"
                  disabled={!isUfPrimary}
                  value={isUfPrimary ? (ufInputVal !== undefined ? ufInputVal : formatUF(field.value)) : formatUF(field.value)}
                  onChange={(e) => {
                    if (handleUfChange) {
                      handleUfChange(e.target.value, field.onChange);
                    } else {
                      const { num } = parseUF(e.target.value);
                      field.onChange(num);
                      handlePriceChange(num, "uf");
                    }
                  }}
                  helperText={isUfPrimary ? "Escriba aquí para calcular CLP" : "Calculado automáticamente"}
                />
              )}
            />
          </div>
        </div>
      </div>

      <div className="col-span-12 md:col-span-4">
        <Controller
          name="size"
          control={control}
          render={({ field }) => (
            <TextField
              {...field}
              label="Superficie (m²)"
              type="number"
              min={1}
              error={!!errors.size}
              helperText={errors.size?.message as string}
              value={field.value === 0 ? "" : field.value}
              onChange={e => {
                const val = e.target.value === "" ? 0 : Number(e.target.value);
                if (val >= 0) field.onChange(val);
              }}
            />
          )}
        />
      </div>

      <div className="col-span-12 md:col-span-4">
        <Controller
          name="regionId"
          control={control}
          render={({ field }) => (
            <RegionSelect
              value={field.value}
              onChange={(val) => { field.onChange(val); setValue('townId', 0); }}
              error={!!errors.regionId}
              helperText={errors.regionId?.message as string}
            />
          )}
        />
      </div>
      <div className="col-span-12 md:col-span-4">
        <Controller
          name="townId"
          control={control}
          render={({ field }) => (
            <TownAutocomplete
              regionId={formData.regionId ? Number(formData.regionId) : null}
              value={towns.find((t) => t.id === field.value) || null}
              onChange={(val) => field.onChange(val?.id || 0)}
              error={!!errors.townId}
              helperText={errors.townId?.message as string}
            />
          )}
        />
      </div>
      <div className="col-span-12 md:col-span-8">
        <Controller
          name="streetName"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Dirección" error={!!errors.streetName} helperText={errors.streetName?.message as string} />
          )}
        />
      </div>
      <div className="col-span-6 md:col-span-2">
        <Controller
          name="num1"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Número" error={!!errors.num1} helperText={errors.num1?.message as string} />
          )}
        />
      </div>
      <div className="col-span-6 md:col-span-2">
        <Controller
          name="num2"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Depto/Of" />
          )}
        />
      </div>
    </div>
  );
};

export default AddressAndTypeStep;
