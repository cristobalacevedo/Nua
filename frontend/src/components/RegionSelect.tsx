import React, { useEffect, useState } from 'react';
import {
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  FormHelperText,
  SelectChangeEvent,
} from '@mui/material';
import { api } from '../utils/api';

interface Country {
  id: number;
  name: string;
}

interface Region {
  id: number;
  name: string;
  country: Country;
}

interface RegionSelectProps {
  value: number | string;
  onChange: (regionId: number) => void;
  label?: string;
  error?: boolean;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  countryId?: number;
  options?: Region[];
}

const RegionSelect: React.FC<RegionSelectProps> = ({
  value,
  onChange,
  label = 'Región',
  error = false,
  helperText = '',
  required = false,
  disabled = false,
  fullWidth = true,
  countryId = 1,
  options,
}) => {
  const [internalRegions, setInternalRegions] = useState<Region[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string>('');

  useEffect(() => {
    // Si no hay opciones externas, cargar el catálogo completo
    if (options === undefined) {
      const fetchRegions = async () => {
        setLoading(true);
        setFetchError('');
        try {
          const res = await api.get(`api/regions/?country=${countryId}`);
          if (Array.isArray(res.data)) {
            setInternalRegions(res.data);
          }
        } catch (err: any) {
          setFetchError('Error al cargar las regiones');
          console.error(err);
        } finally {
          setLoading(false);
        }
      };
      fetchRegions();
    }
  }, [countryId, options]);

  // Usar opciones externas si se proporcionan, de lo contrario usar internas
  const regions = options !== undefined ? options : internalRegions;

  const handleChange = (event: SelectChangeEvent<number | string>) => {
    const val = event.target.value;
    onChange(val === "" ? 0 : Number(val));
  };

  return (
    <FormControl 
      fullWidth={fullWidth} 
      error={error || !!fetchError} 
      required={required}
      disabled={disabled || loading}
      sx={{ minWidth: 250, width: '100%' }}
    >
      <InputLabel id="region-select-label">{label}</InputLabel>
      <Select
        labelId="region-select-label"
        id="region-select"
        value={value || ""}
        label={label}
        onChange={handleChange}
      >
        <MenuItem value="">
          <em>{loading ? 'Cargando...' : 'Seleccione una región'}</em>
        </MenuItem>
        {regions.map((region) => (
          <MenuItem key={region.id} value={region.id}>
            {region.name}
          </MenuItem>
        ))}
      </Select>
      {(helperText || fetchError) && (
        <FormHelperText>{fetchError || helperText}</FormHelperText>
      )}
    </FormControl>
  );
};

export default RegionSelect;