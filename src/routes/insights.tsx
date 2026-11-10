import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, PieChart, TrendingDown, TrendingUp } from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { CATEGORIES, getCategory } from "@/lib/finance/data";
import { useToday } from "@/lib/finance/use-today";
import { Bar, Card, CategoryIcon, EmptyState, PageHeader, useMoney } from "@/components/finance/ui";
import { spendByPocket } from "@/lib/finance/balances";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "Ledgerly — Insights" },
      { name: "description", content: "Where your money goes: category breakdown, monthly trends and budget health." },
      { property: "og:title", content: "Ledgerly — Insights" },
      { property: "og:description", content: "Category breakdown, monthly trends and budget health." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Insights,
});

function Insights() {
  const f = useFinance();
  const { toBase, money } = useMoney();
  const today = useToday();
  const [month, setMonth] = useState(() => new Date());
  const [selectedBar, setSelectedBar] = useState(5);
  const prevTodayMonthRef = useRef(format(today, "yyyy-MM"));

  useEffect(() => {
    const nextMonthKey = format(today, "yyyy-MM");
    if (nextMonthKey !== prevTodayMonthRef.current) {
      const previousKey = prevTodayMonthRef.current;
      prevTodayMonthRef.current = nextMonthKey;
      setMonth((m) => (format(m, "yyyy-MM") === previousKey ? today : m));
    }
  }, [today]);

  const data = useMemo(() => {
    const y = month.getFullYear(), m = month.getMonth();
    let spent = 0, earned = 0;
    const byCat = new Map<string, number>();
    for (const e of f.expenses) {
      const d = new Date(e.date);
      if (isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() !== m) continue;
      const v = toBase(e.amount, e.currency);
      if (e.type === "income") earned += v;
      else if (e.type === "expense") { spent += v; byCat.set(e.category, (byCat.get(e.category) ?? 0) + v); }
    }
    const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    const pocket = spendByPocket(f.expenses.filter((e) => { const d = new Date(e.date); return !isNaN(d.getTime()) && d.getFullYear() === y && d.getMonth() === m; }), toBase);
    return { spent, earned, cats, pocket };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.expenses, month, f.currency]);

  const trend = useMemo(() => {
    const out: { label: string; fullLabel: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(month.getFullYear(), month.getMonth() - i, 1);
      let total = 0;
      for (const e of f.expenses) {
        const ed = new Date(e.date);
        if (!isNaN(ed.getTime()) && e.type === "expense" && ed.getFullYear() === d.getFullYear() && ed.getMonth() === d.getMonth())
          total += toBase(e.amount, e.currency);
      }
      out.push({ label: format(d, "MMM"), fullLabel: format(d, "MMMM yyyy"), total });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.expenses, month, f.currency]);

  const maxTrend = Math.max(1, ...trend.map((t) => t.total));
  const isThisMonth = format(month, "yyyy-MM") === format(today, "yyyy-MM");
  const net = data.earned - data.spent;
  const savingsRate = data.earned > 0 ? Math.max(0, (net / data.earned) * 100) : 0;
  const activeBar = trend[selectedBar] ?? trend[trend.length - 1];
  const monthStr = format(month, "yyyy-MM");
  const configuredLimits = CATEGORIES.filter((c) => (f.budgets[monthStr]?.[c.id] ?? 0) > 0);

  const shift = (n: number) => {
    haptic(5);
    setMonth((m) => { const d = new Date(m); d.setMonth(d.getMonth() + n); return d; });
  };

  return (
    <div className="animate-rise">
      <PageHeader
        title="Insights"
        subtitle="Understand your money"
        right={
          <div className="flex items-center gap-1 rounded-2xl border bg-card p-1 shadow-card">
            <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-xl p-1.5 transition hover:bg-muted active:scale-90"><ChevronLeft className="h-4 w-4" /></button>
            <span className="w-[4.5rem] text-center text-xs font-bold">{format(month, "MMM yyyy")}</span>
            <button onClick={() => shift(1)} aria-label="Next month" disabled={isThisMonth} className="rounded-xl p-1.5 transition hover:bg-muted active:scale-90 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
          </div>
        }
      />

      {/* summary */}
      <div className="grid grid-cols-2 gap-3 px-5">
        <Card className="min-w-0 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><TrendingDown className="h-3.5 w-3.5 text-destructive" /> Spent</p>
          <p className="mt-1 break-words font-display text-lg font-bold tabular-nums">{money(data.spent)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{f.monthlyBudget > 0 ? `${Math.round((data.spent / f.monthlyBudget) * 100)}% of budget` : "No budget set"}</p>
        </Card>
        <Card className="min-w-0 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><TrendingUp className={cn("h-3.5 w-3.5", net < 0 ? "text-destructive" : "text-success")} /> Net saved</p>
          <p className={cn("mt-1 break-words font-display text-lg font-bold tabular-nums", net < 0 && "text-destructive")}>{net < 0 ? "−" : ""}{money(Math.abs(net))}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.earned > 0
              ? net < 0
                ? "Spent more than earned"
                : `${Math.round(savingsRate)}% savings rate`
              : "No income logged"}
          </p>
        </Card>
      </div>

      {/* cash vs card */}
      {data.spent > 0 && (
        <div className="mt-3 px-5">
          <Card>
            <p className="text-xs font-semibold text-muted-foreground">Cash vs account spending</p>
            <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-muted">
              <div className="bg-warning" style={{ width: `${(data.pocket.cash / data.spent) * 100}%` }} />
              <div className="bg-primary" style={{ width: `${(data.pocket.account / data.spent) * 100}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs tabular-nums">
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-warning" />Cash {money(data.pocket.cash)}</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-primary" />Account {money(data.pocket.account)}</span>
            </div>
          </Card>
        </div>
      )}

      {/* category breakdown */}
      <div className="mt-6 px-5">
        <h2 className="mb-2 font-display text-lg font-bold">By category</h2>
        {data.cats.length === 0 ? (
          <EmptyState icon={<PieChart className="h-8 w-8" />} title="No spending yet" body={format(month, "MMMM yyyy")} />
        ) : (
          <Card className="space-y-4">
            {data.cats.map(([id, total]) => {
              const c = getCategory(id);
              const pct = data.spent > 0 ? (total / data.spent) * 100 : 0;
              return (
                <Link key={id} to="/expenses" search={{ cat: id }} onClick={() => haptic(4)} className="block rounded-xl transition hover:opacity-85">
                  <div className="mb-1.5 flex items-center gap-2.5">
                    <CategoryIcon id={id} size="sm" />
                    <span className="flex-1 text-sm font-semibold">{c.label}</span>
                    <span className="text-xs text-muted-foreground">{Math.round(pct)}%</span>
                    <span className="shrink-0 text-right text-sm font-bold">{money(total)}</span>
                  </div>
                  <Bar value={pct} color={c.color} />
                </Link>
              );
            })}
          </Card>
        )}
      </div>

      {/* 6-month trend */}
      <div className="mt-6 px-5">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold">6-month trend</h2>
          {activeBar && (
            <span className="text-xs font-semibold tabular-nums text-primary">
              {activeBar.fullLabel}: {money(activeBar.total)}
            </span>
          )}
        </div>
        <Card>
          <div className="flex h-36 items-end gap-2" role="group" aria-label="Spending over the last six months">
            {trend.map((t, i) => {
              const active = i === selectedBar;
              return (
                <button
                  key={t.fullLabel}
                  type="button"
                  onClick={() => { haptic(4); setSelectedBar(i); }}
                  aria-label={`${t.fullLabel}: ${money(t.total)}`}
                  aria-pressed={active}
                  className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 focus:outline-none"
                >
                  <div
                    className={cn("w-full rounded-t-lg transition-all duration-500", active ? "bg-primary" : "bg-primary/25 hover:bg-primary/40")}
                    style={{ height: `${Math.max(4, (t.total / maxTrend) * 110)}px` }}
                  />
                  <span className={cn("text-[10px] font-semibold", active ? "text-primary" : "text-muted-foreground")}>{t.label}</span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* category budgets */}
      <div className="mt-6 px-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Category budgets</h2>
          <Link to="/settings" className="text-xs font-semibold text-primary">Manage</Link>
        </div>
        {configuredLimits.length === 0 ? (
          <Card className="flex items-center justify-between gap-3 py-4">
            <p className="text-xs text-muted-foreground">No per-category limits set for {format(month, "MMM")}.</p>
            <Link to="/settings" className="shrink-0 text-xs font-semibold text-primary">Set limits</Link>
          </Card>
        ) : (
          <Card className="space-y-4">
            {configuredLimits.map((c) => {
              const limit = f.budgets[monthStr]?.[c.id] ?? 0;
              const used = data.cats.find(([id]) => id === c.id)?.[1] ?? 0;
              const pct = (used / limit) * 100;
              return (
                <div key={c.id}>
                  <div className="mb-1.5 flex items-center gap-2.5">
                    <CategoryIcon id={c.id} size="sm" />
                    <span className="flex-1 text-sm font-semibold">{c.label}</span>
                    <span className={cn("text-xs font-semibold", pct > 100 ? "text-destructive" : "text-muted-foreground")}>
                      {money(used)} / {money(limit)}
                    </span>
                  </div>
                  <Bar value={pct} color={pct > 100 ? "var(--destructive)" : c.color} />
                </div>
              );
            })}
          </Card>
        )}
      </div>
    </div>
  );
}
