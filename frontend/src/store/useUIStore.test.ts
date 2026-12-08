import { describe, it, expect, beforeEach } from "vitest";
import { useUIStore } from "./useUIStore";
import { useAuthStore } from "./useAuthStore";

const notification = (id: string, is_read: boolean) => ({
  id,
  title: "Aviso",
  message: "Cuota atrasada",
  is_read,
  created_at: "2026-12-08T10:00:00Z",
});

describe("useUIStore", () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ notifications: [], showCollectionAlert: true });
  });

  it("cuenta los avisos sin leer", () => {
    expect(useUIStore.getState().unreadCount()).toBe(0);
    useUIStore.getState().setNotifications([notification("a", false), notification("b", true), notification("c", false)]);
    expect(useUIStore.getState().unreadCount()).toBe(2);
  });

  it("guarda solo la preferencia de los pendientes, no los avisos", () => {
    useUIStore.getState().setNotifications([notification("a", false)]);
    useUIStore.getState().setShowCollectionAlert(false);
    const saved = JSON.parse(localStorage.getItem("nua-ui-preferences")!);
    expect(saved.state).toEqual({ showCollectionAlert: false });
  });
});

describe("useAuthStore (sesión)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.getState().logout();
  });

  it("isAuthenticated sigue al token", () => {
    expect(useAuthStore.getState().isAuthenticated()).toBe(false);
    useAuthStore.getState().setSession("tok", { id: "u", username: "u", email: "u@ejemplo.cl" }, true);
    expect(useAuthStore.getState().isAuthenticated()).toBe(true);
  });

  it("al dejar de recordar, la sesión pasa de localStorage a sessionStorage", () => {
    const user = { id: "u", username: "u", email: "u@ejemplo.cl" };
    useAuthStore.getState().setSession("tok", user, true);
    expect(localStorage.getItem("auth-storage")).not.toBeNull();
    useAuthStore.getState().setSession("tok", user, false);
    expect(localStorage.getItem("auth-storage")).toBeNull();
    expect(localStorage.getItem("token")).toBeNull();
    expect(JSON.parse(sessionStorage.getItem("auth-storage")!).state.token).toBe("tok");
  });
});
