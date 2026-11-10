import {
  IconFood as Utensils, IconTransport as Car, IconShopping as ShoppingBag, IconBills as Receipt,
  IconFun as Film, IconHealth as HeartPulse, IconTravel as Plane, IconGroceries as ShoppingCart,
  IconEducation as GraduationCap, IconSalary as Briefcase, IconOther as CircleEllipsis, type AppIcon as LucideIcon,
} from "@/components/finance/icons";

export type CategoryId =
  | "food" | "transport" | "shopping" | "bills" | "entertainment" | "health"
  | "travel" | "groceries" | "education" | "salary" | "other";

export const CATEGORIES: { id: CategoryId; label: string; icon: LucideIcon; color: string; keywords: string[] }[] = [
  { id: "food", label: "Food & Drink", icon: Utensils, color: "var(--cat-1)", keywords: ["coffee", "lunch", "dinner", "breakfast", "food", "pizza", "restaurant", "cafe", "drink", "beer"] },
  { id: "groceries", label: "Groceries", icon: ShoppingCart, color: "var(--cat-2)", keywords: ["grocery", "groceries", "supermarket", "market", "milk", "vegetables"] },
  { id: "transport", label: "Transport", icon: Car, color: "var(--cat-3)", keywords: ["uber", "taxi", "bus", "train", "fuel", "gas", "petrol", "parking", "metro"] },
  { id: "shopping", label: "Shopping", icon: ShoppingBag, color: "var(--cat-4)", keywords: ["clothes", "shoes", "amazon", "shopping", "gift"] },
  { id: "bills", label: "Bills", icon: Receipt, color: "var(--cat-5)", keywords: ["rent", "electricity", "water", "internet", "phone", "bill"] },
  { id: "entertainment", label: "Fun", icon: Film, color: "var(--cat-6)", keywords: ["movie", "netflix", "spotify", "concert", "game", "cinema"] },
  { id: "health", label: "Health", icon: HeartPulse, color: "var(--cat-7)", keywords: ["doctor", "pharmacy", "gym", "medicine", "dentist"] },
  { id: "travel", label: "Travel", icon: Plane, color: "var(--cat-8)", keywords: ["flight", "hotel", "airbnb", "trip", "travel"] },
  { id: "education", label: "Education", icon: GraduationCap, color: "var(--cat-9)", keywords: ["book", "course", "tuition", "school", "class"] },
  { id: "salary", label: "Salary", icon: Briefcase, color: "var(--cat-10)", keywords: ["salary", "paycheck", "bonus", "freelance"] },
  { id: "other", label: "Other", icon: CircleEllipsis, color: "var(--cat-11)", keywords: [] },
];

export const getCategory = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]!;

/** Static mock rates: 1 USD = rate units of currency */
export const CURRENCIES: { code: string; symbol: string; rate: number }[] = [
  { code: "USD", symbol: "$", rate: 1 },
  { code: "EUR", symbol: "€", rate: 0.92 },
  { code: "GBP", symbol: "£", rate: 0.79 },
  { code: "INR", symbol: "₹", rate: 83.2 },
  { code: "LKR", symbol: "Rs", rate: 300 },
  { code: "JPY", symbol: "¥", rate: 151 },
  { code: "AUD", symbol: "A$", rate: 1.52 },
  { code: "CAD", symbol: "C$", rate: 1.36 },
  { code: "SGD", symbol: "S$", rate: 1.35 },
  { code: "AED", symbol: "د.إ", rate: 3.67 },
  { code: "CHF", symbol: "Fr", rate: 0.9 },
  { code: "CNY", symbol: "¥", rate: 7.23 },
];

export const convert = (amount: number, from: string, to: string) => {
  const f = CURRENCIES.find((c) => c.code === from)?.rate ?? 1;
  const t = CURRENCIES.find((c) => c.code === to)?.rate ?? 1;
  return (amount / f) * t;
};

export const fmt = (amount: number, code: string) => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code, maximumFractionDigits: code === "JPY" ? 0 : 2 }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
};

