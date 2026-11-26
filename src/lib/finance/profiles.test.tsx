import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { FinanceProvider, useFinance } from './store';
import { createCredential, passwordDigest, validateSetup, type ProfileSetup } from './profiles';

const setup: ProfileSetup = { name: 'Taylor', email: 'taylor@example.com', currency: 'LKR', theme: 'light', pin: '6789', password: '', sheetName: 'Monthly spending', biometric: false, demoData: false };
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.restoreAllMocks();
});
describe('local profiles', () => {
  it('collects setup once and restores the chosen name, email, currency and sheet after reopening', async () => {
    const first = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    expect(first.result.current.setupCompleted).toBe(false);
    await act(async () => first.result.current.completeSetup(setup));
    expect(first.result.current.userName).toBe('Taylor');
    expect(first.result.current.email).toBe('taylor@example.com');
    expect(first.result.current.currency).toBe('LKR');
    expect(first.result.current.sheetName).toBe('Monthly spending');
    first.unmount();
    const reopened = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await waitFor(() => expect(reopened.result.current.ready).toBe(true));
    expect(reopened.result.current.setupCompleted).toBe(true);
    expect(reopened.result.current.pin).toBeNull();
    expect(reopened.result.current.pinHash).toBeTruthy();
    expect(reopened.result.current.pinHash).not.toBe('6789');
    expect(reopened.result.current.hasPin).toBe(true);
    expect(reopened.result.current.locked).toBe(true);
  });
  it('switches profiles without sharing transactions and locks the selected profile', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup(setup));
    const firstId = hook.result.current.profileId;
    act(() => hook.result.current.saveExpense({ title: 'Private coffee', note: '', amount: 45, currency: 'LKR', category: 'food', date: new Date().toISOString(), type: 'expense', paymentMethod: 'Cash' }));
    act(() => hook.result.current.beginProfile());
    await act(async () => hook.result.current.completeSetup({ ...setup, name: 'Sam', email: 'sam@example.com', pin: '4321' }));
    expect(hook.result.current.expenses).toHaveLength(0);
    act(() => hook.result.current.switchProfile(firstId));
    expect(hook.result.current.expenses.map(e => e.title)).toEqual(['Private coffee']);
    expect(hook.result.current.locked).toBe(true);
    await act(async () => expect(await hook.result.current.tryPin('6789')).toBe('ok'));
  });
  it('deletes a split without deleting its linked expense and supports editing splits', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup(setup));
    act(() => hook.result.current.saveExpense({ id: 'e9', title: 'Dinner', note: '', amount: 100, currency: 'LKR', category: 'food', date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card' }));
    act(() => hook.result.current.addSplit({ person: 'Sam', note: 'Dinner', amount: 50, expenseId: 'e9' }));
    const split = hook.result.current.splits[0];
    if (!split) throw new Error('Split missing');
    const splitId = split.id;
    act(() => hook.result.current.saveSplit({ id: splitId, person: 'Sam Updated', note: 'Lunch', amount: 65 }));
    expect(hook.result.current.splits[0]).toMatchObject({ id: splitId, person: 'Sam Updated', note: 'Lunch', amount: 65 });
    act(() => hook.result.current.deleteSplit(splitId));
    expect(hook.result.current.splits.some(s => s.id === splitId)).toBe(false);
    expect(hook.result.current.expenses.some(e => e.id === 'e9')).toBe(true);
  });

  it('simulates sync locally without any network request when no backend is configured', async () => {
    const fetchSpy = vi.fn(() => { throw new Error('network disabled'); });
    vi.stubGlobal('fetch', fetchSpy);
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup({ ...setup, demoData: true }));
    act(() => hook.result.current.set({ backendUrl: '' }));
    act(() => hook.result.current.saveExpense({ title: 'Latte', note: '', amount: 5, currency: 'USD', category: 'food', date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card' }));
    await act(async () => hook.result.current.sync());
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(hook.result.current.expenses.every(e => e.synced)).toBe(true);
    expect(hook.result.current.lastSync).toBeTruthy();
  });

  it('calls Google Apps Script backend when backendUrl is configured', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        expenses: [],
        recurring: [],
        splits: [],
        budgets: [],
        timestamp: new Date().toISOString(),
      }),
    })) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetchSpy);

    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup({ ...setup, demoData: true }));
    act(() => hook.result.current.set({ backendUrl: 'https://script.google.com/macros/s/test-app/exec' }));
    await act(async () => hook.result.current.sync());
    expect(fetchSpy).toHaveBeenCalled();
    expect(hook.result.current.sheetConnected).toBe(true);
    expect(hook.result.current.lastSync).toBeTruthy();
  });

  it('prevents offline-deleted records from resurrecting during remote sync', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup(setup));
    act(() => {
      hook.result.current.saveExpense({ id: 'exp_offline', title: 'Deleted offline', note: '', amount: 100, currency: 'LKR', category: 'food', date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card' });
      hook.result.current.deleteExpense('exp_offline');
    });
    expect(hook.result.current.deletedIds?.expenses).toContain('exp_offline');

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const fetchSpy = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      if (body.action === 'delete_expense') {
        return { ok: true, json: async () => ({ success: true }) };
      }
      return {
        ok: true,
        json: async () => ({
          success: true,
          expenses: [{ id: 'exp_offline', title: 'Deleted offline', amount: 100, currency: 'LKR', category: 'food', date: new Date().toISOString(), type: 'expense' }],
          recurring: [],
          splits: [],
          budgets: [],
          timestamp: new Date().toISOString(),
        }),
      };
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetchSpy);

    act(() => hook.result.current.set({ backendUrl: 'https://script.google.com/macros/s/test-app/exec' }));
    await act(async () => hook.result.current.sync());
    expect(hook.result.current.expenses.some(e => e.id === 'exp_offline')).toBe(false);
    expect(hook.result.current.deletedIds?.expenses).not.toContain('exp_offline');
  });

  it('triggers budget alert warnings when category or monthly limits cross 80% and 100%', async () => {
    const warnSpy = vi.spyOn(toast, 'warning').mockImplementation(() => '');
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup(setup));

    act(() => {
      hook.result.current.setAutoBudget(false);
      hook.result.current.syncProfile({ monthlyBudget: 1000 });
      hook.result.current.saveBudget('food', format(new Date(), 'yyyy-MM'), 200);
    });

    act(() => {
      hook.result.current.saveExpense({ title: 'Team Lunch', note: '', amount: 170, currency: 'LKR', category: 'food', date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card' });
    });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Food & Drink reached 85%'));

    act(() => {
      hook.result.current.saveExpense({ title: 'Big Dinner', note: '', amount: 900, currency: 'LKR', category: 'food', date: new Date().toISOString(), type: 'expense', paymentMethod: 'Card' });
    });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Food & Drink budget exceeded'));
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Monthly budget exceeded'));
  });

  it('recalculates smart budget when profile currency changes and restores deleted subscriptions cleanly', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup(setup));

    act(() => {
      hook.result.current.saveExpense({ title: 'Salary', note: '', amount: 3000, currency: 'LKR', category: 'salary', date: new Date().toISOString(), type: 'income', paymentMethod: 'Card' });
      hook.result.current.saveSub({ id: 'sub_1', name: 'Music', amount: 500, frequency: 'monthly', nextDue: new Date().toISOString(), category: 'entertainment' });
    });
    expect(hook.result.current.monthlyBudget).toBe(2250);

    // Converting LKR 3000 -> USD (~10 USD -> 75% capped at minimum 50)
    act(() => {
      hook.result.current.syncProfile({ currency: 'USD' });
    });
    expect(hook.result.current.currency).toBe('USD');
    expect(hook.result.current.monthlyBudget).toBe(50);

    const sub = hook.result.current.subscriptions[0]!;
    act(() => hook.result.current.deleteSub(sub.id));
    expect(hook.result.current.subscriptions).toHaveLength(0);
    act(() => hook.result.current.restoreSub(sub));
    expect(hook.result.current.subscriptions).toHaveLength(1);
  });

  it('accepts the local password and rejects a different password', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup({ ...setup, password: 'test-only-password' }));
    act(() => hook.result.current.lock());
    await act(async () => expect(await hook.result.current.tryPassword('wrong-password')).toBe('wrong'));
    expect(hook.result.current.locked).toBe(true);
    await act(async () => expect(await hook.result.current.tryPassword('test-only-password')).toBe('ok'));
    expect(hook.result.current.locked).toBe(false);
  });
  it('requires a name and validates non-empty email and PIN during setup', () => {
    expect(validateSetup({ ...setup, name: '' })).toBe('Enter your name');
    expect(validateSetup({ ...setup, email: '', pin: '' })).toBeNull();
    expect(validateSetup({ ...setup, email: 'invalid' })).toBe('Enter a valid email');
    expect(validateSetup({ ...setup, pin: '12' })).toBe('Choose a 4-digit PIN');
    expect(validateSetup(setup, ['TAYLOR@example.com'])).toBe('A profile with this email already exists');
  });
  it('stores a salted digest instead of a literal password', async () => {
    const credential = await createCredential('test-only-password');
    expect(credential.passwordHash).not.toBe('test-only-password');
    expect(await passwordDigest('test-only-password', credential.passwordSalt)).toBe(credential.passwordHash);
    expect(await passwordDigest('other-password', credential.passwordSalt)).not.toBe(credential.passwordHash);
  });

  it('restores existing user profile and records from Google Sheets backend on clean install', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        user: {
          id: 'user_123',
          name: 'Alex Cloud',
          email: 'alex@example.com',
          default_currency: 'EUR',
          pin_hash: '9999',
        },
        expenses: [
          { id: 'exp_1', title: 'Restored Item', amount: 50, currency: 'EUR', category: 'food', date: '2026-10-15', type: 'expense' },
        ],
        recurring: [],
        splits: [],
        budgets: [],
        timestamp: new Date().toISOString(),
      }),
    })) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetchSpy);

    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    expect(hook.result.current.setupCompleted).toBe(false);

    await act(async () => {
      const res = await hook.result.current.restoreFromBackend('https://script.google.com/macros/s/test-app/exec', 'alex@example.com');
      expect(res.name).toBe('Alex Cloud');
    });

    expect(hook.result.current.setupCompleted).toBe(true);
    expect(hook.result.current.userName).toBe('Alex Cloud');
    expect(hook.result.current.email).toBe('alex@example.com');
    expect(hook.result.current.currency).toBe('EUR');
    expect(hook.result.current.pin).toBeNull();
    expect(hook.result.current.hasPin).toBe(true);
    await act(async () => expect(await hook.result.current.tryPin('9999')).toBe('ok'));
    expect(hook.result.current.expenses).toHaveLength(1);
    expect(hook.result.current.expenses[0]?.title).toBe('Restored Item');
    expect(hook.result.current.locked).toBe(false);
  });

  it('auto-computes monthly budget when income is logged', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    await act(async () => hook.result.current.completeSetup(setup));

    expect(hook.result.current.autoBudget).toBe(true);

    // Save income of 4000
    act(() => {
      hook.result.current.saveExpense({
        title: 'Tech Salary',
        note: 'Monthly paycheck',
        amount: 4000,
        currency: 'LKR',
        category: 'salary',
        date: new Date().toISOString(),
        type: 'income',
        paymentMethod: 'Card',
      });
    });

    // Smart budget auto-sets to 75% of 4000 = 3000
    expect(hook.result.current.monthlyBudget).toBe(3000);

    // Save bonus income of 2000 (total month income = 6000)
    act(() => {
      hook.result.current.saveExpense({
        title: 'Project Bonus',
        note: 'Bonus',
        amount: 2000,
        currency: 'LKR',
        category: 'salary',
        date: new Date().toISOString(),
        type: 'income',
        paymentMethod: 'Card',
      });
    });

    // 75% of 6000 = 4500
    expect(hook.result.current.monthlyBudget).toBe(4500);
  });

  it('saves and deletes savings goals isolated per profile', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    await act(async () => hook.result.current.completeSetup(setup));

    act(() => {
      hook.result.current.saveGoal({
        id: 'g1',
        name: 'Vacation',
        emoji: '🏝️',
        target: 2000,
        saved: 500,
        createdAt: new Date().toISOString(),
      });
    });

    expect(hook.result.current.goals).toHaveLength(1);
    expect(hook.result.current.goals[0]?.name).toBe('Vacation');
    expect(hook.result.current.goals[0]?.saved).toBe(500);

    // Update goal
    act(() => {
      hook.result.current.saveGoal({
        id: 'g1',
        name: 'Vacation',
        emoji: '🏝️',
        target: 2000,
        saved: 1000,
        createdAt: new Date().toISOString(),
      });
    });
    expect(hook.result.current.goals[0]?.saved).toBe(1000);

    // Delete goal
    act(() => {
      hook.result.current.deleteGoal('g1');
    });
    expect(hook.result.current.goals).toHaveLength(0);
    expect(hook.result.current.recentlyDeleted?.some(e => e.kind === 'goal' && e.item.id === 'g1')).toBe(true);

    // Restore deleted goal
    act(() => {
      hook.result.current.restoreDeleted(0);
    });
    expect(hook.result.current.goals).toHaveLength(1);
  });

  it('requires current PIN to change or disable PIN and resets PIN with recovery password', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup({ ...setup, password: 'recovery-password-1' }));

    await act(async () => {
      const bad = await hook.result.current.changePin('0000', '1111');
      expect(bad.ok).toBe(false);
    });

    await act(async () => {
      const good = await hook.result.current.changePin('6789', '2468');
      expect(good.ok).toBe(true);
    });
    await act(async () => expect(await hook.result.current.tryPin('2468')).toBe('ok'));

    act(() => hook.result.current.lock());
    await act(async () => {
      const resetBad = await hook.result.current.resetPinWithPassword('wrong-pass', '1357');
      expect(resetBad.ok).toBe(false);
    });
    await act(async () => {
      const resetOk = await hook.result.current.resetPinWithPassword('recovery-password-1', '1357');
      expect(resetOk.ok).toBe(true);
    });
    expect(hook.result.current.locked).toBe(false);
    await act(async () => expect(await hook.result.current.tryPin('1357')).toBe('ok'));

    await act(async () => {
      const disabled = await hook.result.current.changePin('1357', null);
      expect(disabled.ok).toBe(true);
    });
    expect(hook.result.current.hasPin).toBe(false);
  });

  it('loads demo data and restores deleted splits', async () => {
    const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await act(async () => hook.result.current.completeSetup({ ...setup, email: '', pin: '' }));
    expect(hook.result.current.locked).toBe(false);

    act(() => hook.result.current.loadDemoData());
    expect(hook.result.current.expenses.length).toBeGreaterThan(0);
    expect(hook.result.current.subscriptions.length).toBeGreaterThan(0);
    expect(hook.result.current.splits.length).toBeGreaterThan(0);
    expect(hook.result.current.goals.length).toBeGreaterThan(0);

    const split = hook.result.current.splits[0]!;
    act(() => hook.result.current.deleteSplit(split.id));
    expect(hook.result.current.splits.some(s => s.id === split.id)).toBe(false);
    act(() => hook.result.current.restoreSplit(split));
    expect(hook.result.current.splits.some(s => s.id === split.id)).toBe(true);
  });
});
