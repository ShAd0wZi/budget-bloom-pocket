import { endOfDay, isValid, startOfDay, subDays } from "date-fns";
import {
  CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, convert, isCorruptedId, uid,
  type CategoryId, type Expense, type TxType,
} from "./data";
import { isCash } from "./balances";
import { normalizeCategory, normalizeTxType } from "./api";

const GENERIC_LABELS = new Set(["idk", "other", "misc", "expense", "income", "transfer", "payment", "something"]);

export interface QuickTemplate {
  key: string;
  title: string;
  note: string;
  amount: number;
  currency: string;
  category: CategoryId;
  paymentMethod: string;
  type: TxType;
  count: number;
}

export function learnQuickTemplates(expenses: Expense[], limit = 6): QuickTemplate[] {
  const groups = new Map<string, QuickTemplate & { latestMs: number }>();
  for (const e of expenses) {
    if (e.type !== "expense") continue;
    const title = e.title.trim();
    if (!title) continue;
    const note = e.note.trim();
    const key = `${title.toLowerCase()}|${note.toLowerCase()}|${e.amount}|${e.currency}|${e.category}|${e.paymentMethod}`;
    const d = new Date(e.date);
    const ms = isValid(d) ? d.getTime() : 0;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      if (ms > existing.latestMs) existing.latestMs = ms;
    } else {
      groups.set(key, {
        key,
        title,
        note,
        amount: e.amount,
        currency: e.currency,
        category: e.category,
        paymentMethod: e.paymentMethod,
        type: e.type,
        count: 1,
        latestMs: ms,
      });
    }
  }

  const all = [...groups.values()];
  const repeated = all
    .filter((g) => g.count >= 2)
    .sort((a, b) => b.count - a.count || b.latestMs - a.latestMs);

  const chosen = repeated.slice(0, limit);
  if (chosen.length === 0) {
    return all
      .sort((a, b) => b.latestMs - a.latestMs)
      .slice(0, Math.min(3, limit))
      .map(({ latestMs: _m, ...rest }) => rest);
  }
  return chosen.map(({ latestMs: _m, ...rest }) => rest);
}

export function normalizeRuleKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isMeaningfulRuleKey(text: string): boolean {
  const key = normalizeRuleKey(text);
  return key.length >= 2 && !GENERIC_LABELS.has(key);
}

export function suggestCategoryFromHistory(
  title: string,
  note: string,
  type: TxType,
  expenses: Expense[],
  customRules: Record<string, CategoryId> = {},
): { category: CategoryId; source: "rule" | "history" | "keyword"; matchedText: string } | null {
  if (type === "transfer") return null;
  const allowed = new Set<CategoryId>(
    (type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => c.id),
  );

  const normTitle = normalizeRuleKey(title);
  const normNote = normalizeRuleKey(note);
  if (!normTitle && !normNote) return null;

  // 1. Learned custom rules (exact note/title first, then meaningful tokens)
  const candidates = [normNote, normTitle].filter((s) => s.length >= 2 && !GENERIC_LABELS.has(s));
  for (const cand of candidates) {
    const ruleCat = customRules[cand];
    if (ruleCat && ruleCat !== "other" && allowed.has(ruleCat)) {
      return { category: ruleCat, source: "rule", matchedText: cand };
    }
  }
  const combinedWords = `${normTitle} ${normNote}`.split(/[^a-z0-9]+/i).filter((w) => w.length >= 3 && !GENERIC_LABELS.has(w));
  for (const word of combinedWords) {
    const ruleCat = customRules[word];
    if (ruleCat && ruleCat !== "other" && allowed.has(ruleCat)) {
      return { category: ruleCat, source: "rule", matchedText: word };
    }
  }

  // 2. Past transaction history voting
  const votes = new Map<CategoryId, number>();
  for (const e of expenses) {
    if (e.type !== type || e.category === "other" || !allowed.has(e.category)) continue;
    const eTitle = normalizeRuleKey(e.title);
    const eNote = normalizeRuleKey(e.note);
    let weight = 0;
    if (normNote && eNote && (eNote === normNote || eNote.includes(normNote) || normNote.includes(eNote)) && !GENERIC_LABELS.has(normNote)) {
      weight += 3;
    }
    if (normTitle && eTitle && eTitle === normTitle && !GENERIC_LABELS.has(normTitle)) {
      weight += 2;
    }
    if (normTitle && eNote && eNote.includes(normTitle) && normTitle.length >= 4 && !GENERIC_LABELS.has(normTitle)) {
      weight += 1;
    }
    if (weight > 0) {
      votes.set(e.category, (votes.get(e.category) ?? 0) + weight);
    }
  }
  if (votes.size > 0) {
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) {
      return { category: best[0], source: "history", matchedText: normNote || normTitle };
    }
  }

  // 3. Built-in keyword fallback
  const haystack = `${normTitle} ${normNote}`;
  for (const cat of CATEGORIES) {
    if (!allowed.has(cat.id) || cat.id === "other") continue;
    const hit = cat.keywords.find((kw) => haystack.includes(kw));
    if (hit) {
      return { category: cat.id, source: "keyword", matchedText: hit };
    }
  }

  return null;
}

