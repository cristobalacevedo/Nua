import { describe, it, expect } from "vitest";
import { formatPercent, formatPropertyValue, formatUfValue, propertyAddress, propertyBrief, propertyValue } from "./property";
import { formToPayload, propertyToForm } from "../components/property/PropertyFormPanel";
import type { Property } from "../types/api";
import { uid } from "../test/fixtures";

describe("RF04 RF06 valor de una propiedad", () => {
  it("formatea UF con miles y dos decimales solo si los hay", () => {
    expect(formatUfValue(3150)).toBe("UF 3.150");
    expect(formatUfValue("2924.50")).toBe("UF 2.924,50");
    expect(formatUfValue(1500.5)).toBe("UF 1.500,50");
    expect(formatUfValue(null)).toBe("—");
  });

  it("usa el valor ingresado y calcula el otro con la UF de hoy (DEF-11)", () => {
    expect(propertyValue({ is_uf: true, price_uf: "2000.00", price_clp: 1 }, 40000)).toEqual({ main: "uf", uf: 2000, clp: 80000000 });
    expect(propertyValue({ is_uf: false, price_uf: null, price_clp: 80000000 }, 40000)).toEqual({ main: "clp", uf: 2000, clp: 80000000 });
    // Sin UF del día: solo lo ingresado.
    expect(propertyValue({ is_uf: false, price_uf: null, price_clp: 80000000 }, null)).toEqual({ main: "clp", uf: null, clp: 80000000 });
    expect(propertyValue({ is_uf: true, price_uf: "2000.00", price_clp: 79000000 }, null)).toEqual({ main: "uf", uf: 2000, clp: null });
    expect(formatPropertyValue({ is_uf: false, price_uf: null, price_clp: 80000000 }, null)).toBe("$80.000.000");
  });

  it("en pesos no usa la UF guardada, que quedó con la UF del día en que se guardó (DEF-11)", () => {
    // $195.000.000 guardados con una UF de 41.330 (UF 4.718,15); hoy la UF es 41.336,68.
    const p = { is_uf: false, price_uf: "4718.15", price_clp: 195000000 };
    expect(propertyValue(p, 41336.68)).toMatchObject({ main: "clp", clp: 195000000 });
    expect(formatPropertyValue(p, 41336.68)).toBe("UF 4.717,36");
  });

  it("si falta el valor ingresado, usa el que haya", () => {
    expect(propertyValue({ is_uf: true, price_uf: null, price_clp: 80000000 }, 40000)).toEqual({ main: "clp", uf: 2000, clp: 80000000 });
    expect(propertyValue({ is_uf: false, price_uf: "2000.00", price_clp: null }, 40000)).toEqual({ main: "uf", uf: 2000, clp: 80000000 });
    expect(propertyValue({ is_uf: false, price_uf: null, price_clp: null }, 40000)).toEqual({ main: null, uf: null, clp: null });
  });

  it("arma dirección y resumen corto", () => {
    expect(propertyAddress({ street_name: "Av. Matta", num1: "820", num2: "depto 1103" })).toBe("Av. Matta 820, depto 1103");
    expect(propertyBrief({ property_type_name: "Departamento", size: 45, room_qty: 2, bath_qty: 1 })).toBe(
      "Depto. · 45 m² · 2D 1B",
    );
    expect(propertyBrief({ property_type_name: "Bodega", size: 8, room_qty: null, bath_qty: null })).toBe("Bodega · 8 m²");
  });
});

describe("RF04 RF06 formulario de propiedad y API", () => {
  const property = {
    id: uid(3),
    street_name: "Av. Matta",
    num1: "820",
    num2: "1103",
    town: 101,
    town_detail: { id: 101, name: "Santiago", region: 13 },
    property_type: uid(2),
    rol_sii: "0498-207",
    is_uf: true,
    price_uf: "2150.50",
    price_clp: 86000000,
    size: 45,
    room_qty: 2,
    bath_qty: 1,
    floor: 11,
    parking_qty: 0,
    storage_qty: 1,
    has_balcony: true,
    building_has_lift: true,
    landlord: uid(7),
  } as unknown as Property;

  it("precarga los valores de una propiedad", () => {
    const form = propertyToForm(property);
    expect(form).toMatchObject({
      regionId: 13,
      townId: 101,
      currency: "UF",
      valueText: "2.150,50",
      landlordId: uid(7),
    });
    expect(form.extras.has_balcony).toBe(true);
    expect(form.extras.building_has_lift).toBe(true);
    expect(form.extras.has_pool).toBe(false);
  });

  it("en UF guarda también los pesos con la UF de hoy", () => {
    const payload = formToPayload({ ...propertyToForm(property), valueText: "2.000" }, 40000);
    expect(payload).toMatchObject({ is_uf: true, price_uf: "2000.00", price_clp: 80000000, num2: "1103", has_balcony: true });
  });

  it("en pesos guarda también la UF y, al editar sin cambiar el valor, no lo envía", () => {
    const enPesos = formToPayload({ ...propertyToForm(property), currency: "CLP", valueText: "$90.000.000" }, 40000);
    expect(enPesos).toMatchObject({ is_uf: false, price_clp: 90000000, price_uf: "2250.00" });
    const initial = propertyToForm(property);
    const edited = formToPayload({ ...initial, streetName: "Av. Matta Oriente" }, 40000, initial);
    expect(edited.street_name).toBe("Av. Matta Oriente");
    expect("price_uf" in edited || "price_clp" in edited || "is_uf" in edited).toBe(false);
  });
});

describe("RF04 RF08 valor sin datos, piezas y comisión", () => {
  it("sin ningún valor va una raya", () => {
    expect(formatPropertyValue({ price_uf: null, price_clp: null, is_uf: false }, 40_000)).toBe("—");
  });

  it("el resumen omite las piezas que no se ingresaron", () => {
    const base = { property_type_name: "Casa", size: 52, room_qty: 2, bath_qty: null };
    expect(propertyBrief(base)).toBe("Casa · 52 m² · 2D 0B");
    expect(propertyBrief({ ...base, property_type_name: "Bodega", room_qty: null })).toBe("Bodega · 52 m²");
  });

  it("la comisión en porcentaje, o nada si no hay", () => {
    expect(formatPercent("8.00")).toBe("8 %");
    expect(formatPercent("7.50")).toBe("7,5 %");
    expect([formatPercent("0.00"), formatPercent(null)]).toEqual([null, null]);
  });
});
