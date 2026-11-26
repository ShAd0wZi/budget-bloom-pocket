import { useMemo } from "react";
import { AlertTriangle, ArrowLeftRight, Banknote, CreditCard, Wallet } from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { computeBalances } from "@/lib/finance/balances";
import { computeCashRunway } from "@/lib/finance/analytics";
import { useToday } from "@/lib/finance/use-today";
import { Card, useMoney } from "./ui";
import { cn } from "@/lib/utils";

export function BalanceCard() {
  const f = useFinance();
  const { toBase, money } = useMoney();
  const today = useToday();
  const b = useMemo(() => computeBalances(f.expenses, toBase),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [f.expenses, f.currency]);
  const runway = useMemo(
    () => computeCashRunway(f.expenses, b.cash, f.currency, today),
    [f.expenses, b.cash, f.currency, today],
  );
  const low = f.lowBalance > 0
    ? [b.cash < f.lowBalance && "cash", b.account < f.lowBalance && "account"].filter(Boolean)
    : [];

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Wallet className="h-5 w-5 text-primary" /> Balances</h2>
        <button
          onClick={() => { haptic(8); f.openForm(undefined, "transfer"); }}
          className="flex items-center gap-1 rounded-xl px-2 py-1 text-xs font-semibold text-primary transition active:scale-95"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" /> Move money
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-muted p-3">
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><Banknote className="h-3.5 w-3.5" /> Cash in hand</p>
          <p className={`mt-0.5 font-display text-lg font-bold tabular-nums ${b.cash < 0 ? "text-destructive" : ""}`}>{money(b.cash)}</p>
          {runway.daysLeft !== null && (
            <p className={cn("mt-0.5 text-[11px] tabular-nums", runway.isLow ? "font-semibold text-warning" : "text-muted-foreground")}>
              Lasts ~{runway.daysLeft}d ({money(Math.round(runway.dailyCashPace))}/d)
            </p>
          )}
        </div>
        <div className="rounded-2xl bg-muted p-3">
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><CreditCard className="h-3.5 w-3.5" /> Account / card</p>
          <p className={`mt-0.5 font-display text-lg font-bold tabular-nums ${b.account < 0 ? "text-destructive" : ""}`}>{money(b.account)}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between rounded-2xl bg-primary/10 px-3 py-2">
        <span className="text-sm font-semibold">Total</span>
        <span className="font-display text-lg font-bold tabular-nums text-primary">{money(b.total)}</span>
      </div>
      {low.length > 0 && (
        <p role="alert" className="mt-3 flex items-center gap-2 rounded-2xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" /> Low {low.join(" & ")} — below {money(f.lowBalance)}
        </p>
      )}
      {runway.isLow && b.cash > 0 && (
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl bg-warning/10 px-3 py-2 text-xs">
          <span className="font-semibold text-warning">
            Cash may run out in ~{runway.daysLeft} day{runway.daysLeft === 1 ? "" : "s"} at your pace
          </span>
          <button
            type="button"
            onClick={() => { haptic(8); f.openForm(undefined, "transfer"); }}
            className="shrink-0 font-semibold text-primary hover:underline"
          >
            Withdraw
          </button>
        </div>
      )}
    </Card>
  );
}
