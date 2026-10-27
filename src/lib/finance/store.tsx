import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  makeSeed, uid, advanceDue, lockoutMs, MAX_ATTEMPTS,
  type Expense, type Subscription, type Split,
} from "./data";

export type Theme = "dark" | "light" | "system";
type Persisted = {
  userName: string; email: string; currency: string; theme: Theme; pin: string | null; biometric: boolean;
  budgetAlerts: boolean; sheetConnected: boolean; sheetName: string; lastSync: string | null; monthlyBudget: number;
  budgets: Record<string, Record<string, number>>;
  expenses: Expense[]; subscriptions: Subscription[]; splits: Split[];
  failedAttempts: number; lockedUntil: number;
};

const KEY = "ledgerly-v1";
function defaults(): Persisted {
  return {
    userName: "Jordan", email: "jordan@example.com", currency: "USD", theme: "dark", pin: "1234", biometric: true,
    budgetAlerts: true, sheetConnected: false, sheetName: "", lastSync: null, monthlyBudget: 3000, budgets: {},
    ...makeSeed(), failedAttempts: 0, lockedUntil: 0,
  };
}

function useFinanceState() {
  const [s, setS] = useState<Persisted>(() => defaults());
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(true);
  const [formOpen, setFormOpen] = useState<{ open: boolean; expense?: Expense | undefined }>({ open: false });
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setS({ ...defaults(), ...JSON.parse(raw) });
    } catch { /* corrupt storage: keep defaults */ }
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    setReady(true);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(KEY, JSON.stringify(s)); }
    catch { toast.error("Storage full — try removing some receipts"); }
  }, [s, ready]);

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    const apply = () => {
      const dark = s.theme === "dark" || (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [s.theme, ready]);

  const set = (patch: Partial<Persisted>) => setS((p) => ({ ...p, ...patch }));

  const actions = {
    set,
    lock: () => setLocked(true),
    unlock: () => { setLocked(false); set({ failedAttempts: 0, lockedUntil: 0 }); },
    tryPin: (pin: string): "ok" | "wrong" | "locked" => {
      if (Date.now() < s.lockedUntil) return "locked";
      if (pin === s.pin) { setLocked(false); set({ failedAttempts: 0, lockedUntil: 0 }); return "ok"; }
      const failed = s.failedAttempts + 1;
      const ms = failed % MAX_ATTEMPTS === 0 ? lockoutMs(failed) : 0;
      set({ failedAttempts: failed, lockedUntil: ms ? Date.now() + ms : 0 });
      return ms ? "locked" : "wrong";
    },
    openForm: (expense?: Expense) => setFormOpen({ open: true, expense }),
    closeForm: () => setFormOpen({ open: false }),
    saveExpense: (x: Omit<Expense, "id" | "synced"> & { id?: string | undefined }) => {
      setS((p) => {
        if (x.id) return { ...p, expenses: p.expenses.map((e) => (e.id === x.id ? { ...e, ...x, synced: false } as Expense : e)) };
        return { ...p, expenses: [{ ...x, id: uid(), synced: false } as Expense, ...p.expenses] };
      });
    },
    deleteExpense: (id: string) => setS((p) => ({ ...p, expenses: p.expenses.filter((e) => e.id !== id), splits: p.splits.map((sp) => sp.expenseId === id ? { ...sp, expenseId: undefined } : sp) })),
    restoreExpense: (x: Expense) => setS((p) => ({ ...p, expenses: [x, ...p.expenses] })),
    saveSub: (x: Omit<Subscription, "id"> & { id?: string | undefined }) => setS((p) => x.id
      ? { ...p, subscriptions: p.subscriptions.map((v) => (v.id === x.id ? { ...v, ...x } as Subscription : v)) }
      : { ...p, subscriptions: [...p.subscriptions, { ...x, id: uid() }] }),
    deleteSub: (id: string) => setS((p) => ({ ...p, subscriptions: p.subscriptions.filter((v) => v.id !== id) })),
    renewSub: (id: string) => setS((p) => {
      const sub = p.subscriptions.find((v) => v.id === id); if (!sub) return p;
      const exp: Expense = { id: uid(), title: `${sub.name} renewal`, note: `Auto-logged ${sub.frequency} subscription`, amount: sub.amount, currency: p.currency, category: sub.category, date: new Date().toISOString(), type: "expense", paymentMethod: "Card", synced: false };
      return { ...p, expenses: [exp, ...p.expenses], subscriptions: p.subscriptions.map((v) => v.id === id ? { ...v, nextDue: advanceDue(v.nextDue, v.frequency) } : v) };
    }),
    addSplit: (x: Omit<Split, "id" | "settled">) => setS((p) => ({ ...p, splits: [{ ...x, id: uid(), settled: false }, ...p.splits] })),
    toggleSplit: (id: string) => setS((p) => ({ ...p, splits: p.splits.map((v) => v.id === id ? { ...v, settled: !v.settled } : v) })),
    deleteSplit: (id: string) => setS((p) => ({ ...p, splits: p.splits.filter((v) => v.id !== id) })),
    sync: async () => {
      if (!navigator.onLine) { toast.error("You're offline. Changes are saved on this device."); return; }
      setSyncing(true);
      await new Promise((r) => setTimeout(r, 1300));
      setS((p) => ({ ...p, lastSync: new Date().toISOString(), expenses: p.expenses.map((e) => ({ ...e, synced: p.sheetConnected ? true : e.synced })) }));
      setSyncing(false);
      toast.success(s.sheetConnected ? "Synced with Google Sheets" : "Refreshed");
    },
    reset: () => { localStorage.removeItem(KEY); setS(defaults()); setLocked(true); },
  };

  return { ...s, ready, locked, formOpen, syncing, online, ...actions };
}

type Ctx = ReturnType<typeof useFinanceState>;
const FinanceCtx = createContext<Ctx | null>(null);
export function FinanceProvider({ children }: { children: ReactNode }) {
  const v = useFinanceState();
  return <FinanceCtx.Provider value={v}>{children}</FinanceCtx.Provider>;
}
export function useFinance() {
  const c = useContext(FinanceCtx);
  if (!c) throw new Error("useFinance outside provider");
  return c;
}

export const haptic = (ms: number | number[] = 10) => {
  try { navigator.vibrate?.(ms); } catch { /* unsupported */ }
};

export function useMonthStats(month: Date) {
  const f = useFinance();
  return useMemo(() => {
    const y = month.getFullYear(), m = month.getMonth();
    const inMonth = f.expenses.filter((e) => { const d = new Date(e.date); return d.getFullYear() === y && d.getMonth() === m; });
    return { inMonth };
  }, [f.expenses, month]);
}
