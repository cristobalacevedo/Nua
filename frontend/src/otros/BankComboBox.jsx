import React, { useState, useEffect } from "react";
import { Autocomplete, TextField } from "@mui/material";
import { api } from "../utils/api";

export default function BankComboBox({ formData, setFormData }) {
  const [banks, setBanks] = useState([]);

  useEffect(() => {
    const token = sessionStorage.getItem("token");
    const fetchBanks = async () => {
      try {
        const res = await api.get("api/banks/", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        setBanks(res.data);
      } catch (err) {
        console.error("Error cargando bancos:", err);
      }
    };

    fetchBanks();
  }, []);

  const selectedBank = banks.find((b) => b.id === formData.bankId) || null;

  return (
    <Autocomplete
      options={banks}
      value={selectedBank}
      getOptionLabel={(option) => option.name} // Trae el nombre del banco
      isOptionEqualToValue={(option, value) => option.id === value.id} // Compara por id, significa que si el id del banco es igual al id del banco seleccionado, entonces es el mismo banco
      onChange={(event, newValue) => { // Al seleccionar un banco
        setFormData((prev) => ({ 
          ...prev, // mantiene los otros datos 
          bankId: newValue ? newValue.id : "", // actualiza el bankId con el id del banco seleccionado o vacío si se deselecciona
        }));
      }}
      renderInput={(params) => (
        <TextField {...params} label="Banco" variant="outlined" fullWidth />
      )}
    />
  );
}