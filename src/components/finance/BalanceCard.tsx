import { useMemo } from "react";
import { AlertTriangle, ArrowLeftRight, Banknote, CreditCard, Wallet } from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { computeBalances } from "@/lib/finance/balances";
import { Card, useMoney } from "./ui";

export function BalanceCard() {
  const f = useFinance();
  const { toBase, money } = useMoney();
  const b = useMemo(() => computeBalances(f.expenses, toBase),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [f.expenses, f.currency]);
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
    </Card>
  );
}
