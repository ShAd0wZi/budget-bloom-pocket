import { describe, it, expect } from "vitest";
import { computeBalances } from "./balances";
const id = (a: number) => a;
const tx = (type: string, amount: number, paymentMethod: string) => ({ type, amount, paymentMethod, currency: "USD" });
describe("balances", () => {
  it("income adds and expenses subtract per pocket", () => {
    const b = computeBalances([tx("income", 1000, "Card"), tx("expense", 50, "Cash"), tx("expense", 200, "Card")], id);
    expect(b).toEqual({ cash: -50, account: 800, total: 750 });
  });
  it("transfer to cash moves money out of the account", () => {
    const b = computeBalances([tx("income", 500, "Card"), tx("transfer", 100, "Cash")], id);
    expect(b).toEqual({ cash: 100, account: 400, total: 500 });
  });
});
