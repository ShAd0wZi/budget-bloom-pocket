import { convert, type Expense, type Subscription } from './data';

export interface SmartBudgetResult {
  monthlyIncome: number;
  recommendedBudget: number;
  savingsTarget: number;
  savingsRatePct: number;
  fixedMonthlyCommitments: number;
  discretionaryBudget: number;
  hasIncomeData: boolean;
  confidence: 'high' | 'medium' | 'none';
  incomeMonthsCount: number;
  summary: string;
}

/**
 * Calculates monthly equivalent of a subscription based on frequency.
 */
export function getMonthlySubscriptionCost(
  subscriptions: Subscription[],
  targetCurrency: string,
  convertFn: (amount: number, from: string, to: string) => number = convert
): number {
  let totalMonthly = 0;
  for (const s of subscriptions) {
    const amt = convertFn(s.amount, targetCurrency, targetCurrency);
    switch (s.frequency) {
      case 'daily':
        totalMonthly += amt * 30.42;
        break;
      case 'weekly':
        totalMonthly += amt * 4.33;
        break;
      case 'monthly':
        totalMonthly += amt;
        break;
      case 'yearly':
        totalMonthly += amt / 12;
        break;
    }
  }
  return Math.round(totalMonthly);
}

/**
 * Intelligently computes an optimal monthly spending budget based on historical and current incomes.
 * Default spending ratio: 75% of income, leaving 25% for savings (standard 50/30/20 guideline).
 */
export function calculateSmartBudget(
  expenses: Expense[],
  subscriptions: Subscription[] = [],
  targetCurrency = 'USD',
  spendingRatio = 0.75,
  convertFn: (amount: number, from: string, to: string) => number = convert
): SmartBudgetResult {
  const incomesByMonth: Record<string, number> = {};
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  for (const e of expenses) {
    if (e.type !== 'income' || e.category === 'carryover') continue;
    const d = new Date(e.date);
    if (isNaN(d.getTime())) continue;
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const value = convertFn(e.amount, e.currency || targetCurrency, targetCurrency);
    incomesByMonth[monthKey] = (incomesByMonth[monthKey] || 0) + value;
  }

  const monthKeys = Object.keys(incomesByMonth);
  const incomeMonthsCount = monthKeys.length;

  if (incomeMonthsCount === 0) {
    const fixed = getMonthlySubscriptionCost(subscriptions, targetCurrency, convertFn);
    return {
      monthlyIncome: 0,
      recommendedBudget: 0,
      savingsTarget: 0,
      savingsRatePct: Math.round((1 - spendingRatio) * 100),
      fixedMonthlyCommitments: fixed,
      discretionaryBudget: 0,
      hasIncomeData: false,
      confidence: 'none',
      incomeMonthsCount: 0,
      summary: 'No income logged yet. Log your income (e.g. Salary) to auto-calculate your budget.',
    };
  }

  const currentMonthIncome = incomesByMonth[currentMonthKey] || 0;
  const allMonthlyIncomes = Object.values(incomesByMonth);
  const totalIncomeAll = allMonthlyIncomes.reduce((a, b) => a + b, 0);
  const avgMonthlyIncome = totalIncomeAll / incomeMonthsCount;

  // If current month has income, take the higher of (current month, average past months)
  // so mid-month paychecks or bonuses don't under-budget or cause erratic swings.
  const representativeIncome = Math.max(currentMonthIncome, avgMonthlyIncome);
  const roundedIncome = Math.round(representativeIncome);

  // Compute recommended budget: spendingRatio of income, rounded to nearest 10
  const rawBudget = representativeIncome * spendingRatio;
  const recommendedBudget = Math.max(50, Math.round(rawBudget / 10) * 10);
  const savingsTarget = Math.max(0, roundedIncome - recommendedBudget);
  const fixedMonthlyCommitments = getMonthlySubscriptionCost(subscriptions, targetCurrency, convertFn);
  const discretionaryBudget = Math.max(0, recommendedBudget - fixedMonthlyCommitments);

  const savingsRatePct = Math.round((1 - spendingRatio) * 100);
  const confidence = incomeMonthsCount >= 2 ? 'high' : 'medium';

  return {
    monthlyIncome: roundedIncome,
    recommendedBudget,
    savingsTarget,
    savingsRatePct,
    fixedMonthlyCommitments,
    discretionaryBudget,
    hasIncomeData: true,
    confidence,
    incomeMonthsCount,
    summary: `Recommended ${Math.round(spendingRatio * 100)}% spending cap based on your ${targetCurrency} ${roundedIncome.toLocaleString()} monthly income, retaining ${savingsRatePct}% for savings.`,
  };
}
