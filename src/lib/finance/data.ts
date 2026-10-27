import {
  Utensils, Car, ShoppingBag, Receipt, Film, HeartPulse, Plane, ShoppingCart,
  GraduationCap, Briefcase, CircleEllipsis, type LucideIcon,
} from "lucide-react";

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

export const PAYMENT_METHODS = ["Card", "Cash", "Bank transfer", "Wallet"];

export const uid = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().replace(/-/g, "").slice(0, 8)
    : Math.random().toString(36).slice(2, 10);

export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function makeSeed() {
  const now = new Date();
  const day = (n: number) => { const d = new Date(now); d.setDate(d.getDate() - n); d.setHours(12, 0, 0, 0); return d.toISOString(); };
  const e = (id: string, title: string, amount: number, category: CategoryId, ago: number, note = "", type: TxType = "expense"): Expense => ({
    id, title, note, amount, currency: "USD", category, date: day(ago), type, paymentMethod: "Card", synced: ago > 1,
  });
  const expenses: Expense[] = [
    e("e1", "Coffee with team", 18.5, "food", 0, "Blue Bottle"),
    e("e2", "Uber to office", 14.2, "transport", 1),
    e("e3", "Weekly groceries", 86.4, "groceries", 2, "Whole Foods"),
    e("e4", "Electricity bill", 64, "bills", 4),
    e("e5", "Movie night", 32, "entertainment", 5, "IMAX with Sam"),
    e("e6", "Pharmacy", 21.75, "health", 7),
    e("e7", "Sneakers", 120, "shopping", 9),
    e("e8", "Salary", 4200, "salary", 10, "October payroll", "income"),
    e("e9", "Dinner at Nobu", 145, "food", 12, "Split with Alex"),
    e("e10", "Flight to Denver", 289, "travel", 35),
    e("e11", "Rent", 1450, "bills", 38),
    e("e12", "Groceries", 110, "groceries", 45),
    e("e13", "Online course", 89, "education", 70),
    e("e14", "Rent", 1450, "bills", 68),
    e("e15", "Concert", 75, "entertainment", 100),
    e("e16", "Rent", 1450, "bills", 98),
    e("e17", "Hotel", 320, "travel", 130),
    e("e18", "Rent", 1450, "bills", 128),
    e("e19", "Groceries", 95, "groceries", 160),
  ];
  const sub = (id: string, name: string, amount: number, frequency: Frequency, inDays: number, category: CategoryId): Subscription => {
    const d = new Date(now); d.setDate(d.getDate() + inDays); return { id, name, amount, frequency, nextDue: d.toISOString(), category };
  };
  return {
    expenses,
    subscriptions: [
      sub("s1", "Netflix", 15.49, "monthly", 3, "entertainment"),
      sub("s2", "Spotify", 10.99, "monthly", 11, "entertainment"),
      sub("s3", "iCloud+", 2.99, "monthly", 20, "bills"),
      sub("s4", "Gym membership", 45, "monthly", 6, "health"),
    ] as Subscription[],
    splits: [
      { id: "p1", person: "Alex", note: "Dinner at Nobu", amount: 72.5, settled: false, expenseId: "e9" },
      { id: "p2", person: "Sam", note: "Movie tickets", amount: 16, settled: false, expenseId: "e5" },
      { id: "p3", person: "Priya", note: "Cab to airport", amount: 22, settled: true },
    ] as Split[],
  };
}

export const sortByDateDesc = <T extends { date: string }>(list: T[]) =>
  [...list].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

export function advanceDue(iso: string, f: Frequency) {
  const d = new Date(iso);
  if (f === "daily") d.setDate(d.getDate() + 1);
  else if (f === "weekly") d.setDate(d.getDate() + 7);
  else if (f === "monthly") d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}

/** Lockout rule: after 5 failed attempts, lock for 30s (doubling each further 5). */
export const MAX_ATTEMPTS = 5;
export function lockoutMs(failedAttempts: number) {
  if (failedAttempts < MAX_ATTEMPTS) return 0;
  const tier = Math.floor(failedAttempts / MAX_ATTEMPTS) - 1;
  return 30_000 * 2 ** tier;
}

/** "45 coffee with team" -> amount 45, title, category guess */
export function parseSmartInput(text: string) {
  const t = text.trim();
  const m = t.match(/(\d+(?:[.,]\d{1,2})?)/);
  const amount = m ? parseFloat(m[1]!.replace(",", ".")) : undefined;
  const rest = (m ? t.replace(m[0], "") : t).replace(/\s+/g, " ").replace(/^(for|on)\s+/i, "").trim();
  const lower = rest.toLowerCase();
  const cur = CURRENCIES.find((c) => new RegExp(`\\b${c.code}\\b`, "i").test(t));
  const cat = CATEGORIES.find((c) => c.keywords.some((k) => lower.includes(k)));
  const title = rest.replace(cur ? new RegExp(`\\b${cur.code}\\b`, "i") : /$^/, "").trim();
  return { amount, title: title ? title[0]!.toUpperCase() + title.slice(1) : "", category: cat?.id, currency: cur?.code };
}

export function toCSV(list: Expense[]) {
  const head = ["id", "date", "type", "title", "category", "amount", "currency", "payment", "note"];
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return [head.join(","), ...list.map((x) => [x.id, x.date.slice(0, 10), x.type, x.title, x.category, x.amount, x.currency, x.paymentMethod, x.note].map(esc).join(","))].join("\n");
}
