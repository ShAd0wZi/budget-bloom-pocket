import { createContext, useContext, useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import { toast } from 'sonner';
import { makeSeed, uid, advanceDue, lockoutMs, MAX_ATTEMPTS, type Expense, type Subscription, type Split } from './data';
import { createCredential, passwordDigest, validateSetup, removeSplit, type ProfileSetup } from './profiles';
import {
  fetchAllBackendData,
  saveExpenseBackend,
  deleteExpenseBackend,
  batchSyncExpensesBackend,
  saveBudgetBackend,
  saveRecurringBackend,
  deleteRecurringBackend,
  saveSplitBackend,
  settleSplitBackend,
  deleteSplitBackend,
  syncUserBackend,
} from './api';

export type Theme = 'dark' | 'light' | 'system';
export type Persisted = {
  profileId: string; setupCompleted: boolean; passwordHash: string; passwordSalt: string;
  userName: string; email: string; currency: string; theme: Theme; pin: string | null;
  biometric: boolean; budgetAlerts: boolean; sheetConnected: boolean; sheetName: string;
  backendUrl: string; lastSync: string | null; monthlyBudget: number;
  budgets: Record<string, Record<string, number>>; expenses: Expense[];
  subscriptions: Subscription[]; splits: Split[]; failedAttempts: number; lockedUntil: number;
};
const KEY = 'ledgerly-v1';
const PROFILES_KEY = 'ledgerly-profiles-v2';

function getEnvBackendUrl(): string {
  try {
    return (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_APPS_SCRIPT_URL) || '';
  } catch {
    return '';
  }
}

function defaults(): Persisted {
  const envUrl = getEnvBackendUrl();
  return {
    profileId: uid(), setupCompleted: false, passwordHash: '', passwordSalt: '', userName: 'User',
    email: 'user@example.com', currency: 'USD', theme: 'dark', pin: '1234', biometric: false,
    budgetAlerts: true, sheetConnected: Boolean(envUrl), sheetName: envUrl ? 'Google Sheet' : '',
    backendUrl: envUrl, lastSync: null,
    monthlyBudget: 3000, budgets: {}, ...makeSeed(), failedAttempts: 0, lockedUntil: 0,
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
  const [formOpen, setFormOpen] = useState<{ open: boolean; expense?: Expense | undefined }>({ open: false });
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PROFILES_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { activeId: string; profiles: Persisted[] };
        const list = saved.profiles.map(profile => ({
          ...defaults(),
          ...profile,
          backendUrl: profile.backendUrl || defaults().backendUrl,
        }));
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
      const envUrl = getEnvBackendUrl();
      const backendUrl = s.backendUrl || envUrl;
      const next: Persisted = { ...(creatingProfile ? defaults() : s), ...credential,
        userName: input.name.trim(), email: input.email.trim().toLowerCase(), currency: input.currency,
        theme: input.theme, pin: input.pin, biometric: input.biometric, setupCompleted: true,
        sheetName: input.sheetName.trim() || (backendUrl ? 'Google Sheet' : ''),
        sheetConnected: Boolean(input.sheetName.trim() || backendUrl),
        backendUrl,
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
    openForm: (expense?: Expense) => { setDetailId(null); setFormOpen({ open: true, expense }); },
    closeForm: () => setFormOpen({ open: false }),
    saveExpense: (x: Omit<Expense, 'id' | 'synced'> & { id?: string | undefined }) => {
      const id = x.id || uid();
      const expense: Expense = { ...x, id, synced: false };
      let isUpdate = false;
      setS(p => {
        isUpdate = Boolean(x.id && p.expenses.some(e => e.id === x.id));
        return {
          ...p,
          expenses: isUpdate ? p.expenses.map(e => e.id === x.id ? expense : e) : [expense, ...p.expenses]
        };
      });
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        saveExpenseBackend(url, expense, s.email || s.profileId, isUpdate)
          .then(() => setS(p => ({ ...p, expenses: p.expenses.map(e => e.id === expense.id ? { ...e, synced: true } : e) })))
          .catch(err => console.error("Failed to sync expense to backend:", err));
      }
    },
    deleteExpense: (id: string) => {
      setS(p => ({ ...p, expenses: p.expenses.filter(e => e.id !== id), splits: p.splits.map(sp => sp.expenseId === id ? { ...sp, expenseId: undefined } : sp) }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        deleteExpenseBackend(url, id, s.email || s.profileId)
          .catch(err => console.error("Failed to delete expense from backend:", err));
      }
    },
    restoreExpense: (x: Expense) => {
      setS(p => ({ ...p, expenses: [x, ...p.expenses] }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        saveExpenseBackend(url, x, s.email || s.profileId, false)
          .then(() => setS(p => ({ ...p, expenses: p.expenses.map(e => e.id === x.id ? { ...e, synced: true } : e) })))
          .catch(err => console.error("Failed to restore expense to backend:", err));
      }
    },
    saveSub: (x: Omit<Subscription, 'id'> & { id?: string | undefined }) => {
      const sub: Subscription = { ...x, id: x.id || uid() };
      setS(p => ({ ...p, subscriptions: x.id ? p.subscriptions.map(v => v.id === x.id ? sub : v) : [...p.subscriptions, sub] }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        saveRecurringBackend(url, sub, s.email || s.profileId)
          .catch(err => console.error("Failed to save recurring item to backend:", err));
      }
    },
    deleteSub: (id: string) => {
      setS(p => ({ ...p, subscriptions: p.subscriptions.filter(v => v.id !== id) }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        deleteRecurringBackend(url, id, s.email || s.profileId)
          .catch(err => console.error("Failed to delete recurring item from backend:", err));
      }
    },
    renewSub: (id: string) => {
      const sub = s.subscriptions.find(v => v.id === id); if (!sub) return;
      const nextDue = advanceDue(sub.nextDue, sub.frequency);
      const updatedSub = { ...sub, nextDue };
      const exp: Expense = { id: uid(), title: `${sub.name} renewal`, note: `Auto-logged ${sub.frequency} subscription`, amount: sub.amount, currency: s.currency, category: sub.category, date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card', synced: false };
      setS(p => ({ ...p, expenses: [exp, ...p.expenses], subscriptions: p.subscriptions.map(v => v.id === id ? updatedSub : v) }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        saveExpenseBackend(url, exp, s.email || s.profileId, false)
          .then(() => setS(p => ({ ...p, expenses: p.expenses.map(e => e.id === exp.id ? { ...e, synced: true } : e) })))
          .catch(err => console.error("Failed to save renewal expense to backend:", err));
        saveRecurringBackend(url, updatedSub, s.email || s.profileId)
          .catch(err => console.error("Failed to update recurring subscription on backend:", err));
      }
    },
    addSplit: (x: Omit<Split, 'id' | 'settled'>) => {
      const split: Split = { ...x, id: uid(), settled: false };
      setS(p => ({ ...p, splits: [split, ...p.splits] }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        saveSplitBackend(url, split, s.email || s.profileId)
          .catch(err => console.error("Failed to save split to backend:", err));
      }
    },
    toggleSplit: (id: string) => {
      const target = s.splits.find(v => v.id === id);
      if (!target) return;
      const nextSettled = !target.settled;
      setS(p => ({ ...p, splits: p.splits.map(v => v.id === id ? { ...v, settled: nextSettled } : v) }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        settleSplitBackend(url, id, nextSettled, s.email || s.profileId)
          .catch(err => console.error("Failed to update split on backend:", err));
      }
    },
    deleteSplit: (id: string) => {
      setS(p => ({ ...p, splits: removeSplit(p.splits, id) }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        deleteSplitBackend(url, id, s.email || s.profileId)
          .catch(err => console.error("Failed to delete split from backend:", err));
      }
    },
    saveBudget: (category: string, month: string, limitAmount: number) => {
      setS(p => ({ ...p, budgets: { ...p.budgets, [month]: { ...p.budgets[month], [category]: limitAmount } } }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        saveBudgetBackend(url, { category, month, limit_amount: limitAmount, currency: s.currency }, s.email || s.profileId)
          .catch(err => console.error("Failed to save budget to backend:", err));
      }
    },
    syncProfile: (patch: { name?: string; email?: string; currency?: string; pin?: string; biometric?: boolean; monthlyBudget?: number }) => {
      setS(p => ({ ...p, userName: patch.name ?? p.userName, email: patch.email ?? p.email, currency: patch.currency ?? p.currency, pin: patch.pin ?? p.pin, biometric: patch.biometric ?? p.biometric, monthlyBudget: patch.monthlyBudget ?? p.monthlyBudget }));
      const url = s.backendUrl || getEnvBackendUrl();
      if (url && navigator.onLine) {
        syncUserBackend(url, {
          id: patch.email ?? s.email,
          email: patch.email ?? s.email,
          name: patch.name ?? s.userName,
          default_currency: patch.currency ?? s.currency,
          pin_hash: patch.pin ?? s.pin ?? '',
          biometrics_enabled: patch.biometric ?? s.biometric,
          monthly_budget: patch.monthlyBudget ?? s.monthlyBudget,
        }).catch(err => console.error("Failed to sync profile to backend:", err));
      }
    },
    sync: async (customUrl?: string, quiet = false) => {
      const url = customUrl || s.backendUrl || getEnvBackendUrl();
      if (!url) {
        if (!quiet) toast.error('No Google Apps Script URL connected. Please connect in Settings.');
        return;
      }
      if (!navigator.onLine) {
        if (!quiet) toast.error("You're offline. Changes are saved on this device.");
        return;
      }
      if (syncing) return;
      setSyncing(true);
      try {
        const userId = s.email || s.profileId || 'default_user';
        const unsyncedExpenses = s.expenses.filter(e => !e.synced);
        if (unsyncedExpenses.length > 0) {
          await batchSyncExpensesBackend(url, unsyncedExpenses, userId);
        }
        const backendData = await fetchAllBackendData(url, userId);
        setS(prev => {
          const syncedMap = new Map(backendData.expenses.map(e => [e.id, e]));
          const localUnsynced = prev.expenses.filter(e => !e.synced && !syncedMap.has(e.id));
          const mergedExpenses = [...backendData.expenses, ...localUnsynced];
          const mergedBudgets = { ...prev.budgets, ...backendData.budgets };

          return {
            ...prev,
            expenses: mergedExpenses,
            subscriptions: backendData.subscriptions.length > 0 ? backendData.subscriptions : prev.subscriptions,
            splits: backendData.splits.length > 0 ? backendData.splits : prev.splits,
            budgets: mergedBudgets,
            monthlyBudget: backendData.monthlyBudget || prev.monthlyBudget,
            backendUrl: url,
            sheetConnected: true,
            lastSync: new Date().toISOString(),
          };
        });
        if (!quiet) toast.success('Successfully synced with Google Sheets');
      } catch (err: unknown) {
        if (!quiet) {
          toast.error(err instanceof Error ? err.message : 'Sync failed');
        }
      } finally {
        setSyncing(false);
      }
    },
    reset: () => {
      localStorage.removeItem(KEY); localStorage.removeItem(PROFILES_KEY); profilesRef.current = [];
      setProfiles([]); setS(defaults()); setLocked(true); setCreatingProfile(false); setDetailId(null); setFormOpen({ open: false });
    },
  };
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
