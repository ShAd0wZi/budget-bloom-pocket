import {
  type Expense,
  type Subscription,
  type Split,
  type CategoryId,
  type Frequency,
  type TxType,
} from "./data";

export interface BackendAllData {
  expenses: Expense[];
  subscriptions: Subscription[];
  splits: Split[];
  budgets: Record<string, Record<string, number>>;
  monthlyBudget?: number | undefined;
  user?: {
    id?: string | undefined;
    email?: string | undefined;
    name?: string | undefined;
    default_currency?: string | undefined;
    pin_hash?: string | undefined;
    biometrics_enabled?: boolean | undefined;
    monthly_budget?: number | undefined;
  } | null | undefined;
  categories?: Array<{ id: string; name: string; icon: string; color: string }> | undefined;
  timestamp: string;
}

interface RawExpense {
  id?: string;
  title?: string;
  note?: string;
  description?: string;
  amount?: number | string;
  currency?: string;
  category?: string;
  date?: string;
  type?: string;
  payment_method?: string;
  paymentMethod?: string;
  receipt_url?: string;
  receipt?: string;
}

interface RawSubscription {
  id?: string;
  name?: string;
  amount?: number | string;
  frequency?: string;
  next_due?: string;
  nextDue?: string;
  category?: string;
}

interface RawSplit {
  id?: string;
  person?: string;
  participant_name?: string;
  note?: string;
  amount?: number | string;
  amount_owed?: number | string;
  settled?: boolean | string;
  expense_id?: string;
  expenseId?: string;
}

interface RawBudget {
  month?: string;
  category?: string;
  limit_amount?: number | string;
  limit?: number | string;
}

interface RawUser {
  id?: string;
  email?: string;
  name?: string;
  default_currency?: string;
  pin_hash?: string;
  biometrics_enabled?: boolean;
  monthly_budget?: number;
}

/**
 * Normalizes any backend or legacy category name/id to one of the 11 frontend CategoryIds
 */
export function normalizeCategory(cat?: string): CategoryId {
  if (!cat) return "other";
  const s = cat.toLowerCase().replace(/^cat_/, "").trim();

  switch (s) {
    case "food":
    case "food & drink":
    case "food & dining":
    case "dining":
      return "food";
    case "groceries":
    case "grocery":
      return "groceries";
    case "transport":
    case "transit":
    case "car":
      return "transport";
    case "shopping":
      return "shopping";
    case "bills":
    case "utilities":
    case "bills & utilities":
    case "subscriptions":
      return "bills";
    case "entertainment":
    case "fun":
      return "entertainment";
    case "health":
    case "health & fitness":
    case "fitness":
      return "health";
    case "travel":
      return "travel";
    case "education":
      return "education";
    case "salary":
    case "income":
      return "salary";
    default:
      return "other";
  }
}

export function normalizeFrequency(freq?: string): Frequency {
  if (freq === "daily" || freq === "weekly" || freq === "monthly" || freq === "yearly") {
    return freq;
  }
  return "monthly";
}

export function normalizeTxType(type?: string): TxType {
  if (type === "expense" || type === "income" || type === "transfer") {
    return type;
  }
  return "expense";
}

/**
 * Core HTTP helper to communicate with Google Apps Script Web App.
 * Uses text/plain Content-Type to avoid CORS preflight OPTIONS rejection in GAS.
 */
