import React, { useEffect, useState } from 'react';
import { Autocomplete } from './ui';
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

const translateTypeName = (name: string): string => {
  if (name === 'Flat') return 'Departamento';
  if (name === 'House') return 'Casa';
  if (name === 'Office') return 'Oficina';
  if (name === 'Commercial') return 'Comercial';
  if (name === 'Storage') return 'Bodega';
  if (name === 'Land') return 'Parcela/Terreno';
  if (name === 'Parking') return 'Estacionamiento';
  return name;
};

const PropertyTypeComboBox: React.FC<PropertyTypeComboBoxProps> = ({
  value = null,
  onChange,
  error = false,
  helperText = '',
  label = 'Tipo de Propiedad',
  placeholder = 'Selecciona un tipo de propiedad',
  required = false,
  disabled = false,
  options,
}) => {
  const [internalTypes, setInternalTypes] = useState<PropertyType[]>([]);
  const [loading, setLoading] = useState(false);
  const [internalValue, setInternalValue] = useState<PropertyType | null>(value);

  // Sincronizar valor externo con valor interno
  useEffect(() => {
    setInternalValue(value);
  }, [value]);

  // Traducir también el valor seleccionado actual para mostrar la etiqueta traducida en el input
  const translatedValue = React.useMemo(
    () => (internalValue ? { ...internalValue, name: translateTypeName(internalValue.name) } : null),
    [internalValue]
  );

  // Fetch de los tipos de propiedad desde la API
  useEffect(() => {
    if (options === undefined) {
      const fetchPropertyTypes = async () => {
        setLoading(true);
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
    return list.map((type) => ({ ...type, name: translateTypeName(type.name) }));
  }, [options, internalTypes]);

  const handleChange = (newValue: PropertyType | null) => {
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
      getOptionKey={(option) => option.id}
      isOptionEqualToValue={(option, val) => option.id === val.id}
      loading={loading}
      disabled={disabled || loading}
      label={label}
      placeholder={placeholder}
      required={required}
      error={error}
      helperText={helperText || undefined}
      noOptionsText="No hay tipos de propiedad disponibles"
    />
  );
};

export default PropertyTypeComboBox;
