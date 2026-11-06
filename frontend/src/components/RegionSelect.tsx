import React, { useEffect, useState } from 'react';
import { Select } from './ui';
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

  const handleChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const val = event.target.value;
    onChange(val === "" ? 0 : Number(val));
  };

  return (
    <Select
      id="region-select"
      label={label}
      value={value || ""}
      onChange={handleChange}
      required={required}
      disabled={disabled || loading}
      error={error || !!fetchError}
      helperText={fetchError || helperText || undefined}
      placeholder={loading ? 'Cargando...' : 'Seleccione una región'}
    >
      {regions.map((region) => (
        <option key={region.id} value={region.id}>
          {region.name}
        </option>
      ))}
    </Select>
  );
};

export default RegionSelect;
