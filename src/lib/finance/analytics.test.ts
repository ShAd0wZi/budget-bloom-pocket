import { describe, expect, it } from "vitest";
import {
  computeCashRunway,
  computeCommuteInsights,
  computeWeeklyRhythm,
  findDuplicateGroups,
  findPotentialDuplicate,
  learnQuickTemplates,
  parseLedgerlyCSV,
  suggestCategoryFromHistory,
} from "./analytics";
import type { Expense } from "./data";

const tx = (
  id: string,
  title: string,
  amount: number,
  overrides: Partial<Expense> = {},
): Expense => ({
  id,
  title,
  note: "",
  amount,
  currency: "LKR",
  category: "food",
  date: "2026-11-10T08:00:00.000Z",
  type: "expense",
  paymentMethod: "Card",
  synced: true,
  ...overrides,
});

describe("analytics & CSV helpers", () => {
  it("learns quick-repeat templates ranked by frequency", () => {
    const list: Expense[] = [
      tx("tx_1", "Bus", 500, { note: "Kandy - Malabe", category: "transport", paymentMethod: "Cash" }),
      tx("tx_2", "Bus", 500, { note: "Kandy - Malabe", category: "transport", paymentMethod: "Cash" }),
      tx("tx_3", "Bus", 500, { note: "Kandy - Malabe", category: "transport", paymentMethod: "Cash" }),
      tx("tx_4", "Lunch", 290, { note: "SISILA", category: "food" }),
      tx("tx_5", "Lunch", 290, { note: "SISILA", category: "food" }),
      tx("tx_6", "One-off", 100),
    ];
    const templates = learnQuickTemplates(list, 6);
    expect(templates).toHaveLength(2);
    expect(templates[0]?.title).toBe("Bus");
    expect(templates[0]?.count).toBe(3);
    expect(templates[1]?.title).toBe("Lunch");
    expect(templates[1]?.count).toBe(2);
  });

  it("suggests category from learned rules, history, and keywords", () => {
    const history: Expense[] = [
      tx("tx_1", "Lunch", 290, { note: "SISILA LANKA (PVT) LTD", category: "food" }),
      tx("tx_2", "Breakfast", 180, { note: "SISILA LANKA (PVT) LTD", category: "food" }),
    ];
    const fromHistory = suggestCategoryFromHistory("Snack", "SISILA LANKA (PVT) LTD", "expense", history, {});
    expect(fromHistory?.category).toBe("food");

    const fromRule = suggestCategoryFromHistory("KOKO", "Installment", "expense", history, { koko: "subscriptions" });
    expect(fromRule?.category).toBe("subscriptions");
    expect(fromRule?.source).toBe("rule");

    const fromIncomeKeyword = suggestCategoryFromHistory("Ammi", "Allowance", "income", history, {});
    expect(fromIncomeKeyword?.category).toBe("gift");
  });

  it("detects near-simultaneous duplicates and scientific-notation ID collisions", () => {
    const items: Expense[] = [
      tx("3.38E+83", "Bus", 150, { note: "Bslumahra - Malabe", category: "transport", paymentMethod: "Cash", date: "2026-11-09T02:07:07.660Z" }),
      tx("3.38E+83", "Bus", 150, { note: "Bslumahra - Malabe", category: "transport", paymentMethod: "Cash", date: "2026-11-09T02:07:07.660Z" }),
      tx("8.32E+06", "Hand cash", 3000, { note: "ATM Withdrawal", category: "other", type: "transfer", paymentMethod: "Cash", date: "2026-11-09T13:45:00.000Z" }),
      tx("8.32E+06", "ATM Withdrawal - Peoples Bank", 3000, { note: "HNB ATM Withdrawal", category: "other", type: "transfer", paymentMethod: "Cash", date: "2026-11-09T13:45:00.000Z" }),
    ];
    const groups = findDuplicateGroups(items);
    expect(groups).toHaveLength(2);
    expect(findPotentialDuplicate({ title: "Bus", note: "", amount: 150, currency: "LKR", type: "expense", paymentMethod: "Cash", date: "2026-11-09T02:07:30.000Z" }, items)).not.toBeNull();
  });

  it("computes commute insights and top routes", () => {
    const list: Expense[] = [
      tx("tx_1", "Bus", 500, { note: "Kandy - Malabe", category: "transport", date: "2026-11-01T10:00:00" }),
      tx("tx_2", "Bus", 500, { note: "Kandy - Malabe", category: "transport", date: "2026-11-02T10:00:00" }),
      tx("tx_3", "Bus", 70, { note: "Home - Kandy", category: "transport", date: "2026-11-03T10:00:00" }),
      tx("tx_4", "Tuk Tuk", 250, { note: "Malabe - Office", category: "transport", date: "2026-11-04T10:00:00" }),
      tx("tx_5", "Lunch", 280, { category: "food", date: "2026-11-04T12:00:00" }),
    ];
    const res = computeCommuteInsights(list, new Date(2026, 10, 15), "LKR");
    expect(res.total).toBe(1320);
    expect(res.tripCount).toBe(4);
    expect(res.commuteDays).toBe(4);
    expect(res.topRoutes[0]?.label).toBe("Kandy - Malabe");
    expect(res.topRoutes[0]?.count).toBe(2);
    expect(res.estimatedMonthlyPassSavings).toBe(264);
  });

  it("computes cash runway days remaining from recent cash pace", () => {
    const now = new Date(2026, 10, 10, 18, 0, 0);
    const list: Expense[] = [
      tx("tx_1", "Bus", 500, { paymentMethod: "Cash", date: "2026-11-09T10:00:00" }),
      tx("tx_2", "Bus", 500, { paymentMethod: "Cash", date: "2026-11-10T10:00:00" }),
    ];
    const runway = computeCashRunway(list, 1200, "LKR", now);
    expect(runway.dailyCashPace).toBe(500);
    expect(runway.daysLeft).toBe(2);
    expect(runway.isLow).toBe(true);
  });

  it("computes Mon-Sun weekly rhythm", () => {
    const list: Expense[] = [
      tx("tx_1", "Mon spend", 1000, { date: "2026-11-02T10:00:00" }), // Monday
      tx("tx_2", "Sat spend", 400, { date: "2026-11-07T10:00:00" }),  // Saturday
    ];
    const rhythm = computeWeeklyRhythm(list, new Date(2026, 10, 1), "LKR");
    expect(rhythm.days[0]?.day).toBe("Mon");
    expect(rhythm.days[0]?.total).toBe(1000);
    expect(rhythm.weekdayAvg).toBe(200);
    expect(rhythm.weekendAvg).toBe(200);
    expect(rhythm.peakDay).toBe("Mon");
  });

  it("parses CSV exports, repairs scientific-notation IDs, and flags duplicates", () => {
    const csv = [
      "id,user_id,date,title,amount,currency,category,note,payment_method,type,receipt_url,created_at",
      "3.38E+83,u1,2026-11-09T02:07:07.660Z,Bus,150,LKR,transport,Bslumahra - Malabe,Cash,expense,,2026-11-09T02:07:07.660Z",
      "3.38E+83,u1,2026-11-09T02:07:07.660Z,Bus,150,LKR,transport,Bslumahra - Malabe,Cash,expense,,2026-11-09T02:07:07.660Z",
      "tx_abc123,u1,2026-11-10T08:57:00.000Z,KOKO renewal,2470,LKR,subscriptions,Auto-logged,Card,expense,,2026-11-10T08:57:00.000Z",
    ].join("\n");
    const preview = parseLedgerlyCSV(csv, [], "LKR");
    expect(preview.newRows).toHaveLength(2);
    expect(preview.duplicateRows).toHaveLength(1);
    expect(preview.repairedIdsCount).toBe(2);
    expect(preview.newRows[0]?.id.startsWith("tx_")).toBe(true);
    expect(preview.newRows[1]?.category).toBe("subscriptions");
  });
});
