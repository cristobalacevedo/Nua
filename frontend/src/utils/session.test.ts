import { beforeEach, describe, expect, it, vi } from "vitest";
import { signOut } from "./session";
import { api } from "./api";
import { useAuthStore } from "../store/useAuthStore";

const user = { id: "u", username: "u", email: "u@ejemplo.cl" };
const signIn = (refresh: string | null) => useAuthStore.getState().setSession("acceso", user, false, refresh);

describe("RF01 RNF02 cerrar sesión", () => {
  const post = vi.spyOn(api, "post");
  beforeEach(() => {
    post.mockReset();
  });

  it("DEF-20 cierra aquí y anula el refresh en el servidor", async () => {
    post.mockResolvedValue({});
    signIn("renovacion");
    await signOut();
    expect(useAuthStore.getState().token).toBeNull();
    expect(post).toHaveBeenCalledWith("api/auth/logout/", { refresh: "renovacion" });
  });

  it("sin conexión, o sin refresh, igual se cierra aquí", async () => {
    post.mockRejectedValue(new Error("sin red"));
    signIn("renovacion");
    await expect(signOut()).resolves.toBeUndefined();
    expect(useAuthStore.getState().token).toBeNull();
    post.mockClear();
    signIn(null);
    await signOut();
    expect(useAuthStore.getState().token).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });
});
