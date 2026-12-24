import { z } from "zod";
import { validateRUT } from "./RUTValidator";

/**
 * Propietario o arrendatario (panel de Personas). Mismos campos obligatorios que Person en el
 * backend; el RUT se valida con su dígito verificador y la API lo guarda en formato canónico.
 */
export const personSchema = z.object({
  name: z.string().trim().min(1, "Falta el nombre.").max(255, "Máximo 255 caracteres."),
  surname: z.string().trim().min(1, "Faltan los apellidos.").max(255, "Máximo 255 caracteres."),
  rut: z
    .string()
    .trim()
    .min(1, "Falta el RUT.")
    .refine((val) => validateRUT(val), { message: "El dígito verificador no corresponde." }),
  email: z.string().trim().min(1, "Falta el email.").email("El email no es válido."),
  phone: z.string().trim().min(1, "Falta el teléfono."),
  bankId: z
    .number()
    .nullable()
    .refine((val) => val != null, { message: "Elige el banco." }),
  bankAccountTypeId: z
    .number()
    .nullable()
    .refine((val) => val != null, { message: "Elige el tipo de cuenta." }),
  accountNum: z.string().trim().min(1, "Falta el número de cuenta.").max(100, "Máximo 100 caracteres."),
});

/** Valores del formulario (banco y tipo de cuenta pueden faltar) y datos validados (ya no). */
export type PersonFormData = z.input<typeof personSchema>;
export type PersonFormValid = z.output<typeof personSchema>;

/** Valor escrito en UF ("2.150,5") o en pesos ("$450.000") a número. */
export const parsePropertyValue = (text: string, currency: "UF" | "CLP"): number =>
  currency === "UF"
    ? Number(
        text
          .replace(/\./g, "")
          .replace(",", ".")
          .replace(/[^\d.]/g, ""),
      ) || 0
    : Number(text.replace(/\D/g, "")) || 0;

/**
 * Propiedad (panel de Propiedades, cuatro pasos). Mismas reglas que PropertySerializer.validate:
 * superficie mayor a 0 y el valor principal (UF o pesos) mayor a 0.
 */
export const propertySchema = z
  .object({
    regionId: z.number().nullable(),
    townId: z.number().nullable(),
    streetName: z.string().trim(),
    num1: z.string().trim(),
    num2: z.string().trim(),
    propertyTypeId: z.string().nullable(),
    rolSii: z.string().trim(),
    currency: z.enum(["UF", "CLP"]),
    valueText: z.string(),
    size: z.number().nullable(),
    roomQty: z.number().int().min(0, "No puede ser negativo.").nullable(),
    bathQty: z.number().int().min(0, "No puede ser negativo.").nullable(),
    floor: z.number().int().nullable(),
    parkingQty: z.number().int().min(0, "No puede ser negativo.").nullable(),
    storageQty: z.number().int().min(0, "No puede ser negativo.").nullable(),
    extras: z.record(z.string(), z.boolean()),
    landlordId: z.string().nullable(),
  })
  .superRefine((data, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (data.townId == null) issue("townId", "Elige la comuna.");
    if (!data.streetName) issue("streetName", "Falta la calle.");
    if (!data.num1) issue("num1", "Falta el número.");
    if (data.propertyTypeId == null) issue("propertyTypeId", "Elige el tipo de propiedad.");
    if (!data.size || data.size <= 0) issue("size", "Falta la superficie.");
    if (parsePropertyValue(data.valueText, data.currency) <= 0) issue("valueText", "Falta el valor de la propiedad.");
    if (data.landlordId == null) issue("landlordId", "Elige el propietario.");
  });

export type PropertyFormData = z.infer<typeof propertySchema>;

/**
 * Nuevo contrato (panel de Arriendos). Mismas reglas que RentalSerializer.validate: monto mayor a 0,
 * al menos un mes y, si hay prorrateo, una primera cuota mayor a 0 y no mayor que el arriendo.
 */
export const rentalSchema = z
  .object({
    propertyId: z.string().nullable(),
    tenantId: z.string().nullable(),
    /** Moneda del canon: `price` y `proratedAmount` van en ella. */
    currency: z.enum(["CLP", "UF"]),
    price: z.number().nullable(),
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
    if (!data.price || data.price <= 0) issue("price", "Falta el arriendo mensual.");
    if (!data.startDate) issue("startDate", "Falta la fecha de inicio.");
    if (data.isProrated) {
      if (!data.proratedAmount || data.proratedAmount <= 0) issue("proratedAmount", "Falta el monto de la primera cuota.");
      else if (data.price && data.proratedAmount > data.price)
        issue("proratedAmount", "La primera cuota no puede ser mayor que el arriendo mensual.");
    }
  });

export type RentalFormData = z.infer<typeof rentalSchema>;

/**
 * Gasto (panel de Gastos). Mismas reglas que ExpenseSerializer: monto mayor a 0 y fecha que no
 * sea futura (con "hoy" en la zona del usuario).
 */
