import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Grid,
  TextField,
  MenuItem,
  FormControlLabel,
  Checkbox,
  CircularProgress,
  Divider,
  Typography,
  Box,
  Switch,
  Stack,
} from "@mui/material";
import { api } from "../../utils/api";
import { useLandlords, usePropertyTypes, useRegions, useTowns } from "../../hooks/useCoreData";

interface EditPropertyDialogProps {
  open: boolean;
  onClose: () => void;
  propertyId: number | null;
  propertyTypeId: number | null;
  onSave: () => void;
}

const EditPropertyDialog: React.FC<EditPropertyDialogProps> = ({ open, onClose, propertyId, propertyTypeId, onSave }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<any>(null);
  const [ufValue, setUfValue] = useState<number | null>(null);
  const [isUfPrimary, setIsUfPrimary] = useState(false);
  const [ufInputVal, setUfInputVal] = useState("");

  const formatUF = (val: number | string | undefined | null) => {
    if (!val || val === "0" || val === 0) return "";
    const str = String(val);
    const parts = str.split('.');
    const integerPart = parts[0].replace(/\D/g, '');
    const formattedInt = integerPart ? Number(integerPart).toLocaleString('es-CL') : '0';
    if (parts.length > 1) {
      return `${formattedInt},${parts[1].substring(0, 2)}`;
    }
    return formattedInt;
  };

  const { data: landlords = [] } = useLandlords();
  const { data: propertyTypes = [] } = usePropertyTypes();
  const { data: regions = [] } = useRegions();
  const { data: towns = [] } = useTowns(formData?.regionId);

  useEffect(() => {
    if (open) {
      fetchUF();
    }
  }, [open]);

  const fetchUF = async () => {
    try {
      const res = await fetch("https://mindicador.cl/api/uf");
      const data = await res.json();
      if (data && data.serie && data.serie[0]) {
        setUfValue(data.serie[0].valor);
      }
    } catch (err) {
      console.error("Error fetching UF:", err);
    }
  };

  useEffect(() => {
    if (open && propertyId && propertyTypeId) {
      fetchPropertyDetails();
    }
  }, [open, propertyId, propertyTypeId]);

  const fetchPropertyDetails = async () => {
    setLoading(true);
    try {
      let endpoint = `api/properties/${propertyId}/`;
      if (propertyTypeId === 1) endpoint = `api/houses/${propertyId}/`;
      else if (propertyTypeId === 2) endpoint = `api/flats/${propertyId}/`;

      const res = await api.get(endpoint);
      const data = res.data;
      
      setFormData({
        ...data,
        landlordId: data.landlord,
        propertyTypeId: data.property_type,
        regionId: data.town_detail?.region || "",
        townId: data.town,
        streetName: data.street_name,
        price_clp: data.price_clp || 0,
        price_uf: data.price_uf || 0,
      });
      setIsUfPrimary(data.is_uf || false);
      setUfInputVal(formatUF(data.price_uf || 0));
    } catch (err) {
      console.error("Error fetching property details:", err);
    } finally {
      setLoading(false);
    }
  };

  const handlePriceChange = (val: number, type: "clp" | "uf") => {
    if (!ufValue) {
        setFormData({ ...formData, [type === "clp" ? "price_clp" : "price_uf"]: val });
        return;
    }

    if (type === "clp") {
        const calculatedUf = Number((val / ufValue).toFixed(2));
        setFormData({ ...formData, price_clp: val, price_uf: calculatedUf });
        setUfInputVal(formatUF(calculatedUf));
    } else {
        const calculatedClp = Math.round(val * ufValue);
        setFormData({ ...formData, price_uf: val, price_clp: calculatedClp });
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let endpoint = `api/properties/${propertyId}/`;
      if (propertyTypeId === 1) endpoint = `api/houses/${propertyId}/`;
      else if (propertyTypeId === 2) endpoint = `api/flats/${propertyId}/`;

      const payload: any = {
        ...formData,
        street_name: formData.streetName,
        town: formData.townId,
        landlord: formData.landlordId,
        property_type: formData.propertyTypeId,
        is_uf: isUfPrimary,
      };

      await api.put(endpoint, payload);
      onSave();
      onClose();
    } catch (err) {
      console.error("Error saving property:", err);
    } finally {
      setSaving(false);
    }
  };

  if (!formData && loading) return null;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ bgcolor: 'primary.main', color: 'white' }}>
        Editar Propiedad ID: {propertyId}
      </DialogTitle>
      <DialogContent sx={{ mt: 2 }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 5 }}><CircularProgress /></Box>
        ) : formData && (
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                select
                fullWidth
                label="Propietario"
                value={formData.landlordId || ""}
                onChange={(e) => setFormData({ ...formData, landlordId: e.target.value })}
              >
                {landlords.map((l: any) => (
                  <MenuItem key={l.id} value={l.id}>{l.full_name}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth
                label="Rol SII"
                value={formData.rol_sii || ""}
                onChange={(e) => setFormData({ ...formData, rol_sii: e.target.value })}
              />
            </Grid>
            
            <Grid size={{ xs: 12, md: 8 }}>
              <TextField
                fullWidth
                label="Calle"
                value={formData.streetName || ""}
                onChange={(e) => setFormData({ ...formData, streetName: e.target.value })}
              />
            </Grid>
            <Grid size={{ xs: 6, md: 2 }}>
              <TextField
                fullWidth
                label="N°"
                value={formData.num1 || ""}
                onChange={(e) => setFormData({ ...formData, num1: e.target.value })}
              />
            </Grid>
            <Grid size={{ xs: 6, md: 2 }}>
              <TextField
                fullWidth
                label="Depto/Of"
                value={formData.num2 || ""}
                onChange={(e) => setFormData({ ...formData, num2: e.target.value })}
              />
            </Grid>

            <Grid size={{ xs: 12 }}>
                <Box sx={{ bgcolor: 'action.hover', p: 2, borderRadius: 2, border: '1px dashed', borderColor: 'primary.main' }}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                        <Typography variant="body2" color={!isUfPrimary ? "primary" : "textSecondary"} fontWeight={!isUfPrimary ? "bold" : "normal"}>Ingresar en CLP</Typography>
                        <Switch checked={isUfPrimary} onChange={(e) => setIsUfPrimary(e.target.checked)} color="primary" />
                        <Typography variant="body2" color={isUfPrimary ? "primary" : "textSecondary"} fontWeight={isUfPrimary ? "bold" : "normal"}>Ingresar en UF</Typography>
                        {ufValue && <Typography variant="caption" sx={{ ml: 'auto', fontStyle: 'italic' }}>Valor UF hoy: ${ufValue.toLocaleString("es-CL")}</Typography>}
                    </Stack>
                    <Grid container spacing={2}>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <TextField
                                fullWidth
                                label="Valor Propiedad (CLP)"
                                disabled={isUfPrimary}
                                value={formData.price_clp ? Number(formData.price_clp).toLocaleString("es-CL") : ""}
                                onChange={(e) => {
                                  const clean = e.target.value.replace(/\D/g, '');
                                  handlePriceChange(clean ? Number(clean) : 0, "clp");
                                }}
                                helperText={!isUfPrimary ? "Escriba aquí para calcular UF" : "Calculado automáticamente"}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <TextField
                                fullWidth
                                label="Valor Propiedad (UF)"
                                disabled={!isUfPrimary}
                                value={ufInputVal}
                                onChange={(e) => {
                                  let clean = e.target.value;
                                  if (clean.endsWith('.') && !clean.includes(',')) {
                                    clean = clean.slice(0, -1) + ',';
                                  }
                                  const parts = clean.split(',');
                                  const integerPart = parts[0].replace(/\D/g, '');
                                  const formattedInt = integerPart ? Number(integerPart).toLocaleString('es-CL') : '';
                                  
                                  let displayVal = formattedInt;
                                  if (parts.length > 1) {
                                    displayVal += ',' + parts[1].replace(/\D/g, '').substring(0, 2);
                                  }
                                  setUfInputVal(displayVal);
                                  
                                  const parsedNum = displayVal.replace(/\./g, '').replace(/,/g, '.');
                                  const num = parsedNum ? Number(parsedNum) : 0;
                                  handlePriceChange(num, "uf");
                                }}
                                helperText={isUfPrimary ? "Escriba aquí para calcular CLP" : "Calculado automáticamente"}
                            />
                        </Grid>
                    </Grid>
                </Box>
            </Grid>

            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                label="Superficie (m²)"
                value={formData.size ? Number(formData.size).toLocaleString("es-CL") : ""}
                onChange={(e) => {
                  const clean = e.target.value.replace(/\D/g, '');
                  setFormData({ ...formData, size: clean ? Number(clean) : 0 });
                }}
              />
            </Grid>

            <Grid size={{ xs: 12 }}><Divider sx={{ my: 1 }}><Typography variant="caption">Características</Typography></Divider></Grid>

            <Grid size={{ xs: 4 }}>
              <TextField
                fullWidth
                label="Dormitorios"
                type="number"
                value={formData.room_qty || 0}
                onChange={(e) => setFormData({ ...formData, room_qty: Number(e.target.value) })}
              />
            </Grid>
            <Grid size={{ xs: 4 }}>
              <TextField
                fullWidth
                label="Baños"
                type="number"
                value={formData.bath_qty || 0}
                onChange={(e) => setFormData({ ...formData, bath_qty: Number(e.target.value) })}
              />
            </Grid>
            <Grid size={{ xs: 4 }}>
              <TextField
                fullWidth
                label={propertyTypeId === 1 ? "Pisos" : "Piso N°"}
                type="number"
                value={propertyTypeId === 1 ? formData.floor_qty : formData.floor}
                onChange={(e) => setFormData({ ...formData, [propertyTypeId === 1 ? 'floor_qty' : 'floor']: Number(e.target.value) })}
              />
            </Grid>

            {/* Boolean attributes */}
            <Grid size={{ xs: 12 }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {propertyTypeId === 1 ? (
                        <>
                            <FormControlLabel control={<Checkbox checked={!!formData.has_parking} onChange={e => setFormData({...formData, has_parking: e.target.checked})} />} label="Estacionamiento" />
                            <FormControlLabel control={<Checkbox checked={!!formData.has_pool} onChange={e => setFormData({...formData, has_pool: e.target.checked})} />} label="Piscina" />
                            <FormControlLabel control={<Checkbox checked={!!formData.has_garden} onChange={e => setFormData({...formData, has_garden: e.target.checked})} />} label="Jardín" />
                        </>
                    ) : (
                        <>
                            <FormControlLabel control={<Checkbox checked={!!formData.building_has_lift} onChange={e => setFormData({...formData, building_has_lift: e.target.checked})} />} label="Ascensor" />
                            <FormControlLabel control={<Checkbox checked={!!formData.building_has_gym} onChange={e => setFormData({...formData, building_has_gym: e.target.checked})} />} label="Gimnasio" />
                        </>
                    )}
                </Box>
            </Grid>
          </Grid>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button 
          variant="contained" 
          color="primary" 
          onClick={handleSave} 
          disabled={saving || loading}
        >
          {saving ? <CircularProgress size={24} /> : "Guardar Cambios"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default EditPropertyDialog;
