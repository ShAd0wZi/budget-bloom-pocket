import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, PieChart, TrendingDown, TrendingUp } from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { CATEGORIES, getCategory } from "@/lib/finance/data";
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
  const [month, setMonth] = useState(() => new Date());

  const data = useMemo(() => {
    const y = month.getFullYear(), m = month.getMonth();
    let spent = 0, earned = 0;
    const byCat = new Map<string, number>();
    for (const e of f.expenses) {
      const d = new Date(e.date);
      if (d.getFullYear() !== y || d.getMonth() !== m) continue;
      const v = toBase(e.amount, e.currency);
      if (e.type === "income") earned += v;
      else if (e.type === "expense") { spent += v; byCat.set(e.category, (byCat.get(e.category) ?? 0) + v); }
    }
    const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    const pocket = spendByPocket(f.expenses.filter((e) => { const d = new Date(e.date); return d.getFullYear() === y && d.getMonth() === m; }), toBase);
    return { spent, earned, cats, pocket };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.expenses, month, f.currency]);

  const trend = useMemo(() => {
    const out: { label: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(month.getFullYear(), month.getMonth() - i, 1);
      let total = 0;
      for (const e of f.expenses) {
        const ed = new Date(e.date);
        if (e.type === "expense" && ed.getFullYear() === d.getFullYear() && ed.getMonth() === d.getMonth())
          total += toBase(e.amount, e.currency);
      }
      out.push({ label: format(d, "MMM"), total });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.expenses, month, f.currency]);

  const maxTrend = Math.max(1, ...trend.map((t) => t.total));
  const isThisMonth = format(month, "yyyy-MM") === format(new Date(), "yyyy-MM");
  const top = data.cats[0];
  const savingsRate = data.earned > 0 ? Math.max(0, ((data.earned - data.spent) / data.earned) * 100) : 0;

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
        <Card>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><TrendingDown className="h-3.5 w-3.5 text-destructive" /> Spent</p>
          <p className="mt-1 font-display text-2xl font-bold">{money(data.spent)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{f.monthlyBudget > 0 ? `${Math.round((data.spent / f.monthlyBudget) * 100)}% of budget` : "No budget set"}</p>
        </Card>
        <Card>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><TrendingUp className="h-3.5 w-3.5 text-success" /> Saved</p>
          <p className="mt-1 font-display text-2xl font-bold">{money(Math.max(0, data.earned - data.spent))}</p>
          <p className="mt-1 text-xs text-muted-foreground">{data.earned > 0 ? `${Math.round(savingsRate)}% savings rate` : "No income logged"}</p>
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
            <div className="mt-2 flex justify-between text-xs">
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-warning" />Cash {money(data.pocket.cash)}</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-primary" />Account {money(data.pocket.account)}</span>
            </div>
          </Card>
        </div>
      )}

      {/* top category callout */}
      {top && (
        <div className="mt-4 px-5">
          <Card className="flex items-center gap-3 bg-hero text-hero-foreground">
            <CategoryIcon id={top[0]} size="lg" />
            <div>
              <p className="text-xs opacity-80">Top category this month</p>
              <p className="font-display text-lg font-bold">{getCategory(top[0]).label} · {money(top[1])}</p>
            </div>
          </Card>
        </div>
      )}

      {/* category breakdown */}
      <div className="mt-6 px-5">
        <h2 className="mb-2 font-display text-lg font-bold">By category</h2>
        {data.cats.length === 0 ? (
          <Card><EmptyState icon={<PieChart className="h-8 w-8" />} title="No spending yet" body="Log some expenses this month and your breakdown will appear here." /></Card>
        ) : (
          <Card className="space-y-4">
            {data.cats.map(([id, total]) => {
              const c = getCategory(id);
              const pct = data.spent > 0 ? (total / data.spent) * 100 : 0;
              return (
                <div key={id}>
                  <div className="mb-1.5 flex items-center gap-2.5">
                    <CategoryIcon id={id} size="sm" />
                    <span className="flex-1 text-sm font-semibold">{c.label}</span>
                    <span className="text-xs text-muted-foreground">{Math.round(pct)}%</span>
                    <span className="shrink-0 text-right text-sm font-bold">{money(total)}</span>
                  </div>
                  <Bar value={pct} color={c.color} />
                </div>
              );
            })}
          </Card>
        )}
      </div>

      {/* 6-month trend */}
      <div className="mt-6 px-5">
        <h2 className="mb-2 font-display text-lg font-bold">6-month trend</h2>
        <Card>
          <div className="flex h-36 items-end gap-2" role="img" aria-label="Bar chart of spending over the last six months">
            {trend.map((t, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-[10px] font-semibold text-muted-foreground">{t.total > 0 ? money(t.total).replace(/\.00$/, "") : ""}</span>
                <div
                  className={cn("w-full rounded-t-lg transition-all duration-700", i === trend.length - 1 ? "bg-primary" : "bg-primary/25")}
                  style={{ height: `${Math.max(4, (t.total / maxTrend) * 100)}%` }}
                />
                <span className="text-[10px] font-semibold text-muted-foreground">{t.label}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* category budgets */}
      <div className="mt-6 px-5">
        <h2 className="mb-2 font-display text-lg font-bold">Category budgets</h2>
        <Card className="space-y-4">
          {CATEGORIES.filter((c) => (f.budgets[format(month, "yyyy-MM")]?.[c.id] ?? 0) > 0).length === 0 && (
            <p className="text-sm text-muted-foreground">No per-category budgets set. Add them in Settings to track limits here.</p>
          )}
          {CATEGORIES.map((c) => {
            const limit = f.budgets[format(month, "yyyy-MM")]?.[c.id] ?? 0;
            if (limit <= 0) return null;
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
      </div>
    </div>
  );
}
