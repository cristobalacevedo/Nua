import React, { useState, useEffect } from "react";
import { FormControl, InputLabel, Select, MenuItem, FormHelperText } from "@mui/material";
import { api } from "../utils/api.ts";

// Interfaces
interface Bank {
  id: string | number;
  name: string;
} 

interface BankComboBoxProps {
  formData?: any;
  setFormData?: React.Dispatch<React.SetStateAction<any>>;
  error?: boolean;
  helperText?: string;
  name?: string;
  banks?: Bank[];
  value: string | number;
  disabled?: boolean;
  onChange?: (event: React.ChangeEvent<{ name?: string; value: unknown }>) => void;
}

const BankComboBox = React.forwardRef<HTMLDivElement, BankComboBoxProps>(({ 
  error = false,
  helperText,
  name = "bankId",
  banks: banksProp,
  disabled = false,
  value,
  onChange,
}, ref) => {
  const [banks, setBanks] = useState<Bank[]>(banksProp || []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (banksProp && banksProp.length > 0) {
      setBanks(banksProp);
      return;
    }

    const fetchBanks = async (): Promise<void> => {
      try {
        setLoading(true);
        const res = await api.get("api/banks/");
        setBanks(res.data);
      } catch (err) {
        console.error("Error cargando bancos:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchBanks();
  }, [banksProp]);

  return (
    <FormControl fullWidth error={error} disabled={disabled} sx={{ width: '100%', minWidth: 120 }}>
      <InputLabel id="bank-select-label">Banco</InputLabel>
      <Select
        inputRef={ref}
        labelId="bank-select-label"
        id="bank-select"
        name={name}
        value={value || ""}
        label="Banco"
        onChange={onChange as any}
      >
        <MenuItem value="">
          <em>Seleccione un banco</em>
        </MenuItem>
        {loading ? (
          <MenuItem disabled>Cargando bancos...</MenuItem>
        ) : (
          banks.map((bank) => (
            <MenuItem key={bank.id} value={bank.id}>
              {bank.name}
            </MenuItem>
          ))
        )}
      </Select>
      {helperText && <FormHelperText>{helperText}</FormHelperText>}
    </FormControl>
  );
});

export default BankComboBox;
