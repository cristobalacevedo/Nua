import { describe, it, expect, beforeEach } from "vitest";
import { useAuthStore } from "./useAuthStore";
import { uid } from "../test/fixtures";

describe("RF01 useAuthStore with hybridStorage (Remember Me)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.getState().logout();
  });

  it("stores session in localStorage when rememberMe is true", () => {
    const user = { id: uid(1), username: "admin", email: "admin@nua.cl" };
    useAuthStore.getState().setSession("jwt-token-persistent", user, true);

    expect(useAuthStore.getState().token).toBe("jwt-token-persistent");
    expect(useAuthStore.getState().rememberMe).toBe(true);

    // Verify localStorage has the auth storage
    const rawLocal = localStorage.getItem("auth-storage");
    expect(rawLocal).toBeTruthy();
    expect(JSON.parse(rawLocal!).state.token).toBe("jwt-token-persistent");

    // Verify raw token was also synchronized
    expect(localStorage.getItem("token")).toBe("jwt-token-persistent");

    // Verify sessionStorage does NOT keep the persistent session
    expect(sessionStorage.getItem("auth-storage")).toBeNull();
  });

  it("stores session in sessionStorage when rememberMe is false", () => {
    const user = { id: uid(2), username: "tempUser", email: "temp@nua.cl" };
    useAuthStore.getState().setSession("jwt-token-temp", user, false);

    expect(useAuthStore.getState().token).toBe("jwt-token-temp");
    expect(useAuthStore.getState().rememberMe).toBe(false);

    // Verify sessionStorage has the auth storage
    const rawSession = sessionStorage.getItem("auth-storage");
    expect(rawSession).toBeTruthy();
    expect(JSON.parse(rawSession!).state.token).toBe("jwt-token-temp");

    // Verify localStorage does NOT have it
    expect(localStorage.getItem("auth-storage")).toBeNull();
  });

  it("clears both storages on logout", () => {
    const user = { id: uid(1), username: "admin", email: "admin@nua.cl" };
    useAuthStore.getState().setSession("jwt-token-persistent", user, true);

    useAuthStore.getState().logout();

    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
    expect(localStorage.getItem("auth-storage")).toBeNull();
    expect(sessionStorage.getItem("auth-storage")).toBeNull();
    expect(localStorage.getItem("token")).toBeNull();
    expect(sessionStorage.getItem("token")).toBeNull();
  });
});
