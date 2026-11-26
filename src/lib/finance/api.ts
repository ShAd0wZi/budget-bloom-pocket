import {
  type Expense,
  type Subscription,
  type Split,
  type Goal,
  type CategoryId,
  type Frequency,
  type TxType,
} from "./data";

export interface BackendAllData {
  expenses: Expense[];
  subscriptions: Subscription[];
  splits: Split[];
  goals: Goal[];
  budgets: Record<string, Record<string, number>>;
  monthlyBudget?: number | undefined;
  user?: {
    id?: string;
    email?: string;
    name?: string;
    default_currency?: string;
    pin_hash?: string;
    biometrics_enabled?: boolean;
    monthly_budget?: number;
  } | null;
  categories?: Array<{ id: string; name: string; icon: string; color: string }> | undefined;
  timestamp: string;
}

interface RawExpense {
  id?: string | number;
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
  id?: string | number;
  name?: string;
  amount?: number | string;
  frequency?: string;
  next_due?: string;
  nextDue?: string;
  category?: string;
}

interface RawSplit {
  id?: string | number;
  person?: string;
  participant_name?: string;
  note?: string;
  amount?: number | string;
  amount_owed?: number | string;
  settled?: boolean | string;
  expense_id?: string | number;
  expenseId?: string | number;
}

interface RawBudget {
  month?: string;
  category?: string;
  limit_amount?: number | string;
  limit?: number | string;
}

interface RawGoal {
  id?: string | number;
  name?: string;
  emoji?: string;
  target?: number | string;
  saved?: number | string;
  deadline?: string;
  created_at?: string;
  createdAt?: string;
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
      return "bills";
    case "subscriptions":
    case "subscription":
    case "recurring":
      return "subscriptions";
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
    case "gift":
    case "gift & family":
    case "family":
    case "allowance":
      return "gift";
    case "refund":
    case "cashback":
    case "reimbursement":
      return "refund";
    case "carryover":
    case "carry-over":
    case "carry over":
      return "carryover";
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
export async function callGAS<T = unknown>(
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
  const timeoutId = setTimeout(() => controller.abort(), 20000);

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
        "Request to Google Apps Script timed out (20s). Please verify your web app is deployed with 'Who has access: Anyone'.",
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Test connectivity to Google Apps Script Web App */
export async function pingBackend(url: string): Promise<boolean> {
  try {
    const data = await callGAS<{ success?: boolean }>(url, "ping", {}, "GET");
    return Boolean(data && data.success);
  } catch {
    try {
      const data = await callGAS<{ success?: boolean }>(url, "ping", {}, "POST");
      return Boolean(data && data.success);
    } catch {
      return false;
    }
  }
}

/** Initialize spreadsheet database structure */
export async function initDatabaseBackend(url: string) {
  return callGAS(url, "init_database", {}, "POST");
}

/** Fetch all data from backend for a specific user */
export async function fetchAllBackendData(
  url: string,
  userId = "default_user",
): Promise<BackendAllData> {
  const raw = await callGAS<{
    success?: boolean;
    expenses?: RawExpense[];
    subscriptions?: RawSubscription[];
    recurring?: RawSubscription[];
    splits?: RawSplit[];
    goals?: RawGoal[];
    budgets?: RawBudget[];
    categories?: Array<{ id: string; name: string; icon: string; color: string }>;
    user?: RawUser | null;
    timestamp?: string;
  }>(url, "get_all_data", { user_id: userId }, "GET");

  // Map expenses
  const expenses: Expense[] = (raw.expenses || []).map((e) => ({
    id: String(e.id || ""),
    title: e.title || e.description || e.note || "Expense",
    note: e.note || "",
    amount: Number(e.amount) || 0,
    currency: e.currency || "USD",
    category: normalizeCategory(e.category),
    date: e.date ? String(e.date) : new Date().toISOString(),
    type: normalizeTxType(e.type),
    paymentMethod: e.paymentMethod || e.payment_method || "Card",
    receipt: e.receipt || e.receipt_url || undefined,
    synced: true,
  }));

  // Map subscriptions / recurring
  const rawSubs = raw.recurring || raw.subscriptions || [];
  const subscriptions: Subscription[] = rawSubs.map((s) => ({
    id: String(s.id || ""),
    name: s.name || "Subscription",
    amount: Number(s.amount) || 0,
    frequency: normalizeFrequency(s.frequency),
    nextDue: s.nextDue || s.next_due || new Date().toISOString(),
    category: normalizeCategory(s.category),
  }));

  // Map splits
  const splits: Split[] = (raw.splits || []).map((s) => ({
    id: String(s.id || ""),
    person: s.person || s.participant_name || "Friend",
    note: s.note || "",
    amount: Number(s.amount_owed !== undefined ? s.amount_owed : s.amount) || 0,
    settled: s.settled === true || String(s.settled).toLowerCase() === "true",
    expenseId: s.expense_id ? String(s.expense_id) : s.expenseId ? String(s.expenseId) : undefined,
  }));

  // Map goals
  const goals: Goal[] = (raw.goals || []).map((g) => ({
    id: String(g.id || ""),
    name: g.name || "Goal",
    emoji: g.emoji || "🎯",
    target: Number(g.target) || 0,
    saved: Number(g.saved) || 0,
    ...(g.deadline ? { deadline: String(g.deadline).slice(0, 10) } : {}),
    createdAt: g.createdAt || g.created_at || new Date().toISOString(),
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
    goals,
    budgets,
    monthlyBudget: raw.user?.monthly_budget !== undefined && raw.user?.monthly_budget !== null && !isNaN(Number(raw.user.monthly_budget)) ? Number(raw.user.monthly_budget) : monthlyBudget,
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

/** Save or update savings goal */
export async function saveGoalBackend(url: string, goal: Goal, userId = "default_user") {
  return callGAS(
    url,
    "save_goal",
    {
      id: goal.id,
      user_id: userId,
      name: goal.name,
      emoji: goal.emoji,
      target: goal.target,
      saved: goal.saved,
      deadline: goal.deadline || "",
      created_at: goal.createdAt,
    },
    "POST",
  );
}

/** Delete savings goal */
export async function deleteGoalBackend(url: string, id: string, userId = "default_user") {
  return callGAS(url, "delete_goal", { id, user_id: userId }, "POST");
}

/** Batch sync savings goals */
export async function batchSyncGoalsBackend(
  url: string,
  items: Goal[],
  userId = "default_user",
) {
  const backendItems = items.map((g) => ({
    id: g.id,
    user_id: userId,
    name: g.name,
    emoji: g.emoji,
    target: g.target,
    saved: g.saved,
    deadline: g.deadline || "",
    created_at: g.createdAt,
  }));
  return callGAS(url, "batch_sync_goals", { items: backendItems, user_id: userId }, "POST");
}

/** Upsert user profile */
export async function syncUserBackend(
  url: string,
  user: {
    user_id: string;
    email?: string;
    name?: string;
    currency?: string;
    pin?: string;
    biometric?: boolean;
    monthlyBudget?: number;
  },
) {
  return callGAS(url, "sync_user", user, "POST");
}
