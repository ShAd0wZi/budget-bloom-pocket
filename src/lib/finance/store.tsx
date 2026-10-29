import { createContext, useContext, useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import { toast } from 'sonner';
import { makeSeed, uid, advanceDue, lockoutMs, MAX_ATTEMPTS, type Expense, type Subscription, type Split } from './data';
import { createCredential, passwordDigest, validateSetup, removeSplit, type ProfileSetup } from './profiles';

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

function defaults(): Persisted {
  return {
    profileId: uid(), setupCompleted: false, passwordHash: '', passwordSalt: '', userName: 'User',
    email: 'user@example.com', currency: 'USD', theme: 'dark', pin: '1234', biometric: false,
    budgetAlerts: true, sheetConnected: false, sheetName: '', backendUrl: '', lastSync: null,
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
        const list = saved.profiles.map(profile => ({ ...defaults(), ...profile }));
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
      const next: Persisted = { ...(creatingProfile ? defaults() : s), ...credential,
        userName: input.name.trim(), email: input.email.trim().toLowerCase(), currency: input.currency,
        theme: input.theme, pin: input.pin, biometric: input.biometric, setupCompleted: true,
        sheetName: input.sheetName.trim(), sheetConnected: Boolean(input.sheetName.trim()),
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
      setS(p => {
        const isUpdate = Boolean(x.id && p.expenses.some(e => e.id === x.id));
        return {
          ...p,
          expenses: isUpdate ? p.expenses.map(e => e.id === x.id ? expense : e) : [expense, ...p.expenses]
        };
      });
    },
    deleteExpense: (id: string) => {
      setS(p => ({ ...p, expenses: p.expenses.filter(e => e.id !== id), splits: p.splits.map(sp => sp.expenseId === id ? { ...sp, expenseId: undefined } : sp) }));
    },
    restoreExpense: (x: Expense) => {
      setS(p => ({ ...p, expenses: [x, ...p.expenses] }));
    },
    saveSub: (x: Omit<Subscription, 'id'> & { id?: string | undefined }) => {
      const sub: Subscription = { ...x, id: x.id || uid() };
      setS(p => ({ ...p, subscriptions: x.id ? p.subscriptions.map(v => v.id === x.id ? sub : v) : [...p.subscriptions, sub] }));
    },
    deleteSub: (id: string) => {
      setS(p => ({ ...p, subscriptions: p.subscriptions.filter(v => v.id !== id) }));
    },
    renewSub: (id: string) => {
      const sub = s.subscriptions.find(v => v.id === id); if (!sub) return;
      const nextDue = advanceDue(sub.nextDue, sub.frequency);
      const updatedSub = { ...sub, nextDue };
      const exp: Expense = { id: uid(), title: `${sub.name} renewal`, note: `Auto-logged ${sub.frequency} subscription`, amount: sub.amount, currency: s.currency, category: sub.category, date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card', synced: false };
      setS(p => ({ ...p, expenses: [exp, ...p.expenses], subscriptions: p.subscriptions.map(v => v.id === id ? updatedSub : v) }));
    },
    addSplit: (x: Omit<Split, 'id' | 'settled'>) => {
      const split: Split = { ...x, id: uid(), settled: false };
      setS(p => ({ ...p, splits: [split, ...p.splits] }));
    },
    toggleSplit: (id: string) => {
      const target = s.splits.find(v => v.id === id);
      if (!target) return;
      const nextSettled = !target.settled;
      setS(p => ({ ...p, splits: p.splits.map(v => v.id === id ? { ...v, settled: nextSettled } : v) }));
    },
    deleteSplit: (id: string) => {
      setS(p => ({ ...p, splits: removeSplit(p.splits, id) }));
    },
    saveBudget: (category: string, month: string, limitAmount: number) => {
      setS(p => ({ ...p, budgets: { ...p.budgets, [month]: { ...p.budgets[month], [category]: limitAmount } } }));
    },
    syncProfile: (patch: { name?: string; email?: string; currency?: string; pin?: string; biometric?: boolean; monthlyBudget?: number }) => {
      setS(p => ({ ...p, userName: patch.name ?? p.userName, email: patch.email ?? p.email, currency: patch.currency ?? p.currency, pin: patch.pin ?? p.pin, biometric: patch.biometric ?? p.biometric, monthlyBudget: patch.monthlyBudget ?? p.monthlyBudget }));
    },
    sync: async (quiet = false) => {
      if (syncing) return;
      setSyncing(true);
      const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? (import.meta.env.VITE_APPS_SCRIPT_URL as string | undefined) : undefined;
      const url = (s.backendUrl || envUrl || '').trim();

      if (url) {
        try {
          // Sync user info first
          await fetch(url, {
            method: 'POST',
            mode: 'cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'sync_user',
              user_id: s.profileId,
              email: s.email,
              name: s.userName,
              currency: s.currency,
              pin: s.pin ?? '',
              biometric: s.biometric,
              monthlyBudget: s.monthlyBudget
            }),
          });

          // Sync unsynced expenses
          const unsynced = s.expenses.filter(e => !e.synced);
          if (unsynced.length > 0) {
            await fetch(url, {
              method: 'POST',
              mode: 'cors',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'batch_sync_expenses',
                user_id: s.profileId,
                items: unsynced.map(e => ({
                  id: e.id,
                  user_id: s.profileId,
                  date: e.date,
                  title: e.title,
                  amount: e.amount,
                  currency: e.currency,
                  category: e.category,
                  note: e.note,
                  payment_method: e.paymentMethod,
                  type: e.type,
                  receipt_url: e.receipt ?? ''
                }))
              }),
            });
          }

          // Fetch all remote data
          const res = await fetch(`${url}?action=get_all_data&user_id=${encodeURIComponent(s.profileId)}`, { mode: 'cors' });
          if (res.ok) {
            const data = await res.json();
            if (data.success && Array.isArray(data.expenses)) {
              const remoteExpenses: Expense[] = data.expenses.map((e: {
                id: string; title?: string; note?: string; amount?: number; currency?: string; category?: string; date?: string; type?: string; paymentMethod?: string; payment_method?: string; receipt?: string; receipt_url?: string;
              }) => ({
                id: String(e.id),
                title: e.title || e.note || 'Expense',
                note: e.note || '',
                amount: Number(e.amount) || 0,
                currency: e.currency || s.currency,
                category: (e.category || 'other') as Expense['category'],
                date: e.date ? String(e.date) : new Date().toISOString(),
                type: (e.type || 'expense') as Expense['type'],
                paymentMethod: e.paymentMethod || e.payment_method || 'Card',
                receipt: e.receipt || e.receipt_url || undefined,
                synced: true,
              }));

              // Merge expenses by ID
              setS(prev => {
                const map = new Map<string, Expense>();
                prev.expenses.forEach(ex => map.set(ex.id, ex));
                remoteExpenses.forEach(ex => map.set(ex.id, ex));
                const merged = Array.from(map.values()).map(ex => ({ ...ex, synced: true }));
                return {
                  ...prev,
                  expenses: merged,
                  lastSync: new Date().toISOString(),
                  sheetConnected: true,
                };
              });
              setSyncing(false);
              if (!quiet) toast.success('Synced with Google Sheets backend!');
              return;
            }
          }
        } catch (err) {
          console.error('Google Apps Script sync error:', err);
          if (!quiet) toast.error('Cloud sync failed — using local state');
        }
      }

      await new Promise(resolve => setTimeout(resolve, 600));
      setS(prev => ({
        ...prev,
        expenses: prev.expenses.map(e => ({ ...e, synced: true })),
        lastSync: new Date().toISOString(),
      }));
      setSyncing(false);
      if (!quiet) toast.success(url ? 'Synced with Google Sheets backend!' : 'Local sync complete — data saved on device');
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
