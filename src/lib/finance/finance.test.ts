import { describe, it, expect } from "vitest";
import {
  parseSmartInput,
  parseBankSMS,
  lockoutMs,
  sortByDateDesc,
  convert,
  getCategory,
  advanceDue,
} from "./data";


describe("finance rules", () => {
  it("parses '45 coffee with team'", () => {
    const r = parseSmartInput("45 coffee with team");
    expect(r.amount).toBe(45);
    expect(r.category).toBe("food");
    expect(r.title).toBe("Coffee with team");
    expect(r.type).toBe("expense");
  });
  it("parses '$20 lunch' with currency symbol and cleans title", () => {
    const r = parseSmartInput("$20 lunch");
    expect(r.amount).toBe(20);
    expect(r.currency).toBe("USD");
    expect(r.category).toBe("food");
    expect(r.title).toBe("Lunch");
    expect(r.type).toBe("expense");
  });
  it("parses income and transfer types correctly", () => {
    const inc = parseSmartInput("Salary 3500");
    expect(inc.amount).toBe(3500);
    expect(inc.type).toBe("income");
    expect(inc.category).toBe("salary");

    const tr = parseSmartInput("Transfer 100 to cash");
    expect(tr.amount).toBe(100);
    expect(tr.type).toBe("transfer");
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
  it("parses HNB purchase SMS correctly", () => {
    const text = "HNB SMS ALERT: PURCHASE, Debit account:0180***8039,Location:Bake House Kandy, LK,Amount(Approx.):950.00 LKR,Av.Bal:6156.95 LKR,Date:31.10.26,Time:11:24, Hot Line:0112462462";
    const res = parseBankSMS(text);
    expect(res).not.toBeNull();
    expect(res?.type).toBe("expense");
    expect(res?.amount).toBe(950);
    expect(res?.currency).toBe("LKR");
    expect(res?.paymentMethod).toBe("Card");
    expect(res?.category).toBe("food");
    expect(res?.title).toContain("Bake House Kandy");
  });

  it("parses HNB ATM withdrawal SMS as a transfer to cash", () => {
    const text = `HNB ATM Withdrawal e-Receipt
Amt(Approx.):  4000.00 LKR
A/C: 0180***8039
Txn Fee: 30.00LKR
Location: KOTTAWA BRANCH        , LKA
Term ID: A0005241
Date: 29.10.26 Time:06:53
Txn No: 3385509374
Avl Bal: 35065.95 LKR
Hotline:94112462462`;
    const res = parseBankSMS(text);
    expect(res).not.toBeNull();
    expect(res?.type).toBe("transfer");
    expect(res?.amount).toBe(4000);
    expect(res?.currency).toBe("LKR");
    expect(res?.paymentMethod).toBe("Cash");
    expect(res?.title).toContain("KOTTAWA BRANCH");
  });

  it("parses HNB credit / income SMS correctly", () => {
    const text = "LKR 34,975.00 credited to Ac No:01802XXXXX39 on 09/10/26 15:04:01 Reason:IW SLIPS/-MAS CAPITAL  PV-MAS CAPITAL  PVT  LI Bal:LKR 78,132.41 Protect from scams *DO NOT SHARE ACCOUNT DETAILS /OTP* Hotline 0112462462";
    const res = parseBankSMS(text);
    expect(res).not.toBeNull();
    expect(res?.type).toBe("income");
    expect(res?.amount).toBe(34975);
    expect(res?.currency).toBe("LKR");
    expect(res?.paymentMethod).toBe("Bank transfer");
    expect(res?.category).toBe("salary");
    expect(res?.title).toContain("MAS CAPITAL");
  });

  it("advances due dates correctly for frequencies", () => {
    const next = advanceDue("2026-05-01T00:00:00.000Z", "monthly");
    expect(next.slice(0, 10)).toBe("2026-06-01");
    const yearly = advanceDue("2026-05-01T00:00:00.000Z", "yearly");
    expect(yearly.slice(0, 10)).toBe("2027-05-01");
  });

  it("returns null for non-bank messages", () => {
    expect(parseBankSMS("Hey did you buy the milk?")).toBeNull();
    expect(parseBankSMS("")).toBeNull();
  });
});
