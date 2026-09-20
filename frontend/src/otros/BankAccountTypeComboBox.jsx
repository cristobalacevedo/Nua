import React, { useState, useEffect } from "react";
import { Autocomplete, TextField } from "@mui/material";
import { api } from "../utils/api";

export default function BankAccountTypeComboBox({ formData, setFormData }) {
  const [accountTypes, setAccountTypes] = useState([]);

  useEffect(() => {
    const token = sessionStorage.getItem("token");
    const fetchAccountTypes = async () => {
      try {
        const res = await api.get("api/bank-account-types/", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        setAccountTypes(res.data);
      } catch (err) {
        console.error("Error cargando tipos de cuenta:", err);
      }
    };

    fetchAccountTypes();
  }, []);

  const selectedAccountType = accountTypes.find((a) => a.id === formData.bankAccountTypeId) || null; // Encuentra el tipo de cuenta seleccionado o null si no hay ninguno

  return (
    <Autocomplete
      sx={{ mt: 2 }}
      options={accountTypes}
      value={selectedAccountType}
      getOptionLabel={(option) => option.name} // Trae el nombre del tipo de cuenta
      isOptionEqualToValue={(option, value) => option.id === value.id} // Compara por id
      onChange={(event, newValue) => {  // Al seleccionar un tipo de cuenta
        setFormData((prev) => ({ // actualiza el formData
          ...prev, // mantiene los otros datos
          bankAccountTypeId: newValue ? newValue.id : "", // actualiza el tipo de cuenta con el id del tipo de cuenta seleccionado o vacío si se deselecciona
        }));
      }}
      renderInput={(params) => (
        <TextField {...params} label="Tipo de Cuenta" variant="outlined" fullWidth />
      )}
    />
  );
}