async function callGAS<T = unknown>(
  url: string,
  action: string,
  payload: Record<string, unknown> = {},
  method: "GET" | "POST" = "POST",
): Promise<T> {
  const cleanUrl = url.trim();
  if (!cleanUrl) {
    throw new Error("No Google Apps Script Web App URL provided.");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    let res: Response;
    if (method === "GET") {
      const u = new URL(cleanUrl);
      u.searchParams.set("action", action);
      for (const [k, v] of Object.entries(payload)) {
        if (v !== undefined && v !== null) {
          u.searchParams.set(k, String(v));
        }
      }
      res = await fetch(u.toString(), {
        method: "GET",
        signal: controller.signal,
        redirect: "follow",
      });
    } else {
      res = await fetch(cleanUrl, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=utf-8",
        },
        body: JSON.stringify({ action, ...payload }),
        signal: controller.signal,
        redirect: "follow",
      });
    }

    if (!res.ok) {
      throw new Error(`Backend returned HTTP status ${res.status}`);
    }

    const data = (await res.json()) as { success?: boolean; error?: string };
    if (data && data.success === false) {
      throw new Error(data.error || "Backend request failed");
    }

    return data as T;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(
        "Request to Google Apps Script timed out (15s). Please verify your web app is deployed with 'Who has access: Anyone'.",
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Health check */
export async function pingBackend(url: string): Promise<boolean> {
  try {
    const res = await callGAS<{ success: boolean }>(url, "ping", {}, "GET");
    return res && res.success === true;
  } catch {
    try {
      const res = await callGAS<{ success: boolean }>(url, "ping", {}, "POST");
      return res && res.success === true;
    } catch {
      return false;
    }
  }
}

/** Initialize all sheets and default categories in Google Sheet */
export async function initDatabaseBackend(url: string): Promise<boolean> {
  const res = await callGAS<{ success: boolean }>(url, "init_database", {}, "POST");
  return res && res.success === true;
}

/** Fetch all data in a single round-trip */
export async function fetchAllBackendData(
  url: string,
  userId = "default_user",
): Promise<BackendAllData> {
  const raw = await callGAS<{
    success: boolean;
    expenses?: RawExpense[];
    budgets?: RawBudget[];
    recurring?: RawSubscription[];
    splits?: RawSplit[];
    categories?: Array<{ id: string; name: string; icon: string; color: string }>;
    user?: RawUser;
    timestamp?: string;
  }>(url, "get_all_data", { user_id: userId }, "GET");

  // Map expenses
  const expenses: Expense[] = (raw.expenses || []).map((e: RawExpense) => ({
    id: String(e.id || Math.random().toString(36).slice(2, 10)),
    title: String(e.title || e.note || e.description || "Expense"),
    note: String(e.note || e.description || ""),
    amount: Number(e.amount) || 0,
    currency: String(e.currency || "USD"),
    category: normalizeCategory(e.category),
    date: e.date
      ? typeof e.date === "string"
        ? e.date
        : new Date(e.date).toISOString()
      : new Date().toISOString(),
    type: normalizeTxType(e.type),
    paymentMethod: String(e.payment_method || e.paymentMethod || "Card"),
    receipt: e.receipt_url || e.receipt || undefined,
    synced: true,
  }));

  // Map recurring / subscriptions
  const subscriptions: Subscription[] = (raw.recurring || []).map((r: RawSubscription) => ({
    id: String(r.id || Math.random().toString(36).slice(2, 10)),
    name: String(r.name || "Subscription"),
    amount: Number(r.amount) || 0,
    frequency: normalizeFrequency(r.frequency),
    nextDue: r.next_due || r.nextDue || new Date().toISOString(),
    category: normalizeCategory(r.category),
  }));

  // Map splits
  const splits: Split[] = (raw.splits || []).map((s: RawSplit) => ({
    id: String(s.id || Math.random().toString(36).slice(2, 10)),
    person: String(s.participant_name || s.person || "Friend"),
    note: String(s.note || ""),
    amount: Number(s.amount_owed !== undefined ? s.amount_owed : s.amount) || 0,
    settled: s.settled === true || String(s.settled).toLowerCase() === "true",
    expenseId: s.expense_id || s.expenseId || undefined,
  }));

  // Map budgets: Record<month, Record<category, limit>>
  const budgets: Record<string, Record<string, number>> = {};
  let monthlyBudget: number | undefined;

  for (const b of raw.budgets || []) {
    const month = String(b.month || "");
    const cat = String(b.category || "");
    const limit = Number(b.limit_amount !== undefined ? b.limit_amount : b.limit) || 0;

    if (cat === "total" || cat === "all") {
      monthlyBudget = limit;
    } else if (month) {
      if (!budgets[month]) budgets[month] = {};
      budgets[month][normalizeCategory(cat)] = limit;
    }
  }

  return {
    expenses,
    subscriptions,
    splits,
    budgets,
    monthlyBudget: raw.user?.monthly_budget ? Number(raw.user.monthly_budget) : (monthlyBudget ?? 0),
    user: raw.user || null,
    categories: raw.categories,
    timestamp: raw.timestamp || new Date().toISOString(),
  };
}

/** Add or update expense on Google Sheets backend */
export async function saveExpenseBackend(
  url: string,
  expense: Expense,
  userId = "default_user",
  isUpdate = false,
) {
  const action = isUpdate ? "update_expense" : "add_expense";
  return callGAS(
    url,
    action,
    {
      id: expense.id,
      user_id: userId,
      date: expense.date,
      title: expense.title,
      amount: expense.amount,
      currency: expense.currency,
      category: expense.category,
      note: expense.note,
      payment_method: expense.paymentMethod,
      type: expense.type,
      receipt_url: expense.receipt || "",
      created_at: expense.date,
    },
    "POST",
  );
}

/** Delete expense from Google Sheets */
export async function deleteExpenseBackend(url: string, id: string, userId = "default_user") {
  return callGAS(url, "delete_expense", { id, user_id: userId }, "POST");
}

/** Batch sync offline or newly added expenses */
export async function batchSyncExpensesBackend(
  url: string,
  items: Expense[],
  userId = "default_user",
) {
  const backendItems = items.map((e) => ({
    id: e.id,
    user_id: userId,
    date: e.date,
    title: e.title,
    amount: e.amount,
    currency: e.currency,
    category: e.category,
    note: e.note,
    payment_method: e.paymentMethod,
    type: e.type,
    receipt_url: e.receipt || "",
    created_at: e.date,
  }));
  return callGAS(url, "batch_sync_expenses", { items: backendItems, user_id: userId }, "POST");
}

/** Save budget limit for category in month */
export async function saveBudgetBackend(
  url: string,
  budget: { category: string; month: string; limit_amount: number; currency: string },
  userId = "default_user",
) {
  return callGAS(url, "save_budget", { ...budget, user_id: userId }, "POST");
}

/** Batch save multiple budget limits */
export async function batchSaveBudgetsBackend(
  url: string,
  items: Array<{ category: string; month: string; limit_amount: number; currency: string }>,
  userId = "default_user",
) {
  return callGAS(url, "save_budget", { items, user_id: userId }, "POST");
}

/** Save or update recurring subscription */
export async function saveRecurringBackend(
  url: string,
  sub: Subscription,
  userId = "default_user",
) {
  return callGAS(
    url,
    "save_recurring",
    {
      id: sub.id,
      user_id: userId,
      name: sub.name,
      amount: sub.amount,
      frequency: sub.frequency,
      next_due: sub.nextDue,
      category: sub.category,
      status: "active",
    },
    "POST",
  );
}

/** Delete subscription */
export async function deleteRecurringBackend(url: string, id: string, userId = "default_user") {
  return callGAS(url, "delete_recurring", { id, user_id: userId }, "POST");
}

/** Save or update split bill */
export async function saveSplitBackend(url: string, split: Split, userId = "default_user") {
  return callGAS(
    url,
    "save_split",
    {
      id: split.id,
      payer_id: userId,
      participant_name: split.person,
      amount_owed: split.amount,
      settled: split.settled,
      note: split.note,
      expense_id: split.expenseId || "",
    },
    "POST",
  );
}

/** Settle or unsettle a split bill */
export async function settleSplitBackend(
  url: string,
  id: string,
  settled: boolean,
  userId = "default_user",
) {
  return callGAS(url, "settle_split", { id, settled, user_id: userId }, "POST");
}

/** Delete split bill */
export async function deleteSplitBackend(url: string, id: string, userId = "default_user") {
  return callGAS(url, "delete_split", { id, user_id: userId }, "POST");
}

/** Upsert user profile */
export async function syncUserBackend(
  url: string,
  user: {
    id: string;
    email?: string;
    name?: string;
    default_currency?: string;
    pin_hash?: string;
    biometrics_enabled?: boolean;
    monthly_budget?: number;
  },
) {
  return callGAS(url, "sync_user", user, "POST");
}
