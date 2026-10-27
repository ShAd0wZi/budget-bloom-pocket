import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  makeSeed,
  uid,
  advanceDue,
  lockoutMs,
  MAX_ATTEMPTS,
  type Expense,
  type Subscription,
  type Split,
} from "./data";
import {
  fetchAllBackendData,
  saveExpenseBackend,
  deleteExpenseBackend,
  batchSyncExpensesBackend,
  saveRecurringBackend,
  deleteRecurringBackend,
  saveSplitBackend,
  settleSplitBackend,
  deleteSplitBackend,
  saveBudgetBackend,
  syncUserBackend,
  initDatabaseBackend,
} from "./api";

export type Theme = "dark" | "light" | "system";

export type Persisted = {
  userName: string;
  email: string;
  currency: string;
  theme: Theme;
  pin: string | null;
  biometric: boolean;
  budgetAlerts: boolean;
  sheetConnected: boolean;
  sheetName: string;
  backendUrl: string;
  lastSync: string | null;
  monthlyBudget: number;
  budgets: Record<string, Record<string, number>>;
  expenses: Expense[];
  subscriptions: Subscription[];
  splits: Split[];
  failedAttempts: number;
  lockedUntil: number;
};

const KEY = "ledgerly-v1";
const ENV_BACKEND_URL = (import.meta.env["VITE_APPS_SCRIPT_URL"] as string) || "";

function defaults(): Persisted {
  return {
    userName: "Jordan",
    email: "jordan@example.com",
    currency: "USD",
    theme: "dark",
    pin: "1234",
    biometric: true,
    budgetAlerts: true,
    sheetConnected: Boolean(ENV_BACKEND_URL),
    sheetName: ENV_BACKEND_URL ? "Ledgerly · Google Sheets" : "",
    backendUrl: ENV_BACKEND_URL,
    lastSync: null,
    monthlyBudget: 3000,
    budgets: {},
    ...makeSeed(),
    failedAttempts: 0,
    lockedUntil: 0,
  };
}

