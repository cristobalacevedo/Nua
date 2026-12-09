import { describe, expect, it } from "vitest";
import { parsePublicId } from "./publicId";

describe("RF02 parsePublicId", () => {
  it("acepta un UUID y lo deja en minúsculas", () => {
    expect(parsePublicId("3F2A9C1E-0B4D-4E8A-9C77-5A1D2E3F4B60")).toBe("3f2a9c1e-0b4d-4e8a-9c77-5a1d2e3f4b60");
    expect(parsePublicId(" 3f2a9c1e-0b4d-4e8a-9c77-5a1d2e3f4b60 ")).toBe("3f2a9c1e-0b4d-4e8a-9c77-5a1d2e3f4b60");
  });

  it("rechaza ids numéricos de enlaces anteriores y cualquier otra cosa", () => {
    for (const value of ["62", "0", "", "nuevo", "3f2a9c1e0b4d4e8a9c775a1d2e3f4b60", "3f2a9c1e-0b4d-4e8a-9c77-5a1d2e3f4b6", null, undefined]) {
      expect(parsePublicId(value)).toBeNull();
    }
  });
});
