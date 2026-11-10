import { useMemo, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { ArrowLeftRight, Banknote, ChevronDown, ChevronUp, CreditCard, Wallet } from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { computeBalances } from "@/lib/finance/balances";
import { useToday } from "@/lib/finance/use-today";
import { useMoney } from "./ui";
import { cn } from "@/lib/utils";

export function GlancePill() {
  const f = useFinance();
  const loc = useLocation();
  const { toBase, money } = useMoney();
  const [expanded, setExpanded] = useState(false);
  const today = useToday();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const b = useMemo(() => computeBalances(f.expenses, toBase), [f.expenses, f.currency]);

  // Compute month spent & budget progress
  const y = today.getFullYear(), m = today.getMonth();
  const spent = useMemo(() => {
    let s = 0;
    for (const e of f.expenses) {
      const d = new Date(e.date);
      if (!isNaN(d.getTime()) && d.getFullYear() === y && d.getMonth() === m && e.type === "expense") {
        s += toBase(e.amount, e.currency);
      }
    }
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.expenses, f.currency, y, m]);

  // Don't show on Home (route /) because Home already has the large Hero balance card
  // Don't show on Settings or if user disabled it
  if (!f.glancePill || loc.pathname === "/" || loc.pathname.startsWith("/settings")) {
    return null;
  }

  const budgetPct = f.monthlyBudget > 0 ? Math.round((spent / f.monthlyBudget) * 100) : null;
  const isOverBudget = budgetPct !== null && budgetPct > 100;

  return (
    <aside aria-label="Quick balance pill" className="sticky top-2 z-30 mx-auto flex flex-col items-center px-4">
      <button
        onClick={() => {
          haptic(5);
          setExpanded((p) => !p);
        }}
        aria-label="Toggle balance overview"
        className="flex items-center gap-2 rounded-full border border-border/80 bg-card/90 px-3.5 py-1.5 text-xs font-semibold shadow-card backdrop-blur-xl transition-all active:scale-95"
      >
        <span className="flex items-center gap-1 text-foreground">
          <Banknote className="h-3.5 w-3.5 text-primary" />
          <span className={cn("tabular-nums", b.cash < 0 && "text-destructive font-bold")}>{money(b.cash)}</span>
        </span>
        <span className="h-3 w-[1px] bg-border" />
        <span className="flex items-center gap-1 text-foreground">
          <CreditCard className="h-3.5 w-3.5 text-primary" />
          <span className={cn("tabular-nums", b.account < 0 && "text-destructive font-bold")}>{money(b.account)}</span>
        </span>
        {budgetPct !== null && (
          <>
            <span className="h-3 w-[1px] bg-border" />
            <span className={cn("text-[11px] font-bold", isOverBudget ? "text-destructive" : "text-primary")}>
              {budgetPct}%
            </span>
          </>
        )}
        {expanded ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
      </button>

      {/* Quick Expansion Card */}
      {expanded && (
        <div className="mt-2 w-full max-w-xs rounded-3xl border bg-card/95 p-4 shadow-card backdrop-blur-2xl animate-rise">
          <div className="flex items-center justify-between border-b pb-2.5">
            <span className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground uppercase tracking-wider">
              <Wallet className="h-3.5 w-3.5 text-primary" /> Balances
            </span>
            <button
              onClick={() => {
                haptic(8);
                setExpanded(false);
                f.openForm(undefined, "transfer");
              }}
              className="flex items-center gap-1 text-xs font-semibold text-primary transition hover:underline active:scale-95"
            >
              <ArrowLeftRight className="h-3 w-3" /> Move money
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-2xl bg-muted/60 p-2.5">
              <p className="text-muted-foreground">Cash in hand</p>
              <p className={cn("mt-0.5 font-bold text-sm tabular-nums", b.cash < 0 && "text-destructive")}>{money(b.cash)}</p>
            </div>
            <div className="rounded-2xl bg-muted/60 p-2.5">
              <p className="text-muted-foreground">Account / card</p>
              <p className={cn("mt-0.5 font-bold text-sm tabular-nums", b.account < 0 && "text-destructive")}>{money(b.account)}</p>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-primary/10 px-3 py-1.5 text-xs font-semibold">
            <span>Month spent</span>
            <span className="font-bold text-primary">{money(spent)}</span>
          </div>
        </div>
      )}
    </aside>
  );
}
