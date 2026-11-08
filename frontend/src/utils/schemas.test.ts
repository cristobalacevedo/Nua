import { describe, it, expect } from "vitest";
import { personSchema, rentalSchema } from "./schemas";

describe("personSchema Validation", () => {
  const validBase = {
    rut: "11.111.111-1",
    name: "Juan",
    surname: "Pérez",
    email: "juan@example.com",
    phone: "+56912345678",
    accountNum: "12345678",
  };

  it("validates successfully with numeric bankId and bankAccountTypeId (from DB/Select)", () => {
    const data = {
      ...validBase,
      bankId: 4, // e.g. Banco BICE ID as number
      bankAccountTypeId: 1, // e.g. Cuenta Corriente ID as number
    };
    const result = personSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it("validates successfully with string bankId and bankAccountTypeId", () => {
    const data = {
      ...validBase,
      bankId: "4",
      bankAccountTypeId: "1",
    };
    const result = personSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it("fails validation when bankId or bankAccountTypeId is empty", () => {
    const data = {
      ...validBase,
      bankId: "",
      bankAccountTypeId: "",
    };
    const result = personSchema.safeParse(data);
    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.bankId).toContain("El banco es obligatorio");
      expect(fieldErrors.bankAccountTypeId).toContain("El tipo de cuenta es obligatorio");
    }
  });

  it("fails validation when bankId or bankAccountTypeId is 0", () => {
    const data = {
      ...validBase,
      bankId: 0,
      bankAccountTypeId: 0,
    };
    const result = personSchema.safeParse(data);
    expect(result.success).toBe(false);
  });
});

describe("rentalSchema Validation", () => {
  const validRental = {
    propertyId: 1,
    tenantId: 2,
    priceClp: 450000,
    durationMonths: 12,
    startDate: "2026-11-01",
    paymentMethod: "Transferencia" as const,
    isProrated: false,
    proratedAmount: null,
  };

  it("validates successfully for standard non-prorated rental", () => {
    const result = rentalSchema.safeParse(validRental);
    expect(result.success).toBe(true);
  });

  it("validates successfully when isProrated is true and proratedAmount > 0", () => {
    const data = {
      ...validRental,
      isProrated: true,
      proratedAmount: 225000,
    };
    const result = rentalSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it("fails validation when isProrated is true but proratedAmount is missing or 0", () => {
    const dataWithoutAmount = {
      ...validRental,
      isProrated: true,
      proratedAmount: 0,
    };
    const result = rentalSchema.safeParse(dataWithoutAmount);
    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.proratedAmount).toContain("Falta el monto de la primera cuota.");
    }
  });

  it("fails validation when priceClp is zero or negative", () => {
    const invalidPrice = {
      ...validRental,
      priceClp: 0,
    };
    const result = rentalSchema.safeParse(invalidPrice);
    expect(result.success).toBe(false);
  });

  it("pide propiedad y arrendatario, y una primera cuota no mayor que el arriendo", () => {
    const result = rentalSchema.safeParse({
      ...validRental,
      propertyId: null,
      tenantId: null,
      isProrated: true,
      proratedAmount: 500000,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.propertyId).toContain("Elige la propiedad.");
      expect(fieldErrors.tenantId).toContain("Elige el arrendatario.");
      expect(fieldErrors.proratedAmount).toContain("La primera cuota no puede ser mayor que el arriendo mensual.");
    }
  });
});
