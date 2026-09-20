import React, { useState, useEffect } from "react";
import { FormControl, InputLabel, Select, MenuItem, FormHelperText } from "@mui/material";
import { api } from "../utils/api.ts";

// Interfaces
interface AccountType {
  id: string | number;
  name: string;
}

interface BankAccountTypeComboBoxProps {
  formData?: any;
  setFormData?: React.Dispatch<React.SetStateAction<any>>;
  error?: boolean;
  helperText?: string;
  name?: string;
  accountTypes?: AccountType[];
  value: string | number;
  disabled?: boolean;
  onChange?: (event: React.ChangeEvent<{ name?: string; value: unknown }>) => void;
}

const BankAccountTypeComboBox = React.forwardRef<HTMLDivElement, BankAccountTypeComboBoxProps>(({ 
  error = false,
  helperText,
  name = "bankAccountTypeId",
  value,
  disabled = false,
  accountTypes: accountTypesProp,
  onChange
}, ref) => {
  const [accountTypes, setAccountTypes] = useState<AccountType[]>(accountTypesProp || []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (accountTypesProp && accountTypesProp.length > 0) {
      setAccountTypes(accountTypesProp);
      return;
    }

    const fetchAccountTypes = async (): Promise<void> => {
      try {
        setLoading(true);
        const res = await api.get("api/bank-account-types/");
        setAccountTypes(res.data);
      } catch (err) {
        console.error("Error cargando tipos de cuenta:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchAccountTypes();
  }, [accountTypesProp]);

  return (
    <FormControl fullWidth error={error} disabled={disabled} sx={{ width: '100%', minWidth: 120 }}>
      <InputLabel id="account-type-select-label">Tipo de Cuenta</InputLabel>
      <Select
        inputRef={ref}
        labelId="account-type-select-label"
        id="account-type-select"
        name={name}
        value={value || ""}
        label="Tipo de Cuenta"
        onChange={onChange as any}
      >
        <MenuItem value="">
          <em>Seleccione un tipo de cuenta</em>
        </MenuItem>
        {loading ? (
          <MenuItem disabled>Cargando tipos de cuenta...</MenuItem>
        ) : (
          accountTypes.map((accountType) => (
            <MenuItem key={accountType.id} value={accountType.id}>
              {accountType.name}
            </MenuItem>
          ))
        )}
      </Select>
      {helperText && <FormHelperText>{helperText}</FormHelperText>}
    </FormControl>
  );
});

export default BankAccountTypeComboBox;
