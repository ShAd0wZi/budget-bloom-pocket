import { endOfDay, endOfWeek, startOfDay, startOfMonth, startOfWeek, isWithinInterval, format, isValid } from 'date-fns';
import { convert, type Expense } from './data';

// Presentation totals use complete local calendar dates, independent of list filters.
export function dailySpendingTotals(expenses: Expense[], currency: string) {
  const totals = new Map<string, number>();
  for (const expense of expenses) {
    if (expense.type !== 'expense') continue;
    const date = new Date(expense.date);
    if (!isValid(date)) continue;
    const day = format(date, 'yyyy-MM-dd');
    totals.set(day, (totals.get(day) ?? 0) + convert(expense.amount, expense.currency, currency));
  }
  return totals;
}

export function spendingSummary(expenses: Expense[], currency: string, monthlyBudget: number, now = new Date()) {
  const today = { start: startOfDay(now), end: endOfDay(now) };
  const week = { start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) };
  let todaySpent = 0, weekSpent = 0, monthSpent = 0;
  for (const expense of expenses) {
    if (expense.type !== 'expense') continue;
    const date = new Date(expense.date);
    if (!isValid(date)) continue;
    const amount = convert(expense.amount, expense.currency, currency);
    if (isWithinInterval(date, today)) todaySpent += amount;
    if (isWithinInterval(date, week)) weekSpent += amount;
    if (date >= startOfMonth(now) && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()) monthSpent += amount;
  }
  const daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);
  return { todaySpent, weekSpent, monthSpent, daysLeft, safeToday: Math.round(Math.max(0, monthlyBudget - monthSpent) / daysLeft), budgetReached: monthlyBudget > 0 && monthSpent >= monthlyBudget };
}
