import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { AlertTriangle, Check, HandCoins, Pencil, Plus, RefreshCw, Repeat, Send, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic } from "@/lib/finance/store";
import { CATEGORIES, type CategoryId, type Frequency, type Subscription } from "@/lib/finance/data";
import { Card, CategoryIcon, EmptyState, PageHeader, useMoney } from "@/components/finance/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/commitments")({
  head: () => ({
    meta: [
      { title: "Ledgerly — Plans & splits" },
      { name: "description", content: "Subscriptions, recurring bills and shared expenses — renewals and IOUs in one place." },
      { property: "og:title", content: "Ledgerly — Plans & splits" },
      { property: "og:description", content: "Subscriptions, recurring bills and shared expenses in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Commitments,
});

const FREQS: Frequency[] = ["daily", "weekly", "monthly", "yearly"];

function Commitments() {
  const f = useFinance();
  const { money } = useMoney();
  const [subOpen, setSubOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | undefined>();

  const monthlyCost = useMemo(() => {
    const factor: Record<Frequency, number> = { daily: 30, weekly: 4.33, monthly: 1, yearly: 1 / 12 };
    return f.subscriptions.reduce((sum, s) => sum + s.amount * factor[s.frequency], 0);
  }, [f.subscriptions]);

  const owed = f.splits.filter((s) => !s.settled).reduce((a, s) => a + s.amount, 0);
  const sortedSubs = [...f.subscriptions].sort((a, b) => +new Date(a.nextDue) - +new Date(b.nextDue));
  const renewingWithin7Days = useMemo(
    () =>
      sortedSubs.filter((s) => {
        const days = Math.ceil((+new Date(s.nextDue) - Date.now()) / 86400000);
        return days >= 0 && days <= 7;
      }),
    [sortedSubs],
  );

  return (
    <div className="animate-rise">
      <PageHeader
        title="Plans & splits"
        subtitle="Recurring costs and shared bills"
        right={
          <button
            onClick={() => { setEditing(undefined); setSubOpen(true); haptic(5); }}
            aria-label="Add subscription"
            className="grid h-11 w-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-card transition active:scale-90"
          >
            <Plus className="h-5 w-5" />
          </button>
        }
      />

      {/* totals */}
      <div className="grid grid-cols-2 gap-3 px-5">
        <Card>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Repeat className="h-3.5 w-3.5 text-primary" /> Monthly cost</p>
          <p className="mt-1 font-display text-2xl font-bold">{money(monthlyCost)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{f.subscriptions.length} active plan{f.subscriptions.length === 1 ? "" : "s"}</p>
        </Card>
        <Card>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><HandCoins className="h-3.5 w-3.5 text-success" /> Owed to you</p>
          <p className="mt-1 font-display text-2xl font-bold">{money(owed)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{f.splits.filter((s) => !s.settled).length} open split{f.splits.filter((s) => !s.settled).length === 1 ? "" : "s"}</p>
        </Card>
      </div>

      {renewingWithin7Days.length > 0 && (
        <div className="mt-3 px-5">
          <div className="flex items-center gap-2.5 rounded-2xl border border-warning/30 bg-warning/10 p-3 text-xs text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
            <div className="min-w-0 flex-1">
              <span className="font-semibold text-warning">
                {renewingWithin7Days.length} renewal{renewingWithin7Days.length > 1 ? "s" : ""} in the next 7 days:
              </span>{" "}
              <span className="text-muted-foreground truncate">
                {renewingWithin7Days.map((s) => `${s.name} (${money(s.amount)})`).join(", ")}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* subscriptions */}
      <div className="mt-6 px-5">
        <h2 className="mb-2 font-display text-lg font-bold">Subscriptions</h2>
        {sortedSubs.length === 0 ? (
          <Card><EmptyState icon={<Repeat className="h-8 w-8" />} title="No subscriptions" body="Add recurring costs like Netflix or rent so renewals never surprise you." /></Card>
        ) : (
          <Card className="divide-y p-0">
            {sortedSubs.map((s) => {
              const days = Math.ceil((+new Date(s.nextDue) - Date.now()) / 86400000);
              const dueSoon = days <= 7;
              return (
                <div key={s.id} className="flex items-center gap-3 p-4">
                  <CategoryIcon id={s.category} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{s.name}</p>
                    <p className={cn("text-xs", dueSoon ? "font-semibold text-warning" : "text-muted-foreground")}>
                      {days <= 0 ? "Due today" : `Due in ${days}d`} · {format(new Date(s.nextDue), "MMM d")} · {s.frequency}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-bold">{money(s.amount)}</p>
                  <div className="flex shrink-0 gap-0.5">
                    <button
                      onClick={() => {
                        haptic(8);
                        const res = f.renewSub(s.id);
                        if (res) {
                          toast.success(`${s.name} renewed and logged`, {
                            action: {
                              label: "Undo",
                              onClick: () => {
                                f.undoRenewSub(res.subId, res.previousDue, res.expenseId);
                                toast("Renewal undone");
                              },
                            },
                          });
                        }
                      }}
                      aria-label={`Mark ${s.name} as paid`}
                      className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground transition hover:bg-primary/10 hover:text-primary active:scale-90"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => { setEditing(s); setSubOpen(true); }}
                      aria-label={`Edit ${s.name}`}
                      className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted active:scale-90"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => { haptic([10, 30, 10]); f.deleteSub(s.id); toast("Subscription removed"); }}
                      aria-label={`Delete ${s.name}`}
                      className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive active:scale-90"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </div>

      {/* splits */}
      <div className="mt-6 px-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Split bills</h2>
          <button onClick={() => { setSplitOpen(true); haptic(5); }} className="flex items-center gap-1 text-sm font-semibold text-primary">
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>
        {f.splits.length === 0 ? (
          <Card><EmptyState icon={<Users className="h-8 w-8" />} title="No shared bills" body="Track who owes you for dinners, trips and taxis." /></Card>
        ) : (
          <Card className="divide-y p-0">
            {f.splits.map((s) => (
              <div key={s.id} className="flex items-center gap-3 p-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-secondary font-display text-sm font-bold text-secondary-foreground">
                  {s.person.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.person}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.note}</p>
                </div>
                <p className={cn("text-sm font-bold", s.settled && "text-muted-foreground line-through")}>{money(s.amount)}</p>
                {!s.settled && (
                  <button
                    onClick={() => {
                      haptic(5);
                      const text = `Hey ${s.person}! Friendly reminder for our split on "${s.note || "our shared bill"}": your share is ${money(s.amount)}. You can transfer whenever you're free! 👍`;
                      if (typeof navigator !== "undefined" && navigator.share) {
                        navigator.share({ title: `Split with ${s.person}`, text }).catch(() => {});
                      } else {
                        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
                      }
                      toast.success(`Reminder ready for ${s.person}`);
                    }}
                    aria-label={`Send reminder to ${s.person}`}
                    title={`Send reminder to ${s.person}`}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-muted-foreground transition hover:bg-primary/10 hover:text-primary active:scale-90"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                )}
                <button
                  onClick={() => { haptic(8); f.toggleSplit(s.id); toast.success(s.settled ? "Marked as open" : `${s.person} settled up`); }}
                  aria-label={s.settled ? `Reopen split with ${s.person}` : `Mark ${s.person} as settled`}
                  className={cn(
                    "grid h-9 w-9 shrink-0 place-items-center rounded-xl transition active:scale-90",
                    s.settled ? "bg-success/15 text-success" : "border text-muted-foreground hover:bg-success/10 hover:text-success",
                  )}
                >
                  <Check className="h-4 w-4" />
                </button>
                <AlertDialog>
                  <AlertDialogTrigger asChild><Button variant="ghost" size="icon" aria-label={`Delete split with ${s.person}`} className="shrink-0 text-muted-foreground hover:text-destructive"><Trash2 /></Button></AlertDialogTrigger>
                  <AlertDialogContent className="max-w-[92vw] sm:max-w-md">
                    <AlertDialogHeader><AlertDialogTitle>Delete split with {s.person}?</AlertDialogTitle><AlertDialogDescription>This removes the {money(s.amount)} split. The original expense will not be deleted.</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => { f.deleteSplit(s.id); haptic(8); toast.success('Split deleted'); }}>Delete split</AlertDialogAction></AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ))}
          </Card>
        )}
      </div>

      <SubDialog open={subOpen} onOpenChange={setSubOpen} editing={editing} />
      <SplitDialog open={splitOpen} onOpenChange={setSplitOpen} />
    </div>
  );
}

function SubDialog({ open, onOpenChange, editing }: { open: boolean; onOpenChange: (o: boolean) => void; editing?: Subscription | undefined }) {
  const f = useFinance();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [nextDue, setNextDue] = useState(format(new Date(), "yyyy-MM-dd"));
  const [category, setCategory] = useState<CategoryId>("entertainment");

  const reset = (s?: Subscription) => {
    setName(s?.name ?? ""); setAmount(s ? String(s.amount) : ""); setFrequency(s?.frequency ?? "monthly");
    setNextDue(s ? format(new Date(s.nextDue), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"));
    setCategory(s?.category ?? "entertainment");
  };

  const save = () => {
    const num = parseFloat(amount);
    if (!name.trim()) { toast.error("Give it a name"); return; }
    if (!num || num <= 0) { toast.error("Enter an amount greater than 0"); return; }
    f.saveSub({ id: editing?.id, name: name.trim(), amount: num, frequency, nextDue: new Date(nextDue + "T12:00:00").toISOString(), category });
    haptic([10, 30, 10]);
    onOpenChange(false);
    toast.success(editing ? "Subscription updated" : "Subscription added");
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (o) reset(editing); }}>
      <DialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit subscription" : "New subscription"}</DialogTitle>
          <DialogDescription>Renewals show up on your home screen.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2"><Label htmlFor="sub-name">Name</Label><Input id="sub-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Netflix" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label htmlFor="sub-amount">Amount</Label><Input id="sub-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="9.99" /></div>
            <div className="space-y-2">
              <Label>Repeats</Label>
              <Select value={frequency} onValueChange={(v) => setFrequency(v as Frequency)}>
                <SelectTrigger aria-label="Frequency"><SelectValue /></SelectTrigger>
                <SelectContent>{FREQS.map((x) => <SelectItem key={x} value={x} className="capitalize">{x}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label htmlFor="sub-due">Next due</Label><Input id="sub-due" type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} /></div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as CategoryId)}>
                <SelectTrigger aria-label="Category"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <Button className="w-full" onClick={save}>{editing ? "Save changes" : "Add subscription"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SplitDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const f = useFinance();
  const [person, setPerson] = useState("");
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");

  const save = () => {
    const num = parseFloat(amount);
    if (!person.trim()) { toast.error("Who owes you?"); return; }
    if (!num || num <= 0) { toast.error("Enter an amount greater than 0"); return; }
    f.addSplit({ person: person.trim(), note: note.trim() || "Shared expense", amount: num });
    haptic([10, 30, 10]);
    setPerson(""); setNote(""); setAmount("");
    onOpenChange(false);
    toast.success("Split added");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New split</DialogTitle>
          <DialogDescription>Track money friends owe you.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2"><Label htmlFor="split-person">Person</Label><Input id="split-person" value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Alex" /></div>
          <div className="space-y-2"><Label htmlFor="split-note">For</Label><Input id="split-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Dinner at Nobu" /></div>
          <div className="space-y-2"><Label htmlFor="split-amount">Amount</Label><Input id="split-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="25.00" /></div>
          <Button className="w-full" onClick={save}>Add split</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
