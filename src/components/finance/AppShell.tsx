import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { Plus, WifiOff } from "lucide-react";
import { IconHome as Home, IconLedger as List, IconInsights as PieChart, IconPlans as Repeat, IconSettings as Settings, IconWallet as Wallet, IconSavings as PiggyBank } from "./icons";
import { useFinance, haptic } from "@/lib/finance/store";
import { checkLaunchIntent } from "@/lib/finance/widget";
import { LockScreen } from "./LockScreen";
import { ExpenseForm } from "./ExpenseForm";
import { ExpenseDetail } from "./ExpenseDetail";
import { ProfileSetup } from "./ProfileSetup";
import { GlancePill } from "./GlancePill";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/expenses", label: "Expenses", icon: List },
  { to: "/insights", label: "Insights", icon: PieChart },
  { to: "/savings", label: "Savings", icon: PiggyBank },
  { to: "/commitments", label: "Plans", icon: Repeat },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const f = useFinance();
  const loc = useLocation();

  useEffect(() => {
    if (!f.ready || f.locked || !f.setupCompleted) return;
    void checkLaunchIntent().then((action) => {
      if (action === "expense") {
        f.openForm(undefined, "expense");
      } else if (action === "transfer") {
        f.openForm(undefined, "transfer");
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.ready, f.locked, f.setupCompleted]);

  if (!f.ready) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="grid h-16 w-16 animate-pulse place-items-center rounded-3xl bg-hero text-hero-foreground"><Wallet className="h-8 w-8" /></div>
      </div>
    );
  }
  if (!f.setupCompleted || f.creatingProfile) return <ProfileSetup />;
  if (f.locked) return <LockScreen key={f.profileId} />;

  return (
    <div className="relative mx-auto min-h-screen max-w-md overflow-x-hidden bg-background pb-28">
      {!f.online && (
        <div className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-warning px-4 py-1.5 text-xs font-semibold text-accent-foreground">
          <WifiOff className="h-3.5 w-3.5" /> Offline — changes saved on this device
        </div>
      )}
      <GlancePill />
      {children}
      <ExpenseForm />
      <ExpenseDetail />
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t bg-card/90 px-2 pt-2 backdrop-blur-xl pb-safe">
        <div className="relative grid grid-cols-5">
          {NAV.filter((n) => n.to !== "/savings").map((n) => {
            const active =
              n.to === "/"
                ? loc.pathname === "/"
                : n.to === "/commitments"
                  ? loc.pathname.startsWith("/commitments") || loc.pathname.startsWith("/savings")
                  : loc.pathname.startsWith(n.to);
            const Icon = n.icon;
            return (
              <Link key={n.to} to={n.to} onClick={() => haptic(5)} aria-current={active ? "page" : undefined} className={cn("group flex min-h-[44px] flex-col items-center justify-center gap-1 py-1 text-[11px] font-semibold tracking-wide transition-colors", active ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
                <span className={cn("grid h-8 w-12 place-items-center rounded-full transition-all duration-300", active ? "bg-primary/15 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_30%,transparent)]" : "group-active:scale-90")}>
                  <Icon className={cn("h-[22px] w-[22px] transition-transform duration-300", active && "scale-110")} />
                </span>{n.label}
              </Link>
            );
          })}
        </div>
      </nav>
      {/* FAB: right-aligned inside the max-w-md column at all viewport widths.
          Tap = log expense, hold = move money between cash and account. */}
      <Fab />
    </div>
  );
}

function Fab() {
  const f = useFinance();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);

  const start = () => {
    fired.current = false;
    timer.current = setTimeout(() => {
      fired.current = true;
      haptic(15);
      f.openForm(undefined, "transfer");
    }, 450);
  };
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  return (
    <button
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onClick={() => { if (!fired.current) { haptic(10); f.openForm(); } }}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Log expense (hold to move money)"
      title="Tap to log expense · hold to move money"
      className="fixed bottom-24 right-[max(1.25rem,calc((100vw-min(100vw,28rem))/2+1.25rem))] z-40 grid h-14 w-14 select-none place-items-center rounded-2xl bg-primary text-primary-foreground shadow-card transition active:scale-90"
    >
      <Plus className="h-7 w-7" />
    </button>
  );
}