export type TxType = "expense" | "income" | "transfer";
export type Expense = {
  id: string; title: string; note: string; amount: number; currency: string; category: CategoryId;
  date: string; type: TxType; paymentMethod: string; receipt?: string | undefined; synced: boolean;
};
export type Frequency = "daily" | "weekly" | "monthly" | "yearly";
export type Subscription = { id: string; name: string; amount: number; frequency: Frequency; nextDue: string; category: CategoryId };
export type Split = { id: string; person: string; note: string; amount: number; settled: boolean; expenseId?: string | undefined };
export type Goal = { id: string; name: string; emoji: string; target: number; saved: number; deadline?: string | undefined; createdAt: string };

export const PAYMENT_METHODS = ["Card", "Cash", "Bank transfer", "Wallet"];

export const uid = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().replace(/-/g, "").slice(0, 8)
    : Math.random().toString(36).slice(2, 10);

export function sanitizeDecimal(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  if (dot === -1) return cleaned;
  return cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, "");
}

export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function makeSeed() {
  return {
    expenses: [] as Expense[],
    subscriptions: [] as Subscription[],
    splits: [] as Split[],
    goals: [] as Goal[],
  };
}

export const sortByDateDesc = <T extends { date: string }>(list: T[]) =>
  [...list].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

export function advanceDue(iso: string, f: Frequency) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return new Date().toISOString();
  if (f === "daily") d.setUTCDate(d.getUTCDate() + 1);
  else if (f === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    if (f === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
    else d.setUTCFullYear(d.getUTCFullYear() + 1);
    const daysInTargetMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, daysInTargetMonth));
  }
  return d.toISOString();
}

/** Lockout rule: after 5 failed attempts, lock for 30s (doubling each further 5). */
export const MAX_ATTEMPTS = 5;
export function lockoutMs(failedAttempts: number) {
  if (failedAttempts < MAX_ATTEMPTS) return 0;
  const tier = Math.floor(failedAttempts / MAX_ATTEMPTS) - 1;
  return 30_000 * 2 ** tier;
}

const PREFIX_SYMBOL_TO_CURRENCY: [string, string][] = [
  ["S$", "SGD"],
  ["A$", "AUD"],
  ["C$", "CAD"],
  ["€", "EUR"],
  ["£", "GBP"],
  ["₹", "INR"],
  ["¥", "JPY"],
  ["$", "USD"],
];

