import { describe, expect, it } from 'vitest';
import { calculateSmartBudget, getMonthlySubscriptionCost } from './smartBudget';
import type { Expense, Subscription } from './data';

const mockTx = (id: string, title: string, amount: number, type: 'expense' | 'income', date = new Date().toISOString()): Expense => ({
  id,
  title,
  note: '',
  amount,
  currency: 'USD',
  category: type === 'income' ? 'salary' : 'food',
  date,
  type,
  paymentMethod: 'Card',
  synced: true,
});

describe('calculateSmartBudget', () => {
  it('returns zero and summary when no incomes exist', () => {
    const expenses: Expense[] = [mockTx('1', 'Lunch', 15, 'expense')];
    const res = calculateSmartBudget(expenses, [], 'USD');
    expect(res.hasIncomeData).toBe(false);
    expect(res.monthlyIncome).toBe(0);
    expect(res.recommendedBudget).toBe(0);
  });

  it('calculates 75% budget from single income', () => {
    const expenses: Expense[] = [mockTx('1', 'Salary', 4000, 'income')];
    const res = calculateSmartBudget(expenses, [], 'USD', 0.75);
    expect(res.hasIncomeData).toBe(true);
    expect(res.monthlyIncome).toBe(4000);
    expect(res.recommendedBudget).toBe(3000);
    expect(res.savingsTarget).toBe(1000);
    expect(res.savingsRatePct).toBe(25);
  });

  it('handles multi-month average income and subscriptions', () => {
    const now = new Date();
    const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const expenses: Expense[] = [
      mockTx('1', 'October Salary', 3500, 'income', prevMonth.toISOString()),
      mockTx('2', 'November Salary', 3700, 'income', now.toISOString()),
    ];
    const subs: Subscription[] = [
      { id: 's1', name: 'Netflix', amount: 20, frequency: 'monthly', nextDue: now.toISOString(), category: 'entertainment' },
    ];
    const res = calculateSmartBudget(expenses, subs, 'USD', 0.75);
    expect(res.hasIncomeData).toBe(true);
    expect(res.confidence).toBe('high');
    expect(res.monthlyIncome).toBe(3700); // Higher of current vs average
    expect(res.recommendedBudget).toBe(2780); // 3700 * 0.75 = 2775 -> rounded to 2780
    expect(res.fixedMonthlyCommitments).toBe(20);
    expect(res.discretionaryBudget).toBe(2760);
  });

  it('converts weekly and yearly subscriptions correctly', () => {
    const subs: Subscription[] = [
      { id: 's1', name: 'Gym', amount: 10, frequency: 'weekly', nextDue: new Date().toISOString(), category: 'health' },
      { id: 's2', name: 'Amazon Prime', amount: 120, frequency: 'yearly', nextDue: new Date().toISOString(), category: 'shopping' },
    ];
    const cost = getMonthlySubscriptionCost(subs, 'USD');
    // 10 * 4.33 = 43.3 + 120 / 12 = 10 -> 53.3 -> rounded to 53
    expect(cost).toBe(53);
  });

  it('excludes carry-over income from monthly income calculation', () => {
    const expenses: Expense[] = [
      { ...mockTx('1', 'Last Month Left', 1500, 'income'), category: 'carryover' },
      mockTx('2', 'Salary', 4000, 'income'),
    ];
    const res = calculateSmartBudget(expenses, [], 'USD', 0.75);
    expect(res.monthlyIncome).toBe(4000);
    expect(res.recommendedBudget).toBe(3000);
  });
});
