import { describe, it, expect } from "vitest";
import {
  parseSmartInput,
  lockoutMs,
  sortByDateDesc,
  convert,
  getCategory,
  advanceDue,
} from "./data";
import { normalizeCategory, normalizeFrequency, normalizeTxType } from "./api";

describe("finance rules", () => {
  it("parses '45 coffee with team'", () => {
    const r = parseSmartInput("45 coffee with team");
    expect(r.amount).toBe(45);
    expect(r.category).toBe("food");
    expect(r.title).toBe("Coffee with team");
  });
  it("locks out after 5 failed attempts for 30s", () => {
    expect(lockoutMs(4)).toBe(0);
    expect(lockoutMs(5)).toBe(30_000);
  });
  it("sorts newest first", () => {
    const s = sortByDateDesc([{ date: "2026-01-01" }, { date: "2026-03-01" }]);
    expect(s[0]!.date).toBe("2026-03-01");
  });
  it("converts with mock rates", () => {
    expect(convert(92, "EUR", "USD")).toBeCloseTo(100);
  });
  it("maps unknown category to other", () => {
    expect(getCategory("nope").id).toBe("other");
  });
  it("daily frequency advances one day", () => {
    expect(advanceDue("2026-01-01T12:00:00.000Z", "daily").slice(0, 10)).toBe("2026-01-02");
  });
});

describe("Google Apps Script backend adapter", () => {
  it("normalizes backend categories correctly", () => {
    expect(normalizeCategory("cat_food")).toBe("food");
    expect(normalizeCategory("Food & Dining")).toBe("food");
    expect(normalizeCategory("cat_utilities")).toBe("bills");
    expect(normalizeCategory("Bills & Utilities")).toBe("bills");
    expect(normalizeCategory("cat_income")).toBe("salary");
    expect(normalizeCategory("unknown_category")).toBe("other");
  });

  it("normalizes frequencies correctly", () => {
    expect(normalizeFrequency("weekly")).toBe("weekly");
    expect(normalizeFrequency("monthly")).toBe("monthly");
    expect(normalizeFrequency("yearly")).toBe("yearly");
    expect(normalizeFrequency("invalid")).toBe("monthly");
  });

  it("normalizes transaction types correctly", () => {
    expect(normalizeTxType("expense")).toBe("expense");
    expect(normalizeTxType("income")).toBe("income");
    expect(normalizeTxType("transfer")).toBe("transfer");
    expect(normalizeTxType("something_else")).toBe("expense");
  });
});
