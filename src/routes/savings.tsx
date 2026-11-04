import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { CalendarDays, Minus, PiggyBank, Plus, Target, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic } from "@/lib/finance/store";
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

// UI-only model. Backend wiring is handled separately.
export type Goal = { id: string; name: string; emoji: string; target: number; saved: number; deadline?: string; createdAt: string };

const EMOJIS = ["🎯", "🏝️", "🚗", "🏠", "💻", "🎓", "💍", "🛡️"];
const key = (pid: string) => `ledgerly.goals.${pid}`;

function useGoals(profileId: string) {
  const [goals, setGoals] = useState<Goal[]>([]);
  useEffect(() => {
    try { setGoals(JSON.parse(localStorage.getItem(key(profileId)) || "[]")); } catch { setGoals([]); }
  }, [profileId]);
  const save = (next: Goal[]) => { setGoals(next); localStorage.setItem(key(profileId), JSON.stringify(next)); };
  return { goals, save };
}

function Savings() {
  const f = useFinance();
  const { money } = useMoney();
  const { goals, save } = useGoals(f.profileId);
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const [moving, setMoving] = useState<{ goal: Goal; dir: 1 | -1 } | null>(null);

  const totals = useMemo(() => {
    const saved = goals.reduce((s, g) => s + g.saved, 0);
    const target = goals.reduce((s, g) => s + g.target, 0);
    return { saved, target, done: goals.filter((g) => g.saved >= g.target).length };
  }, [goals]);

  return (
    <main className="animate-rise">
      <PageHeader
        title="Savings & goals"
        subtitle="Put money aside with purpose"
        right={<Button size="sm" className="rounded-2xl" onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Goal</Button>}
      />

      <div className="px-5">
        <section className="rounded-3xl bg-hero p-5 text-hero-foreground shadow-card">
          <p className="flex items-center gap-2 text-sm opacity-80"><PiggyBank className="h-4 w-4" />Total saved</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{money(totals.saved)}</p>
          <p className="mt-1 text-xs opacity-80 tabular-nums">of {money(totals.target)} across {goals.length} goal{goals.length === 1 ? "" : "s"}</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-hero-foreground/20">
            <div className="h-full rounded-full bg-hero-foreground transition-all duration-700" style={{ width: `${totals.target ? Math.min(100, (totals.saved / totals.target) * 100) : 0}%` }} />
          </div>
          {totals.done > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold"><Trophy className="h-3.5 w-3.5" />{totals.done} goal{totals.done === 1 ? "" : "s"} reached</p>}
        </section>
      </div>

      <div className="mt-4 space-y-3 px-5">
        {goals.length === 0 ? (
          <EmptyState icon={<Target className="h-7 w-7" />} title="No goals yet" body="Create a goal like an emergency fund or a trip, then add money as you save."
            action={<Button className="rounded-2xl" onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Create a goal</Button>} />
        ) : goals.map((g) => {
          const pct = g.target ? (g.saved / g.target) * 100 : 0;
          const left = Math.max(0, g.target - g.saved);
          const days = g.deadline ? differenceInCalendarDays(parseISO(g.deadline), new Date()) : null;
          const perMonth = days && days > 0 && left > 0 ? left / Math.max(1, days / 30) : null;
          const done = g.saved >= g.target;
          return (
            <Card key={g.id} className="p-4">
              <button className="flex w-full items-center gap-3 text-left" onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`}>
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-muted text-xl">{g.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{g.name}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">{money(g.saved)} of {money(g.target)}</span>
                </span>
                <span className={cn("text-sm font-bold tabular-nums", done ? "text-success" : "text-primary")}>{Math.round(pct)}%</span>
              </button>
              <div className="mt-3"><Bar value={pct} color={done ? "var(--success)" : "var(--primary)"} /></div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                {done ? <span className="font-semibold text-success">Goal reached 🎉</span> : <span className="tabular-nums">{money(left)} to go</span>}
                {g.deadline && (
                  <span className={cn("flex items-center gap-1", days !== null && days < 0 && !done && "text-destructive")}>
                    <CalendarDays className="h-3 w-3" />
                    {days !== null && days < 0 ? "Overdue" : format(parseISO(g.deadline), "d MMM yyyy")}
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
          save(goals.some((x) => x.id === g.id) ? goals.map((x) => (x.id === g.id ? g : x)) : [...goals, g]);
          toast.success(editing === "new" ? "Goal created" : "Goal updated");
          setEditing(null);
        }}
        onDelete={(id) => { save(goals.filter((x) => x.id !== id)); toast("Goal deleted"); setEditing(null); }}
      />
      <MoveDialog
        state={moving}
        onClose={() => setMoving(null)}
        onConfirm={(amount) => {
          if (!moving) return;
          const g = moving.goal;
          const saved = Math.max(0, g.saved + moving.dir * amount);
          save(goals.map((x) => (x.id === g.id ? { ...x, saved } : x)));
          haptic(10);
          if (moving.dir === 1 && saved >= g.target && g.saved < g.target) toast.success(`${g.name} reached! 🎉`);
          else toast.success(moving.dir === 1 ? `Added ${money(amount)}` : `Withdrew ${money(amount)}`);
          setMoving(null);
        }}
      />
    </main>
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
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Icon">
            {EMOJIS.map((e) => (
              <button type="button" key={e} role="radio" aria-checked={emoji === e} onClick={() => setEmoji(e)}
                className={cn("grid h-10 w-10 place-items-center rounded-xl bg-muted text-lg transition", emoji === e && "ring-2 ring-primary")}>{e}</button>
            ))}
          </div>
          <div className="space-y-1.5"><Label htmlFor="g-name">Name</Label><Input id="g-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Emergency fund" /></div>
          <div className="space-y-1.5"><Label htmlFor="g-target">Target amount</Label><Input id="g-target" inputMode="decimal" type="number" min="0" step="any" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="100000" /></div>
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

function MoveDialog({ state, onClose, onConfirm }: { state: { goal: Goal; dir: 1 | -1 } | null; onClose: () => void; onConfirm: (n: number) => void }) {
  const { money } = useMoney();
  const [amount, setAmount] = useState("");
  useEffect(() => { if (state) setAmount(""); }, [state]);
  const n = Number(amount);
  const max = state?.dir === -1 ? state.goal.saved : Infinity;
  const valid = n > 0 && n <= max;
  const quick = state ? [500, 1000, 5000].filter((q) => q <= max) : [];
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm rounded-3xl">
        <DialogHeader><DialogTitle>{state?.dir === 1 ? "Add to" : "Withdraw from"} {state?.goal.emoji} {state?.goal.name}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) onConfirm(n); }}>
          <Input autoFocus aria-label="Amount" inputMode="decimal" type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className="h-14 text-center text-2xl font-bold tabular-nums" />
          <div className="flex justify-center gap-2">
            {quick.map((q) => <Button key={q} type="button" size="sm" variant="secondary" className="rounded-xl tabular-nums" onClick={() => setAmount(String(q))}>{money(q)}</Button>)}
          </div>
          {state?.dir === -1 && <p className="text-center text-xs text-muted-foreground tabular-nums">Available: {money(state.goal.saved)}</p>}
          <Button type="submit" className="w-full rounded-2xl" disabled={!valid}>{state?.dir === 1 ? "Add money" : "Withdraw"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
