import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { format } from "date-fns";
import { useToday } from "./use-today";

describe("useToday reactive calendar day", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("updates automatically when midnight passes without closing the app", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 10, 23, 59, 58));

    const { result } = renderHook(() => useToday());
    expect(format(result.current, "yyyy-MM-dd")).toBe("2026-11-10");

    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(format(result.current, "yyyy-MM-dd")).toBe("2026-11-11");
  });

  it("refreshes when window regains focus on a new day", () => {
    vi.useFakeTimers();
    const start = new Date(2026, 10, 10, 10, 0, 0);
    vi.setSystemTime(start);

    const { result } = renderHook(() => useToday());
    expect(format(result.current, "yyyy-MM-dd")).toBe("2026-11-10");

    act(() => {
      vi.setSystemTime(new Date(2026, 10, 12, 9, 0, 0));
      window.dispatchEvent(new Event("focus"));
    });
    expect(format(result.current, "yyyy-MM-dd")).toBe("2026-11-12");
  });
});
