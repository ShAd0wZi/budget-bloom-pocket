import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { differenceInCalendarDays, format, isValid, parseISO } from "date-fns";
import { IconPlans as CalendarDays, IconSavings as PiggyBank } from "@/components/finance/icons";
import { GOAL_ICONS, GoalIcon, IconGoal as Target, IconGoalPlus as Plus, IconGoalMinus as Minus, IconGoalDelete as Trash2, IconGoalAward as Trophy } from "@/components/finance/goal-icons";
import { toast } from "sonner";
import { useFinance, haptic } from "@/lib/finance/store";
import { sanitizeDecimal, type Goal } from "@/lib/finance/data";
import { useToday } from "@/lib/finance/use-today";
import { Bar, Card, EmptyState, PageHeader, useMoney } from "@/components/finance/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/savings")({
  head: () => ({
    meta: [
      { title: "Ledgerly — Savings & Goals" },
      { name: "description", content: "Track savings goals, deposits and progress toward what matters." },
      { property: "og:title", content: "Ledgerly — Savings & Goals" },
      { property: "og:description", content: "Savings goals with progress, deadlines and quick deposits." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Savings,
});

export type { Goal };

function Savings() {
  return (
    <main className="animate-rise">
      <SavingsPanel />
    </main>
  );
}

export function SavingsPanel({ embedded = false }: { embedded?: boolean }) {
  const f = useFinance();
  const { money } = useMoney();
  const today = useToday();
  const goals = useMemo(() => f.goals ?? [], [f.goals]);
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const [moving, setMoving] = useState<{ goal: Goal; dir: 1 | -1 } | null>(null);

  const totals = useMemo(() => {
    const saved = goals.reduce((s, g) => s + g.saved, 0);
    const target = goals.reduce((s, g) => s + g.target, 0);
    return { saved, target, done: goals.filter((g) => g.saved >= g.target).length };
  }, [goals]);

  return (
    <div>
      {!embedded ? (
        <PageHeader
          title="Savings & goals"
          right={goals.length > 0 ? <Button size="icon" aria-label="Create a goal" className="h-11 w-11 rounded-xl" onClick={() => setEditing("new")}><Plus /></Button> : undefined}
        />
      ) : goals.length > 0 ? (
        <div className="mb-3 flex items-center justify-between px-5">
          <h2 className="font-display text-lg font-bold">Savings goals</h2>
          <Button size="sm" className="h-10 gap-1.5 rounded-xl" onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" /> New goal
          </Button>
        </div>
      ) : null}

      {goals.length > 0 && <div className="px-5">
        <section className="rounded-3xl bg-hero p-5 text-hero-foreground shadow-card">
          <p className="flex items-center gap-2 text-sm opacity-80"><PiggyBank className="h-4 w-4" />Total saved</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{money(totals.saved)}</p>
          <p className="mt-1 text-xs opacity-80 tabular-nums">of {money(totals.target)} across {goals.length} goal{goals.length === 1 ? "" : "s"}</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-hero-foreground/20">
            <div className="h-full rounded-full bg-hero-foreground transition-all duration-700" style={{ width: `${totals.target ? Math.min(100, (totals.saved / totals.target) * 100) : 0}%` }} />
          </div>
          {totals.done > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold"><Trophy className="h-3.5 w-3.5" />{totals.done} goal{totals.done === 1 ? "" : "s"} reached</p>}
        </section>
      </div>}

      <div className="mt-4 space-y-3 px-5">
        {goals.length === 0 ? (
          <EmptyState icon={<Target className="h-7 w-7" />} title="Something worth saving for" body="An emergency fund, a trip, or your next big step."
            action={<Button className="rounded-2xl" onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Create a goal</Button>} />
        ) : goals.map((g) => {
          const pct = g.target ? (g.saved / g.target) * 100 : 0;
          const left = Math.max(0, g.target - g.saved);
          const parsedDeadline = g.deadline ? parseISO(g.deadline) : null;
          const validDeadline = Boolean(parsedDeadline && isValid(parsedDeadline));
          const days = validDeadline && parsedDeadline ? differenceInCalendarDays(parsedDeadline, today) : null;
          const perMonth = days && days > 0 && left > 0 ? left / Math.max(1, days / 30) : null;
          const done = g.saved >= g.target;
          return (
            <Card key={g.id} className="p-4">
              <Button variant="ghost" className="h-auto w-full justify-start gap-3 whitespace-normal p-0 text-left hover:bg-transparent [&_svg]:size-6" onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`}>
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><GoalIcon value={g.emoji} className="h-6 w-6" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{g.name}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">{money(g.saved)} of {money(g.target)}</span>
                </span>
                <span className={cn("text-sm font-bold tabular-nums", done ? "text-success" : "text-primary")}>{Math.round(pct)}%</span>
              </Button>
              <div className="mt-3"><Bar value={pct} color={done ? "var(--success)" : "var(--primary)"} /></div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                {done ? <span className="flex items-center gap-1 font-semibold text-success"><Trophy className="h-4 w-4" />Goal reached</span> : <span className="tabular-nums">{money(left)} to go</span>}
                {validDeadline && parsedDeadline && (
                  <span className={cn("flex items-center gap-1", days !== null && days < 0 && !done && "text-destructive")}>
                    <CalendarDays className="h-3 w-3" />
                    {days !== null && days < 0 ? "Overdue" : format(parsedDeadline, "d MMM yyyy")}
                  </span>
                )}
              </div>
              {perMonth && !done && <p className="mt-1 text-xs text-muted-foreground tabular-nums">Save about {money(perMonth)}/month to stay on track</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" className="rounded-xl" disabled={g.saved <= 0} onClick={() => setMoving({ goal: g, dir: -1 })}><Minus className="h-4 w-4" />Withdraw</Button>
                <Button size="sm" className="rounded-xl" onClick={() => setMoving({ goal: g, dir: 1 })}><Plus className="h-4 w-4" />Add money</Button>
              </div>
            </Card>
          );
        })}
      </div>

      <GoalDialog
        goal={editing}
        onClose={() => setEditing(null)}
        onSave={(g) => {
          f.saveGoal(g);
          toast.success(editing === "new" ? "Goal created" : "Goal updated");
          setEditing(null);
        }}
        onDelete={(id) => {
          const snapshot = goals.find((g) => g.id === id);
          f.deleteGoal(id);
          setEditing(null);
          toast("Goal deleted", snapshot ? { action: { label: "Undo", onClick: () => f.restoreGoal(snapshot) } } : undefined);
        }}
      />
      <MoveDialog
        state={moving}
        currency={f.currency}
        onClose={() => setMoving(null)}
        onConfirm={(amount) => {
          if (!moving) return;
          const g = moving.goal;
          const saved = Math.max(0, g.saved + moving.dir * amount);
          f.saveGoal({ ...g, saved });
          haptic(10);
          if (moving.dir === 1 && saved >= g.target && g.saved < g.target) toast.success(`${g.name} reached! 🎉`);
          else toast.success(moving.dir === 1 ? `Added ${money(amount)}` : `Withdrew ${money(amount)}`);
          setMoving(null);
        }}
      />
    </div>
  );
}

function GoalDialog({ goal, onClose, onSave, onDelete }: { goal: Goal | "new" | null; onClose: () => void; onSave: (g: Goal) => void; onDelete: (id: string) => void }) {
  const existing = goal && goal !== "new" ? goal : null;
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState<string>("🎯");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (!goal) return;
    setName(existing?.name ?? ""); setEmoji(existing?.emoji ?? "🎯");
    setTarget(existing ? String(existing.target) : ""); setDeadline(existing?.deadline ?? ""); setConfirmDel(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal]);

  const t = Number(target);
  const valid = name.trim().length > 0 && t > 0;

  return (
    <Dialog open={!!goal} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm rounded-3xl">
        <DialogHeader><DialogTitle>{existing ? "Edit goal" : "New goal"}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault(); if (!valid) return;
          onSave({ id: existing?.id ?? crypto.randomUUID(), name: name.trim(), emoji, target: t, saved: existing?.saved ?? 0, ...(deadline ? { deadline } : {}), createdAt: existing?.createdAt ?? new Date().toISOString() });
        }}>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Goal icon">
            {GOAL_ICONS.map(({ value, label, Icon }) => (
              <Button type="button" variant="secondary" key={value} aria-label={label} title={label} aria-pressed={emoji === value} onClick={() => setEmoji(value)}
                className={cn("h-12 rounded-xl text-muted-foreground [&_svg]:size-6", emoji === value && "bg-primary/10 text-primary ring-2 ring-primary")}><Icon className="h-6 w-6" /></Button>
            ))}
          </div>
          <div className="space-y-1.5"><Label htmlFor="g-name">Name</Label><Input id="g-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Emergency fund" /></div>
          <div className="space-y-1.5"><Label htmlFor="g-target">Target amount</Label><Input id="g-target" inputMode="decimal" value={target} onChange={(e) => setTarget(sanitizeDecimal(e.target.value))} placeholder="1000" /></div>
          <div className="space-y-1.5"><Label htmlFor="g-date">Target date (optional)</Label><Input id="g-date" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div>
          <Button type="submit" className="w-full rounded-2xl" disabled={!valid}>{existing ? "Save changes" : "Create goal"}</Button>
          {existing && (confirmDel ? (
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" className="rounded-2xl" onClick={() => setConfirmDel(false)}>Cancel</Button>
              <Button type="button" variant="destructive" className="rounded-2xl" onClick={() => onDelete(existing.id)}>Delete</Button>
            </div>
          ) : (
            <Button type="button" variant="ghost" className="w-full rounded-2xl text-destructive" onClick={() => setConfirmDel(true)}><Trash2 className="h-4 w-4" />Delete goal</Button>
          ))}
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MoveDialog({ state, currency, onClose, onConfirm }: { state: { goal: Goal; dir: 1 | -1 } | null; currency: string; onClose: () => void; onConfirm: (n: number) => void }) {
  const { money } = useMoney();
  const [amount, setAmount] = useState("");
  useEffect(() => { if (state) setAmount(""); }, [state]);
  const n = Number(amount);
  const max = state?.dir === -1 ? state.goal.saved : Infinity;
  const valid = n > 0 && n <= max;
  const highUnit = currency === "LKR" || currency === "INR" || currency === "JPY";
  const presets = highUnit ? [500, 1000, 5000] : [25, 100, 250];
  const quick = state ? presets.filter((q) => q <= max) : [];
  const remainingToTarget = state?.dir === 1 && state.goal.target > state.goal.saved ? Math.round((state.goal.target - state.goal.saved) * 100) / 100 : 0;

  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm rounded-3xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2 break-words"><GoalIcon value={state?.goal.emoji} className="h-6 w-6 shrink-0 text-primary" /><span className="min-w-0">{state?.dir === 1 ? "Add to" : "Withdraw from"} {state?.goal.name}</span></DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) onConfirm(n); }}>
          <Input autoFocus aria-label="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(sanitizeDecimal(e.target.value))} placeholder="0" className="h-14 text-center text-2xl font-bold tabular-nums" />
          <div className="flex flex-wrap justify-center gap-2">
            {quick.map((q) => <Button key={q} type="button" size="sm" variant="secondary" className="rounded-xl tabular-nums" onClick={() => setAmount(String(q))}>{money(q)}</Button>)}
            {state?.dir === 1 && remainingToTarget > 0 && !quick.includes(remainingToTarget) && (
              <Button type="button" size="sm" variant="secondary" className="rounded-xl tabular-nums" onClick={() => setAmount(String(remainingToTarget))}>
                Finish ({money(remainingToTarget)})
              </Button>
            )}
            {state?.dir === -1 && state.goal.saved > 0 && (
              <Button type="button" size="sm" variant="secondary" className="rounded-xl tabular-nums" onClick={() => setAmount(String(state.goal.saved))}>
                All ({money(state.goal.saved)})
              </Button>
            )}
          </div>
          {state?.dir === -1 && <p className="text-center text-xs text-muted-foreground tabular-nums">Available: {money(state.goal.saved)}</p>}
          <Button type="submit" className="w-full rounded-2xl" disabled={!valid}>{state?.dir === 1 ? "Add money" : "Withdraw"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
