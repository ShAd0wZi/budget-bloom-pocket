import { describe, expect, it } from 'vitest';
import { spendingSummary } from './spending-summary';
import type { Expense } from './data';
const tx = (amount: number, date: string, type: Expense['type'] = 'expense', currency = 'LKR') => ({ amount, date, type, currency }) as Expense;
describe('Expenses spending summaries', () => {
  it('totals today and Monday–Sunday week without counting income or transfers', () => {
    const result = spendingSummary([tx(100, '2026-11-07T10:00:00'), tx(200, '2026-11-02T00:00:00'), tx(400, '2026-11-01T23:59:59'), tx(900, '2026-11-07', 'income'), tx(500, '2026-11-07', 'transfer')], 'LKR', 7450, new Date(2026, 10, 7));
    expect(result.todaySpent).toBe(100);
    expect(result.weekSpent).toBe(300);
  });
  it('matches Home daily allowance and never offers a negative allowance', () => {
    const now = new Date(2026, 10, 7);
    expect(spendingSummary([tx(5304, '2026-11-07')], 'LKR', 7450, now).safeToday).toBe(89);
    expect(spendingSummary([tx(8000, '2026-11-07')], 'LKR', 7450, now)).toMatchObject({ safeToday: 0, budgetReached: true });
  });
  it('converts totals to the profile currency and shows zero with no expenses', () => {
    const now = new Date(2026, 10, 7);
    expect(spendingSummary([tx(92, '2026-11-07', 'expense', 'EUR')], 'USD', 0, now).todaySpent).toBeCloseTo(100);
    expect(spendingSummary([], 'LKR', 0, now)).toMatchObject({ todaySpent: 0, weekSpent: 0, safeToday: 0 });
  });
});