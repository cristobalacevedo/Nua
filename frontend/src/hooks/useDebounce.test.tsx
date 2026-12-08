import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useDebounce } from "./useDebounce";

describe("useDebounce", () => {
  afterEach(() => vi.useRealTimers());

  it("entrega el último valor recién cuando deja de cambiar por el plazo", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebounce(value, 300), { initialProps: { value: "a" } });
    expect(result.current).toBe("a");
    rerender({ value: "ab" });
    act(() => vi.advanceTimersByTime(200));
    rerender({ value: "abc" });
    act(() => vi.advanceTimersByTime(200));
    expect(result.current).toBe("a"); // cada cambio reinicia el plazo
    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe("abc");
  });

  it("al desmontar no deja temporizadores vivos", () => {
    vi.useFakeTimers();
    const { rerender, unmount } = renderHook(({ value }) => useDebounce(value, 300), { initialProps: { value: 1 } });
    rerender({ value: 2 });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
