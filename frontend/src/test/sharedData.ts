/**
 * Tablas compartidas con el backend (backend/testdata/*.json; anexos/plan-pruebas-automatizadas.md, 4.3).
 * Las mismas reglas se prueban con los mismos casos en Python y en TypeScript: si alguien cambia la regla en
 * un solo lado, falla la prueba del otro.
 */
import rutData from "../../../backend/testdata/rut.json";
import cuotasData from "../../../backend/testdata/cuotas.json";
import mesesData from "../../../backend/testdata/meses.json";
import clavesData from "../../../backend/testdata/claves.json";

export interface RutCases {
  valid: { input: string; canonical: string; case: string }[];
  invalid: { input: string; case: string }[];
}

export interface CuotaCase {
  case: string;
  start: string;
  months: number;
  price: number;
  prorated: boolean;
  proratedAmount: number | null;
  expected: [string, number][];
}

export interface MesCase {
  date: string;
  months: number;
  expected: string;
}

export interface ClaveCases {
  owner: { username: string; first_name: string; last_name: string; email: string };
  cases: { password: string; length: boolean; numeric: boolean; similar: boolean; case: string }[];
}

export const RUT_CASES = rutData as RutCases;
export const CUOTA_CASES = cuotasData.cases as CuotaCase[];
export const MES_CASES = mesesData.cases as MesCase[];
export const CLAVE_CASES = clavesData as ClaveCases;
