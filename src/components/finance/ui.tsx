import { useMemo, useState, type ReactNode } from "react";
import { format, isValid } from "date-fns";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { getCategory, convert, fmt, type Expense } from "@/lib/finance/data";
import { useFinance, haptic } from "@/lib/finance/store";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CategoryIcon({ id, size = "md" }: { id: string; size?: "sm" | "md" | "lg" }) {
  const c = getCategory(id);
  const Icon = c.icon;
  const box = size === "sm" ? "h-8 w-8" : size === "lg" ? "h-14 w-14" : "h-11 w-11";
  const ic = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-7 w-7" : "h-5 w-5";
  return (
    <span
      aria-label={c.label}
      className={cn("grid shrink-0 place-items-center rounded-2xl", box)}
      style={{ background: `color-mix(in oklab, ${c.color} 18%, transparent)`, color: c.color }}
    >
      <Icon className={ic} />
    </span>
  );
}

export function useMoney() {
  const f = useFinance();
  return {
    base: f.currency,
    toBase: (amount: number, cur: string) => convert(amount, cur, f.currency),
    money: (amount: number, cur = f.currency) => fmt(amount, cur),
  };
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-5 pb-4 pt-6">
      <div className="min-w-0 flex-1">
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        <h1 className="break-words text-2xl font-bold">{title}</h1>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </header>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-8 py-12 text-center animate-rise">
      <div className="mb-4 grid h-16 w-16 place-items-center rounded-3xl bg-muted text-muted-foreground">{icon}</div>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-3xl border bg-card p-5 shadow-card", className)}>{children}</section>;
}

export function Bar({ value, color }: { value: number; color?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: color ?? "var(--primary)" }} />
    </div>
  );
}

export function MonthPicker({
  month,
  today,
  expenses,
  onShift,
  onSelect,
  variant = "hero",
}: {
  month: Date;
  today: Date;
  expenses: Expense[];
  onShift: (n: number) => void;
  onSelect: (d: Date) => void;
  variant?: "hero" | "card";
}) {
  const [open, setOpen] = useState(false);
  const activeKey = format(month, "yyyy-MM");
  const todayKey = format(today, "yyyy-MM");
  const isThisMonth = activeKey === todayKey;

  const monthOptions = useMemo(() => {
    const map = new Map<string, Date>();
    for (let i = 0; i < 12; i++) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      map.set(format(d, "yyyy-MM"), d);
    }
    for (const e of expenses) {
      const d = new Date(e.date);
      if (!isValid(d)) continue;
      const first = new Date(d.getFullYear(), d.getMonth(), 1);
      if (first <= new Date(today.getFullYear(), today.getMonth(), 1)) {
        map.set(format(first, "yyyy-MM"), first);
      }
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, date]) => ({ key, date }));
  }, [today, expenses]);

  const isHero = variant === "hero";

  return (
    <div className={cn("flex items-center justify-between gap-1", !isHero && "rounded-2xl border bg-card p-1 shadow-card")}>
      <button
        type="button"
        onClick={() => { haptic(5); onShift(-1); }}
        aria-label="Previous month"
        className={cn(
          "grid h-10 w-10 place-items-center rounded-xl transition active:scale-90",
          isHero ? "hover:bg-hero-foreground/10" : "hover:bg-muted",
        )}
      >
        <ChevronLeft className={isHero ? "h-5 w-5" : "h-4 w-4"} />
      </button>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Jump to month"
            className={cn(
              "inline-flex min-h-10 items-center gap-1 rounded-xl px-2.5 text-center font-semibold transition active:scale-95",
              isHero ? "text-sm opacity-95 hover:bg-hero-foreground/10" : "text-xs font-bold hover:bg-muted",
            )}
          >
            <span>{format(month, isHero ? "MMMM yyyy" : "MMM yyyy")}</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72 rounded-2xl p-3" align="center">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">Jump to month</span>
            {!isThisMonth && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-primary"
                onClick={() => {
                  haptic(5);
                  onSelect(new Date(today.getFullYear(), today.getMonth(), 1));
                  setOpen(false);
                }}
              >
                This month
              </Button>
            )}
          </div>
          <div className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto">
            {monthOptions.map((opt) => {
              const selected = opt.key === activeKey;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    haptic(5);
                    onSelect(opt.date);
                    setOpen(false);
                  }}
                  className={cn(
                    "min-h-10 rounded-xl px-2 py-1.5 text-xs font-semibold transition active:scale-95",
                    selected
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/60 text-foreground hover:bg-muted",
                  )}
                >
                  {format(opt.date, "MMM yy")}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>

      <button
        type="button"
        onClick={() => { haptic(5); onShift(1); }}
        aria-label="Next month"
        disabled={isThisMonth}
        className={cn(
          "grid h-10 w-10 place-items-center rounded-xl transition active:scale-90 disabled:opacity-30",
          isHero ? "hover:bg-hero-foreground/10" : "hover:bg-muted",
        )}
      >
        <ChevronRight className={isHero ? "h-5 w-5" : "h-4 w-4"} />
      </button>
    </div>
  );
}
