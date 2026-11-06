import React, { useState, useEffect } from "react";
import { Select } from "./ui";
import { api } from "../utils/api.ts";

// Interfaces
interface AccountType {
  id: string | number;
  name: string;
}

interface BankAccountTypeComboBoxProps {
  error?: boolean;
  helperText?: string;
  name?: string;
  accountTypes?: AccountType[];
  value: string | number;
  disabled?: boolean;
  onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  onBlur?: () => void;
}

const BankAccountTypeComboBox = React.forwardRef<HTMLSelectElement, BankAccountTypeComboBoxProps>(({
  error = false,
  helperText,
  name = "bankAccountTypeId",
  value,
  disabled = false,
  accountTypes: accountTypesProp,
  onChange,
  onBlur,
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
    <Select
      ref={ref}
      id="account-type-select"
      name={name}
      label="Tipo de Cuenta"
      value={value || ""}
      onChange={onChange}
      onBlur={onBlur}
      disabled={disabled}
      error={error}
      helperText={helperText}
      placeholder={loading ? "Cargando tipos de cuenta..." : "Seleccione un tipo de cuenta"}
    >
      {accountTypes.map((accountType) => (
        <option key={accountType.id} value={accountType.id}>
          {accountType.name}
        </option>
      ))}
    </Select>
  );
});

BankAccountTypeComboBox.displayName = "BankAccountTypeComboBox";

export default BankAccountTypeComboBox;
