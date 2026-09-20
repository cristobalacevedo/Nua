import React, { useEffect, useState } from 'react';
import {
  Autocomplete,
  TextField,
  CircularProgress,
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

interface Town {
  id: number;
  name: string;
  region: Region;
}

interface TownAutocompleteProps {
  regionId: number | null;
  value: Town | null;
  onChange: (town: Town | null) => void;
  label?: string;
  placeholder?: string;
  error?: boolean;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  options?: Town[];
}

const TownAutocomplete: React.FC<TownAutocompleteProps> = ({
  regionId,
  value,
  onChange,
  label = 'Comuna',
  placeholder = 'Buscar comuna...',
  error = false,
  helperText = '',
  required = false,
  disabled = false,
  fullWidth = true,
  options,
}) => {
  const [internalTowns, setInternalTowns] = useState<Town[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string>('');

  useEffect(() => {
    // Si no hay opciones externas, cargar de la API
    if (options === undefined) {
      if (!regionId) {
        setInternalTowns([]);
        return;
      }

      const fetchTowns = async () => {
        setLoading(true);
        setFetchError('');
        try {
          const res = await api.get(`api/towns/?region=${regionId}`);
          if (Array.isArray(res.data)) {
            setInternalTowns(res.data);
          }
        } catch (err: any) {
          setFetchError('Error al cargar las comunas');
          console.error(err);
        } finally {
          setLoading(false);
        }
      };
      fetchTowns();
    }
  }, [regionId, options]);

  // Determinar qué lista usar
  let towns: Town[] = [];
  if (options !== undefined) {
    if (regionId) {
      towns = options.filter(t => t.region.id === regionId || (t as any).region_id === regionId);
    } else {
      towns = options;
    }
  } else {
    towns = internalTowns;
  }

  return (
    <Autocomplete
      fullWidth={fullWidth}
      options={towns}
      sx={{ minWidth: 250 }}
      value={value}
      onChange={(_, newValue) => onChange(newValue)}
      getOptionLabel={(option) => option.name}
      isOptionEqualToValue={(option, val) => option.id === val.id}
      loading={loading}
      disabled={disabled || (options === undefined && !regionId)}
      noOptionsText={
        options === undefined && !regionId 
          ? 'Seleccione primero una región' 
          : loading 
          ? 'Cargando...' 
          : 'No se encontraron comunas'
      }
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder}
          required={required}
          error={error || !!fetchError}
          helperText={fetchError || helperText}
          InputProps={{
            ...params.InputProps,
            endAdornment: (
              <>
                {loading ? <CircularProgress color="inherit" size={20} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
};

export default TownAutocomplete;