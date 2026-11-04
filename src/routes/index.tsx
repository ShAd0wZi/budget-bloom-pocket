import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CheckCircle2, ChevronLeft, ChevronRight, CloudUpload,
  Repeat, Sparkles, Wallet,
} from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { sortByDateDesc, getCategory } from "@/lib/finance/data";
import { Card, CategoryIcon, PageHeader, useMoney } from "@/components/finance/ui";
import { BalanceCard } from "@/components/finance/BalanceCard";
import { BankSmsDetector } from "@/components/finance/BankSmsDetector";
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
  const [month, setMonth] = useState(() => new Date());

  const stats = useMemo(() => {
    const y = month.getFullYear(), m = month.getMonth();
    let spent = 0, earned = 0;
    for (const e of f.expenses) {
      const d = new Date(e.date);
      if (d.getFullYear() !== y || d.getMonth() !== m) continue;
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
  const isThisMonth = format(month, "yyyy-MM") === format(new Date(), "yyyy-MM");
  const budgetPct = f.monthlyBudget > 0 ? (stats.spent / f.monthlyBudget) * 100 : 0;

  const daysRemaining = useMemo(() => {
    if (!isThisMonth) return 1;
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return Math.max(1, daysInMonth - now.getDate() + 1);
  }, [isThisMonth]);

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
        subtitle={format(new Date(), "EEEE, MMMM d")}
        right={
          <button
            onClick={() => { haptic(5); f.lock(); }}
            aria-label="Lock app"
            className="grid h-11 w-11 place-items-center rounded-2xl bg-hero text-hero-foreground shadow-card transition active:scale-90"
          >
            <Wallet className="h-5 w-5" />
          </button>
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
          <p className="font-display text-4xl font-bold tracking-tight">{money(stats.spent)}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-hero-foreground/10 p-3">
              <p className="flex items-center gap-1 text-xs opacity-80"><ArrowDownLeft className="h-3.5 w-3.5" /> Income</p>
              <p className="mt-0.5 font-display text-lg font-bold">{money(stats.earned)}</p>
            </div>
            <div className="rounded-2xl bg-hero-foreground/10 p-3">
              <p className="flex items-center gap-1 text-xs opacity-80"><ArrowUpRight className="h-3.5 w-3.5" /> Net</p>
              <p className="mt-0.5 font-display text-lg font-bold">{money(stats.earned - stats.spent)}</p>
            </div>
          </div>
          <div className="mt-4">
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
          </div>

          {f.monthlyBudget > 0 && isThisMonth && (
            <div className="mt-3.5 flex items-center justify-between rounded-2xl bg-hero-foreground/10 px-3.5 py-2 text-xs">
              <span className="flex items-center gap-1.5 opacity-85">
                <Sparkles className="h-3.5 w-3.5 text-accent" /> Safe to spend today
              </span>
              <span className="font-display text-sm font-bold">
                {stats.spent >= f.monthlyBudget ? "Budget reached" : `${money(safeToSpendToday)} / day`}
              </span>
            </div>
          )}
        </section>
      </div>

      <div className="mt-5 px-5"><BalanceCard /></div>

      {/* quick actions */}
      <div className="mt-5 px-5">
        <button
          onClick={() => { haptic(8); void f.sync(); }}
          disabled={f.syncing}
          className="flex w-full items-center gap-3 rounded-3xl border bg-card p-4 text-left shadow-card transition active:scale-95 disabled:opacity-60"
        >
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary/10 text-primary">
            <CloudUpload className={cn("h-5 w-5", f.syncing && "animate-bounce")} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <span className="block text-sm font-semibold">{f.syncing ? "Syncing…" : "Sync now"}</span>
              {f.sheetConnected && (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Sheets
                </span>
              )}
            </div>
            <span className="block text-xs text-muted-foreground truncate">
              {f.lastSync
                ? `Last ${format(new Date(f.lastSync), "MMM d, h:mm a")}`
                : f.backendUrl
                  ? "Tap to sync with Google Sheets"
                  : "Tap to sync locally"}
            </span>
          </div>
        </button>
      </div>

      {/* upcoming renewals */}
      <div className="mt-6 px-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Upcoming renewals</h2>
          <Link to="/commitments" className="text-sm font-semibold text-primary">See all</Link>
        </div>
        {upcoming.length === 0 ? (
          <Card className="text-sm text-muted-foreground">No subscriptions yet.</Card>
        ) : (
          <Card className="divide-y p-0">
            {upcoming.map((s) => {
              const days = Math.ceil((+new Date(s.nextDue) - Date.now()) / 86400000);
              const dueIn7Days = days >= 0 && days <= 7;
              return (
                <div key={s.id} className="flex items-center gap-3 p-4">
                  <CategoryIcon id={s.category} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-semibold">{s.name}</p>
                      {dueIn7Days && (
                        <span className="rounded-full bg-warning/15 px-1.5 py-0.2 text-[10px] font-bold text-warning">
                          {days === 0 ? "Today" : `${days}d`}
                        </span>
                      )}
                    </div>
                    <p className={cn("text-xs", dueIn7Days ? "font-semibold text-warning" : "text-muted-foreground")}>
                      {days <= 0 ? "Due today" : `in ${days} day${days === 1 ? "" : "s"}`} · {format(new Date(s.nextDue), "MMM d")}
                    </p>
                  </div>
                  <p className="text-sm font-bold">{money(s.amount)}</p>
                </div>
              );
            })}
          </Card>
        )}
      </div>

      {/* recent activity */}
      <div className="mt-6 px-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Recent activity</h2>
          <Link to="/expenses" className="text-sm font-semibold text-primary">See all</Link>
        </div>
        <Card className="divide-y p-0">
          {recent.map((e) => {
            const c = getCategory(e.category);
            const income = e.type === "income";
            const isTransfer = e.type === "transfer";
            const categoryLabel = isTransfer
              ? (e.paymentMethod === "Cash" ? "Transfer to Cash" : "Transfer to Account")
              : c.label;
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
                  <p className="truncate text-xs text-muted-foreground">{categoryLabel} · {format(new Date(e.date), "MMM d")}{e.note ? ` · ${e.note}` : ""}</p>
                </div>
                <p className={cn("text-sm font-bold", income ? "text-success" : isTransfer ? "text-muted-foreground" : "text-foreground")}>
                  {income ? "+" : isTransfer ? "" : "−"}{money(e.amount, e.currency)}
                </p>
              </button>
            );
          })}
        </Card>

        {/* Bank SMS Detector */}
        <div className="mt-3">
          <BankSmsDetector />
        </div>
      </div>

      <div className="mt-6 flex items-center justify-center gap-1.5 pb-2 text-xs text-muted-foreground">
        <Repeat className="h-3.5 w-3.5" /> All data stays on this device · mirrors to sheet when connected
      </div>
    </div>
  );
}