export function findPotentialDuplicate(
  candidate: {
    id?: string | undefined;
    title: string;
    note: string;
    amount: number;
    currency: string;
    type: TxType;
    paymentMethod: string;
    date: string;
  },
  existing: Expense[],
  windowMs = 120_000,
): Expense | null {
  const targetDate = new Date(candidate.date);
  if (!isValid(targetDate)) return null;
  const targetMs = targetDate.getTime();
  const normTitle = normalizeRuleKey(candidate.title);

  for (const e of existing) {
    if (candidate.id && e.id === candidate.id) continue;
    if (e.type !== candidate.type || e.amount !== candidate.amount || e.currency !== candidate.currency) continue;
    const d = new Date(e.date);
    if (!isValid(d)) continue;
    if (Math.abs(d.getTime() - targetMs) > windowMs) continue;
    if (e.paymentMethod === candidate.paymentMethod || (normTitle && normalizeRuleKey(e.title) === normTitle)) {
      return e;
    }
  }
  return null;
}

export interface DuplicateGroup {
  keep: Expense;
  duplicates: Expense[];
  reason: string;
}

function entryScore(e: Expense): number {
  const idBonus = isCorruptedId(e.id) ? 0 : 1000;
  return idBonus + e.title.trim().length + e.note.trim().length + (e.receipt ? 50 : 0);
}

export function findDuplicateGroups(expenses: Expense[], windowMs = 120_000): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const consumed = new Set<number>();

  // 1. Exact duplicate IDs (e.g. scientific-notation collisions like 3.38E+83)
  const byId = new Map<string, number[]>();
  expenses.forEach((e, idx) => {
    const key = e.id.trim();
    if (!key) return;
    const list = byId.get(key) ?? [];
    list.push(idx);
    byId.set(key, list);
  });

  for (const indices of byId.values()) {
    if (indices.length < 2) continue;
    const items = indices.map((i) => expenses[i]!).sort((a, b) => entryScore(b) - entryScore(a));
    const keep = items[0]!;
    const duplicates = items.slice(1);
    indices.forEach((i) => consumed.add(i));
    groups.push({ keep, duplicates, reason: "Duplicate ID" });
  }

  // 2. Near-simultaneous identical amount, currency, type & payment method
  for (let i = 0; i < expenses.length; i++) {
    if (consumed.has(i)) continue;
    const a = expenses[i]!;
    const aDate = new Date(a.date);
    if (!isValid(aDate)) continue;
    const clusterIndices = [i];

    for (let j = i + 1; j < expenses.length; j++) {
      if (consumed.has(j)) continue;
      const b = expenses[j]!;
      if (b.type !== a.type || b.amount !== a.amount || b.currency !== a.currency || b.paymentMethod !== a.paymentMethod) {
        continue;
      }
      const bDate = new Date(b.date);
      if (!isValid(bDate)) continue;
      if (Math.abs(aDate.getTime() - bDate.getTime()) <= windowMs) {
        clusterIndices.push(j);
      }
    }

    if (clusterIndices.length >= 2) {
      const items = clusterIndices.map((idx) => expenses[idx]!).sort((x, y) => entryScore(y) - entryScore(x));
      const keep = items[0]!;
      const duplicates = items.slice(1);
      clusterIndices.forEach((idx) => consumed.add(idx));
      groups.push({ keep, duplicates, reason: "Same amount & method within 2 min" });
    }
  }

  return groups;
}

export interface CommuteInsights {
  total: number;
  tripCount: number;
  commuteDays: number;
  avgPerCommuteDay: number;
  shareOfSpendPct: number;
  topRoutes: { label: string; count: number; total: number }[];
  estimatedMonthlyPassSavings: number;
}

