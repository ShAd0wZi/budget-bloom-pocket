import { endOfDay, endOfMonth, endOfWeek, startOfDay, startOfMonth, startOfWeek, isWithinInterval, format, isValid } from 'date-fns';
import { advanceDue, convert, type Expense, type Subscription } from './data';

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

export function upcomingBillsInMonth(subscriptions: Subscription[], now = new Date()): number {
  const dayStart = startOfDay(now);
  const monthEnd = endOfMonth(now);
  let total = 0;
  for (const sub of subscriptions) {
    if (!Number.isFinite(sub.amount) || sub.amount <= 0) continue;
    let due = new Date(sub.nextDue);
    if (!isValid(due) || due > monthEnd || due < dayStart) continue;
    let guard = 0;
    while (due <= monthEnd && guard < 31) {
      total += sub.amount;
      if (sub.frequency !== 'daily' && sub.frequency !== 'weekly') break;
      const nextIso = advanceDue(due.toISOString(), sub.frequency);
      const nextDate = new Date(nextIso);
      if (!isValid(nextDate) || nextDate <= due) break;
      due = nextDate;
      guard++;
    }
  }
  return total;
}

export function spendingSummary(
  expenses: Expense[],
  currency: string,
  monthlyBudget: number,
  now = new Date(),
  subscriptions: Subscription[] = [],
) {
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
  const upcomingBillsTotal = upcomingBillsInMonth(subscriptions, now);
  const remainingBudget = Math.max(0, monthlyBudget - monthSpent);
  const remainingAfterBills = Math.max(0, remainingBudget - upcomingBillsTotal);
  return {
    todaySpent,
    weekSpent,
    monthSpent,
    daysLeft,
    upcomingBillsTotal,
    remainingBudget,
    remainingAfterBills,
    safeToday: Math.round(remainingAfterBills / daysLeft),
    budgetReached: monthlyBudget > 0 && (monthSpent >= monthlyBudget || remainingAfterBills <= 0),
  };
}
