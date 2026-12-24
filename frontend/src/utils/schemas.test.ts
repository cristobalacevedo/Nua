import { describe, it, expect } from "vitest";
import { parsePropertyValue, personSchema, propertySchema, rentalSchema } from "./schemas";
import { uid } from "../test/fixtures";

describe("RF03 RF04 RF05 personSchema Validation", () => {
  const validBase = {
    rut: "11.111.111-1",
    name: "Juan",
    surname: "Pérez",
    email: "juan@example.com",
    phone: "+56912345678",
    accountNum: "12345678",
    bankId: 4,
    bankAccountTypeId: 1,
  };

  it("acepta una persona completa con banco y tipo de cuenta", () => {
    expect(personSchema.safeParse(validBase).success).toBe(true);
  });

  it("pide banco y tipo de cuenta", () => {
    const result = personSchema.safeParse({ ...validBase, bankId: null, bankAccountTypeId: null });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.bankId).toContain("Elige el banco.");
      expect(fieldErrors.bankAccountTypeId).toContain("Elige el tipo de cuenta.");
    }
  });

  it("rechaza un RUT con dígito verificador incorrecto y un email inválido", () => {
    const result = personSchema.safeParse({ ...validBase, rut: "11.111.111-2", email: "juan@" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.rut).toContain("El dígito verificador no corresponde.");
      expect(fieldErrors.email).toContain("El email no es válido.");
    }
  });
});

describe("RF03 RF04 RF05 propertySchema", () => {
  const valid = {
    regionId: 13,
    townId: 101,
    streetName: "Av. Matta",
    num1: "820",
    num2: "",
    propertyTypeId: uid(2),
    rolSii: "",
    currency: "UF" as const,
    valueText: "2.150,5",
    size: 45,
    roomQty: 2,
    bathQty: 1,
    floor: 11,
    parkingQty: 0,
    storageQty: 0,
    extras: { has_balcony: true },
    landlordId: uid(7),
    managementFee: null,
  };

  it("lee el valor en UF con decimales y en pesos con puntos", () => {
    expect(parsePropertyValue("2.150,5", "UF")).toBe(2150.5);
    expect(parsePropertyValue("$120.000.000", "CLP")).toBe(120000000);
    expect(parsePropertyValue("", "UF")).toBe(0);
  });

  it("acepta una propiedad completa", () => {
    expect(propertySchema.safeParse(valid).success).toBe(true);
  });

  it("pide comuna, calle, número, superficie, valor y propietario", () => {
    const result = propertySchema.safeParse({
      ...valid,
      townId: null,
      streetName: "",
      num1: "",
      size: null,
      valueText: "",
      landlordId: null,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      expect(errors.townId).toContain("Elige la comuna.");
      expect(errors.streetName).toContain("Falta la calle.");
      expect(errors.num1).toContain("Falta el número.");
      expect(errors.size).toContain("Falta la superficie.");
      expect(errors.valueText).toContain("Falta el valor de la propiedad.");
      expect(errors.landlordId).toContain("Elige el propietario.");
    }
  });
});

describe("RF03 RF04 RF05 rentalSchema Validation", () => {
  const validRental = {
    propertyId: uid(1),
    tenantId: uid(2),
    currency: "CLP" as const,
    price: 450000,
    durationMonths: 12,
    startDate: "2026-11-01",
    paymentMethod: "Transferencia" as const,
    isProrated: false,
    proratedAmount: null,
    lateFeeType: "" as const,
    lateFeeValue: null,
    lateFeeGraceDays: null,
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

  it("fails validation when price is zero or negative", () => {
    const invalidPrice = {
      ...validRental,
      price: 0,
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

  it("RF08: la multa pactada necesita su valor, dentro de los topes", () => {
    const base = { ...validRental, lateFeeType: "daily" as const };
    const fields = (data: object) => {
      const result = rentalSchema.safeParse({ ...base, ...data });
      return result.success ? [] : result.error.issues.map((i) => i.path[0]);
    };
    expect(fields({})).toEqual(["lateFeeValue"]);
    expect(fields({ lateFeeValue: 5 })).toEqual([]);
    expect(fields({ lateFeeValue: 5.01 })).toEqual(["lateFeeValue"]);
    expect(fields({ lateFeeType: "fixed", lateFeeValue: 20000, lateFeeGraceDays: 30 })).toEqual([]);
    expect(fields({ lateFeeValue: 1, lateFeeGraceDays: 31 })).toEqual(["lateFeeGraceDays"]);
    expect(fields({ lateFeeValue: 1, lateFeeGraceDays: 1.5 })).toEqual(["lateFeeGraceDays"]);
  });
});
