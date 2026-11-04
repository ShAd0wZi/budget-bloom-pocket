import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { Home, List, PieChart, Repeat, Settings, Plus, WifiOff, Wallet, PiggyBank } from "lucide-react";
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
        <div className="relative grid grid-cols-6">
          {NAV.map((n) => {
            const active = n.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(n.to);
            const Icon = n.icon;
            return (
              <Link key={n.to} to={n.to} onClick={() => haptic(5)} className={cn("flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold transition", active ? "text-primary" : "text-muted-foreground")}>
                <Icon className={cn("h-5 w-5 transition", active && "scale-110")} />{n.label}
              </Link>
            );
          })}
        </div>
      </nav>
      {/* FAB: right-aligned inside the max-w-md column at all viewport widths.
          Tap = log expense, hold = move money between cash and account. */}
      {loc.pathname !== "/settings" && loc.pathname !== "/savings" && <Fab />}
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
