import { useEffect, useMemo, useState } from "react";
import { Banknote, CreditCard, Pencil, Wallet } from "lucide-react";
import { useFinance, haptic } from "@/lib/finance/store";
import { Card, useMoney } from "./ui";

type Start = { cash: number; card: number };

/** Cash = "Cash" payments; account = Card / Bank transfer / Wallet. Income adds, expenses subtract. */
export function computeBalances(list: { amount: number; currency: string; type: string; paymentMethod: string }[], toBase: (a: number, c: string) => number, start: Start) {
  let cash = start.cash, card = start.card;
  for (const e of list) {
    if (e.type === "transfer") continue;
    const v = toBase(e.amount, e.currency) * (e.type === "income" ? 1 : -1);
    if (e.paymentMethod === "Cash") cash += v; else card += v;
  }
  return { cash, card, total: cash + card };
}

export function BalanceCard() {
  const f = useFinance();
  const { toBase, money } = useMoney();
  const key = `ledgerly:start-balance:${f.profileId}`;
  const [start, setStart] = useState<Start>({ cash: 0, card: 0 });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ cash: "", card: "" });

  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(key) ?? "null"); if (s) setStart(s); else setStart({ cash: 0, card: 0 }); } catch { /* ignore */ }
  }, [key]);

  const b = useMemo(() => computeBalances(f.expenses, toBase, start),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [f.expenses, f.currency, start]);

  const save = () => {
    const s = { cash: parseFloat(draft.cash) || 0, card: parseFloat(draft.card) || 0 };
    setStart(s); localStorage.setItem(key, JSON.stringify(s)); setEditing(false); haptic(8);
  };

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Wallet className="h-5 w-5 text-primary" /> Balances</h2>
        <button aria-label="Set starting balances" onClick={() => { setDraft({ cash: String(start.cash), card: String(start.card) }); setEditing((v) => !v); }} className="rounded-xl p-1.5 text-muted-foreground transition active:scale-90"><Pencil className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-muted p-3">
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><Banknote className="h-3.5 w-3.5" /> Cash in hand</p>
          <p className={`mt-0.5 font-display text-lg font-bold ${b.cash < 0 ? "text-destructive" : ""}`}>{money(b.cash)}</p>
        </div>
        <div className="rounded-2xl bg-muted p-3">
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><CreditCard className="h-3.5 w-3.5" /> Account / card</p>
          <p className={`mt-0.5 font-display text-lg font-bold ${b.card < 0 ? "text-destructive" : ""}`}>{money(b.card)}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between rounded-2xl bg-primary/10 px-3 py-2">
        <span className="text-sm font-semibold">Total</span>
        <span className="font-display text-lg font-bold text-primary">{money(b.total)}</span>
      </div>
      {editing && (
        <div className="mt-3 space-y-2 animate-rise">
          <p className="text-xs text-muted-foreground">Starting balances ({f.currency}). Income adds, expenses subtract based on payment method.</p>
          <div className="grid grid-cols-2 gap-2">
            <input aria-label="Starting cash" inputMode="decimal" value={draft.cash} onChange={(e) => setDraft({ ...draft, cash: e.target.value })} placeholder="Cash" className="rounded-xl border bg-background px-3 py-2 text-sm" />
            <input aria-label="Starting account balance" inputMode="decimal" value={draft.card} onChange={(e) => setDraft({ ...draft, card: e.target.value })} placeholder="Account" className="rounded-xl border bg-background px-3 py-2 text-sm" />
          </div>
          <button onClick={save} className="w-full rounded-xl bg-primary py-2 text-sm font-semibold text-primary-foreground active:scale-95">Save</button>
        </div>
      )}
    </Card>
  );
}
