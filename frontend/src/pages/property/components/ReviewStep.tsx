import React from "react";

interface Props {
  formData: any;
  landlords: any[];
  towns: any[];
  propertyTypes: any[];
}

const translatePropertyType = (name?: string): string => {
  if (!name) return "";
  const map: Record<string, string> = {
    House: "Casa",
    Flat: "Departamento",
    Apartment: "Departamento",
    Office: "Oficina",
    Commercial: "Comercial",
    "Commercial Space": "Comercial",
    Storage: "Bodega",
    Warehouse: "Bodega",
    Land: "Parcela/Terreno",
    Parking: "Estacionamiento",
    Other: "Otro",
  };
  return map[name] || name;
};

const ReviewItem: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</dt>
    <dd className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-100">{children}</dd>
  </div>
);

const ReviewStep: React.FC<Props> = ({ formData, landlords, towns, propertyTypes }) => {
  const currentType = propertyTypes.find(t => Number(t.id) === Number(formData.propertyTypeId));
  return (
    <div>
      <h3 className="mb-4 text-lg font-bold text-blue-700 dark:text-blue-400">Resumen de la Propiedad</h3>
      <dl className="grid gap-3 sm:grid-cols-2">
        <ReviewItem label="Propietario">
          {landlords.find(l => String(l.id) === String(formData.landlordId))?.full_name}
        </ReviewItem>
        <ReviewItem label="Ubicación">
          {formData.streetName} {formData.num1}, {towns.find(t => Number(t.id) === Number(formData.townId))?.name}
        </ReviewItem>
        <ReviewItem label="Detalles">
          {translatePropertyType(currentType?.name)} - ${formData.price ? Number(formData.price).toLocaleString("es-CL") : 0} CLP - {formData.size} m²
        </ReviewItem>
      </dl>
    </div>
  );
};

export default ReviewStep;
