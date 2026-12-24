/**
 * Tablas compartidas con el backend (backend/testdata/*.json; anexos/plan-pruebas-automatizadas.md, 4.3).
 * Las mismas reglas se prueban con los mismos casos en Python y en TypeScript: si alguien cambia la regla en
 * un solo lado, falla la prueba del otro.
 */
import rutData from "@backend/testdata/rut.json";
import cuotasData from "@backend/testdata/cuotas.json";
import ufData from "@backend/testdata/uf.json";
import multasData from "@backend/testdata/multas.json";
import mesesData from "@backend/testdata/meses.json";
import clavesData from "@backend/testdata/claves.json";
import riesgoData from "@backend/testdata/riesgo.json";
import type { ScoringApplicant } from "../utils/scoring";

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

export interface UfCase {
  case: string;
  uf: string;
  value: string;
  clp: number;
}

export interface MultaCase {
  case: string;
  type: "" | "daily" | "fixed";
  value: string;
  grace: number;
  due: string;
  paid: string;
  amount: number;
  fee: number;
}

export interface RiesgoCases {
  base: ScoringApplicant;
  cases: { case: string; changes: Partial<ScoringApplicant>; field: keyof ScoringApplicant | null }[];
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
export const UF_CASES = ufData.cases as UfCase[];
export const MULTA_CASES = multasData.cases as MultaCase[];
export const MES_CASES = mesesData.cases as MesCase[];
export const RIESGO_CASES = riesgoData as RiesgoCases;
export const CLAVE_CASES = clavesData as ClaveCases;
