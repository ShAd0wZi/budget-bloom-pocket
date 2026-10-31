type Tx = { amount: number; currency: string; type: string; paymentMethod: string };

export const isCash = (method: string) => method === "Cash";

/**
 * Balances come only from logged transactions (synced from Google Sheets).
 * Income adds, expenses subtract from the payment method's pocket (Cash vs Account).
 * A transfer moves money INTO the pocket named by its payment method, out of the other.
 */
export function computeBalances(list: Tx[], toBase: (a: number, c: string) => number) {
  let cash = 0, account = 0;
  for (const e of list) {
    const v = toBase(e.amount, e.currency);
    const toCash = isCash(e.paymentMethod);
    if (e.type === "transfer") { if (toCash) { cash += v; account -= v; } else { account += v; cash -= v; } continue; }
    const signed = e.type === "income" ? v : -v;
    if (toCash) cash += signed; else account += signed;
  }
  return { cash, account, total: cash + account };
}

/** Spending split for one set of expenses. */
export function spendByPocket(list: Tx[], toBase: (a: number, c: string) => number) {
  let cash = 0, account = 0;
  for (const e of list) {
    if (e.type !== "expense") continue;
    const v = toBase(e.amount, e.currency);
    if (isCash(e.paymentMethod)) cash += v; else account += v;
  }
  return { cash, account };
}