export function computeCommuteInsights(expenses: Expense[], month: Date, currency: string): CommuteInsights {
  const y = month.getFullYear();
  const m = month.getMonth();
  let totalMonthSpend = 0;
  let transportTotal = 0;
  let tripCount = 0;
  const days = new Set<string>();
  const routes = new Map<string, { label: string; count: number; total: number }>();

  for (const e of expenses) {
    if (e.type !== "expense") continue;
    const d = new Date(e.date);
    if (!isValid(d) || d.getFullYear() !== y || d.getMonth() !== m) continue;
    const val = convert(e.amount, e.currency, currency);
    totalMonthSpend += val;
    if (e.category !== "transport") continue;

    transportTotal += val;
    tripCount += 1;
    days.add(`${y}-${m}-${d.getDate()}`);

    const rawLabel = e.note.trim() || e.title.trim() || "Trip";
    const key = rawLabel.toLowerCase().replace(/\s*-\s*/g, " - ").replace(/\s+/g, " ");
    const cur = routes.get(key);
    if (cur) {
      cur.count += 1;
      cur.total += val;
    } else {
      routes.set(key, { label: rawLabel, count: 1, total: val });
    }
  }

  const commuteDays = days.size;
  const avgPerCommuteDay = commuteDays > 0 ? transportTotal / commuteDays : 0;
  const shareOfSpendPct = totalMonthSpend > 0 ? (transportTotal / totalMonthSpend) * 100 : 0;
  const topRoutes = [...routes.values()]
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, 4);
  const estimatedMonthlyPassSavings = commuteDays >= 4 && transportTotal > 0 ? Math.round(transportTotal * 0.2) : 0;

  return {
    total: transportTotal,
    tripCount,
    commuteDays,
    avgPerCommuteDay,
    shareOfSpendPct,
    topRoutes,
    estimatedMonthlyPassSavings,
  };
}

export interface CashRunway {
  cashSpent30d: number;
  dailyCashPace: number;
  daysLeft: number | null;
  isLow: boolean;
}

export function computeCashRunway(
  expenses: Expense[],
  cashBalance: number,
  currency: string,
  now = new Date(),
): CashRunway {
  const windowEnd = endOfDay(now);
  const windowStart = startOfDay(subDays(now, 29));
  let cashSpent30d = 0;
  let earliestMs = windowEnd.getTime();
  let count = 0;

  for (const e of expenses) {
    if (e.type !== "expense" || !isCash(e.paymentMethod)) continue;
    const d = new Date(e.date);
    if (!isValid(d) || d < windowStart || d > windowEnd) continue;
    cashSpent30d += convert(e.amount, e.currency, currency);
    count += 1;
    if (d.getTime() < earliestMs) earliestMs = d.getTime();
  }

  if (count === 0 || cashSpent30d <= 0) {
    return { cashSpent30d: 0, dailyCashPace: 0, daysLeft: null, isLow: false };
  }

  const msPerDay = 86_400_000;
  const spanDays = Math.min(30, Math.max(1, Math.floor((startOfDay(now).getTime() - startOfDay(new Date(earliestMs)).getTime()) / msPerDay) + 1));
  const dailyCashPace = cashSpent30d / spanDays;
  const daysLeft = cashBalance > 0 && dailyCashPace > 0 ? Math.floor(cashBalance / dailyCashPace) : null;

  return {
    cashSpent30d,
    dailyCashPace,
    daysLeft,
    isLow: daysLeft !== null && daysLeft <= 3,
  };
}

export interface WeeklyRhythm {
  days: { day: string; total: number; count: number }[];
  weekdayAvg: number;
  weekendAvg: number;
  peakDay: string | null;
}

const DOW_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function computeWeeklyRhythm(expenses: Expense[], month: Date, currency: string): WeeklyRhythm {
  const y = month.getFullYear();
  const m = month.getMonth();
  const buckets = DOW_LABELS.map((day) => ({ day, total: 0, count: 0 }));

  for (const e of expenses) {
    if (e.type !== "expense") continue;
    const d = new Date(e.date);
    if (!isValid(d) || d.getFullYear() !== y || d.getMonth() !== m) continue;
    const monIdx = (d.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const bucket = buckets[monIdx];
    if (bucket) {
      bucket.total += convert(e.amount, e.currency, currency);
      bucket.count += 1;
    }
  }

  const weekdayTotal = buckets.slice(0, 5).reduce((s, b) => s + b.total, 0);
  const weekendTotal = buckets.slice(5, 7).reduce((s, b) => s + b.total, 0);
  const sorted = [...buckets].sort((a, b) => b.total - a.total);
  const peakDay = sorted[0] && sorted[0].total > 0 ? sorted[0].day : null;

  return {
    days: buckets,
    weekdayAvg: weekdayTotal / 5,
    weekendAvg: weekendTotal / 2,
    peakDay,
  };
}

export function parseCSVRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  }
  return rows;
}