const WORD_SYMBOL_PATTERNS: { code: string; pattern: RegExp }[] = [
  { code: "LKR", pattern: /(?:(?:^|[\s(])Rs\.?(?=\s*\d)|(?<=\d\s*)Rs\.?(?=\s|$))/gi },
  { code: "CHF", pattern: /(?:(?:^|[\s(])Fr\.?(?=\s*\d)|(?<=\d\s*)Fr\.?(?=\s|$))/g },
];

/** "45 coffee with team", "$20 lunch", "income 3000 salary" -> parsed tx details */
export function parseSmartInput(text: string) {
  const t = text.trim();
  const m = t.match(/(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  const rawNum = m?.[1];
  const amount = rawNum
    ? parseFloat(
        rawNum.includes(",") && rawNum.includes(".")
          ? rawNum.replace(/,/g, "")
          : /^\d{1,3}(?:,\d{3})+$/.test(rawNum)
            ? rawNum.replace(/,/g, "")
            : rawNum.replace(",", "."),
      )
    : undefined;

  let cur = CURRENCIES.find((c) => new RegExp(`\\b${c.code}\\b`, "i").test(t))?.code;
  if (!cur) {
    for (const [sym, code] of PREFIX_SYMBOL_TO_CURRENCY) {
      if (t.includes(sym)) {
        cur = code;
        break;
      }
    }
  }
  if (!cur) {
    for (const { code, pattern } of WORD_SYMBOL_PATTERNS) {
      pattern.lastIndex = 0;
      if (pattern.test(t)) {
        cur = code;
        break;
      }
    }
  }

  const lowerAll = t.toLowerCase();
  let type: TxType = "expense";
  if (/\b(transfer|withdraw|withdrawal|deposit|move to)\b/i.test(lowerAll)) {
    type = "transfer";
  } else if (/\b(income|salary|freelance|bonus|refund|paycheck|earned)\b/i.test(lowerAll)) {
    type = "income";
  }

  let rest = m ? t.replace(m[0], "") : t;
  for (const [sym] of PREFIX_SYMBOL_TO_CURRENCY) {
    rest = rest.replaceAll(sym, "");
  }
  for (const { pattern } of WORD_SYMBOL_PATTERNS) {
    rest = rest.replace(pattern, " ");
  }
  if (cur) {
    rest = rest.replace(new RegExp(`\\b${cur}\\b`, "gi"), "");
  }

  rest = rest
    .replace(/\s+/g, " ")
    .replace(/^(for|on|at|to|from)\s+/i, "")
    .replace(/\s+(for|on|at|to|from)$/i, "")
    .trim();

  const lower = rest.toLowerCase();
  const cat =
    type === "income"
      ? (CATEGORIES.find((c) => c.keywords.some((k) => lower.includes(k)))?.id ?? "salary")
      : type === "transfer"
        ? "other"
        : CATEGORIES.find((c) => c.keywords.some((k) => lower.includes(k)))?.id;

  const title = rest.trim();
  const cleanTitle = title
    ? title[0]!.toUpperCase() + title.slice(1)
    : type === "transfer"
      ? "Transfer"
      : type === "income"
        ? "Income"
        : "";

  return { amount, title: cleanTitle, category: cat, currency: cur, type };
}

export interface ParsedBankSMS {
  type: TxType;
  amount: number;
  currency: string;
  title: string;
  note: string;
  date: string;
  paymentMethod: string;
  category: CategoryId;
  rawText: string;
}

function safeSmsIso(year: string, month: string, day: string, hour: string, min: string) {
  const y = year.length === 2 ? `20${year}` : year;
  const d = new Date(`${y}-${month}-${day}T${hour}:${min}:00`);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export function parseBankSMS(text: string): ParsedBankSMS | null {
  const t = text.trim();
  if (!t || t.length < 15) return null;

  // 1. HNB ATM Withdrawal
  if (/ATM Withdrawal/i.test(t)) {
    const amtMatch = t.match(/Amt(?:\(Approx\.\))?:\s*([\d,]+(?:\.\d+)?)\s*([A-Za-z]+)/i);
    const locMatch = t.match(/Location:\s*([^,\n]+)/i);
    const dateMatch = t.match(/Date:\s*(\d{2})[./-](\d{2})[./-](\d{2,4})\s+Time:\s*(\d{2}):(\d{2})/i);
    if (amtMatch) {
      const amount = parseFloat(amtMatch[1]!.replace(/,/g, ""));
      if (Number.isFinite(amount) && amount > 0) {
        const currency = amtMatch[2]!.toUpperCase();
        const loc = locMatch ? locMatch[1]!.trim() : "";
        const title = loc ? `ATM Withdrawal - ${loc}` : "ATM Cash Withdrawal";
        const isoDate = dateMatch
          ? safeSmsIso(dateMatch[3]!, dateMatch[2]!, dateMatch[1]!, dateMatch[4]!, dateMatch[5]!)
          : new Date().toISOString();
        return {
          type: "transfer",
          amount,
          currency,
          title,
          note: "HNB ATM Withdrawal",
          date: isoDate,
          paymentMethod: "Cash",
          category: "other",
          rawText: t,
        };
      }
    }
  }

  // 2. HNB POS Purchase / Debit Alert
  if (/HNB SMS ALERT:\s*PURCHASE|Debit account/i.test(t)) {
    const amtMatch = t.match(/Amount(?:\(Approx\.\))?:\s*([\d,]+(?:\.\d+)?)\s*([A-Za-z]+)/i);
    const locMatch = t.match(/Location:\s*([^,]+)/i);
    const dateMatch = t.match(/Date:\s*(\d{2})[./-](\d{2})[./-](\d{2,4})/i);
    const timeMatch = t.match(/Time:\s*(\d{2}):(\d{2})/i);
    if (amtMatch) {
      const amount = parseFloat(amtMatch[1]!.replace(/,/g, ""));
      if (Number.isFinite(amount) && amount > 0) {
        const currency = amtMatch[2]!.toUpperCase();
        const loc = locMatch ? locMatch[1]!.trim() : "Purchase";
        const isoDate =
          dateMatch && timeMatch
            ? safeSmsIso(dateMatch[3]!, dateMatch[2]!, dateMatch[1]!, timeMatch[1]!, timeMatch[2]!)
            : new Date().toISOString();
        const lowerLoc = loc.toLowerCase();
        const cat =
          CATEGORIES.find((c) => c.keywords.some((k) => lowerLoc.includes(k)))?.id ??
          (lowerLoc.includes("bake") || lowerLoc.includes("kandy") ? "food" : "shopping");
        return {
          type: "expense",
          amount,
          currency,
          title: loc,
          note: "HNB Card Purchase",
          date: isoDate,
          paymentMethod: "Card",
          category: cat,
          rawText: t,
        };
      }
    }
  }

  // 3. HNB Credit Alert / Transfer In
  if (/credited to/i.test(t)) {
    const amtMatch = t.match(/([A-Za-z]{3})?\s*([\d,]+(?:\.\d+)?)\s*(?:credited to|credited)/i);
    const reasonMatch = t.match(/Reason:\s*(.+?)(?=\s+Bal:|\n|\*|$)/i);
    const dateMatch = t.match(/on\s+(\d{2})[./-](\d{2})[./-](\d{2,4})\s+(\d{2}):(\d{2})/i);
    if (amtMatch) {
      const amount = parseFloat(amtMatch[2]!.replace(/,/g, ""));
      if (Number.isFinite(amount) && amount > 0) {
        const currency = (amtMatch[1] || "LKR").toUpperCase();
        let reason = reasonMatch ? reasonMatch[1]!.trim() : "Funds Credited";
        reason = reason.replace(/^(?:IW\s*SLIPS\/?-?)/i, "").replace(/\s+/g, " ").trim();
        const isoDate = dateMatch
          ? safeSmsIso(dateMatch[3]!, dateMatch[2]!, dateMatch[1]!, dateMatch[4]!, dateMatch[5]!)
          : new Date().toISOString();
        return {
          type: "income",
          amount,
          currency,
          title: reason || "Bank Credit",
          note: "HNB Account Credit",
          date: isoDate,
          paymentMethod: "Bank transfer",
          category: "salary",
          rawText: t,
        };
      }
    }
  }

  // 4. General fallback bank alert
  const isDebit = /\b(debited|spent|paid|purchase)\b/i.test(t);
  const isCredit = /\b(credited|received|deposit|salary)\b/i.test(t);
  const isAtm = /\b(atm|withdrawn|cash withdrawal)\b/i.test(t);
  const generalAmtMatch = t.match(/([A-Za-z]{3})?\s*([\d,]+(?:\.\d+)?)\s*([A-Za-z]{3})?/i);
  if (generalAmtMatch && (isDebit || isCredit || isAtm)) {
    const num = parseFloat(generalAmtMatch[2]!.replace(/,/g, ""));
    const cur = generalAmtMatch[1] || generalAmtMatch[3] || "USD";
    if (Number.isFinite(num) && num > 0) {
      const type: TxType = isAtm ? "transfer" : isCredit ? "income" : "expense";
      return {
        type,
        amount: num,
        currency: cur.toUpperCase(),
        title: isAtm ? "ATM Cash Withdrawal" : isCredit ? "Bank Deposit" : "Bank Payment",
        note: "Bank SMS Alert",
        date: new Date().toISOString(),
        paymentMethod: isAtm ? "Cash" : isCredit ? "Bank transfer" : "Card",
        category: isAtm ? "other" : isCredit ? "salary" : "shopping",
        rawText: t,
      };
    }
  }

  return null;
}

export function toCSV(list: Expense[]) {
  const head = ["id", "date", "type", "title", "category", "amount", "currency", "payment", "note"];
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return [head.join(","), ...list.map((x) => [x.id, x.date.slice(0, 10), x.type, x.title, x.category, x.amount, x.currency, x.paymentMethod, x.note].map(esc).join(","))].join("\n");
}
