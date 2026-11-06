import React from "react";
import { Controller } from "react-hook-form";
import { Checkbox, Divider, TextField } from "../../../components/ui";

interface Props {
  control: any;
  formData: any;
  attributes: any[];
}

const FeaturesStep: React.FC<Props> = ({ control, formData, attributes }) => {
  return (
    <div>
      <h3 className="mb-4 text-lg font-bold text-slate-900 dark:text-white">Distribución</h3>
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Controller name="roomQty" control={control} render={({ field }) => (
          <TextField
            {...field}
            label="Dormitorios"
            type="number"
            min={0}
            value={field.value === 0 ? "" : field.value}
            onChange={e => {
              const val = e.target.value === "" ? 0 : Number(e.target.value);
              if (val >= 0) field.onChange(val);
            }}
          />
        )} />
        <Controller name="bathQty" control={control} render={({ field }) => (
          <TextField
            {...field}
            label="Baños"
            type="number"
            min={0}
            value={field.value === 0 ? "" : field.value}
            onChange={e => {
              const val = e.target.value === "" ? 0 : Number(e.target.value);
              if (val >= 0) field.onChange(val);
            }}
          />
        )} />
        <Controller
          name={formData.propertyTypeId === 1 ? "floorQty" : "floor"}
          control={control}
          render={({ field }) => (
            <TextField
              {...field}
              label={formData.propertyTypeId === 1 ? "Pisos" : "Piso N°"}
              type="number"
              value={field.value === 0 && formData.propertyTypeId === 1 ? "" : field.value}
              onChange={e => {
                const val = e.target.value === "" ? 0 : Number(e.target.value);
                if (formData.propertyTypeId === 1 && val < 0) return;
                field.onChange(val);
              }}
            />
          )}
        />
      </div>

      <Divider className="my-5" />
      <h3 className="mb-4 text-lg font-bold text-slate-900 dark:text-white">Características Adicionales</h3>
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {attributes.map((attr) => (
          <div key={attr.name} className={attr.type === 'boolean' ? "flex items-center" : undefined}>
            {attr.type === 'boolean' ? (
              <Controller
                name={`attributes.${attr.name}`}
                control={control}
                render={({ field }) => (
                  <Checkbox
                    label={attr.label}
                    checked={!!field.value}
                    onChange={e => field.onChange(e.target.checked)}
                  />
                )}
              />
            ) : (
              <Controller
                name={`attributes.${attr.name}`}
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label={attr.label}
                    type="number"
                    size="sm"
                    min={0}
                    value={field.value === 0 ? "" : field.value}
                    onChange={e => {
                      const val = e.target.value === "" ? 0 : Number(e.target.value);
                      if (val >= 0) field.onChange(val);
                    }}
                  />
                )}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default FeaturesStep;
