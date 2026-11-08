import { z } from "zod";
import { validateRUT } from "./RUTValidator";

export const personSchema = z.object({
  rut: z
    .string()
    .min(1, "El RUT es obligatorio")
    .refine((val) => validateRUT(val), {
      message: "El RUT no es válido",
    }),
  name: z.string().min(1, "El nombre es obligatorio").max(40, "Máximo 40 caracteres"),
  surname: z.string().min(1, "El apellido es obligatorio").max(40, "Máximo 40 caracteres"),
  email: z.string().email("Email inválido").min(1, "El email es obligatorio"),
  phone: z.string().min(1, "El teléfono es obligatorio"),
  bankId: z
    .union([z.string(), z.number()])
    .refine((val) => val !== "" && val !== 0 && String(val).trim() !== "0" && String(val).trim() !== "", {
      message: "El banco es obligatorio",
    }),
  bankAccountTypeId: z
    .union([z.string(), z.number()])
    .refine((val) => val !== "" && val !== 0 && String(val).trim() !== "0" && String(val).trim() !== "", {
      message: "El tipo de cuenta es obligatorio",
    }),
  accountNum: z.string().min(1, "El número de cuenta es obligatorio").max(25, "Máximo 25 caracteres"),
});

export type PersonFormData = z.infer<typeof personSchema>;

export const propertySchema = z.object({
  landlordId: z.union([z.string(), z.number()]).refine((val) => val !== "" && val !== 0 && String(val).trim() !== "0", {
    message: "El propietario es obligatorio",
  }),
  propertyTypeId: z.number().min(1, "El tipo de propiedad es obligatorio"),
  price: z.number().min(1, "El precio debe ser mayor a 0"),
  price_uf: z.number().optional(),

  size: z.number().min(1, "La superficie debe ser mayor a 0"),
  roomQty: z.number().min(0),
  bathQty: z.number().min(0),
  floorQty: z.number().optional(),
  floor: z.number().optional(),
  regionId: z.union([z.string(), z.number()]).refine((val) => val !== "" && val !== 0 && String(val).trim() !== "0", {
    message: "La región es obligatoria",
  }),
  townId: z.number().min(1, "La comuna es obligatoria"),
  streetName: z.string().min(1, "La dirección es obligatoria"),
  num1: z.string().min(1, "El número es obligatorio"),
  num2: z.string().optional(),
  description: z.string().optional(),
  attributes: z.record(z.string(), z.union([z.boolean(), z.number()])),
  rol_sii: z.string().optional(),
});

export type PropertyFormData = z.infer<typeof propertySchema>;

/**
 * Nuevo contrato (panel de Arriendos). Mismas reglas que RentalSerializer.validate: monto mayor a 0,
 * al menos un mes y, si hay prorrateo, una primera cuota mayor a 0 y no mayor que el arriendo.
 */
export const rentalSchema = z
  .object({
    propertyId: z.number().nullable(),
    tenantId: z.number().nullable(),
    priceClp: z.number().nullable(),
    durationMonths: z.number().int().min(1, "La duración es de al menos 1 mes."),
    startDate: z.string(),
    paymentMethod: z.enum(["Transferencia", "Efectivo", "Cheque", "Otro"]),
    isProrated: z.boolean(),
    proratedAmount: z.number().nullable(),
  })
  .superRefine((data, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (data.propertyId == null) issue("propertyId", "Elige la propiedad.");
    if (data.tenantId == null) issue("tenantId", "Elige el arrendatario.");
    if (!data.priceClp || data.priceClp <= 0) issue("priceClp", "Falta el arriendo mensual.");
    if (!data.startDate) issue("startDate", "Falta la fecha de inicio.");
    if (data.isProrated) {
      if (!data.proratedAmount || data.proratedAmount <= 0) issue("proratedAmount", "Falta el monto de la primera cuota.");
      else if (data.priceClp && data.proratedAmount > data.priceClp)
        issue("proratedAmount", "La primera cuota no puede ser mayor que el arriendo mensual.");
    }
  });

export type RentalFormData = z.infer<typeof rentalSchema>;
