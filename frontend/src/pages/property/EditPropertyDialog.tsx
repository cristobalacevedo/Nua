import React, { useState, useEffect } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  LoadingBlock,
  Select,
  Switch,
  TextField,
  cn,
} from "../../components/ui";
import { api } from "../../utils/api";
import { useLandlords, usePropertyTypes, useRegions, useTowns } from "../../hooks/useCoreData";
import { formatCLP, formatUF, parseCLP, parseUF } from "../../utils/formatters";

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
      const endpoint = `api/properties/${propertyId}/`;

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
      const endpoint = `api/properties/${propertyId}/`;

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

  const currencyLabel = (active: boolean) =>
    cn("text-sm", active ? "font-bold text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400");

  return (
    <Dialog open={open} onClose={onClose} size="md" disableDismiss={saving}>
      <DialogTitle showClose description="Actualiza los datos de la ficha de la propiedad.">
        Editar Propiedad ID: {propertyId}
      </DialogTitle>
      <DialogContent>
        {loading ? (
          <LoadingBlock className="p-10" />
        ) : formData && (
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-12 md:col-span-6">
              <Select
                label="Propietario"
                value={formData.landlordId || ""}
                onChange={(e) => setFormData({ ...formData, landlordId: e.target.value })}
              >
                {landlords.map((l: any) => (
                  <option key={l.id} value={l.id}>{l.full_name}</option>
                ))}
              </Select>
            </div>
            <div className="col-span-12 md:col-span-6">
              <TextField
                label="Rol SII"
                value={formData.rol_sii || ""}
                onChange={(e) => setFormData({ ...formData, rol_sii: e.target.value })}
              />
            </div>

            <div className="col-span-12 md:col-span-8">
              <TextField
                label="Calle"
                value={formData.streetName || ""}
                onChange={(e) => setFormData({ ...formData, streetName: e.target.value })}
              />
            </div>
            <div className="col-span-6 md:col-span-2">
              <TextField
                label="N°"
                value={formData.num1 || ""}
                onChange={(e) => setFormData({ ...formData, num1: e.target.value })}
              />
            </div>
            <div className="col-span-6 md:col-span-2">
              <TextField
                label="Depto/Of"
                value={formData.num2 || ""}
                onChange={(e) => setFormData({ ...formData, num2: e.target.value })}
              />
            </div>

            <div className="col-span-12">
              <div className="rounded-2xl border border-dashed border-blue-400/70 bg-blue-50/40 p-4 dark:border-blue-500/40 dark:bg-blue-500/5">
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <span className={currencyLabel(!isUfPrimary)}>Ingresar en CLP</span>
                  <Switch
                    aria-label="Ingresar el valor en UF"
                    checked={isUfPrimary}
                    onChange={(e) => setIsUfPrimary(e.target.checked)}
                  />
                  <span className={currencyLabel(isUfPrimary)}>Ingresar en UF</span>
                  {ufValue && (
                    <span className="ml-auto text-xs italic text-slate-500 dark:text-slate-400">
                      Valor UF hoy: ${ufValue.toLocaleString("es-CL")}
                    </span>
                  )}
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField
                    label="Valor Propiedad (CLP)"
                    disabled={isUfPrimary}
                    value={formatCLP(formData.price_clp)}
                    onChange={(e) => {
                      const num = parseCLP(e.target.value);
                      handlePriceChange(num, "clp");
                    }}
                    helperText={!isUfPrimary ? "Escriba aquí para calcular UF" : "Calculado automáticamente"}
                  />
                  <TextField
                    label="Valor Propiedad (UF)"
                    disabled={!isUfPrimary}
                    value={isUfPrimary ? ufInputVal : formatUF(formData.price_uf)}
                    onChange={(e) => {
                      const { displayVal, num } = parseUF(e.target.value);
                      setUfInputVal(displayVal);
                      handlePriceChange(num, "uf");
                    }}
                    helperText={isUfPrimary ? "Escriba aquí para calcular CLP" : "Calculado automáticamente"}
                  />
                </div>
              </div>
            </div>

            <div className="col-span-12">
              <TextField
                label="Superficie (m²)"
                value={formData.size ? Number(formData.size).toLocaleString("es-CL") : ""}
                onChange={(e) => {
                  const clean = e.target.value.replace(/\D/g, '');
                  setFormData({ ...formData, size: clean ? Number(clean) : 0 });
                }}
              />
            </div>

            <div className="col-span-12">
              <Divider label="Características" className="my-1" />
            </div>

            <div className="col-span-4">
              <TextField
                label="Dormitorios"
                type="number"
                value={formData.room_qty || 0}
                onChange={(e) => setFormData({ ...formData, room_qty: Number(e.target.value) })}
              />
            </div>
            <div className="col-span-4">
              <TextField
                label="Baños"
                type="number"
                value={formData.bath_qty || 0}
                onChange={(e) => setFormData({ ...formData, bath_qty: Number(e.target.value) })}
              />
            </div>
            <div className="col-span-4">
              <TextField
                label={propertyTypeId === 1 ? "Pisos" : "Piso N°"}
                type="number"
                value={(propertyTypeId === 1 ? formData.floor_qty : formData.floor) ?? ""}
                onChange={(e) => setFormData({ ...formData, [propertyTypeId === 1 ? 'floor_qty' : 'floor']: Number(e.target.value) })}
              />
            </div>

            {/* Boolean attributes */}
            <div className="col-span-12 flex flex-wrap gap-x-6 gap-y-3">
              {propertyTypeId === 1 ? (
                <>
                  <Checkbox label="Estacionamiento" checked={!!formData.has_parking} onChange={e => setFormData({...formData, has_parking: e.target.checked})} />
                  <Checkbox label="Piscina" checked={!!formData.has_pool} onChange={e => setFormData({...formData, has_pool: e.target.checked})} />
                  <Checkbox label="Jardín" checked={!!formData.has_garden} onChange={e => setFormData({...formData, has_garden: e.target.checked})} />
                </>
              ) : (
                <>
                  <Checkbox label="Ascensor" checked={!!formData.building_has_lift} onChange={e => setFormData({...formData, building_has_lift: e.target.checked})} />
                  <Checkbox label="Gimnasio" checked={!!formData.building_has_gym} onChange={e => setFormData({...formData, building_has_gym: e.target.checked})} />
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="ghost" color="neutral" onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button onClick={handleSave} loading={saving} disabled={loading}>
          Guardar Cambios
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default EditPropertyDialog;
