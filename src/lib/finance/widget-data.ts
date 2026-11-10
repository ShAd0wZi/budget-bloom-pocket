import { computeBalances } from './balances';
import { convert, fmt, type Expense } from './data';
import type { WidgetData } from './widget';

/** Presentation snapshot only: the same transaction totals and budget as Home. */
export function createWidgetData(
  expenses: Expense[], currency: string, monthlyBudget: number,
  lowBalance: number, autoBudget: boolean, spendingRatio: number, now = new Date(),
): WidgetData {
  let spent = 0, income = 0;
  for (const expense of expenses) {
    const date = new Date(expense.date);
    if (isNaN(date.getTime()) || date.getFullYear() !== now.getFullYear() || date.getMonth() !== now.getMonth()) continue;
    const amount = convert(expense.amount, expense.currency, currency);
    if (expense.type === 'expense') spent += amount;
    else if (expense.type === 'income') income += amount;
  }
  const balances = computeBalances(expenses, (amount, from) => convert(amount, from, currency));
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);
  const formatSafeForDaysLeft = (left: number) =>
    monthlyBudget <= 0
      ? 'No budget set'
      : spent >= monthlyBudget
        ? 'Budget reached'
        : `${fmt(Math.round(Math.max(0, monthlyBudget - spent) / Math.max(1, left)), currency)} / day`;
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const safeToSpendByDay: Record<string, string> = {};
  for (let day = now.getDate(); day <= daysInMonth; day++) {
    const key = `${monthPrefix}-${String(day).padStart(2, '0')}`;
    safeToSpendByDay[key] = formatSafeForDaysLeft(daysInMonth - day + 1);
  }
  const low = lowBalance > 0
    ? [balances.cash < lowBalance && 'cash', balances.account < lowBalance && 'account'].filter(Boolean)
    : [];
  return {
    spent: fmt(spent, currency), cash: fmt(balances.cash, currency), account: fmt(balances.account, currency),
    total: fmt(balances.total, currency), income: fmt(income, currency), net: fmt(income - spent, currency),
    month: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    budgetPct: monthlyBudget > 0 ? `${Math.round(spent / monthlyBudget * 100)}% of budget` : 'No budget set',
    budgetProgress: monthlyBudget > 0 ? Math.min(100, Math.round(spent / monthlyBudget * 100)) : 0,
    budgetAmounts: `${fmt(spent, currency)} / ${fmt(monthlyBudget, currency)}`,
    budgetLabel: autoBudget ? `Monthly budget · Smart (${Math.round(spendingRatio * 100)}%)` : 'Monthly budget',
    safeToSpend: formatSafeForDaysLeft(daysLeft),
    safeToSpendByDay,
    safeToSpendMonth: monthPrefix,
    lowBalanceText: low.length ? `Low ${low.join(' & ')} — below ${fmt(lowBalance, currency)}` : '',
    cashNegative: balances.cash < 0, accountNegative: balances.account < 0,
    overBudget: monthlyBudget > 0 && spent > monthlyBudget,
  };
}
