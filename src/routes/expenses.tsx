import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { format, isToday, isYesterday } from "date-fns";
import { ArrowLeftRight, Download, ReceiptText, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic } from "@/lib/finance/store";
import { CATEGORIES, sortByDateDesc, toCSV, type Expense, type TxType } from "@/lib/finance/data";
import { Card, CategoryIcon, EmptyState, PageHeader, useMoney } from "@/components/finance/ui";
import { cn } from "@/lib/utils";
import { spendingSummary } from "@/lib/finance/spending-summary";

export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title: "Ledgerly — Expenses" },
      { name: "description", content: "Search, filter and manage every transaction. Export to CSV anytime." },
      { property: "og:title", content: "Ledgerly — Expenses" },
      { property: "og:description", content: "Search, filter and manage every transaction." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Expenses,
});

function dayLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "EEEE, MMM d");
}

export function exportCSV(rows: Expense[]) {
  const blob = new Blob([toCSV(rows)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ledgerly-export-${format(new Date(), "yyyy-MM-dd")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function Expenses() {
  const f = useFinance();
  const { money } = useMoney();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [type, setType] = useState<"all" | TxType>("all");
  const spending = spendingSummary(f.expenses, f.currency, f.monthlyBudget);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sortByDateDesc(f.expenses).filter((e) => {
      if (cat !== "all" && e.category !== cat) return false;
      if (type !== "all" && e.type !== type) return false;
      if (needle && !`${e.title} ${e.note}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [f.expenses, q, cat, type]);

  const groups = useMemo(() => {
    const out: { label: string; items: typeof list }[] = [];
    for (const e of list) {
      const label = dayLabel(e.date);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(e);
      else out.push({ label, items: [e] });
    }
    return out;
  }, [list]);

  const remove = (id: string) => {
    const victim = f.expenses.find((e) => e.id === id);
    if (!victim) return;
    haptic([10, 30, 10]);
    f.deleteExpense(id);
    toast("Deleted", {
      action: { label: "Undo", onClick: () => f.restoreExpense(victim) },
    });
  };

  return (
    <div className="animate-rise">
      <PageHeader
        title="Expenses"
        subtitle={`${list.length} entr${list.length === 1 ? "y" : "ies"}`}
        right={
          <button
            onClick={() => { haptic(5); exportCSV(list); toast.success(`Exported ${list.length} entries`); }}
            aria-label="Export CSV"
            className="grid h-11 w-11 place-items-center rounded-2xl border bg-card shadow-card transition active:scale-90"
          >
            <Download className="h-5 w-5" />
          </button>
        }
      />

      <section aria-label="Spending summary" className="mb-5 px-5">
        <div className="grid grid-cols-2 gap-3">
          <Card className="min-w-0 p-4">
            <p className="text-xs text-muted-foreground">Spent today</p>
            <p className="mt-1 break-words font-display text-lg font-bold tabular-nums text-primary">{money(spending.todaySpent)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{format(new Date(), "MMM d")}</p>
          </Card>
          <Card className="min-w-0 p-4">
            <p className="text-xs text-muted-foreground">Spent this week</p>
            <p className="mt-1 break-words font-display text-lg font-bold tabular-nums">{money(spending.weekSpent)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Mon – Sun</p>
          </Card>
        </div>
        {f.monthlyBudget > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-primary/10 px-4 py-3">
            <span className="text-xs text-muted-foreground">Safe to spend today</span>
            <span className="text-sm font-bold tabular-nums text-primary">{spending.budgetReached ? "Budget reached" : `${money(spending.safeToday)} / day`}</span>
          </div>
        )}
      </section>

      {/* search */}
      <div className="px-5">
        <div className="flex items-center gap-2 rounded-2xl border bg-card px-4 shadow-card">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title or note"
            aria-label="Search expenses"
            className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          {q && <button onClick={() => setQ("")} aria-label="Clear search"><X className="h-4 w-4 text-muted-foreground" /></button>}
        </div>
      </div>

      {/* type tabs */}
      <div className="mt-4 px-5">
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1" role="radiogroup" aria-label="Type filter">
          {(["all", "expense", "income", "transfer"] as const).map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={type === t}
              onClick={() => { setType(t); haptic(5); }}
              className={cn("rounded-xl py-1.5 text-xs font-semibold capitalize transition", type === t ? "bg-card shadow-card" : "text-muted-foreground")}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* category chips */}
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-5 pb-1">
        <button
          onClick={() => setCat("all")}
          className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", cat === "all" ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
        >
          All
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(cat === c.id ? "all" : c.id)}
            className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", cat === c.id ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* grouped list */}
      <div className="mt-4 space-y-5 px-5">
        {groups.length === 0 && (
          <EmptyState
            icon={<ReceiptText className="h-8 w-8" />}
            title="Nothing here"
            body={q || cat !== "all" || type !== "all" ? "No entries match your filters. Try clearing them." : "Log your first expense with the + button below."}
          />
        )}
        {groups.map((g) => (
          <section key={g.label}>
            <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">{g.label}</h2>
            <Card className="divide-y p-0">
              {g.items.map((e) => {
                const income = e.type === "income";
                const isTransfer = e.type === "transfer";
                const methodLabel = isTransfer
                  ? (e.paymentMethod === "Cash" ? "Transfer to Cash" : "Transfer to Account")
                  : e.paymentMethod;
                return (
                  <div key={e.id} className="group flex items-center gap-3 p-4">
                    <button onClick={() => { haptic(5); f.openDetail(e); }} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      {isTransfer ? (
                        <span aria-label="Transfer" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-muted text-primary">
                          <ArrowLeftRight className="h-5 w-5" />
                        </span>
                      ) : (
                        <CategoryIcon id={e.category} />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{e.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {methodLabel}{e.note ? ` · ${e.note}` : ""}{!e.synced && f.sheetConnected ? " · pending sync" : ""}
                        </p>
                      </div>
                      <p className={cn("shrink-0 text-sm font-bold", income ? "text-success" : isTransfer ? "text-muted-foreground" : "text-foreground")}>
                        {income ? "+" : isTransfer ? "" : "−"}{money(e.amount, e.currency)}
                      </p>
                    </button>
                    <button
                      onClick={() => remove(e.id)}
                      aria-label={`Delete ${e.title}`}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive active:scale-90"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}
