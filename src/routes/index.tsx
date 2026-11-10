import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { differenceInCalendarDays, format, isValid, startOfDay } from "date-fns";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CheckCircle2, ChevronLeft, ChevronRight, CloudUpload,
  Sparkles, LockKeyhole,
} from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { sortByDateDesc, getCategory } from "@/lib/finance/data";
import { useToday } from "@/lib/finance/use-today";
import { Card, CategoryIcon, PageHeader, useMoney } from "@/components/finance/ui";
import { BalanceCard } from "@/components/finance/BalanceCard";
import { BankSmsDetector } from "@/components/finance/BankSmsDetector";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Ledgerly — Home" },
      { name: "description", content: "Your money at a glance: this month's spending, budget progress, upcoming renewals and recent activity." },
      { property: "og:title", content: "Ledgerly — Home" },
      { property: "og:description", content: "Your money at a glance: spending, budgets, renewals and recent activity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Home,
});

function Home() {
  const f = useFinance();
  const { toBase, money } = useMoney();
  const today = useToday();
  const [month, setMonth] = useState(() => new Date());
  const prevTodayMonthRef = useRef(format(today, "yyyy-MM"));

  useEffect(() => {
    const nextMonthKey = format(today, "yyyy-MM");
    if (nextMonthKey !== prevTodayMonthRef.current) {
      const previousKey = prevTodayMonthRef.current;
      prevTodayMonthRef.current = nextMonthKey;
      setMonth((m) => (format(m, "yyyy-MM") === previousKey ? today : m));
    }
  }, [today]);

  const stats = useMemo(() => {
    const y = month.getFullYear(), m = month.getMonth();
    let spent = 0, earned = 0;
    for (const e of f.expenses) {
      const d = new Date(e.date);
      if (isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() !== m) continue;
      const v = toBase(e.amount, e.currency);
      if (e.type === "income") earned += v;
      else if (e.type === "expense") spent += v;
    }
    return { spent, earned };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.expenses, month, f.currency]);

  const recent = useMemo(() => sortByDateDesc(f.expenses).slice(0, 5), [f.expenses]);
  const upcoming = useMemo(
    () => [...f.subscriptions].sort((a, b) => +new Date(a.nextDue) - +new Date(b.nextDue)).slice(0, 3),
    [f.subscriptions],
  );
  const isThisMonth = format(month, "yyyy-MM") === format(today, "yyyy-MM");
  const budgetPct = f.monthlyBudget > 0 ? (stats.spent / f.monthlyBudget) * 100 : 0;

  const daysRemaining = isThisMonth
    ? Math.max(1, new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - today.getDate() + 1)
    : 1;

  const budgetRemaining = Math.max(0, f.monthlyBudget - stats.spent);
  const safeToSpendToday = Math.round(budgetRemaining / daysRemaining);

  const shift = (n: number) => {
    haptic(5);
    setMonth((m) => { const d = new Date(m); d.setMonth(d.getMonth() + n); return d; });
  };

  return (
    <div className="animate-rise">
      <PageHeader
        title={`Hi, ${f.userName}`}
        subtitle={format(today, "EEEE, MMMM d")}
        right={
          <Button variant="ghost" size="icon"
            onClick={() => { haptic(5); f.lock(); }}
            aria-label="Lock app"
            className="grid h-11 w-11 place-items-center rounded-2xl bg-hero text-hero-foreground shadow-card transition active:scale-90"
          >
            <LockKeyhole className="h-5 w-5" />
          </Button>
        }
      />

      {/* hero balance card */}
      <div className="px-5">
        <section className="rounded-3xl bg-hero p-5 text-hero-foreground shadow-card">
          <div className="flex items-center justify-between">
            <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-xl p-1.5 transition hover:bg-hero-foreground/10 active:scale-90"><ChevronLeft className="h-5 w-5" /></button>
            <p className="text-sm font-semibold opacity-90">{format(month, "MMMM yyyy")}</p>
            <button onClick={() => shift(1)} aria-label="Next month" disabled={isThisMonth} className="rounded-xl p-1.5 transition hover:bg-hero-foreground/10 active:scale-90 disabled:opacity-30"><ChevronRight className="h-5 w-5" /></button>
          </div>
          <p className="mt-4 text-sm opacity-80">Spent this month</p>
          <p className="break-words font-display text-3xl font-bold tabular-nums">{money(stats.spent)}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-xs opacity-80"><ArrowDownLeft className="h-3.5 w-3.5" /> Income</p>
              <p className="mt-0.5 break-words font-display text-lg font-bold tabular-nums">{money(stats.earned)}</p>
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-xs opacity-80"><ArrowUpRight className="h-3.5 w-3.5" /> Net</p>
              <p className="mt-0.5 break-words font-display text-lg font-bold tabular-nums">{money(stats.earned - stats.spent)}</p>
            </div>
          </div>
          {f.monthlyBudget > 0 && <div className="mt-4">
            <div className="mb-1.5 flex justify-between text-xs opacity-90">
              <span className="flex items-center gap-1.5">
                Monthly budget
                {f.autoBudget && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] bg-hero-foreground/20 px-1.5 py-0.5 rounded-full font-semibold">
                    <Sparkles className="h-2.5 w-2.5 text-accent" /> Smart ({Math.round((f.budgetSpendingRatio ?? 0.75) * 100)}%)
                  </span>
                )}
              </span>
              <span>{money(stats.spent)} / {money(f.monthlyBudget)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-hero-foreground/15">
              <div
                className={cn("h-full rounded-full transition-all duration-700", budgetPct > 100 ? "bg-destructive" : "bg-accent")}
                style={{ width: `${Math.min(100, budgetPct)}%` }}
              />
            </div>
            {budgetPct > 100 && <p className="mt-1.5 text-xs font-semibold text-accent">Over budget by {money(stats.spent - f.monthlyBudget)}</p>}
          </div>}

          {f.monthlyBudget > 0 && isThisMonth && (
            <div className="mt-3.5 flex items-center justify-between gap-2 rounded-2xl bg-hero-foreground/10 px-3.5 py-2 text-xs">
              <span className="flex items-center gap-1.5 opacity-85">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span>Safe to spend today</span>
                <span className="rounded-full bg-hero-foreground/15 px-1.5 py-0.5 text-[10px] font-semibold">
                  {daysRemaining}d left
                </span>
              </span>
              <span className="shrink-0 font-display text-sm font-bold tabular-nums">
                {stats.spent >= f.monthlyBudget ? "Budget reached" : `${money(safeToSpendToday)} / day`}
              </span>
            </div>
          )}
        </section>
      </div>

      <div className="mt-5 px-5"><BalanceCard /></div>

      {(f.sheetConnected || f.syncing) && <div role="status" className="mt-3 flex items-center justify-between gap-3 px-6 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-success" />{f.syncing ? "Saving changes…" : f.expenses.some((e) => !e.synced) ? "Changes waiting to sync" : "Up to date"}</span>
        {f.expenses.some((e) => !e.synced) && <Button variant="ghost" size="sm" disabled={f.syncing} onClick={() => void f.sync()} aria-label="Retry sync"><CloudUpload />Retry</Button>}
      </div>}

      {/* upcoming renewals */}
      {upcoming.length > 0 && <div className="mt-6 px-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Upcoming renewals</h2>
          <Link to="/commitments" className="text-sm font-semibold text-primary">See all</Link>
        </div>
        <Card className="divide-y p-0">
          {upcoming.map((s) => {
            const due = new Date(s.nextDue);
            const validDue = isValid(due);
            const days = validDue ? differenceInCalendarDays(startOfDay(due), startOfDay(today)) : 0;
            const overdue = days < 0;
            const dueIn7Days = days >= 0 && days <= 7;
            return (
              <Link key={s.id} to="/commitments" className="flex items-center gap-3 p-4 transition hover:bg-muted/40 active:bg-muted/50">
                <CategoryIcon id={s.category} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold">{s.name}</p>
                    {overdue ? (
                      <span className="rounded-full bg-destructive/15 px-1.5 py-0.2 text-[10px] font-bold text-destructive">
                        Overdue
                      </span>
                    ) : dueIn7Days ? (
                      <span className="rounded-full bg-warning/15 px-1.5 py-0.2 text-[10px] font-bold text-warning">
                        {days === 0 ? "Today" : `${days}d`}
                      </span>
                    ) : null}
                  </div>
                  <p className={cn("text-xs", overdue ? "font-semibold text-destructive" : dueIn7Days ? "font-semibold text-warning" : "text-muted-foreground")}>
                    {overdue
                      ? `Overdue by ${Math.abs(days)}d`
                      : days === 0
                        ? "Due today"
                        : `in ${days} day${days === 1 ? "" : "s"}`} · {validDue ? format(due, "MMM d") : "Unknown date"}
                  </p>
                </div>
                <p className="text-sm font-bold">{money(s.amount)}</p>
              </Link>
            );
          })}
        </Card>
      </div>}

      {/* recent activity */}
      <div className="mt-6 px-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Recent activity</h2>
          <Link to="/expenses" className="text-sm font-semibold text-primary">See all</Link>
        </div>
        {recent.length === 0 ? <div className="border-t py-5"><p className="text-sm text-muted-foreground">No transactions yet.</p><Button className="mt-3" onClick={() => f.openForm()}>Add expense</Button></div> : <Card className="divide-y p-0">
          {recent.map((e) => {
            const c = getCategory(e.category);
            const income = e.type === "income";
            const isTransfer = e.type === "transfer";
            const categoryLabel = isTransfer
              ? (e.paymentMethod === "Cash" ? "Transfer to Cash" : "Transfer to Account")
              : c.label;
            const d = new Date(e.date);
            const dateLabel = isValid(d) ? format(d, "MMM d") : "Unknown";
            return (
              <button key={e.id} onClick={() => { haptic(5); f.openDetail(e); }} className="flex w-full items-center gap-3 p-4 text-left transition active:bg-muted/50">
                {isTransfer ? (
                  <span aria-label="Transfer" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-muted text-primary">
                    <ArrowLeftRight className="h-5 w-5" />
                  </span>
                ) : (
                  <CategoryIcon id={e.category} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{e.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{categoryLabel} · {dateLabel}{e.note ? ` · ${e.note}` : ""}</p>
                </div>
                <p className={cn("text-sm font-bold", income ? "text-success" : isTransfer ? "text-muted-foreground" : "text-foreground")}>
                  {income ? "+" : isTransfer ? "" : "−"}{money(e.amount, e.currency)}
                </p>
              </button>
            );
          })}
        </Card>}

        {/* Bank SMS Detector: prominent card when detected, compact disclosed import when idle */}
        <div className="mt-5">
          <BankSmsDetector />
        </div>
      </div>

    </div>
  );
}
