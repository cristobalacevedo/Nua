import React, { useState, useEffect } from "react";
import { Select } from "./ui";
import { api } from "../utils/api.ts";

// Interfaces
interface Bank {
  id: string | number;
  name: string;
}

interface BankComboBoxProps {
  error?: boolean;
  helperText?: string;
  name?: string;
  banks?: Bank[];
  value: string | number;
  disabled?: boolean;
  onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  onBlur?: () => void;
}

const BankComboBox = React.forwardRef<HTMLSelectElement, BankComboBoxProps>(({
  error = false,
  helperText,
  name = "bankId",
  banks: banksProp,
  disabled = false,
  value,
  onChange,
  onBlur,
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
    <Select
      ref={ref}
      id="bank-select"
      name={name}
      label="Banco"
      value={value || ""}
      onChange={onChange}
      onBlur={onBlur}
      disabled={disabled}
      error={error}
      helperText={helperText}
      placeholder={loading ? "Cargando bancos..." : "Seleccione un banco"}
    >
      {banks.map((bank) => (
        <option key={bank.id} value={bank.id}>
          {bank.name}
        </option>
      ))}
    </Select>
  );
});

BankComboBox.displayName = "BankComboBox";

export default BankComboBox;
