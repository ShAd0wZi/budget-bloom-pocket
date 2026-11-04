import { createContext, useContext, useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import { toast } from 'sonner';
import { calculateSmartBudget, type SmartBudgetResult } from './smartBudget';
import { makeSeed, uid, advanceDue, lockoutMs, MAX_ATTEMPTS, convert, fmt, type Expense, type Subscription, type Split, type Goal, type TxType } from './data';
import { computeBalances } from './balances';
import { syncNativeWidget } from './widget';
import { createCredential, passwordDigest, validateSetup, removeSplit, type ProfileSetup } from './profiles';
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
  saveGoalBackend,
  deleteGoalBackend,
  saveBudgetBackend,
  syncUserBackend,
} from './api';

export type Theme = 'dark' | 'light' | 'system';
export type Persisted = {
  profileId: string; setupCompleted: boolean; passwordHash: string; passwordSalt: string;
  userName: string; email: string; currency: string; theme: Theme; pin: string | null;
  biometric: boolean; budgetAlerts: boolean; lowBalance: number; glancePill: boolean; sheetConnected: boolean; sheetName: string;
  backendUrl: string; lastSync: string | null; monthlyBudget: number; autoBudget: boolean; budgetSpendingRatio: number;
  budgets: Record<string, Record<string, number>>; expenses: Expense[];
  subscriptions: Subscription[]; splits: Split[]; goals: Goal[]; failedAttempts: number; lockedUntil: number;
};
const KEY = 'ledgerly-v1';
const PROFILES_KEY = 'ledgerly-profiles-v2';

function defaults(): Persisted {
  const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? (import.meta.env['VITE_APPS_SCRIPT_URL'] as string | undefined) : undefined;
  const initialBackendUrl = (envUrl || '').trim();
  return {
    profileId: uid(), setupCompleted: false, passwordHash: '', passwordSalt: '', userName: 'User',
    email: 'user@example.com', currency: 'USD', theme: 'dark', pin: '1234', biometric: false,
    budgetAlerts: true, lowBalance: 0, glancePill: true, sheetConnected: Boolean(initialBackendUrl), sheetName: initialBackendUrl ? 'Google Sheets · Code.gs' : '',
    backendUrl: initialBackendUrl, lastSync: null,
    monthlyBudget: 3000, autoBudget: true, budgetSpendingRatio: 0.75, budgets: {}, ...makeSeed(), failedAttempts: 0, lockedUntil: 0,
  };
}

