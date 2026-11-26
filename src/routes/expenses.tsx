import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { format, isSameDay, isValid, subDays } from "date-fns";
import { ArrowLeftRight, ChevronDown, ChevronUp, Download, ReceiptText, Search, SlidersHorizontal, Tag, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFinance, haptic } from "@/lib/finance/store";
import { CATEGORIES, getCategory, sortByDateDesc, toCSV, type CategoryId, type Expense, type TxType } from "@/lib/finance/data";
import { Card, CategoryIcon, EmptyState, PageHeader, useMoney } from "@/components/finance/ui";
import { cn } from "@/lib/utils";
import { dailySpendingTotals, spendingSummary } from "@/lib/finance/spending-summary";
import { useToday } from "@/lib/finance/use-today";

export const Route = createFileRoute("/expenses")({
  validateSearch: (search: Record<string, unknown>): { cat?: string; month?: string } => {
    const out: { cat?: string; month?: string } = {};
    if (typeof search["cat"] === "string" && search["cat"].trim()) out.cat = search["cat"].trim();
    if (typeof search["month"] === "string" && /^\d{4}-\d{2}$/.test(search["month"].trim())) out.month = search["month"].trim();
    return out;
  },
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

function dayLabel(d: Date, today: Date) {
  if (!isValid(d)) return "Unknown date";
  if (isSameDay(d, today)) return "Today";
  if (isSameDay(d, subDays(today, 1))) return "Yesterday";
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
  const { toBase, money } = useMoney();
  const today = useToday();
  const todayKey = format(today, "yyyy-MM-dd");
  const routeSearch = Route.useSearch();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>(() => routeSearch.cat ?? "all");
  const [type, setType] = useState<"all" | TxType>("all");
  const [monthFilter, setMonthFilter] = useState<string>(() => routeSearch.month ?? "all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reviewOtherOpen, setReviewOtherOpen] = useState(false);

  const uncategorised = useMemo(
    () => sortByDateDesc(f.expenses).filter((e) => e.type === "expense" && e.category === "other"),
    [f.expenses],
  );

  useEffect(() => {
    if (routeSearch.cat && CATEGORIES.some((c) => c.id === routeSearch.cat)) {
      setCat(routeSearch.cat);
    }
    if (routeSearch.month && /^\d{4}-\d{2}$/.test(routeSearch.month)) {
      setMonthFilter(routeSearch.month);
    }
  }, [routeSearch.cat, routeSearch.month]);

  const availableMonths = useMemo(() => {
    const keys = new Set<string>();
    for (const e of f.expenses) {
      const d = new Date(e.date);
      if (isValid(d)) keys.add(format(d, "yyyy-MM"));
    }
    return [...keys].sort().reverse();
  }, [f.expenses]);

  const dailyTotals = useMemo(() => dailySpendingTotals(f.expenses, f.currency), [f.expenses, f.currency]);
  const activeFilters = Number(cat !== "all") + Number(type !== "all") + Number(monthFilter !== "all");
  const spending = spendingSummary(f.expenses, f.currency, f.monthlyBudget, today, f.subscriptions);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sortByDateDesc(f.expenses).filter((e) => {
      if (cat !== "all" && e.category !== cat) return false;
      if (type !== "all" && e.type !== type) return false;
      if (monthFilter !== "all") {
        const d = new Date(e.date);
        if (!isValid(d) || format(d, "yyyy-MM") !== monthFilter) return false;
      }
      if (needle && !`${e.title} ${e.note}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [f.expenses, q, cat, type, monthFilter]);

  const filteredSummary = useMemo(() => {
    let total = 0;
    for (const e of list) {
      if (type === "all" && e.type !== "expense") continue;
      total += toBase(e.amount, e.currency);
    }
    return total;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, type, f.currency]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: typeof list }[] = [];
    for (const e of list) {
      const d = new Date(e.date);
      const key = isValid(d) ? format(d, "yyyy-MM-dd") : "unknown";
      const label = dayLabel(d, today);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(e);
      else out.push({ key, label, items: [e] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, todayKey]);

  const clearAllFilters = () => {
    setQ("");
    setCat("all");
    setType("all");
    setMonthFilter("all");
  };

  return (
    <div className="animate-rise">
      <PageHeader
        title="Expenses"
        subtitle={`${list.length} entr${list.length === 1 ? "y" : "ies"}`}
        right={
          <Button variant="outline" size="icon"
            disabled={list.length === 0}
            onClick={() => { haptic(5); exportCSV(list); toast.success(`Exported ${list.length} entries`); }}
            aria-label="Export CSV"
            className="grid h-11 w-11 place-items-center rounded-2xl border bg-card shadow-card transition active:scale-90 disabled:opacity-40"
          >
            <Download className="h-5 w-5" />
          </Button>
        }
      />

      <section aria-label="Spending summary" className="mb-5 px-5">
        <div className="grid grid-cols-2 gap-4 border-y py-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Spent today</p>
            <p className="mt-1 break-words font-display text-lg font-bold tabular-nums text-primary">{money(spending.todaySpent)}</p>
          </div>
          <div className="min-w-0 border-l pl-4">
            <p className="text-xs text-muted-foreground">This week · Mon–Sun</p>
            <p className="mt-1 break-words font-display text-lg font-bold tabular-nums">{money(spending.weekSpent)}</p>
          </div>
        </div>
        {f.monthlyBudget > 0 && (
          <div className="mt-3 space-y-0.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground">Safe to spend today · {spending.daysLeft}d left</span>
              <span className="font-bold tabular-nums text-primary">{spending.budgetReached ? "Budget reached" : `${money(spending.safeToday)} / day`}</span>
            </div>
            {spending.upcomingBillsTotal > 0 && (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                After {money(spending.upcomingBillsTotal)} in upcoming bills due this month
              </p>
            )}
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
          {q && <Button variant="ghost" size="icon" onClick={() => setQ("")} aria-label="Clear search"><X /></Button>}
          <Button variant="ghost" size="icon" aria-label="Filters" aria-expanded={filtersOpen} aria-controls="expense-filters" onClick={() => setFiltersOpen(!filtersOpen)} className={cn("shrink-0", activeFilters > 0 && "text-primary")}><SlidersHorizontal /></Button>
        </div>
      </div>

      {filtersOpen && (
        <div id="expense-filters" className="mt-3 space-y-3 px-5">
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Type filter">
            {(["all", "expense", "income", "transfer"] as const).map((t) => (
              <Button variant="ghost" key={t} aria-pressed={type === t} onClick={() => { setType(t); haptic(5); }} className={cn("h-10 px-1 text-xs capitalize", type === t ? "bg-card shadow-card hover:bg-card" : "text-muted-foreground")}>{t === "all" ? "All" : t === "expense" ? "Expenses" : t === "income" ? "Income" : "Transfers"}</Button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Select value={cat} onValueChange={setCat}>
              <SelectTrigger aria-label="Category filter"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All categories</SelectItem>{CATEGORIES.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={monthFilter} onValueChange={setMonthFilter}>
              <SelectTrigger aria-label="Month filter"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All months</SelectItem>
                {availableMonths.map((mk) => (
                  <SelectItem key={mk} value={mk}>{format(new Date(`${mk}-01T12:00:00`), "MMMM yyyy")}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
      {(activeFilters > 0 || q) && (
        <div className="mt-3 flex items-center justify-between gap-2 px-5 text-xs text-muted-foreground">
          <span className="truncate">
            {list.length} matching {list.length === 1 ? "entry" : "entries"}
            {list.length > 0 && ` · ${money(filteredSummary)}${type === "all" || type === "expense" ? " spent" : ""}`}
          </span>
          <Button variant="ghost" size="sm" onClick={clearAllFilters}>Clear filters<X /></Button>
        </div>
      )}

      {/* review uncategorised ("Other") entries on demand */}
      {uncategorised.length > 0 && (
        <div className="mt-3 px-5">
          <div className="rounded-2xl border bg-card p-3">
            <button
              type="button"
              aria-expanded={reviewOtherOpen}
              onClick={() => setReviewOtherOpen((o) => !o)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold"
            >
              <span className="flex items-center gap-2">
                <Tag className="h-3.5 w-3.5 text-primary" />
                {uncategorised.length} uncategorised entr{uncategorised.length === 1 ? "y" : "ies"} under Other
              </span>
              <span className="flex items-center gap-1 text-primary">
                {reviewOtherOpen ? "Hide" : "Review"}
                {reviewOtherOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
            {reviewOtherOpen && (
              <div className="mt-3 space-y-2.5 border-t pt-3">
                {uncategorised.slice(0, 8).map((e) => {
                  const quickCats: CategoryId[] = ["food", "transport", "groceries", "bills", "subscriptions", "shopping"];
                  return (
                    <div key={e.id} className="space-y-1.5 rounded-xl bg-muted/40 p-2.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate font-semibold">{e.title}{e.note ? ` · ${e.note}` : ""}</span>
                        <span className="shrink-0 font-bold tabular-nums">{money(e.amount, e.currency)}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickCats.map((cid) => {
                          const c = getCategory(cid);
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => {
                                haptic(6);
                                f.saveExpense({ ...e, category: cid });
                                if (e.note.trim() || e.title.trim()) f.saveCategoryRule(e.note.trim() || e.title.trim(), cid);
                                toast.success(`Moved “${e.title}” to ${c.label}`);
                              }}
                              className="rounded-lg border bg-card px-2 py-1 text-[11px] font-medium transition hover:border-primary hover:text-primary active:scale-95"
                            >
                              {c.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* grouped list */}
      <div className="mt-4 space-y-5 px-5">
        {groups.length === 0 && (
          <EmptyState
            icon={<ReceiptText className="h-8 w-8" />}
            title="Nothing here"
            body={q || activeFilters > 0 ? "No entries match this search." : "Your spending starts here."}
            action={<Button onClick={() => { if (q || activeFilters > 0) clearAllFilters(); else f.openForm(); }}>{q || activeFilters > 0 ? "Clear filters" : "Add expense"}</Button>}
          />
        )}
        {groups.map((g) => (
          <section key={g.key} aria-label={g.label}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
              <h2 className="text-xs font-semibold text-muted-foreground">{g.label}</h2>
              <p className="text-xs font-semibold tabular-nums" aria-label={`Spent ${g.label}`}>{money(dailyTotals.get(g.key) ?? 0)} <span className="font-normal text-muted-foreground">spent</span></p>
            </div>
            <Card className="divide-y p-0">
              {g.items.map((e) => {
                const income = e.type === "income";
                const isTransfer = e.type === "transfer";
                const methodLabel = isTransfer
                  ? (e.paymentMethod === "Cash" ? "Transfer to Cash" : "Transfer to Account")
                  : e.paymentMethod;
                return (
                  <div key={e.id}>
                    <Button variant="ghost" onClick={() => { haptic(5); f.openDetail(e); }} className="h-auto w-full min-w-0 justify-start gap-3 whitespace-normal rounded-none p-4 text-left hover:bg-muted/50">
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
                    </Button>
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
