import { createContext, useContext, useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import { format, isValid } from 'date-fns';
import { toast } from 'sonner';
import { calculateSmartBudget, type SmartBudgetResult } from './smartBudget';
import {
  makeSeed, makeDemoData, uid, isCorruptedId, advanceDue, lockoutMs, MAX_ATTEMPTS, convert, fmt, getCategory, monthKey,
  type CategoryId, type Expense, type Subscription, type Split, type Goal, type TxType,
} from './data';
import { findDuplicateGroups, isMeaningfulRuleKey, normalizeRuleKey } from './analytics';
import { syncNativeWidget } from './widget';
import { createWidgetData } from './widget-data';
import { useToday } from './use-today';
import {
  createCredential, createPinCredential, parseRemotePinHash, passwordDigest,
  removeSplit, validateSetup, verifyPinCredential, type ProfileSetup,
} from './profiles';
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
export type DeletedIds = {
  expenses: string[];
  subscriptions: string[];
  splits: string[];
  goals: string[];
};
export type DeletedEntry =
  | { kind: 'expense'; deletedAt: string; item: Expense }
  | { kind: 'subscription'; deletedAt: string; item: Subscription }
  | { kind: 'split'; deletedAt: string; item: Split }
  | { kind: 'goal'; deletedAt: string; item: Goal };
export type Persisted = {
  profileId: string; setupCompleted: boolean; passwordHash: string; passwordSalt: string;
  userName: string; email: string; currency: string; theme: Theme;
  pin: string | null; pinHash: string; pinSalt: string;
  biometric: boolean; budgetAlerts: boolean; lowBalance: number; glancePill: boolean;
  hapticsEnabled: boolean; reduceMotion: boolean;
  dismissedTips: string[];
  sheetConnected: boolean; sheetName: string;
  backendUrl: string; lastSync: string | null; monthlyBudget: number; autoBudget: boolean; budgetSpendingRatio: number;
  budgets: Record<string, Record<string, number>>; expenses: Expense[];
  subscriptions: Subscription[]; splits: Split[]; goals: Goal[];
  deletedIds?: DeletedIds | undefined;
  recentlyDeleted?: DeletedEntry[] | undefined;
  lastCategory?: CategoryId | undefined;
  lastPaymentMethod?: string | undefined;
  categoryRules?: Record<string, CategoryId> | undefined;
  failedAttempts: number; lockedUntil: number;
};
const KEY = 'ledgerly-v1';
const PROFILES_KEY = 'ledgerly-profiles-v2';
const STORAGE_LIMIT_BYTES = 4_500_000;
let hapticsEnabledRef = true;

const emptyDeleted = (): DeletedIds => ({ expenses: [], subscriptions: [], splits: [], goals: [] });

function pushDeleted(list: DeletedEntry[] | undefined, entry: DeletedEntry): DeletedEntry[] {
  const prev = Array.isArray(list) ? list : [];
  return [entry, ...prev].slice(0, 25);
}

function normalizeDeleted(d?: Partial<DeletedIds>): DeletedIds {
  return {
    expenses: Array.isArray(d?.expenses) ? d.expenses : [],
    subscriptions: Array.isArray(d?.subscriptions) ? d.subscriptions : [],
    splits: Array.isArray(d?.splits) ? d.splits : [],
    goals: Array.isArray(d?.goals) ? d.goals : [],
  };
}

function addUnique(list: string[], id: string) {
  return list.includes(id) ? list : [...list, id];
}

function defaults(): Persisted {
  const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? (import.meta.env['VITE_APPS_SCRIPT_URL'] as string | undefined) : undefined;
  const initialBackendUrl = (envUrl || '').trim();
  return {
    profileId: uid(), setupCompleted: false, passwordHash: '', passwordSalt: '', userName: 'User',
    email: '', currency: 'USD', theme: 'dark', pin: null, pinHash: '', pinSalt: '', biometric: false,
    budgetAlerts: true, lowBalance: 0, glancePill: true, hapticsEnabled: true, reduceMotion: false,
    dismissedTips: [],
    sheetConnected: Boolean(initialBackendUrl), sheetName: initialBackendUrl ? 'Google Sheets · Code.gs' : '',
    backendUrl: initialBackendUrl, lastSync: null,
    monthlyBudget: 3000, autoBudget: true, budgetSpendingRatio: 0.75, budgets: {}, ...makeSeed(),
    deletedIds: emptyDeleted(), recentlyDeleted: [], categoryRules: {},
    failedAttempts: 0, lockedUntil: 0,
  };
}

function checkAndNotifyBudgetAlerts(prev: Persisted, nextExpenses: Expense[], saved: Expense, isUpdate: boolean) {
  if (!prev.budgetAlerts || saved.type !== 'expense') return;
  const expDate = new Date(saved.date);
  const now = new Date();
  if (!isValid(expDate) || monthKey(expDate) !== monthKey(now)) return;

  const targetMonth = monthKey(now);
  const sumMonth = (list: Expense[], catFilter?: string) =>
    list.reduce((total, item) => {
      if (item.type !== 'expense') return total;
      if (catFilter && item.category !== catFilter) return total;
      const d = new Date(item.date);
      if (!isValid(d) || monthKey(d) !== targetMonth) return total;
      return total + convert(item.amount, item.currency, prev.currency);
    }, 0);

  const catLimit = prev.budgets[targetMonth]?.[saved.category] ?? 0;
  if (catLimit > 0) {
    const prevCat = sumMonth(prev.expenses, saved.category);
    const nextCat = sumMonth(nextExpenses, saved.category);
    if (nextCat > prevCat) {
      const catLabel = getCategory(saved.category).label;
      if (prevCat <= catLimit && nextCat > catLimit) {
        toast.warning(`${catLabel} budget exceeded (${fmt(nextCat, prev.currency)} / ${fmt(catLimit, prev.currency)})`);
      } else if (prevCat < catLimit * 0.8 && nextCat >= catLimit * 0.8 && (!isUpdate || prevCat < catLimit)) {
        toast.warning(`${catLabel} reached ${Math.round((nextCat / catLimit) * 100)}% of budget`);
      }
    }
  }

  if (prev.monthlyBudget > 0) {
    const prevMonth = sumMonth(prev.expenses);
    const nextMonth = sumMonth(nextExpenses);
    if (nextMonth > prevMonth) {
      if (prevMonth <= prev.monthlyBudget && nextMonth > prev.monthlyBudget) {
        toast.warning(`Monthly budget exceeded (${fmt(nextMonth, prev.currency)} / ${fmt(prev.monthlyBudget, prev.currency)})`);
      } else if (prevMonth < prev.monthlyBudget * 0.8 && nextMonth >= prev.monthlyBudget * 0.8) {
        toast.warning(`Used ${Math.round((nextMonth / prev.monthlyBudget) * 100)}% of monthly budget`);
      }
    }
  }
}

function useFinanceState() {
  const [s, setS] = useState<Persisted>(defaults);
  const stateRef = useRef(s);
  stateRef.current = s;
  const [profiles, setProfiles] = useState<Persisted[]>([]);
  const profilesRef = useRef<Persisted[]>([]);
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(true);
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState<{ open: boolean; expense?: Expense | undefined; initialType?: TxType | undefined; initialCategory?: CategoryId | undefined }>({ open: false });
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [online, setOnline] = useState(true);
  const [storageBytes, setStorageBytes] = useState(0);
  const today = useToday();
  const todayKey = format(today, 'yyyy-MM-dd');
  const [selectedMonth, setSelectedMonth] = useState<Date>(() => new Date());
  const prevTodayMonthRef = useRef(format(today, 'yyyy-MM'));

  useEffect(() => {
    const nextMonthKey = format(today, 'yyyy-MM');
    if (nextMonthKey !== prevTodayMonthRef.current) {
      const previousKey = prevTodayMonthRef.current;
      prevTodayMonthRef.current = nextMonthKey;
      setSelectedMonth((m) => (format(m, 'yyyy-MM') === previousKey ? today : m));
    }
  }, [today]);

  const shiftSelectedMonth = (delta: number) => {
    setSelectedMonth((m) => {
      const next = new Date(m.getFullYear(), m.getMonth() + delta, 1);
      const maxMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      return next > maxMonth ? maxMonth : next;
    });
  };

  const getBackendUrl = (override?: string) => {
    const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? (import.meta.env['VITE_APPS_SCRIPT_URL'] as string | undefined) : undefined;
    return (override || stateRef.current.backendUrl || envUrl || '').trim();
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
            } catch { /* ignore invalid legacy key */ }
          }
          return {
            ...defaults(),
            ...profile,
            goals: loadedGoals || [],
            deletedIds: normalizeDeleted(profile.deletedIds),
            recentlyDeleted: Array.isArray(profile.recentlyDeleted) ? profile.recentlyDeleted : [],
            dismissedTips: Array.isArray(profile.dismissedTips) ? profile.dismissedTips : [],
          };
        });
        const active = list.find(profile => profile.profileId === saved.activeId) ?? list[0];
        if (active) {
          setS(active);
          stateRef.current = active;
          setProfiles(list);
          profilesRef.current = list;
          const hasLock = Boolean(active.pinHash || active.pin || active.passwordHash);
          setLocked(hasLock);
        }
        setStorageBytes(raw.length * 2);
      } else {
        const legacy = localStorage.getItem(KEY);
        if (legacy) {
          const parsed = { ...defaults(), ...JSON.parse(legacy), setupCompleted: false };
          setS(parsed);
          stateRef.current = parsed;
        }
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
    try {
      const serialized = JSON.stringify({ activeId: s.profileId, profiles: list });
      localStorage.setItem(PROFILES_KEY, serialized);
      localStorage.removeItem(KEY);
      setStorageBytes(serialized.length * 2);
    } catch {
      toast.error('Device storage is full — export a JSON backup or remove old receipt photos.');
    }
  }, [s, ready]);

  useEffect(() => {
    if (!ready) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', s.theme === 'dark' || (s.theme === 'system' && mq.matches));
    apply(); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [s.theme, ready]);

  useEffect(() => {
    hapticsEnabledRef = s.hapticsEnabled ?? true;
  }, [s.hapticsEnabled]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('reduce-motion', Boolean(s.reduceMotion));
  }, [s.reduceMotion]);

  // Sync snapshot to native Android Home Screen Widget (updates on data change, resume, and midnight day change)
  useEffect(() => {
    if (!ready || !s.setupCompleted) return;
    const update = () => void syncNativeWidget(createWidgetData(
      s.expenses, s.currency, s.monthlyBudget, s.lowBalance, s.autoBudget, s.budgetSpendingRatio, new Date(),
    ));
    update();
    const onVisible = () => { if (document.visibilityState === 'visible') update(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', update);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', update);
    };
  }, [s.expenses, s.currency, s.monthlyBudget, s.lowBalance, s.autoBudget, s.budgetSpendingRatio, ready, s.setupCompleted, todayKey]);

  // Auto-sync: push pending changes to Google Sheets shortly after any change, on unlock, when back online, and every minute while pending.
  const syncRef = useRef<(u?: string, q?: boolean) => Promise<void>>(async () => {});
  const del = s.deletedIds;
  const hasDeletes = Boolean(del && (del.expenses.length || del.subscriptions.length || del.splits.length || del.goals.length));
  const pending = s.expenses.some(e => !e.synced) || hasDeletes;
  useEffect(() => {
    if (!ready || locked || !online || !s.setupCompleted || !getBackendUrl()) return;
    const t = setTimeout(() => { void syncRef.current(undefined, true); }, pending ? 1500 : 300);
    const iv = pending ? setInterval(() => { void syncRef.current(undefined, true); }, 60_000) : undefined;
    return () => { clearTimeout(t); if (iv) clearInterval(iv); };
  }, [ready, locked, online, s.setupCompleted, s.profileId, pending, s.expenses.length]);

  const set = (patch: Partial<Persisted>) => setS(previous => ({ ...previous, ...patch }));
  const recordFailure = () => {
    const failed = stateRef.current.failedAttempts + 1;
    const ms = failed % MAX_ATTEMPTS === 0 ? lockoutMs(failed) : 0;
    set({ failedAttempts: failed, lockedUntil: ms ? Date.now() + ms : 0 });
    return ms ? 'locked' as const : 'wrong' as const;
  };
  const unlock = () => { setLocked(false); set({ failedAttempts: 0, lockedUntil: 0 }); };

  const actions = {
    set, unlock, lock: () => { setLocked(true); setDetailId(null); setFormOpen({ open: false }); },
    tryPin: async (pin: string): Promise<'ok' | 'wrong' | 'locked'> => {
      const cur = stateRef.current;
      if (Date.now() < cur.lockedUntil) return 'locked';
      const valid = await verifyPinCredential(pin, cur.pinHash, cur.pinSalt, cur.pin);
      if (valid) {
        if (!cur.pinHash && cur.pin) {
          const hashed = await createPinCredential(pin);
          set({ pin: null, pinHash: hashed.pinHash, pinSalt: hashed.pinSalt });
        }
        unlock();
        return 'ok';
      }
      return recordFailure();
    },
    tryPassword: async (password: string): Promise<'ok' | 'wrong' | 'locked'> => {
      const cur = stateRef.current;
      if (Date.now() < cur.lockedUntil) return 'locked';
      if (cur.passwordHash && await passwordDigest(password, cur.passwordSalt) === cur.passwordHash) { unlock(); return 'ok'; }
      return recordFailure();
    },
    changePin: async (currentSecret: string, newPin: string | null): Promise<{ ok: boolean; error?: string }> => {
      const cur = stateRef.current;
      const hasCurrentPin = Boolean(cur.pinHash || cur.pin);
      if (hasCurrentPin) {
        const pinMatches = await verifyPinCredential(currentSecret, cur.pinHash, cur.pinSalt, cur.pin);
        const passMatches = Boolean(cur.passwordHash && await passwordDigest(currentSecret, cur.passwordSalt) === cur.passwordHash);
        if (!pinMatches && !passMatches) {
          return { ok: false, error: 'Current PIN or password is incorrect' };
        }
      }
      if (newPin !== null && !/^\d{4}$/.test(newPin)) {
        return { ok: false, error: 'Choose a 4-digit PIN' };
      }
      const cred = await createPinCredential(newPin);
      setS(p => ({
        ...p,
        pin: null,
        pinHash: cred.pinHash,
        pinSalt: cred.pinSalt,
        ...(newPin === null ? { biometric: false } : {}),
      }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        syncUserBackend(url, {
          user_id: cur.profileId,
          pin: cred.pinHash ? `${cred.pinSalt}:${cred.pinHash}` : '',
          ...(newPin === null ? { biometric: false } : {}),
        }).catch(err => console.warn('Backend changePin error:', err));
      }
      return { ok: true };
    },
    setRecoveryPassword: async (currentSecret: string, newPassword: string): Promise<{ ok: boolean; error?: string }> => {
      const cur = stateRef.current;
      const hasAnyLock = Boolean(cur.pinHash || cur.pin || cur.passwordHash);
      if (hasAnyLock) {
        const pinMatches = await verifyPinCredential(currentSecret, cur.pinHash, cur.pinSalt, cur.pin);
        const passMatches = Boolean(cur.passwordHash && await passwordDigest(currentSecret, cur.passwordSalt) === cur.passwordHash);
        if (!pinMatches && !passMatches) {
          return { ok: false, error: 'Current PIN or password is incorrect' };
        }
      }
      if (newPassword && newPassword.length < 8) {
        return { ok: false, error: 'Use at least 8 characters for the password' };
      }
      const cred = await createCredential(newPassword);
      setS(p => ({ ...p, ...cred }));
      return { ok: true };
    },
    resetPinWithPassword: async (password: string, newPin: string): Promise<{ ok: boolean; error?: string }> => {
      const cur = stateRef.current;
      if (!cur.passwordHash || await passwordDigest(password, cur.passwordSalt) !== cur.passwordHash) {
        return { ok: false, error: 'Incorrect password' };
      }
      if (!/^\d{4}$/.test(newPin)) {
        return { ok: false, error: 'Choose a 4-digit PIN' };
      }
      const cred = await createPinCredential(newPin);
      setS(p => ({
        ...p,
        pin: null,
        pinHash: cred.pinHash,
        pinSalt: cred.pinSalt,
        failedAttempts: 0,
        lockedUntil: 0,
      }));
      setLocked(false);
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        syncUserBackend(url, {
          user_id: cur.profileId,
          pin: `${cred.pinSalt}:${cred.pinHash}`,
        }).catch(err => console.warn('Backend resetPin error:', err));
      }
      return { ok: true };
    },
    beginProfile: () => setCreatingProfile(true), cancelProfile: () => setCreatingProfile(false),
    completeSetup: async (input: ProfileSetup) => {
      const cur = stateRef.current;
      const error = validateSetup(input, profilesRef.current.filter(p => creatingProfile || p.profileId !== cur.profileId).map(p => p.email));
      if (error) throw new Error(error);
      const credential = await createCredential(input.password);
      const pinCred = await createPinCredential(input.pin || null);
      const initialData = input.demoData
        ? makeDemoData(input.currency)
        : { ...makeSeed(), budgets: {} as Record<string, Record<string, number>>, monthlyBudget: 0 };
      const next: Persisted = {
        ...(creatingProfile ? defaults() : cur),
        ...credential,
        pin: null,
        pinHash: pinCred.pinHash,
        pinSalt: pinCred.pinSalt,
        userName: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        currency: input.currency,
        theme: input.theme,
        biometric: input.biometric,
        setupCompleted: true,
        sheetName: input.sheetName.trim(),
        sheetConnected: Boolean(input.sheetName.trim() || cur.backendUrl),
        ...initialData,
        deletedIds: emptyDeleted(),
        recentlyDeleted: [],
        failedAttempts: 0,
        lockedUntil: 0,
      };
      setS(next); stateRef.current = next; setCreatingProfile(false); setLocked(false); setDetailId(null); setFormOpen({ open: false });
    },
    switchProfile: (id: string) => {
      const cur = stateRef.current;
      if (id === cur.profileId) return;
      const target = profilesRef.current.find(p => p.profileId === id);
      if (!target) return;
      profilesRef.current = [...profilesRef.current.filter(p => p.profileId !== cur.profileId), cur];
      setS(target); stateRef.current = target;
      setLocked(Boolean(target.pinHash || target.pin || target.passwordHash));
      setCreatingProfile(false); setDetailId(null); setFormOpen({ open: false });
    },
    openDetail: (expense: Expense) => setDetailId(expense.id), closeDetail: () => setDetailId(null),
    openForm: (expense?: Expense, initialType?: TxType, initialCategory?: CategoryId) => {
      setDetailId(null);
      setFormOpen({ open: true, expense, initialType, initialCategory });
    },
    closeForm: () => setFormOpen({ open: false }),
    saveExpense: (x: Omit<Expense, 'id' | 'synced'> & { id?: string | undefined }): Expense => {
      const prev = stateRef.current;
      const id = x.id || uid();
      const expense: Expense = { ...x, id, synced: false };
      const isUpdate = Boolean(x.id && prev.expenses.some(e => e.id === x.id));
      const oldTx = isUpdate ? prev.expenses.find(e => e.id === x.id) : undefined;
      const isIncome = (x.type === 'income' && x.category !== 'carryover') || (oldTx?.type === 'income' && oldTx.category !== 'carryover');
      const nextExpensesPreview = isUpdate ? prev.expenses.map(e => e.id === x.id ? expense : e) : [expense, ...prev.expenses];

      checkAndNotifyBudgetAlerts(prev, nextExpensesPreview, expense, isUpdate);

      setS(p => {
        const nextExpenses = isUpdate ? p.expenses.map(e => e.id === x.id ? expense : e) : [expense, ...p.expenses];
        let nextBudget = p.monthlyBudget;
        if (p.autoBudget && isIncome) {
          const smart = calculateSmartBudget(nextExpenses, p.subscriptions, p.currency, p.budgetSpendingRatio ?? 0.75);
          if (smart.hasIncomeData && smart.recommendedBudget > 0) {
            nextBudget = smart.recommendedBudget;
          }
        }
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          expenses: nextExpenses,
          monthlyBudget: nextBudget,
          lastCategory: x.type === 'transfer' ? p.lastCategory : x.category,
          lastPaymentMethod: x.paymentMethod,
          deletedIds: { ...curDel, expenses: curDel.expenses.filter(d => d !== id) },
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveExpenseBackend(url, expense, prev.profileId, isUpdate)
          .then(() => {
            setS(p => ({
              ...p,
              expenses: p.expenses.map(e => e.id === id ? { ...e, synced: true } : e),
            }));
          })
          .catch(err => console.warn('Backend saveExpense error:', err));
      }
      return expense;
    },
    deleteExpense: (id: string) => {
      const prev = stateRef.current;
      const target = prev.expenses.find(e => e.id === id);
      const isIncome = target?.type === 'income';
      setS(p => {
        const removed = p.expenses.find(e => e.id === id);
        const nextExpenses = p.expenses.filter(e => e.id !== id);
        let nextBudget = p.monthlyBudget;
        if (p.autoBudget && isIncome) {
          const smart = calculateSmartBudget(nextExpenses, p.subscriptions, p.currency, p.budgetSpendingRatio ?? 0.75);
          if (smart.hasIncomeData && smart.recommendedBudget > 0) {
            nextBudget = smart.recommendedBudget;
          }
        }
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          expenses: nextExpenses,
          monthlyBudget: nextBudget,
          splits: p.splits.map(sp => sp.expenseId === id ? { ...sp, expenseId: undefined } : sp),
          deletedIds: { ...curDel, expenses: addUnique(curDel.expenses, id) },
          recentlyDeleted: removed ? pushDeleted(p.recentlyDeleted, { kind: 'expense', deletedAt: new Date().toISOString(), item: removed }) : p.recentlyDeleted,
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteExpenseBackend(url, id, prev.profileId)
          .then(() => {
            setS(p => {
              const curDel = normalizeDeleted(p.deletedIds);
              return { ...p, deletedIds: { ...curDel, expenses: curDel.expenses.filter(d => d !== id) } };
            });
          })
          .catch(err => console.warn('Backend deleteExpense error:', err));
      }
    },
    restoreExpense: (x: Expense) => {
      const prev = stateRef.current;
      const restored: Expense = { ...x, synced: false };
      setS(p => {
        const nextExpenses = p.expenses.some(e => e.id === x.id) ? p.expenses : [restored, ...p.expenses];
        let nextBudget = p.monthlyBudget;
        if (p.autoBudget && x.type === 'income') {
          const smart = calculateSmartBudget(nextExpenses, p.subscriptions, p.currency, p.budgetSpendingRatio ?? 0.75);
          if (smart.hasIncomeData && smart.recommendedBudget > 0) {
            nextBudget = smart.recommendedBudget;
          }
        }
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          expenses: nextExpenses,
          monthlyBudget: nextBudget,
          deletedIds: { ...curDel, expenses: curDel.expenses.filter(d => d !== x.id) },
          recentlyDeleted: (p.recentlyDeleted ?? []).filter(entry => !(entry.kind === 'expense' && entry.item.id === x.id)),
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveExpenseBackend(url, restored, prev.profileId, false)
          .then(() => {
            setS(p => ({
              ...p,
              expenses: p.expenses.map(e => e.id === x.id ? { ...e, synced: true } : e),
            }));
          })
          .catch(err => console.warn('Backend restoreExpense error:', err));
      }
    },
    saveSub: (x: Omit<Subscription, 'id'> & { id?: string | undefined }) => {
      const prev = stateRef.current;
      const sub: Subscription = { ...x, id: x.id || uid() };
      setS(p => {
        const curDel = normalizeDeleted(p.deletedIds);
        const exists = p.subscriptions.some(v => v.id === sub.id);
        return {
          ...p,
          subscriptions: exists ? p.subscriptions.map(v => v.id === sub.id ? sub : v) : [...p.subscriptions, sub],
          deletedIds: { ...curDel, subscriptions: curDel.subscriptions.filter(d => d !== sub.id) },
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveRecurringBackend(url, sub, prev.profileId).catch(err => console.warn('Backend saveRecurring error:', err));
      }
    },
    deleteSub: (id: string) => {
      const prev = stateRef.current;
      setS(p => {
        const removed = p.subscriptions.find(v => v.id === id);
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          subscriptions: p.subscriptions.filter(v => v.id !== id),
          deletedIds: { ...curDel, subscriptions: addUnique(curDel.subscriptions, id) },
          recentlyDeleted: removed ? pushDeleted(p.recentlyDeleted, { kind: 'subscription', deletedAt: new Date().toISOString(), item: removed }) : p.recentlyDeleted,
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteRecurringBackend(url, id, prev.profileId)
          .then(() => {
            setS(p => {
              const curDel = normalizeDeleted(p.deletedIds);
              return { ...p, deletedIds: { ...curDel, subscriptions: curDel.subscriptions.filter(d => d !== id) } };
            });
          })
          .catch(err => console.warn('Backend deleteRecurring error:', err));
      }
    },
    restoreSub: (sub: Subscription) => {
      const prev = stateRef.current;
      setS(p => {
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          subscriptions: p.subscriptions.some(v => v.id === sub.id) ? p.subscriptions : [...p.subscriptions, sub],
          deletedIds: { ...curDel, subscriptions: curDel.subscriptions.filter(d => d !== sub.id) },
          recentlyDeleted: (p.recentlyDeleted ?? []).filter(entry => !(entry.kind === 'subscription' && entry.item.id === sub.id)),
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveRecurringBackend(url, sub, prev.profileId).catch(err => console.warn('Backend restoreSub error:', err));
      }
    },
    renewSub: (id: string) => {
      const prev = stateRef.current;
      const sub = prev.subscriptions.find(v => v.id === id);
      if (!sub) return null;
      const prevDue = sub.nextDue;
      const nextDue = advanceDue(sub.nextDue, sub.frequency);
      const updatedSub = { ...sub, nextDue };
      const exp: Expense = {
        id: uid(), title: `${sub.name} renewal`, note: `Auto-logged ${sub.frequency} subscription`,
        amount: sub.amount, currency: prev.currency, category: sub.category,
        date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card', synced: false,
      };
      setS(p => ({ ...p, expenses: [exp, ...p.expenses], subscriptions: p.subscriptions.map(v => v.id === id ? updatedSub : v) }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveRecurringBackend(url, updatedSub, prev.profileId).catch(err => console.warn('Backend renewSub error:', err));
        saveExpenseBackend(url, exp, prev.profileId, false)
          .then(() => {
            setS(p => ({ ...p, expenses: p.expenses.map(e => e.id === exp.id ? { ...e, synced: true } : e) }));
          })
          .catch(err => console.warn('Backend renewSub expense error:', err));
      }
      return { subId: id, previousDue: prevDue, expenseId: exp.id, subName: sub.name };
    },
    undoRenewSub: (subId: string, previousDue: string, expenseId: string) => {
      const prev = stateRef.current;
      const sub = prev.subscriptions.find(v => v.id === subId);
      setS(p => {
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          expenses: p.expenses.filter(e => e.id !== expenseId),
          subscriptions: p.subscriptions.map(v => v.id === subId ? { ...v, nextDue: previousDue } : v),
          deletedIds: { ...curDel, expenses: addUnique(curDel.expenses, expenseId) },
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteExpenseBackend(url, expenseId, prev.profileId)
          .then(() => {
            setS(p => {
              const curDel = normalizeDeleted(p.deletedIds);
              return { ...p, deletedIds: { ...curDel, expenses: curDel.expenses.filter(d => d !== expenseId) } };
            });
          })
          .catch(err => console.warn('Backend undoRenewSub error:', err));
        if (sub) {
          saveRecurringBackend(url, { ...sub, nextDue: previousDue }, prev.profileId).catch(err => console.warn('Backend undoRenewSub error:', err));
        }
      }
    },
    addSplit: (x: Omit<Split, 'id' | 'settled'>) => {
      const prev = stateRef.current;
      const split: Split = { ...x, id: uid(), settled: false };
      setS(p => ({ ...p, splits: [split, ...p.splits] }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveSplitBackend(url, split, prev.profileId).catch(err => console.warn('Backend saveSplit error:', err));
      }
    },
    saveSplit: (x: Omit<Split, 'id' | 'settled'> & { id?: string | undefined; settled?: boolean | undefined }) => {
      const prev = stateRef.current;
      const existing = x.id ? prev.splits.find(v => v.id === x.id) : undefined;
      const split: Split = {
        person: x.person,
        note: x.note,
        amount: x.amount,
        ...(x.expenseId !== undefined ? { expenseId: x.expenseId } : existing?.expenseId !== undefined ? { expenseId: existing.expenseId } : {}),
        id: x.id || uid(),
        settled: x.settled ?? existing?.settled ?? false,
      };
      setS(p => {
        const curDel = normalizeDeleted(p.deletedIds);
        const hasSplit = p.splits.some(v => v.id === split.id);
        return {
          ...p,
          splits: hasSplit ? p.splits.map(v => v.id === split.id ? split : v) : [split, ...p.splits],
          deletedIds: { ...curDel, splits: curDel.splits.filter(d => d !== split.id) },
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveSplitBackend(url, split, prev.profileId).catch(err => console.warn('Backend saveSplit error:', err));
      }
    },
    toggleSplit: (id: string) => {
      const prev = stateRef.current;
      const target = prev.splits.find(v => v.id === id);
      if (!target) return;
      const nextSettled = !target.settled;
      setS(p => ({ ...p, splits: p.splits.map(v => v.id === id ? { ...v, settled: nextSettled } : v) }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        settleSplitBackend(url, id, nextSettled, prev.profileId).catch(err => console.warn('Backend settleSplit error:', err));
      }
    },
    deleteSplit: (id: string) => {
      const prev = stateRef.current;
      setS(p => {
        const removed = p.splits.find(v => v.id === id);
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          splits: removeSplit(p.splits, id),
          deletedIds: { ...curDel, splits: addUnique(curDel.splits, id) },
          recentlyDeleted: removed ? pushDeleted(p.recentlyDeleted, { kind: 'split', deletedAt: new Date().toISOString(), item: removed }) : p.recentlyDeleted,
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteSplitBackend(url, id, prev.profileId)
          .then(() => {
            setS(p => {
              const curDel = normalizeDeleted(p.deletedIds);
              return { ...p, deletedIds: { ...curDel, splits: curDel.splits.filter(d => d !== id) } };
            });
          })
          .catch(err => console.warn('Backend deleteSplit error:', err));
      }
    },
    restoreSplit: (split: Split) => {
      const prev = stateRef.current;
      setS(p => {
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          splits: p.splits.some(v => v.id === split.id) ? p.splits : [split, ...p.splits],
          deletedIds: { ...curDel, splits: curDel.splits.filter(d => d !== split.id) },
          recentlyDeleted: (p.recentlyDeleted ?? []).filter(entry => !(entry.kind === 'split' && entry.item.id === split.id)),
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveSplitBackend(url, split, prev.profileId).catch(err => console.warn('Backend restoreSplit error:', err));
      }
    },
    saveGoal: (x: Goal) => {
      const prev = stateRef.current;
      setS(p => {
        const exists = p.goals.some(g => g.id === x.id);
        const nextGoals = exists ? p.goals.map(g => (g.id === x.id ? x : g)) : [...p.goals, x];
        const curDel = normalizeDeleted(p.deletedIds);
        return { ...p, goals: nextGoals, deletedIds: { ...curDel, goals: curDel.goals.filter(d => d !== x.id) } };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveGoalBackend(url, x, prev.profileId).catch(err => console.warn('Backend saveGoal error:', err));
      }
    },
    deleteGoal: (id: string) => {
      const prev = stateRef.current;
      setS(p => {
        const removed = p.goals.find(g => g.id === id);
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          goals: p.goals.filter(g => g.id !== id),
          deletedIds: { ...curDel, goals: addUnique(curDel.goals, id) },
          recentlyDeleted: removed ? pushDeleted(p.recentlyDeleted, { kind: 'goal', deletedAt: new Date().toISOString(), item: removed }) : p.recentlyDeleted,
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        deleteGoalBackend(url, id, prev.profileId)
          .then(() => {
            setS(p => {
              const curDel = normalizeDeleted(p.deletedIds);
              return { ...p, deletedIds: { ...curDel, goals: curDel.goals.filter(d => d !== id) } };
            });
          })
          .catch(err => console.warn('Backend deleteGoal error:', err));
      }
    },
    restoreGoal: (goal: Goal) => {
      const prev = stateRef.current;
      setS(p => {
        const curDel = normalizeDeleted(p.deletedIds);
        return {
          ...p,
          goals: p.goals.some(g => g.id === goal.id) ? p.goals : [...p.goals, goal],
          deletedIds: { ...curDel, goals: curDel.goals.filter(d => d !== goal.id) },
          recentlyDeleted: (p.recentlyDeleted ?? []).filter(entry => !(entry.kind === 'goal' && entry.item.id === goal.id)),
        };
      });
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveGoalBackend(url, goal, prev.profileId).catch(err => console.warn('Backend restoreGoal error:', err));
      }
    },
    restoreDeleted: (index: number) => {
      const entry = stateRef.current.recentlyDeleted?.[index];
      if (!entry) return;
      if (entry.kind === 'expense') actions.restoreExpense(entry.item);
      else if (entry.kind === 'subscription') actions.restoreSub(entry.item);
      else if (entry.kind === 'split') actions.restoreSplit(entry.item);
      else actions.restoreGoal(entry.item);
    },
    clearRecentlyDeleted: () => setS(p => ({ ...p, recentlyDeleted: [] })),
    loadDemoData: () => {
      const cur = stateRef.current;
      const demo = makeDemoData(cur.currency);
      setS(p => ({
        ...p,
        expenses: [...demo.expenses, ...p.expenses],
        subscriptions: [...p.subscriptions, ...demo.subscriptions],
        splits: [...demo.splits, ...p.splits],
        goals: [...p.goals, ...demo.goals],
        budgets: { ...p.budgets, ...demo.budgets },
        monthlyBudget: p.monthlyBudget > 0 ? p.monthlyBudget : demo.monthlyBudget,
      }));
    },
    dismissTip: (tipId: string) => setS(p => ({
      ...p,
      dismissedTips: addUnique(Array.isArray(p.dismissedTips) ? p.dismissedTips : [], tipId),
    })),
    saveCategoryRule: (keyword: string, category: CategoryId) => {
      if (category === 'other' || !isMeaningfulRuleKey(keyword)) return;
      const key = normalizeRuleKey(keyword);
      setS(p => ({
        ...p,
        categoryRules: { ...(p.categoryRules ?? {}), [key]: category },
      }));
    },
    mergeDuplicates: (): { removedCount: number; repairedCount: number } => {
      const cur = stateRef.current;
      const groups = findDuplicateGroups(cur.expenses);
      const dupRefs = new Set<Expense>(groups.flatMap(g => g.duplicates));
      const keptIds = new Set(groups.map(g => g.keep.id));
      let repairedCount = 0;

      const cleaned = cur.expenses
        .filter(e => !dupRefs.has(e))
        .map(e => {
          if (isCorruptedId(e.id)) {
            repairedCount++;
            return { ...e, id: uid(), synced: false };
          }
          return e;
        });

      const removedCount = dupRefs.size;
      if (removedCount === 0 && repairedCount === 0) {
        return { removedCount: 0, repairedCount: 0 };
      }

      const nowIso = new Date().toISOString();
      setS(p => {
        let recent = p.recentlyDeleted;
        const curDel = normalizeDeleted(p.deletedIds);
        let nextDelExp = curDel.expenses;
        for (const dup of dupRefs) {
          recent = pushDeleted(recent, { kind: 'expense', deletedAt: nowIso, item: dup });
          if (!isCorruptedId(dup.id) && !keptIds.has(dup.id)) {
            nextDelExp = addUnique(nextDelExp, dup.id);
          }
        }
        return {
          ...p,
          expenses: cleaned,
          recentlyDeleted: recent,
          deletedIds: { ...curDel, expenses: nextDelExp },
        };
      });

      return { removedCount, repairedCount };
    },
    importExpenses: (items: Expense[]): number => {
      if (items.length === 0) return 0;
      const cur = stateRef.current;
      const existingIds = new Set(cur.expenses.map(e => e.id).filter(id => !isCorruptedId(id)));
      const normalized = items.map(item => {
        let nextId = item.id;
        if (!nextId || isCorruptedId(nextId) || existingIds.has(nextId)) {
          nextId = uid();
        }
        existingIds.add(nextId);
        return { ...item, id: nextId, synced: false };
      });
      const hasIncome = normalized.some(e => e.type === 'income' && e.category !== 'carryover');
      setS(p => {
        const nextExpenses = [...normalized, ...p.expenses];
        let nextBudget = p.monthlyBudget;
        if (p.autoBudget && hasIncome) {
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
      return normalized.length;
    },
    applySmartBudget: (customRatio?: number): SmartBudgetResult => {
      const cur = stateRef.current;
      const ratio = customRatio ?? cur.budgetSpendingRatio ?? 0.75;
      const res = calculateSmartBudget(cur.expenses, cur.subscriptions, cur.currency, ratio);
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
            user_id: cur.profileId,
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
      const cur = stateRef.current;
      setS(p => ({ ...p, budgets: { ...p.budgets, [month]: { ...p.budgets[month], [category]: limitAmount } } }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        saveBudgetBackend(url, { category, month, limit_amount: limitAmount, currency: cur.currency }, cur.profileId).catch(err => console.warn('Backend saveBudget error:', err));
      }
    },
    syncProfile: (patch: { name?: string; email?: string; currency?: string; pin?: string; biometric?: boolean; monthlyBudget?: number }) => {
      const cur = stateRef.current;
      const nextCurrency = patch.currency ?? cur.currency;
      let nextBudget = patch.monthlyBudget ?? cur.monthlyBudget;
      if (patch.monthlyBudget === undefined && patch.currency && patch.currency !== cur.currency && cur.autoBudget) {
        const smart = calculateSmartBudget(cur.expenses, cur.subscriptions, nextCurrency, cur.budgetSpendingRatio ?? 0.75);
        if (smart.hasIncomeData && smart.recommendedBudget > 0) {
          nextBudget = smart.recommendedBudget;
        }
      }
      const serializedPin = cur.pinHash && cur.pinSalt ? `${cur.pinSalt}:${cur.pinHash}` : (cur.pin ?? '');
      const payload = {
        user_id: cur.profileId,
        name: patch.name ?? cur.userName,
        email: patch.email ?? cur.email,
        currency: nextCurrency,
        pin: patch.pin ?? serializedPin,
        biometric: patch.biometric ?? cur.biometric,
        monthlyBudget: nextBudget,
      };
      setS(p => ({
        ...p,
        userName: patch.name ?? p.userName,
        email: patch.email ?? p.email,
        currency: patch.currency ?? p.currency,
        pin: patch.pin ?? p.pin,
        biometric: patch.biometric ?? p.biometric,
        monthlyBudget: nextBudget,
      }));
      const url = getBackendUrl();
      if (url && typeof navigator !== 'undefined' && navigator.onLine) {
        syncUserBackend(url, payload).catch(err => console.warn('Backend syncUser error:', err));
      }
    },
    sync: async (customUrl?: string, quiet = false) => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      try {
        const cur = stateRef.current;
        const url = getBackendUrl(customUrl);

        if (url) {
          try {
            // Sync user info first
            await syncUserBackend(url, {
              user_id: cur.profileId,
              email: cur.email,
              name: cur.userName,
              currency: cur.currency,
              pin: cur.pinHash && cur.pinSalt ? `${cur.pinSalt}:${cur.pinHash}` : (cur.pin ?? ''),
              biometric: cur.biometric,
              monthlyBudget: cur.monthlyBudget,
            });

            // Flush offline deletion tombstones before fetching remote state so deleted items don't resurrect
            const queuedDel = normalizeDeleted(cur.deletedIds);
            const flushKind = async (ids: string[], fn: (u: string, id: string, pid: string) => Promise<unknown>) => {
              const ok = new Set<string>();
              await Promise.all(ids.map(async id => {
                try { await fn(url, id, cur.profileId); ok.add(id); } catch { /* retry next sync */ }
              }));
              return ok;
            };
            const [flushedExp, flushedSub, flushedSplit, flushedGoal] = await Promise.all([
              flushKind(queuedDel.expenses, deleteExpenseBackend),
              flushKind(queuedDel.subscriptions, deleteRecurringBackend),
              flushKind(queuedDel.splits, deleteSplitBackend),
              flushKind(queuedDel.goals, deleteGoalBackend),
            ]);

            // Sync unsynced expenses
            const unsynced = cur.expenses.filter(e => !e.synced);
            if (unsynced.length > 0) {
              await batchSyncExpensesBackend(url, unsynced, cur.profileId);
            }

            // Fetch all remote data
            const remote = await fetchAllBackendData(url, cur.profileId);

            // Push local-only goals/subs/splits created while offline outside state updater
            const latest = stateRef.current;
            const latestDel = normalizeDeleted(latest.deletedIds);
            const remoteGoalIds = new Set((remote.goals || []).map(g => g.id));
            const deletedGoalIds = new Set([...flushedGoal, ...latestDel.goals]);
            for (const g of latest.goals) {
              if (!remoteGoalIds.has(g.id) && !deletedGoalIds.has(g.id)) {
                saveGoalBackend(url, g, latest.profileId).catch(err => console.warn('Sync local goal error:', err));
              }
            }

            const remoteSubIds = new Set((remote.subscriptions || []).map(sub => sub.id));
            const deletedSubIds = new Set([...flushedSub, ...latestDel.subscriptions]);
            for (const sub of latest.subscriptions) {
              if (!remoteSubIds.has(sub.id) && !deletedSubIds.has(sub.id)) {
                saveRecurringBackend(url, sub, latest.profileId).catch(err => console.warn('Sync local sub error:', err));
              }
            }

            const remoteSplitIds = new Set((remote.splits || []).map(sp => sp.id));
            const deletedSplitIds = new Set([...flushedSplit, ...latestDel.splits]);
            for (const sp of latest.splits) {
              if (!remoteSplitIds.has(sp.id) && !deletedSplitIds.has(sp.id)) {
                saveSplitBackend(url, sp, latest.profileId).catch(err => console.warn('Sync local split error:', err));
              }
            }

            setS(prev => {
              const prevDel = normalizeDeleted(prev.deletedIds);
              const nextDel: DeletedIds = {
                expenses: prevDel.expenses.filter(id => !flushedExp.has(id)),
                subscriptions: prevDel.subscriptions.filter(id => !flushedSub.has(id)),
                splits: prevDel.splits.filter(id => !flushedSplit.has(id)),
                goals: prevDel.goals.filter(id => !flushedGoal.has(id)),
              };
              const deletedExpSet = new Set([...flushedExp, ...nextDel.expenses]);
              const deletedSubSet = new Set([...flushedSub, ...nextDel.subscriptions]);
              const deletedSplitSet = new Set([...flushedSplit, ...nextDel.splits]);
              const deletedGoalSet = new Set([...flushedGoal, ...nextDel.goals]);

              const map = new Map<string, Expense>();
              prev.expenses.forEach(ex => map.set(ex.id, ex));
              remote.expenses.forEach(ex => { if (!deletedExpSet.has(ex.id)) map.set(ex.id, ex); });
              const mergedExpenses = Array.from(map.values()).map(ex => ({ ...ex, synced: true }));

              const subMap = new Map<string, Subscription>();
              prev.subscriptions.forEach(sub => subMap.set(sub.id, sub));
              remote.subscriptions.forEach(sub => { if (!deletedSubSet.has(sub.id)) subMap.set(sub.id, sub); });
              const mergedSubs = Array.from(subMap.values());

              const splitMap = new Map<string, Split>();
              prev.splits.forEach(sp => splitMap.set(sp.id, sp));
              remote.splits.forEach(sp => { if (!deletedSplitSet.has(sp.id)) splitMap.set(sp.id, sp); });
              const mergedSplits = Array.from(splitMap.values());

              const goalMap = new Map<string, Goal>();
              prev.goals.forEach(g => goalMap.set(g.id, g));
              (remote.goals || []).forEach(g => { if (!deletedGoalSet.has(g.id)) goalMap.set(g.id, g); });
              const mergedGoals = Array.from(goalMap.values());

              const mergedBudgets = { ...prev.budgets, ...remote.budgets };

              return {
                ...prev,
                expenses: mergedExpenses,
                subscriptions: mergedSubs,
                splits: mergedSplits,
                goals: mergedGoals,
                budgets: mergedBudgets,
                deletedIds: nextDel,
                monthlyBudget: remote.monthlyBudget || prev.monthlyBudget,
                lastSync: new Date().toISOString(),
                sheetConnected: true,
              };
            });

            if (!quiet) toast.success('Synced with Google Sheets backend!');
            return;
          } catch (err) {
            console.error('Google Apps Script sync error:', err);
            if (!quiet) toast.error('Sync failed — saved on phone, will retry automatically');
            return;
          }
        }

        await new Promise(resolve => setTimeout(resolve, 300));
        setS(prev => ({
          ...prev,
          expenses: prev.expenses.map(e => ({ ...e, synced: true })),
          lastSync: new Date().toISOString(),
        }));
        if (!quiet) toast.success(url ? 'Local state updated' : 'Local sync complete — data saved on device');
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    reset: () => {
      localStorage.removeItem(KEY); localStorage.removeItem(PROFILES_KEY); profilesRef.current = [];
      const fresh = defaults();
      setStorageBytes(0);
      setProfiles([]); setS(fresh); stateRef.current = fresh; setLocked(true); setCreatingProfile(false); setDetailId(null); setFormOpen({ open: false });
    },
    exportBackup: () => {
      const cur = stateRef.current;
      const data = {
        version: 1,
        exportedAt: new Date().toISOString(),
        appName: 'Ledgerly',
        activeId: cur.profileId,
        profiles: profilesRef.current.length > 0 ? profilesRef.current : [cur],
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
          list = backup.profiles.map((p: any) => ({ ...defaults(), ...p, deletedIds: normalizeDeleted(p?.deletedIds) }));
          activeId = backup.activeId || list[0]?.profileId || '';
        } else if (Array.isArray(backup.expenses)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const b = backup as any;
          const single = { ...defaults(), ...b, deletedIds: normalizeDeleted(b?.deletedIds) };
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
        stateRef.current = active;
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
      const userEmail = remoteUser?.email || (identifier && identifier.includes('@') ? identifier.trim() : '');
      const currency = remoteUser?.default_currency || 'USD';
      const parsedPin = parseRemotePinHash(remoteUser?.pin_hash);
      const hashedPin = parsedPin.pin && !parsedPin.pinHash
        ? await createPinCredential(parsedPin.pin)
        : { pinHash: parsedPin.pinHash, pinSalt: parsedPin.pinSalt };
      const biometric = Boolean(remoteUser?.biometrics_enabled);
      const monthlyBudget = remote.monthlyBudget || remoteUser?.monthly_budget || 3000;
      const profileId = remoteUser?.id || uid();

      const restored: Persisted = {
        ...defaults(),
        profileId,
        userName,
        email: userEmail,
        currency,
        pin: null,
        pinHash: hashedPin.pinHash,
        pinSalt: hashedPin.pinSalt,
        biometric,
        monthlyBudget,
        expenses: remote.expenses,
        subscriptions: remote.subscriptions,
        splits: remote.splits,
        goals: remote.goals || [],
        budgets: remote.budgets,
        deletedIds: emptyDeleted(),
        recentlyDeleted: [],
        sheetConnected: true,
        sheetName: 'Google Sheets · Cloud Backup',
        backendUrl: url,
        setupCompleted: true,
        lastSync: new Date().toISOString(),
        failedAttempts: 0,
        lockedUntil: 0,
      };

      const others = profilesRef.current.filter(
        p => p.profileId !== profileId && (!userEmail || p.email.toLowerCase() !== userEmail.toLowerCase()),
      );
      const list = [...others, restored];
      profilesRef.current = list;
      setProfiles(list);
      setS(restored);
      stateRef.current = restored;
      try {
        const serialized = JSON.stringify({ activeId: restored.profileId, profiles: list });
        localStorage.setItem(PROFILES_KEY, serialized);
        localStorage.removeItem(KEY);
        setStorageBytes(serialized.length * 2);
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
  const hasPin = Boolean(s.pinHash || s.pin);
  const receiptCount = useMemo(() => s.expenses.filter(e => Boolean(e.receipt)).length, [s.expenses]);
  const storageWarning = storageBytes >= STORAGE_LIMIT_BYTES * 0.75;
  return {
    ...s,
    ready,
    locked,
    hasPin,
    formOpen,
    detailId,
    syncing,
    online,
    creatingProfile,
    selectedMonth,
    setSelectedMonth,
    shiftSelectedMonth,
    storageBytes,
    storageLimitBytes: STORAGE_LIMIT_BYTES,
    storageWarning,
    receiptCount,
    profiles: profiles.map(p => ({ id: p.profileId, name: p.userName, email: p.email })),
    ...actions,
  };
}

type Ctx = ReturnType<typeof useFinanceState>;
const FinanceCtx = createContext<Ctx | null>(null);
export function FinanceProvider({ children }: { children: ReactNode }) { const v = useFinanceState(); return <FinanceCtx.Provider value={v}>{children}</FinanceCtx.Provider>; }
export function useFinance() { const c = useContext(FinanceCtx); if (!c) throw new Error('useFinance outside provider'); return c; }
export const haptic = (ms: number | number[] = 10) => {
  if (!hapticsEnabledRef) return;
  try { navigator.vibrate?.(ms); } catch { /* unsupported */ }
};
export function useMonthStats(month: Date) {
  const f = useFinance();
  return useMemo(() => ({ inMonth: f.expenses.filter(e => { const d = new Date(e.date); return !isNaN(d.getTime()) && d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth(); }) }), [f.expenses, month]);
}
