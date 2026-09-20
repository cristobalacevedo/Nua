import React, { useEffect, useState } from 'react';
import {
  Autocomplete,
  TextField,
  CircularProgress,
  AutocompleteProps,
} from '@mui/material';
import axios from 'axios';
import { api } from '../utils/api';


// Tipo para el Property Type basado en tu API
interface PropertyType {
  id: number;
  name: string;
  description?: string;
}

// Props del componente
interface PropertyTypeComboBoxProps {
  value?: PropertyType | null;
  onChange?: (value: PropertyType | null) => void;
  error?: boolean;
  helperText?: string;
  label?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  options?: PropertyType[];
}

const PropertyTypeComboBox: React.FC<PropertyTypeComboBoxProps> = ({
  value = null,
  onChange,
  error = false,
  helperText = '',
  label = 'Tipo de Propiedad',
  placeholder = 'Selecciona un tipo de propiedad',
  required = false,
  disabled = false,
  fullWidth = true,
  options,
}) => {
  const [internalTypes, setInternalTypes] = useState<PropertyType[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [internalValue, setInternalValue] = useState<PropertyType | null>(value);

  // Sincronizar valor externo con valor interno
  useEffect(() => {
    setInternalValue(value);
  }, [value]);

  // Traducir también el valor seleccionado actual para mostrar la etiqueta traducida en el input
  const translatedValue = React.useMemo(() => {
    if (!internalValue) return null;
    let correctedName = internalValue.name;
    if (internalValue.name === 'Flat') correctedName = 'Departamento';
    else if (internalValue.name === 'House') correctedName = 'Casa';
    else if (internalValue.name === 'Office') correctedName = 'Oficina';
    else if (internalValue.name === 'Commercial') correctedName = 'Comercial';
    else if (internalValue.name === 'Storage') correctedName = 'Bodega';
    else if (internalValue.name === 'Land') correctedName = 'Parcela/Terreno';
    else if (internalValue.name === 'Parking') correctedName = 'Estacionamiento';
    return { ...internalValue, name: correctedName };
  }, [internalValue]);

  // Fetch de los tipos de propiedad desde la API
  useEffect(() => {
    if (options === undefined) {
      const fetchPropertyTypes = async () => {
        setLoading(true);
        setFetchError(null);
        try {
          const res = await api.get("api/property-types/");
          setInternalTypes(res.data);
        } catch (err) {
          console.error("Error cargando tipos de propiedad:", err);
        } finally {
          setLoading(false);
        }
      };
      fetchPropertyTypes();
    }
  }, [options]);

  // Usar y traducir opciones (externas o internas)
  const propertyTypes = React.useMemo(() => {
    const list = options !== undefined ? options : internalTypes;
    return list.map(type => {
        let correctedName = type.name;
        if (type.name === 'Flat') correctedName = 'Departamento';
        else if (type.name === 'House') correctedName = 'Casa';
        else if (type.name === 'Office') correctedName = 'Oficina';
        else if (type.name === 'Commercial') correctedName = 'Comercial';
        else if (type.name === 'Storage') correctedName = 'Bodega';
        else if (type.name === 'Land') correctedName = 'Parcela/Terreno';
        else if (type.name === 'Parking') correctedName = 'Estacionamiento';
        return { ...type, name: correctedName };
    });
  }, [options, internalTypes]);

  const handleChange = (
    event: React.SyntheticEvent,
    newValue: PropertyType | null
  ) => {
    setInternalValue(newValue);
    if (onChange) {
      onChange(newValue);
    }
  };

  return (
    <Autocomplete
      value={translatedValue}
      onChange={handleChange}
      options={propertyTypes}
      getOptionLabel={(option) => option.name}
      isOptionEqualToValue={(option, value) => option.id === value.id}
      loading={loading}
      disabled={disabled || loading}
      fullWidth={fullWidth}
      disableClearable={false}
      sx={{ minWidth: 250 }}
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
      noOptionsText={
        fetchError ? 'Error al cargar opciones' : 'No hay tipos de propiedad disponibles'
      }
    />
  );
};

export default PropertyTypeComboBox;