function useFinanceState() {
  const [s, setS] = useState<Persisted>(defaults);
  const [profiles, setProfiles] = useState<Persisted[]>([]);
  const profilesRef = useRef<Persisted[]>([]);
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(true);
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState<{ open: boolean; expense?: Expense | undefined; initialType?: TxType | undefined }>({ open: false });
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(true);

  const getBackendUrl = (override?: string) => {
    const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? (import.meta.env['VITE_APPS_SCRIPT_URL'] as string | undefined) : undefined;
    return (override || s.backendUrl || envUrl || '').trim();
  };

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PROFILES_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { activeId: string; profiles: Persisted[] };
        const list = saved.profiles.map(profile => {
          let loadedGoals = profile.goals;
          if (!loadedGoals || loadedGoals.length === 0) {
            try {
              const localGoals = JSON.parse(localStorage.getItem(`ledgerly.goals.${profile.profileId}`) || '[]');
              if (Array.isArray(localGoals) && localGoals.length > 0) loadedGoals = localGoals;
            } catch {}
          }
          return { ...defaults(), ...profile, goals: loadedGoals || [] };
        });
        const active = list.find(profile => profile.profileId === saved.activeId) ?? list[0];
        if (active) { setS(active); setProfiles(list); profilesRef.current = list; }
      } else {
        const legacy = localStorage.getItem(KEY);
        if (legacy) setS({ ...defaults(), ...JSON.parse(legacy), setupCompleted: false });
      }
    } catch { toast.error('Saved data could not be read. Please set up your profile.'); }
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off); setReady(true);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    if (!ready || !s.setupCompleted) return;
    const others = profilesRef.current.filter(profile => profile.profileId !== s.profileId);
    const list = [...others, s]; profilesRef.current = list; setProfiles(list);
    try { localStorage.setItem(PROFILES_KEY, JSON.stringify({ activeId: s.profileId, profiles: list })); localStorage.removeItem(KEY); }
    catch { toast.error('Storage full — try removing some receipts'); }
  }, [s, ready]);

  useEffect(() => {
    if (!ready) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', s.theme === 'dark' || (s.theme === 'system' && mq.matches));
    apply(); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [s.theme, ready]);

  // Sync snapshot to native Android Home Screen Widget
  useEffect(() => {
    if (!ready || !s.setupCompleted) return;
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    let spent = 0;
    for (const e of s.expenses) {
      const d = new Date(e.date);
      if (d.getFullYear() === y && d.getMonth() === m && e.type === 'expense') {
        spent += convert(e.amount, e.currency, s.currency);
      }
    }
    const b = computeBalances(s.expenses, (amt, cur) => convert(amt, cur, s.currency));
    const budgetPct = s.monthlyBudget > 0 ? `${Math.round((spent / s.monthlyBudget) * 100)}% of budget` : 'No budget set';
    const month = now.toLocaleDateString('en-US', { month: 'short' });

    void syncNativeWidget({
      spent: fmt(spent, s.currency),
      cash: fmt(b.cash, s.currency),
      account: fmt(b.account, s.currency),
      budgetPct,
      month,
    });
  }, [s.expenses, s.currency, s.monthlyBudget, ready, s.setupCompleted]);

  // Auto-sync: push pending changes to Google Sheets shortly after any change, on unlock, when back online, and every minute while pending.
  const syncRef = useRef<(u?: string, q?: boolean) => Promise<void>>(async () => {});
  const pending = s.expenses.some(e => !e.synced);
  useEffect(() => {
    if (!ready || locked || !online || !s.setupCompleted || !getBackendUrl()) return;
    const t = setTimeout(() => { void syncRef.current(undefined, true); }, pending ? 1500 : 300);
    const iv = pending ? setInterval(() => { void syncRef.current(undefined, true); }, 60_000) : undefined;
    return () => { clearTimeout(t); if (iv) clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, locked, online, s.setupCompleted, s.profileId, pending, s.expenses.length]);

  const set = (patch: Partial<Persisted>) => setS(previous => ({ ...previous, ...patch }));
  const recordFailure = () => {
    const failed = s.failedAttempts + 1;
    const ms = failed % MAX_ATTEMPTS === 0 ? lockoutMs(failed) : 0;
    set({ failedAttempts: failed, lockedUntil: ms ? Date.now() + ms : 0 });
    return ms ? 'locked' as const : 'wrong' as const;
  };
  const unlock = () => { setLocked(false); set({ failedAttempts: 0, lockedUntil: 0 }); };

  const actions = {
    set, unlock, lock: () => { setLocked(true); setDetailId(null); setFormOpen({ open: false }); },
    tryPin: (pin: string): 'ok' | 'wrong' | 'locked' => {
      if (Date.now() < s.lockedUntil) return 'locked';
      if (pin === s.pin) { unlock(); return 'ok'; }
      return recordFailure();
    },
    tryPassword: async (password: string): Promise<'ok' | 'wrong' | 'locked'> => {
      if (Date.now() < s.lockedUntil) return 'locked';
      if (s.passwordHash && await passwordDigest(password, s.passwordSalt) === s.passwordHash) { unlock(); return 'ok'; }
      return recordFailure();
    },
    beginProfile: () => setCreatingProfile(true), cancelProfile: () => setCreatingProfile(false),
    completeSetup: async (input: ProfileSetup) => {
      const error = validateSetup(input, profilesRef.current.filter(p => creatingProfile || p.profileId !== s.profileId).map(p => p.email));
      if (error) throw new Error(error);
      const credential = await createCredential(input.password);
      const next: Persisted = { ...(creatingProfile ? defaults() : s), ...credential,
        userName: input.name.trim(), email: input.email.trim().toLowerCase(), currency: input.currency,
        theme: input.theme, pin: input.pin, biometric: input.biometric, setupCompleted: true,
        sheetName: input.sheetName.trim(), sheetConnected: Boolean(input.sheetName.trim() || s.backendUrl),
        ...(input.demoData ? makeSeed() : { expenses: [], subscriptions: [], splits: [], budgets: {} }),
        failedAttempts: 0, lockedUntil: 0 };
      setS(next); setCreatingProfile(false); setLocked(false); setDetailId(null); setFormOpen({ open: false });
    },
    switchProfile: (id: string) => {
      if (id === s.profileId) return;
      const target = profilesRef.current.find(p => p.profileId === id);
      if (!target) return;
      profilesRef.current = [...profilesRef.current.filter(p => p.profileId !== s.profileId), s];
      setS(target); setLocked(true); setCreatingProfile(false); setDetailId(null); setFormOpen({ open: false });
    },
    openDetail: (expense: Expense) => setDetailId(expense.id), closeDetail: () => setDetailId(null),
    openForm: (expense?: Expense, initialType?: TxType) => { setDetailId(null); setFormOpen({ open: true, expense, initialType }); },
    closeForm: () => setFormOpen({ open: false }),
    saveExpense: (x: Omit<Expense, 'id' | 'synced'> & { id?: string | undefined }) => {
      const id = x.id || uid();
      const expense: Expense = { ...x, id, synced: false };
      const isUpdate = Boolean(x.id && s.expenses.some(e => e.id === x.id));
      const isIncome = x.type === 'income' || (isUpdate && s.expenses.find(e => e.id === x.id)?.type === 'income');
      setS(p => {
        const nextExpenses = isUpdate ? p.expenses.map(e => e.id === x.id ? expense : e) : [expense, ...p.expenses];
        let nextBudget = p.monthlyBudget;
        if (p.autoBudget && isIncome) {
          const smart = calculateSmartBudget(nextExpenses, p.subscriptions, p.currency, p.budgetSpendingRatio ?? 0.75);
          if (smart.hasIncomeData && smart.recommendedBudget > 0) {
            nextBudget = smart.recommendedBudget;
          }
        }
        return {
          ...p,
          expenses: nextExpenses,
          monthlyBudget: nextBudget,
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveExpenseBackend(url, expense, s.profileId, isUpdate)
          .then(() => {
            setS(p => ({
              ...p,
              expenses: p.expenses.map(e => e.id === id ? { ...e, synced: true } : e)
            }));
          })
          .catch(err => console.warn('Backend saveExpense error:', err));
      }
    },
    deleteExpense: (id: string) => {
      const isIncome = s.expenses.find(e => e.id === id)?.type === 'income';
      setS(p => {
        const nextExpenses = p.expenses.filter(e => e.id !== id);
        let nextBudget = p.monthlyBudget;
        if (p.autoBudget && isIncome) {
          const smart = calculateSmartBudget(nextExpenses, p.subscriptions, p.currency, p.budgetSpendingRatio ?? 0.75);
          if (smart.hasIncomeData && smart.recommendedBudget > 0) {
            nextBudget = smart.recommendedBudget;
          }
        }
        return {
          ...p,
          expenses: nextExpenses,
          monthlyBudget: nextBudget,
          splits: p.splits.map(sp => sp.expenseId === id ? { ...sp, expenseId: undefined } : sp),
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteExpenseBackend(url, id, s.profileId).catch(err => console.warn('Backend deleteExpense error:', err));
      }
    },
    restoreExpense: (x: Expense) => {
      setS(p => ({ ...p, expenses: [x, ...p.expenses] }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveExpenseBackend(url, x, s.profileId, false).catch(err => console.warn('Backend restoreExpense error:', err));
      }
    },
    saveSub: (x: Omit<Subscription, 'id'> & { id?: string | undefined }) => {
      const sub: Subscription = { ...x, id: x.id || uid() };
      setS(p => ({ ...p, subscriptions: x.id ? p.subscriptions.map(v => v.id === x.id ? sub : v) : [...p.subscriptions, sub] }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveRecurringBackend(url, sub, s.profileId).catch(err => console.warn('Backend saveRecurring error:', err));
      }
    },
    deleteSub: (id: string) => {
      setS(p => ({ ...p, subscriptions: p.subscriptions.filter(v => v.id !== id) }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteRecurringBackend(url, id, s.profileId).catch(err => console.warn('Backend deleteRecurring error:', err));
      }
    },
    renewSub: (id: string) => {
      const sub = s.subscriptions.find(v => v.id === id); if (!sub) return null;
      const prevDue = sub.nextDue;
      const nextDue = advanceDue(sub.nextDue, sub.frequency);
      const updatedSub = { ...sub, nextDue };
      const exp: Expense = { id: uid(), title: `${sub.name} renewal`, note: `Auto-logged ${sub.frequency} subscription`, amount: sub.amount, currency: s.currency, category: sub.category, date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card', synced: false };
      setS(p => ({ ...p, expenses: [exp, ...p.expenses], subscriptions: p.subscriptions.map(v => v.id === id ? updatedSub : v) }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveRecurringBackend(url, updatedSub, s.profileId).catch(err => console.warn('Backend renewSub error:', err));
        saveExpenseBackend(url, exp, s.profileId, false).catch(err => console.warn('Backend renewSub expense error:', err));
      }
      return { subId: id, previousDue: prevDue, expenseId: exp.id, subName: sub.name };
    },
    undoRenewSub: (subId: string, previousDue: string, expenseId: string) => {
      setS(p => ({
        ...p,
        expenses: p.expenses.filter(e => e.id !== expenseId),
        subscriptions: p.subscriptions.map(v => v.id === subId ? { ...v, nextDue: previousDue } : v),
      }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteExpenseBackend(url, expenseId, s.profileId).catch(err => console.warn('Backend undoRenewSub error:', err));
        const sub = s.subscriptions.find(v => v.id === subId);
        if (sub) {
          saveRecurringBackend(url, { ...sub, nextDue: previousDue }, s.profileId).catch(err => console.warn('Backend undoRenewSub error:', err));
        }
      }
    },
    addSplit: (x: Omit<Split, 'id' | 'settled'>) => {
      const split: Split = { ...x, id: uid(), settled: false };
      setS(p => ({ ...p, splits: [split, ...p.splits] }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveSplitBackend(url, split, s.profileId).catch(err => console.warn('Backend saveSplit error:', err));
      }
    },
    toggleSplit: (id: string) => {
      const target = s.splits.find(v => v.id === id);
      if (!target) return;
      const nextSettled = !target.settled;
      setS(p => ({ ...p, splits: p.splits.map(v => v.id === id ? { ...v, settled: nextSettled } : v) }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        settleSplitBackend(url, id, nextSettled, s.profileId).catch(err => console.warn('Backend settleSplit error:', err));
      }
    },
    deleteSplit: (id: string) => {
      setS(p => ({ ...p, splits: removeSplit(p.splits, id) }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteSplitBackend(url, id, s.profileId).catch(err => console.warn('Backend deleteSplit error:', err));
      }
    },
    saveGoal: (x: Goal) => {
      setS(p => {
        const exists = p.goals.some(g => g.id === x.id);
        const nextGoals = exists ? p.goals.map(g => (g.id === x.id ? x : g)) : [...p.goals, x];
        return { ...p, goals: nextGoals };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveGoalBackend(url, x, s.profileId).catch(err => console.warn('Backend saveGoal error:', err));
      }
    },
    deleteGoal: (id: string) => {
      setS(p => ({ ...p, goals: p.goals.filter(g => g.id !== id) }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteGoalBackend(url, id, s.profileId).catch(err => console.warn('Backend deleteGoal error:', err));
      }
    },
    applySmartBudget: (customRatio?: number): SmartBudgetResult => {
      const ratio = customRatio ?? s.budgetSpendingRatio ?? 0.75;
      const res = calculateSmartBudget(s.expenses, s.subscriptions, s.currency, ratio);
      if (res.hasIncomeData && res.recommendedBudget > 0) {
        setS(p => ({
          ...p,
          monthlyBudget: res.recommendedBudget,
          budgetSpendingRatio: ratio,
          autoBudget: true,
        }));
        const url = getBackendUrl();
        if (url && typeof navigator !== 'undefined' && navigator.onLine) {
          syncUserBackend(url, {
            user_id: s.profileId,
            monthlyBudget: res.recommendedBudget,
          }).catch(err => console.warn('Backend syncUser error:', err));
        }
      }
      return res;
    },
    setAutoBudget: (auto: boolean) => setS(p => ({ ...p, autoBudget: auto })),
    setBudgetSpendingRatio: (ratio: number) => {
      setS(p => {
        let nextBudget = p.monthlyBudget;
        if (p.autoBudget) {
          const smart = calculateSmartBudget(p.expenses, p.subscriptions, p.currency, ratio);
          if (smart.hasIncomeData && smart.recommendedBudget > 0) {
            nextBudget = smart.recommendedBudget;
          }
        }
        return { ...p, budgetSpendingRatio: ratio, monthlyBudget: nextBudget };
      });
    },
    saveBudget: (category: string, month: string, limitAmount: number) => {
      setS(p => ({ ...p, budgets: { ...p.budgets, [month]: { ...p.budgets[month], [category]: limitAmount } } }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveBudgetBackend(url, { category, month, limit_amount: limitAmount, currency: s.currency }, s.profileId).catch(err => console.warn('Backend saveBudget error:', err));
      }
    },
    syncProfile: (patch: { name?: string; email?: string; currency?: string; pin?: string; biometric?: boolean; monthlyBudget?: number }) => {
      setS(p => ({ ...p, userName: patch.name ?? p.userName, email: patch.email ?? p.email, currency: patch.currency ?? p.currency, pin: patch.pin ?? p.pin, biometric: patch.biometric ?? p.biometric, monthlyBudget: patch.monthlyBudget ?? p.monthlyBudget }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        syncUserBackend(url, {
          user_id: s.profileId,
          name: patch.name ?? s.userName,
          email: patch.email ?? s.email,
          currency: patch.currency ?? s.currency,
          pin: patch.pin ?? s.pin ?? '',
          biometric: patch.biometric ?? s.biometric,
          monthlyBudget: patch.monthlyBudget ?? s.monthlyBudget,
        }).catch(err => console.warn('Backend syncUser error:', err));
      }
    },
    sync: async (customUrl?: string, quiet = false) => {
      if (syncing) return;
      setSyncing(true);
      const url = getBackendUrl(customUrl);

      if (url) {
        try {
          // Sync user info first
          await syncUserBackend(url, {
            user_id: s.profileId,
            email: s.email,
            name: s.userName,
            currency: s.currency,
            pin: s.pin ?? '',
            biometric: s.biometric,
            monthlyBudget: s.monthlyBudget,
          });

          // Sync unsynced expenses
          const unsynced = s.expenses.filter(e => !e.synced);
          if (unsynced.length > 0) {
            await batchSyncExpensesBackend(url, unsynced, s.profileId);
          }

          // Fetch all remote data
          const remote = await fetchAllBackendData(url, s.profileId);

          setS(prev => {
            const map = new Map<string, Expense>();
            prev.expenses.forEach(ex => map.set(ex.id, ex));
            remote.expenses.forEach(ex => map.set(ex.id, ex));
            const mergedExpenses = Array.from(map.values()).map(ex => ({ ...ex, synced: true }));

            const subMap = new Map<string, Subscription>();
            prev.subscriptions.forEach(sub => subMap.set(sub.id, sub));
            remote.subscriptions.forEach(sub => subMap.set(sub.id, sub));
            const mergedSubs = Array.from(subMap.values());

            const splitMap = new Map<string, Split>();
            prev.splits.forEach(sp => splitMap.set(sp.id, sp));
            remote.splits.forEach(sp => splitMap.set(sp.id, sp));
            const mergedSplits = Array.from(splitMap.values());

            const goalMap = new Map<string, Goal>();
            prev.goals.forEach(g => goalMap.set(g.id, g));
            (remote.goals || []).forEach(g => goalMap.set(g.id, g));
            const mergedGoals = Array.from(goalMap.values());

            const mergedBudgets = { ...prev.budgets, ...remote.budgets };

            // Push local-only items created while offline to remote
            const remoteGoalIds = new Set((remote.goals || []).map(g => g.id));
            const localOnlyGoals = prev.goals.filter(g => !remoteGoalIds.has(g.id));
            for (const g of localOnlyGoals) {
              saveGoalBackend(url, g, s.profileId).catch(err => console.warn('Sync local goal error:', err));
            }

            const remoteSubIds = new Set((remote.subscriptions || []).map(sub => sub.id));
            const localOnlySubs = prev.subscriptions.filter(sub => !remoteSubIds.has(sub.id));
            for (const sub of localOnlySubs) {
              saveRecurringBackend(url, sub, s.profileId).catch(err => console.warn('Sync local sub error:', err));
            }

            const remoteSplitIds = new Set((remote.splits || []).map(sp => sp.id));
            const localOnlySplits = prev.splits.filter(sp => !remoteSplitIds.has(sp.id));
            for (const sp of localOnlySplits) {
              saveSplitBackend(url, sp, s.profileId).catch(err => console.warn('Sync local split error:', err));
            }

            return {
              ...prev,
              expenses: mergedExpenses,
              subscriptions: mergedSubs,
              splits: mergedSplits,
              goals: mergedGoals,
              budgets: mergedBudgets,
              monthlyBudget: remote.monthlyBudget || prev.monthlyBudget,
              lastSync: new Date().toISOString(),
              sheetConnected: true,
            };
          });

          setSyncing(false);
          if (!quiet) toast.success('Synced with Google Sheets backend!');
          return;
        } catch (err) {
          console.error('Google Apps Script sync error:', err);
          if (!quiet) toast.error('Sync failed — saved on phone, will retry automatically');
          setSyncing(false);
          return;
        }
      }

      await new Promise(resolve => setTimeout(resolve, 300));
      setS(prev => ({
        ...prev,
        expenses: prev.expenses.map(e => ({ ...e, synced: true })),
        lastSync: new Date().toISOString(),
      }));
      setSyncing(false);
      if (!quiet) toast.success(url ? 'Local state updated' : 'Local sync complete — data saved on device');
    },
    reset: () => {
      localStorage.removeItem(KEY); localStorage.removeItem(PROFILES_KEY); profilesRef.current = [];
      setProfiles([]); setS(defaults()); setLocked(true); setCreatingProfile(false); setDetailId(null); setFormOpen({ open: false });
    },
    exportBackup: () => {
      const data = {
        version: 1,
        exportedAt: new Date().toISOString(),
        appName: 'Ledgerly',
        activeId: s.profileId,
        profiles: profilesRef.current.length > 0 ? profilesRef.current : [s],
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ledgerly-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    },
    restoreBackup: (input: string | object): boolean => {
      try {
        const backup = typeof input === 'string' ? JSON.parse(input) : input;
        if (!backup || typeof backup !== 'object') return false;
        let list: Persisted[] = [];
        let activeId = '';
        if (Array.isArray(backup.profiles) && backup.profiles.length > 0) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          list = backup.profiles.map((p: any) => ({ ...defaults(), ...p }));
          activeId = backup.activeId || list[0]?.profileId || '';
        } else if (Array.isArray(backup.expenses)) {
          const single = { ...defaults(), ...backup };
          list = [single];
          activeId = single.profileId;
        } else {
          return false;
        }
        const active = list.find(p => p.profileId === activeId) ?? list[0];
        if (!active) return false;
        localStorage.setItem(PROFILES_KEY, JSON.stringify({ activeId: active.profileId, profiles: list }));
        profilesRef.current = list;
        setProfiles(list);
        setS(active);
        setLocked(false);
        setCreatingProfile(false);
        setDetailId(null);
        setFormOpen({ open: false });
        return true;
      } catch (err) {
        console.error('Failed to restore backup:', err);
        return false;
      }
    },
    restoreFromBackend: async (customUrl?: string, identifier?: string): Promise<{ success: boolean; name: string }> => {
      const url = getBackendUrl(customUrl);
      if (!url) throw new Error('Please provide a Google Apps Script Web App URL');
      const id = (identifier || '').trim() || 'default_user';
      const remote = await fetchAllBackendData(url, id);

      const hasData = (remote.expenses && remote.expenses.length > 0) ||
        (remote.subscriptions && remote.subscriptions.length > 0) ||
        (remote.splits && remote.splits.length > 0) ||
        (remote.goals && remote.goals.length > 0) ||
        Boolean(remote.user);

      if (!hasData) {
        throw new Error('No profile or records found in this Google Sheet');
      }

      const remoteUser = remote.user;
      const userName = remoteUser?.name || 'User';
      const userEmail = remoteUser?.email || (identifier && identifier.includes('@') ? identifier.trim() : 'user@example.com');
      const currency = remoteUser?.default_currency || 'USD';
      const pin = remoteUser?.pin_hash || '1234';
      const biometric = Boolean(remoteUser?.biometrics_enabled);
      const monthlyBudget = remote.monthlyBudget || remoteUser?.monthly_budget || 3000;
      const profileId = remoteUser?.id || uid();

      const restored: Persisted = {
        ...defaults(),
        profileId,
        userName,
        email: userEmail,
        currency,
        pin,
        biometric,
        monthlyBudget,
        expenses: remote.expenses,
        subscriptions: remote.subscriptions,
        splits: remote.splits,
        goals: remote.goals || [],
        budgets: remote.budgets,
        sheetConnected: true,
        sheetName: 'Google Sheets · Cloud Backup',
        backendUrl: url,
        setupCompleted: true,
        lastSync: new Date().toISOString(),
        failedAttempts: 0,
        lockedUntil: 0,
      };

      const others = profilesRef.current.filter(p => p.profileId !== profileId && p.email.toLowerCase() !== userEmail.toLowerCase());
      const list = [...others, restored];
      profilesRef.current = list;
      setProfiles(list);
      setS(restored);
      try {
        localStorage.setItem(PROFILES_KEY, JSON.stringify({ activeId: restored.profileId, profiles: list }));
        localStorage.removeItem(KEY);
      } catch (e) {
        console.warn('Could not save restored profile to localStorage', e);
      }
      setLocked(false);
      setCreatingProfile(false);
      setDetailId(null);
      setFormOpen({ open: false });
      return { success: true, name: userName };
    },
  };
  syncRef.current = actions.sync;
  return { ...s, ready, locked, formOpen, detailId, syncing, online, creatingProfile,
    profiles: profiles.map(p => ({ id: p.profileId, name: p.userName, email: p.email })), ...actions };
}

type Ctx = ReturnType<typeof useFinanceState>;
const FinanceCtx = createContext<Ctx | null>(null);
export function FinanceProvider({ children }: { children: ReactNode }) { const v = useFinanceState(); return <FinanceCtx.Provider value={v}>{children}</FinanceCtx.Provider>; }
export function useFinance() { const c = useContext(FinanceCtx); if (!c) throw new Error('useFinance outside provider'); return c; }
export const haptic = (ms: number | number[] = 10) => { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } };
export function useMonthStats(month: Date) {
  const f = useFinance();
  return useMemo(() => ({ inMonth: f.expenses.filter(e => { const d = new Date(e.date); return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth(); }) }), [f.expenses, month]);
}
