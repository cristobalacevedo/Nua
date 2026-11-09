import { describe, it, expect } from "vitest";
import { shouldRetry } from "./queryRetry";

describe("reintentos de consultas", () => {
  it("no reintenta errores 4xx, como el 404 de algo recién eliminado", () => {
    expect(shouldRetry(0, { response: { status: 404 } })).toBe(false);
    expect(shouldRetry(0, { response: { status: 401 } })).toBe(false);
  });

  it("reintenta errores de red y 5xx hasta tres veces", () => {
    expect(shouldRetry(0, new Error("Network Error"))).toBe(true);
    expect(shouldRetry(2, { response: { status: 503 } })).toBe(true);
    expect(shouldRetry(3, { response: { status: 503 } })).toBe(false);
  });
});
