import React from "react";
import { Grid, TextField, Box, Typography, Stack, Switch } from "@mui/material";
import { Controller } from "react-hook-form";
import PropertyTypeComboBox from "../../../components/PropertyTypeAutocomplete.tsx";
import RegionSelect from "../../../components/RegionSelect.tsx";
import TownAutocomplete from "../../../components/TownAutocomplete.tsx";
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
  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, md: 6 }}>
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
      </Grid>
      
      <Grid size={{ xs: 12, md: 6 }}>
        <Controller
          name="rol_sii"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Rol SII" fullWidth />
          )}
        />
      </Grid>

      <Grid size={{ xs: 12 }}>
        <Box sx={{ bgcolor: 'action.hover', p: 2, borderRadius: 2, border: '1px dashed', borderColor: 'primary.main' }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
            <Typography variant="body2" color={!isUfPrimary ? "primary" : "textSecondary"} fontWeight={!isUfPrimary ? "bold" : "normal"}>Ingresar en CLP</Typography>
            <Switch checked={isUfPrimary} onChange={(e) => setIsUfPrimary(e.target.checked)} color="primary" />
            <Typography variant="body2" color={isUfPrimary ? "primary" : "textSecondary"} fontWeight={isUfPrimary ? "bold" : "normal"}>Ingresar en UF</Typography>
            {ufValue && <Typography variant="caption" sx={{ ml: 'auto', fontStyle: 'italic' }}>Valor UF hoy: ${ufValue.toLocaleString("es-CL")}</Typography>}
          </Stack>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Controller
                name="price"
                control={control}
                render={({ field }) => (
                  <TextField
                    fullWidth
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
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Controller
                name="price_uf"
                control={control}
                render={({ field }) => (
                  <TextField
                    fullWidth
                    label="Valor Propiedad (UF)"
                    disabled={!isUfPrimary}
                    value={isUfPrimary ? (ufInputVal !== undefined ? ufInputVal : formatUF(field.value)) : formatUF(field.value)}
                    onChange={(e) => {
                      if (handleUfChange) {
                        handleUfChange(e.target.value, field.onChange);
                      } else {
                        const { displayVal, num } = parseUF(e.target.value);
                        field.onChange(num);
                        handlePriceChange(num, "uf");
                      }
                    }}
                    helperText={isUfPrimary ? "Escriba aquí para calcular CLP" : "Calculado automáticamente"}
                  />
                )}
              />
            </Grid>
          </Grid>
        </Box>
      </Grid>

      <Grid size={{ xs: 12, md: 4 }}>
        <Controller
          name="size"
          control={control}
          render={({ field }) => (
            <TextField 
              {...field} 
              label="Superficie (m²)" 
              type="number" 
              fullWidth 
              error={!!errors.size} 
              helperText={errors.size?.message as string} 
              value={field.value === 0 ? "" : field.value}
              onChange={e => {
                const val = e.target.value === "" ? 0 : Number(e.target.value);
                if (val >= 0) field.onChange(val);
              }}
              inputProps={{ min: 1 }}
            />
          )}
        />
      </Grid>
      
      <Grid size={{ xs: 12, md: 4 }}>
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
      </Grid>
      <Grid size={{ xs: 12, md: 4 }}>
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
      </Grid>
      <Grid size={{ xs: 12, md: 8 }}>
        <Controller
          name="streetName"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Dirección" fullWidth error={!!errors.streetName} helperText={errors.streetName?.message as string} />
          )}
        />
      </Grid>
      <Grid size={{ xs: 6, md: 2 }}>
        <Controller
          name="num1"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Número" fullWidth error={!!errors.num1} helperText={errors.num1?.message as string} />
          )}
        />
      </Grid>
      <Grid size={{ xs: 6, md: 2 }}>
        <Controller
          name="num2"
          control={control}
          render={({ field }) => (
            <TextField {...field} label="Depto/Of" fullWidth />
          )}
        />
      </Grid>
    </Grid>
  );
};

export default AddressAndTypeStep;