export interface CSVImportPreview {
  newRows: Expense[];
  duplicateRows: { row: Expense; reason: string }[];
  repairedIdsCount: number;
  skippedInvalid: number;
  totalRows: number;
}

export function parseLedgerlyCSV(
  csvText: string,
  existingExpenses: Expense[],
  defaultCurrency = "USD",
): CSVImportPreview {
  const matrix = parseCSVRows(csvText);
  if (matrix.length < 2) {
    return { newRows: [], duplicateRows: [], repairedIdsCount: 0, skippedInvalid: 0, totalRows: 0 };
  }

  const headers = matrix[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const col = (...names: string[]) => headers.findIndex((h) => names.includes(h));

  const idxId = col("id");
  const idxDate = col("date", "created_at");
  const idxTitle = col("title", "name", "description");
  const idxAmount = col("amount");
  const idxCurrency = col("currency");
  const idxCategory = col("category");
  const idxNote = col("note", "description");
  const idxMethod = col("payment_method", "payment", "paymentmethod");
  const idxType = col("type");
  const idxReceipt = col("receipt_url", "receipt");

  const newRows: Expense[] = [];
  const duplicateRows: { row: Expense; reason: string }[] = [];
  let repairedIdsCount = 0;
  let skippedInvalid = 0;

  const knownNonCorruptedIds = new Set(
    existingExpenses.map((e) => e.id).filter((id) => !isCorruptedId(id)),
  );
  const seenInCsvIds = new Set<string>();
  const combinedForDupeCheck: Expense[] = [...existingExpenses];

  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r]!;
    const rawAmount = idxAmount !== -1 ? (cells[idxAmount] ?? "").replace(/,/g, "").trim() : "";
    const amount = parseFloat(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      skippedInvalid++;
      continue;
    }

    const rawDate = idxDate !== -1 ? (cells[idxDate] ?? "").trim() : "";
    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    if (!isValid(parsedDate)) {
      skippedInvalid++;
      continue;
    }

    const rawId = idxId !== -1 ? (cells[idxId] ?? "").trim() : "";
    let id = rawId;
    let idWasRepaired = false;
    if (!id || isCorruptedId(id)) {
      id = uid();
      idWasRepaired = true;
      repairedIdsCount++;
    }

    const rawTitle = idxTitle !== -1 ? (cells[idxTitle] ?? "").trim() : "";
    const rawNote = idxNote !== -1 && idxNote !== idxTitle ? (cells[idxNote] ?? "").trim() : "";
    const currency = (idxCurrency !== -1 ? (cells[idxCurrency] ?? "").trim().toUpperCase() : "") || defaultCurrency;
    const type = normalizeTxType(idxType !== -1 ? cells[idxType]?.trim().toLowerCase() : "expense");
    const category = normalizeCategory(idxCategory !== -1 ? cells[idxCategory]?.trim() : undefined);
    const paymentMethod = (idxMethod !== -1 ? (cells[idxMethod] ?? "").trim() : "") || "Card";
    const receipt = idxReceipt !== -1 ? (cells[idxReceipt] ?? "").trim() : "";

    const item: Expense = {
      id,
      title: rawTitle || "Expense",
      note: rawNote,
      amount,
      currency,
      category,
      date: parsedDate.toISOString(),
      type,
      paymentMethod,
      ...(receipt ? { receipt } : {}),
      synced: false,
    };

    if (!idWasRepaired && (knownNonCorruptedIds.has(id) || seenInCsvIds.has(id))) {
      duplicateRows.push({ row: item, reason: "Matching ID" });
      continue;
    }

    const nearDupe = findPotentialDuplicate(item, combinedForDupeCheck, 120_000);
    if (nearDupe) {
      duplicateRows.push({
        row: item,
        reason: rawId && rawId === nearDupe.id ? "Corrupted duplicate ID" : "Same amount & method within 2 min",
      });
      continue;
    }

    seenInCsvIds.add(id);
    combinedForDupeCheck.push(item);
    newRows.push(item);
  }

  return {
    newRows,
    duplicateRows,
    repairedIdsCount,
    skippedInvalid,
    totalRows: matrix.length - 1,
  };
}
