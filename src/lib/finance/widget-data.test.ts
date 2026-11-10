import { describe, expect, it } from 'vitest';
import { createWidgetData } from './widget-data';
import { fmt, type Expense } from './data';

const transaction = (type: Expense['type'], amount: number, paymentMethod: string, date = '2026-11-07T12:00:00') =>
  ({ id: `${type}-${amount}`, type, amount, paymentMethod, date, currency: 'LKR', title: 'Test', note: '', category: 'other', synced: true }) as Expense;
const now = new Date(2026, 10, 7);
describe('home-screen widget totals match the app cards', () => {
  it('shows both pockets and total from transactions, with no starting amounts', () => {
    const snapshot = createWidgetData([
      transaction('income', 9316, 'Card'), transaction('expense', 5304, 'Card'), transaction('transfer', 1290, 'Cash'),
    ], 'LKR', 7450, 1500, true, 0.8, now);
    expect(snapshot.cash).toBe(fmt(1290, 'LKR'));
    expect(snapshot.account).toBe(fmt(2722, 'LKR'));
    expect(snapshot.total).toBe(fmt(4012, 'LKR'));
    expect(snapshot.lowBalanceText).toBe(`Low cash — below ${fmt(1500, 'LKR')}`);
  });
  it('shows monthly income, net, budget progress and pre-formats daily allowances across remaining days of month', () => {
    const snapshot = createWidgetData([
      transaction('income', 9316, 'Card'), transaction('expense', 5304, 'Card'), transaction('expense', 900, 'Cash', '2026-10-07T12:00:00'),
    ], 'LKR', 7450, 0, true, 0.8, now);
    expect(snapshot.spent).toBe(fmt(5304, 'LKR'));
    expect(snapshot.income).toBe(fmt(9316, 'LKR'));
    expect(snapshot.net).toBe(fmt(4012, 'LKR'));
    expect(snapshot.budgetProgress).toBe(71);
    expect(snapshot.safeToSpend).toBe(`${fmt(89, 'LKR')} / day`);
    expect(snapshot.safeToSpendMonth).toBe('2026-11');
    expect(snapshot.safeToSpendByDay?.['2026-11-07']).toBe(`${fmt(89, 'LKR')} / day`);
    expect(snapshot.safeToSpendByDay?.['2026-11-08']).toBe(`${fmt(93, 'LKR')} / day`);
    expect(snapshot.safeToSpendByDay?.['2026-11-30']).toBe(`${fmt(2146, 'LKR')} / day`);
  });
  it('handles an empty snapshot and clamps over-budget progress', () => {
    const empty = createWidgetData([], 'LKR', 0, 0, false, 0.8, now);
    expect(empty.total).toBe(fmt(0, 'LKR'));
    expect(empty.budgetProgress).toBe(0);
    expect(empty.safeToSpend).toBe('No budget set');
    const over = createWidgetData([transaction('expense', 100, 'Cash')], 'LKR', 50, 0, false, 0.8, now);
    expect(over.budgetProgress).toBe(100);
    expect(over.safeToSpend).toBe('Budget reached');
    expect(over.cashNegative).toBe(true);
  });
});