function useFinanceState() {
  const [s, setS] = useState<Persisted>(() => defaults());
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(true);
  const [formOpen, setFormOpen] = useState<{ open: boolean; expense?: Expense | undefined }>({
    open: false,
  });
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(true);
  const initialSyncAttempted = useRef(false);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const effectiveBackendUrl = parsed.backendUrl || ENV_BACKEND_URL;
        setS({
          ...defaults(),
          ...parsed,
          backendUrl: effectiveBackendUrl,
          sheetConnected: effectiveBackendUrl ? true : Boolean(parsed.sheetConnected),
          sheetName: parsed.sheetName || (effectiveBackendUrl ? "Ledgerly · Google Sheets" : ""),
        });
      }
    } catch {
      /* corrupt storage: keep defaults */
    }
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    setReady(true);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Save to localStorage whenever state changes
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      toast.error("Storage full — try removing some receipts");
    }
  }, [s, ready]);

  // Apply theme
  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    const apply = () => {
      const dark =
        s.theme === "dark" ||
        (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [s.theme, ready]);

  const activeUrl = (s.backendUrl || ENV_BACKEND_URL).trim();
  const userId = s.email || "default_user";

  const set = (patch: Partial<Persisted>) => {
    setS((p) => {
      const next = { ...p, ...patch };

      // If backend is connected, synchronize user profile changes
      if (
        next.sheetConnected &&
        (next.backendUrl || ENV_BACKEND_URL) &&
        navigator.onLine &&
        (patch.userName !== undefined ||
          patch.email !== undefined ||
          patch.currency !== undefined ||
          patch.pin !== undefined ||
          patch.biometric !== undefined ||
          patch.monthlyBudget !== undefined)
      ) {
        const url = (next.backendUrl || ENV_BACKEND_URL).trim();
        syncUserBackend(url, {
          id: next.email || "default_user",
          name: next.userName,
          email: next.email,
          default_currency: next.currency,
          pin_hash: next.pin ?? "",
          biometrics_enabled: next.biometric,
          monthly_budget: next.monthlyBudget,
        }).catch((err) => {
          console.warn("Could not sync user profile to backend:", err);
        });
      }

      return next;
    });
  };

  const actions = {
    set,
    lock: () => setLocked(true),
    unlock: () => {
      setLocked(false);
      set({ failedAttempts: 0, lockedUntil: 0 });
    },
    tryPin: (pin: string): "ok" | "wrong" | "locked" => {
      if (Date.now() < s.lockedUntil) return "locked";
      if (pin === s.pin) {
        setLocked(false);
        set({ failedAttempts: 0, lockedUntil: 0 });
        return "ok";
      }
      const failed = s.failedAttempts + 1;
      const ms = failed % MAX_ATTEMPTS === 0 ? lockoutMs(failed) : 0;
      set({ failedAttempts: failed, lockedUntil: ms ? Date.now() + ms : 0 });
      return ms ? "locked" : "wrong";
    },
    openForm: (expense?: Expense) => setFormOpen({ open: true, expense }),
    closeForm: () => setFormOpen({ open: false }),

    saveExpense: (x: Omit<Expense, "id" | "synced"> & { id?: string | undefined }) => {
      const isUpdate = Boolean(x.id);
      const expenseId = x.id || uid();
      const fullExpense: Expense = { ...x, id: expenseId, synced: false };

      setS((p) => {
        if (isUpdate) {
          return {
            ...p,
            expenses: p.expenses.map((e) => (e.id === x.id ? fullExpense : e)),
          };
        }
        return {
          ...p,
          expenses: [fullExpense, ...p.expenses],
        };
      });

      // Synchronize with backend if connected
      if (s.sheetConnected && activeUrl && navigator.onLine) {
        saveExpenseBackend(activeUrl, fullExpense, userId, isUpdate)
          .then(() => {
            setS((p) => ({
              ...p,
              expenses: p.expenses.map((e) => (e.id === expenseId ? { ...e, synced: true } : e)),
            }));
          })
          .catch((err) => {
            console.warn("Could not save to backend immediately, marked for next sync:", err);
          });
      }
    },

    deleteExpense: (id: string) => {
      setS((p) => ({
        ...p,
        expenses: p.expenses.filter((e) => e.id !== id),
        splits: p.splits.map((sp) => (sp.expenseId === id ? { ...sp, expenseId: undefined } : sp)),
      }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        deleteExpenseBackend(activeUrl, id, userId).catch((err) => {
          console.warn("Could not delete from backend immediately:", err);
        });
      }
    },

    restoreExpense: (x: Expense) => {
      setS((p) => ({ ...p, expenses: [x, ...p.expenses] }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        saveExpenseBackend(activeUrl, x, userId, false)
          .then(() => {
            setS((p) => ({
              ...p,
              expenses: p.expenses.map((e) => (e.id === x.id ? { ...e, synced: true } : e)),
            }));
          })
          .catch((err) => {
            console.warn("Could not restore to backend immediately:", err);
          });
      }
    },

    saveSub: (x: Omit<Subscription, "id"> & { id?: string | undefined }) => {
      const subId = x.id || uid();
      const fullSub: Subscription = { ...x, id: subId };

      setS((p) =>
        x.id
          ? { ...p, subscriptions: p.subscriptions.map((v) => (v.id === x.id ? fullSub : v)) }
          : { ...p, subscriptions: [...p.subscriptions, fullSub] },
      );

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        saveRecurringBackend(activeUrl, fullSub, userId).catch((err) => {
          console.warn("Could not save recurring subscription to backend:", err);
        });
      }
    },

    deleteSub: (id: string) => {
      setS((p) => ({ ...p, subscriptions: p.subscriptions.filter((v) => v.id !== id) }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        deleteRecurringBackend(activeUrl, id, userId).catch((err) => {
          console.warn("Could not delete recurring subscription from backend:", err);
        });
      }
    },

    renewSub: (id: string) => {
      const sub = s.subscriptions.find((v) => v.id === id);
      if (!sub) return;
      const exp: Expense = {
        id: uid(),
        title: `${sub.name} renewal`,
        note: `Auto-logged ${sub.frequency} subscription`,
        amount: sub.amount,
        currency: s.currency,
        category: sub.category,
        date: new Date().toISOString(),
        type: "expense",
        paymentMethod: "Card",
        synced: false,
      };
      const updatedSub: Subscription = {
        ...sub,
        nextDue: advanceDue(sub.nextDue, sub.frequency),
      };

      setS((p) => ({
        ...p,
        expenses: [exp, ...p.expenses],
        subscriptions: p.subscriptions.map((v) => (v.id === id ? updatedSub : v)),
      }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        saveExpenseBackend(activeUrl, exp, userId, false)
          .then(() => {
            setS((p) => ({
              ...p,
              expenses: p.expenses.map((e) => (e.id === exp.id ? { ...e, synced: true } : e)),
            }));
          })
          .catch((err) => console.warn("Could not log renewal to backend:", err));

        saveRecurringBackend(activeUrl, updatedSub, userId).catch((err) =>
          console.warn("Could not update subscription due date on backend:", err),
        );
      }
    },

    addSplit: (x: Omit<Split, "id" | "settled">) => {
      const splitId = uid();
      const fullSplit: Split = { ...x, id: splitId, settled: false };

      setS((p) => ({ ...p, splits: [{ ...fullSplit }, ...p.splits] }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        saveSplitBackend(activeUrl, fullSplit, userId).catch((err) => {
          console.warn("Could not save split to backend:", err);
        });
      }
    },

    toggleSplit: (id: string) => {
      const target = s.splits.find((v) => v.id === id);
      const newSettled = target ? !target.settled : true;

      setS((p) => ({
        ...p,
        splits: p.splits.map((v) => (v.id === id ? { ...v, settled: newSettled } : v)),
      }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        settleSplitBackend(activeUrl, id, newSettled, userId).catch((err) => {
          console.warn("Could not settle split on backend:", err);
        });
      }
    },

    deleteSplit: (id: string) => {
      setS((p) => ({ ...p, splits: p.splits.filter((v) => v.id !== id) }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        deleteSplitBackend(activeUrl, id, userId).catch((err) => {
          console.warn("Could not delete split from backend:", err);
        });
      }
    },

    saveBudget: (category: string, month: string, limitAmount: number) => {
      setS((p) => {
        const curMonthBudgets = p.budgets[month] ?? {};
        return {
          ...p,
          budgets: {
            ...p.budgets,
            [month]: {
              ...curMonthBudgets,
              [category]: limitAmount,
            },
          },
        };
      });

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        saveBudgetBackend(
          activeUrl,
          {
            category,
            month,
            limit_amount: limitAmount,
            currency: s.currency,
          },
          userId,
        ).catch((err) => {
          console.warn("Could not save budget to backend:", err);
        });
      }
    },

    syncProfile: (patch: {
      name?: string;
      email?: string;
      currency?: string;
      pin?: string;
      biometric?: boolean;
      monthlyBudget?: number;
    }) => {
      setS((p) => ({
        ...p,
        userName: patch.name ?? p.userName,
        email: patch.email ?? p.email,
        currency: patch.currency ?? p.currency,
        pin: patch.pin !== undefined ? patch.pin : p.pin,
        biometric: patch.biometric !== undefined ? patch.biometric : p.biometric,
        monthlyBudget: patch.monthlyBudget !== undefined ? patch.monthlyBudget : p.monthlyBudget,
      }));

      if (s.sheetConnected && activeUrl && navigator.onLine) {
        syncUserBackend(activeUrl, {
          id: patch.email || s.email || "default_user",
          name: patch.name || s.userName,
          email: patch.email || s.email,
          default_currency: patch.currency || s.currency,
          pin_hash: patch.pin !== undefined ? (patch.pin ?? "") : (s.pin ?? ""),
          biometrics_enabled: patch.biometric !== undefined ? patch.biometric : s.biometric,
          monthly_budget: patch.monthlyBudget !== undefined ? patch.monthlyBudget : s.monthlyBudget,
        }).catch((err) => {
          console.warn("Could not sync user profile to backend:", err);
        });
      }
    },

    sync: async (customUrl?: string, quiet = false) => {
      if (!navigator.onLine) {
        if (!quiet) toast.error("You're offline. Changes are saved on this device.");
        return;
      }

      const url = (customUrl || activeUrl).trim();
      const isConnected = s.sheetConnected || Boolean(customUrl);

      if (!isConnected || !url) {
        setSyncing(true);
        await new Promise((r) => setTimeout(r, 600));
        setS((p) => ({ ...p, lastSync: new Date().toISOString() }));
        setSyncing(false);
        if (!quiet) toast.success("Refreshed");
        return;
      }

      setSyncing(true);
      try {
        const uId = s.email || "default_user";

        // 1. Push any unsynced local expenses
        const unsynced = s.expenses.filter((e) => !e.synced);
        if (unsynced.length > 0) {
          try {
            await batchSyncExpensesBackend(url, unsynced, uId);
          } catch (syncErr) {
            console.warn("Could not batch sync pending expenses:", syncErr);
          }
        }

        // 2. Fetch fresh dataset from Google Apps Script
        const data = await fetchAllBackendData(url, uId);

        setS((p) => {
          const finalExpenses =
            data.expenses.length > 0
              ? data.expenses
              : p.expenses.map((e) => ({ ...e, synced: true }));

          const finalSubs = data.subscriptions.length > 0 ? data.subscriptions : p.subscriptions;
          const finalSplits = data.splits.length > 0 ? data.splits : p.splits;

          return {
            ...p,
            sheetConnected: true,
            backendUrl: url,
            expenses: finalExpenses,
            subscriptions: finalSubs,
            splits: finalSplits,
            budgets: Object.keys(data.budgets).length > 0 ? data.budgets : p.budgets,
            monthlyBudget:
              data.monthlyBudget !== undefined && data.monthlyBudget > 0
                ? data.monthlyBudget
                : p.monthlyBudget,
            userName: data.user?.name || p.userName,
            email: data.user?.email || p.email,
            currency: data.user?.default_currency || p.currency,
            lastSync: new Date().toISOString(),
          };
        });

        if (!quiet) toast.success("Synced with Google Sheets");
      } catch (err: unknown) {
        console.error("Backend sync failed:", err);
        if (!quiet) {
          const msg = err instanceof Error ? err.message : "Could not sync with Google Sheets";
          toast.error(msg);
        }
      } finally {
        setSyncing(false);
      }
    },

    reset: () => {
      localStorage.removeItem(KEY);
      setS(defaults());
      setLocked(true);
      setFormOpen({ open: false });
    },
  };

  // Initial background sync if backend is already connected
  useEffect(() => {
    if (
      ready &&
      s.sheetConnected &&
      activeUrl &&
      navigator.onLine &&
      !initialSyncAttempted.current
    ) {
      initialSyncAttempted.current = true;
      // Invoke sync through a stable reference to avoid stale closure
      void (async () => {
        try {
          await actions.sync(activeUrl, true);
        } catch {
          /* silent — initial sync is best-effort */
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, s.sheetConnected, activeUrl]);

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
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* unsupported */
  }
};

export function useMonthStats(month: Date) {
  const f = useFinance();
  return useMemo(() => {
    const y = month.getFullYear(),
      m = month.getMonth();
    const inMonth = f.expenses.filter((e) => {
      const d = new Date(e.date);
      return d.getFullYear() === y && d.getMonth() === m;
    });
    return { inMonth };
  }, [f.expenses, month]);
}