export const expenseSchema = (today: string) =>
  z
    .object({
      propertyId: z.string().nullable(),
      category: z.enum(["Mantenimiento", "Reparación", "Impuestos", "Seguros", "Otros"]),
      amount: z.number().nullable(),
      description: z.string().trim(),
      date: z.string(),
    })
    .superRefine((data, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
      if (data.propertyId == null) issue("propertyId", "Elige la propiedad.");
      if (!data.amount || data.amount <= 0) issue("amount", "Falta el monto.");
      if (!data.description) issue("description", "Falta la descripción.");
      if (!data.date) issue("date", "Falta la fecha.");
      else if (data.date > today) issue("date", "La fecha no puede ser futura.");
    });

export type ExpenseFormData = z.infer<ReturnType<typeof expenseSchema>>;

/** Mi cuenta (PATCH api/users/me/): mismos largos que User de Django. */
export const accountSchema = z.object({
  first_name: z.string().trim().min(1, "Falta el nombre.").max(150, "Máximo 150 caracteres."),
  last_name: z.string().trim().max(150, "Máximo 150 caracteres."),
  email: z.string().trim().min(1, "Falta el correo.").max(254, "Máximo 254 caracteres.").email("El correo no es válido."),
});

export type AccountFormData = z.infer<typeof accountSchema>;

/**
 * Usuario de Equipo (api/users/). Se ingresa con el correo (único en Nua) y el RUT es único dentro de
 * la corredora; el nombre de usuario lo arma el backend. Al crear se pide una contraseña inicial y al
 * editar, solo si se restablece. Las demás reglas de contraseña y de rango las revisa el backend.
 */
export const teamUserSchema = (mode: "new" | "edit") =>
  accountSchema
    .extend({
      rut: z
        .string()
        .trim()
        .min(1, "Falta el RUT.")
        .refine((val) => validateRUT(val), { message: "El dígito verificador no corresponde." }),
      role: z.enum(["MASTER", "ADMIN", "SUPERUSER", "USER", "GUEST"]),
      timezone: z.string().min(1, "Elige la zona horaria."),
      password: z.string(),
    })
    .superRefine((data, ctx) => {
      const short = data.password.length > 0 && data.password.length < 8;
      if (mode === "new" && (!data.password || short))
        ctx.addIssue({ code: "custom", path: ["password"], message: "La contraseña inicial debe tener al menos 8 caracteres." });
      if (mode === "edit" && short)
        ctx.addIssue({ code: "custom", path: ["password"], message: "La nueva contraseña debe tener al menos 8 caracteres." });
    });

export type TeamUserFormData = z.infer<ReturnType<typeof teamUserSchema>>;

const optionalEmail = z.string().trim().max(254, "Máximo 254 caracteres.").email("El correo no es válido.").or(z.literal(""));

/**
 * Datos de la corredora (PATCH api/organization/). El domicilio es obligatorio en ambos tipos; en
 * persona jurídica también el giro y el representante legal (mismas reglas que OrganizationSerializer).
 */
export const organizationSchema = (kind: "natural" | "legal") =>
  z
    .object({
      display_name: z.string().trim().min(1, "Falta el nombre que ven tus clientes.").max(255, "Máximo 255 caracteres."),
      business_activity: z.string().trim().max(255, "Máximo 255 caracteres."),
      legal_representative_name: z.string().trim().max(255, "Máximo 255 caracteres."),
      legal_representative_rut: z.string().trim(),
      street: z.string().trim().min(1, "Falta la calle.").max(255, "Máximo 255 caracteres."),
      street_number: z.string().trim().min(1, "Falta el número.").max(50, "Máximo 50 caracteres."),
      unit: z.string().trim().max(50, "Máximo 50 caracteres."),
      regionId: z.number().nullable(),
      town: z
        .number()
        .nullable()
        .refine((val) => val != null, { message: "Elige la comuna." }),
      phone: z.string().trim().max(50, "Máximo 50 caracteres."),
      email: optionalEmail,
      billing_email: optionalEmail,
      bank: z.number().nullable(),
      bank_account_type: z.number().nullable(),
      bank_account_number: z.string().trim().max(100, "Máximo 100 caracteres."),
    })
    .superRefine((data, ctx) => {
      if (kind !== "legal") return;
      if (!data.business_activity)
        ctx.addIssue({ code: "custom", path: ["business_activity"], message: "Falta el giro de la empresa." });
      if (!data.legal_representative_name)
        ctx.addIssue({
          code: "custom",
          path: ["legal_representative_name"],
          message: "Falta el nombre del representante legal.",
        });
      if (!data.legal_representative_rut)
        ctx.addIssue({ code: "custom", path: ["legal_representative_rut"], message: "Falta el RUT del representante legal." });
      else if (!validateRUT(data.legal_representative_rut))
        ctx.addIssue({ code: "custom", path: ["legal_representative_rut"], message: "El dígito verificador no corresponde." });
    });

export type OrganizationFormData = z.input<ReturnType<typeof organizationSchema>>;
