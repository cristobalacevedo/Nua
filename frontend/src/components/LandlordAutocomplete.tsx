import React, { useState, useEffect } from "react";
import { Autocomplete, TextField, CircularProgress } from "@mui/material";
import { api } from "../utils/api.ts";

// Interfaces
interface Landlord {
    id: string;
    rut: string;
    name: string;
    surname: string;
    full_name: string;
}

interface LandlordAutocompleteProps {
    value?: string | number | Landlord | null;
    onChange?: (event: React.SyntheticEvent, landlord: Landlord | null) => void;
    error?: boolean;
    helperText?: string;
    disabled?: boolean;
    landlords?: Landlord[];
    label?: string;
    required?: boolean;
    name?: string;
}

const LandlordAutocomplete: React.FC<LandlordAutocompleteProps> = ({
    value,
    onChange,
    error = false,
    helperText,
    disabled = false,
    landlords: landlordsProp,
    label = "Propietario",
    required = false,
    name,
}) => {
    const [landlords, setLandlords] = useState<Landlord[]>(landlordsProp || []);
    const [loading, setLoading] = useState(false);
    const [selectedLandlord, setSelectedLandlord] = useState<Landlord | null>(null);

    // Actualizar landlords cuando cambie la prop
    useEffect(() => {
        if (landlordsProp && landlordsProp.length > 0) {
            setLandlords(landlordsProp);
        }
    }, [landlordsProp]);

    // Fetch landlords solo si no se pasan como prop
    useEffect(() => {
        // Si ya tenemos landlords de la prop, no cargar
        if (landlordsProp && landlordsProp.length > 0) return;
        // Si ya cargamos landlords localmente, no repetir
        if (landlords.length > 0) return;

        let isMounted = true;
        const fetchLandlords = async (): Promise<void> => {
            setLoading(true);
            try {
                const res = await api.get("api/landlords/?page_size=1000");
                if (isMounted) {
                    setLandlords(res.data.results || res.data);
                }
            } catch (err) {
                console.error("Error cargando propietarios:", err);
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        fetchLandlords();
        return () => { isMounted = false; };
    }, []); // Cargar solo al montar si no hay props

    // Sincronizar selectedLandlord con value
    useEffect(() => {
        if (!value) {
            setSelectedLandlord(null);
            return;
        }
        
        if (typeof value === 'object' && 'id' in value) {
            setSelectedLandlord(value as Landlord);
            return;
        }

        if (landlords.length > 0) {
            const found = landlords.find(l => String(l.id) === String(value));
            if (found) setSelectedLandlord(found);
        }
    }, [value, landlords]);

    const handleChange = (event: React.SyntheticEvent, newValue: Landlord | null): void => {
        setSelectedLandlord(newValue);
        if (onChange) onChange(event, newValue);
    };

    return (
        <Autocomplete
            fullWidth
            sx={{ minWidth: 250 }}
            options={landlords}
            value={selectedLandlord}
            disabled={disabled || loading}
            loading={loading}
            getOptionLabel={(option) => option.full_name || ""}
            isOptionEqualToValue={(option, val) => String(option.id) === String(val.id)}
            onChange={handleChange}
            renderInput={(params) => (
                <TextField 
                    {...params} 
                    label={label}
                    variant="outlined" 
                    fullWidth 
                    required={required}
                    error={error}
                    helperText={helperText}
                    InputProps={{
                        ...params.InputProps,
                        endAdornment: (
                            <React.Fragment>
                                {loading ? <CircularProgress color="inherit" size={20} /> : null}
                                {params.InputProps.endAdornment}
                            </React.Fragment>
                        ),
                    }}
                />
            )}
            noOptionsText={loading ? "Cargando..." : "No se encontraron propietarios"}
        />
    );
};

export default LandlordAutocomplete;