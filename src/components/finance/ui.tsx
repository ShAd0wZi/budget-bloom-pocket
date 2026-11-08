import type { ReactNode } from "react";
import { getCategory, convert, fmt } from "@/lib/finance/data";
import { useFinance } from "@/lib/finance/store";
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
