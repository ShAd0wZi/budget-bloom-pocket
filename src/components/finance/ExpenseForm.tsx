import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { AlertTriangle, Calendar as CalIcon, Camera, ImagePlus, Mic, Sparkles, X, Loader2, ArrowRightLeft, Zap } from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CATEGORIES, CURRENCIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS,
  convert, fmt, getCategory, parseSmartInput, sanitizeDecimal, type CategoryId, type Expense, type TxType,
} from "@/lib/finance/data";
import {
  findPotentialDuplicate, learnQuickTemplates, suggestCategoryFromHistory, type QuickTemplate,
} from "@/lib/finance/analytics";
import { useFinance, haptic } from "@/lib/finance/store";
import { cn } from "@/lib/utils";

async function readImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Couldn't read that image"));
      i.src = url;
    });
    const scale = Math.min(1, 800 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.62);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function estimateDataUrlKb(dataUrl: string): number {
  return Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
}

export function ExpenseForm() {
  const f = useFinance();
  const editing = f.formOpen.expense;
  const [smart, setSmart] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(f.currency);
  const [category, setCategory] = useState<CategoryId>("food");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState<Date>(new Date());
  const [type, setType] = useState<TxType>("expense");
  const [method, setMethod] = useState("Card");
  const [receipt, setReceipt] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [allCatsOpen, setAllCatsOpen] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<Expense | null>(null);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);

  const templates = useMemo(() => learnQuickTemplates(f.expenses, 6), [f.expenses]);

  const topCategories = useMemo(() => {
    const counts = new Map<CategoryId, number>();
    for (const e of f.expenses) {
      if (e.type !== "expense") continue;
      counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
    }
    const allowedIds = new Set(EXPENSE_CATEGORIES.map((c) => c.id));
    const sorted = [...counts.entries()]
      .filter(([id]) => allowedIds.has(id))
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    const fallback: CategoryId[] = ["transport", "food", "groceries", "bills"];
    const merged: CategoryId[] = [];
    for (const id of [...sorted, ...fallback]) {
      if (!merged.includes(id) && merged.length < 4) merged.push(id);
    }
    return merged.map((id) => EXPENSE_CATEGORIES.find((c) => c.id === id)!).filter(Boolean);
  }, [f.expenses]);

  useEffect(() => {
    if (!f.formOpen.open) return;
    const e = editing;
    const initialType = e?.type ?? f.formOpen.initialType ?? "expense";
    const parsedDate = e ? new Date(e.date) : new Date();
    const defaultExpCat: CategoryId =
      f.lastCategory && EXPENSE_CATEGORIES.some((c) => c.id === f.lastCategory) ? f.lastCategory : "food";
    const initialCat: CategoryId =
      e?.category ??
      f.formOpen.initialCategory ??
      (initialType === "transfer" ? "other" : initialType === "income" ? "salary" : defaultExpCat);
    setSmart("");
    setAmount(e ? String(e.amount) : "");
    setCurrency(e?.currency ?? f.currency);
    setCategory(initialCat);
    setTitle(e?.title ?? "");
    setNote(e?.note ?? "");
    setDate(isNaN(parsedDate.getTime()) ? new Date() : parsedDate);
    setType(initialType);
    setMethod(e?.paymentMethod ?? f.lastPaymentMethod ?? "Card");
    setReceipt(e?.receipt);
    setDuplicateWarning(null);
    setAllCatsOpen(Boolean(initialType === "expense" && !topCategories.some((c) => c.id === initialCat)));
    setExtrasOpen(Boolean(e?.note || e?.receipt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.formOpen]);

  // Clear duplicate warning if user edits key fields
  useEffect(() => {
    setDuplicateWarning(null);
  }, [amount, title, type, method]);

  const suggestion = useMemo(() => {
    if (editing || type === "transfer") return null;
    return suggestCategoryFromHistory(title, note, type, f.expenses, f.categoryRules ?? {});
  }, [editing, type, title, note, f.expenses, f.categoryRules]);

  const changeType = (nextType: TxType) => {
    setType(nextType);
    if (!editing) {
      if (nextType === "income") {
        if (!INCOME_CATEGORIES.some((c) => c.id === category)) setCategory("salary");
      } else if (nextType === "expense") {
        if (!EXPENSE_CATEGORIES.some((c) => c.id === category) || category === "other") {
          const fallback = f.lastCategory && EXPENSE_CATEGORIES.some((c) => c.id === f.lastCategory) ? f.lastCategory : "food";
          setCategory(fallback);
        }
      }
    }
  };

  const applyTemplate = (t: QuickTemplate, instantSave = false) => {
    haptic(8);
    if (instantSave) {
      const saved = f.saveExpense({
        amount: t.amount,
        currency: t.currency,
        category: t.category,
        title: t.title,
        note: t.note,
        date: new Date().toISOString(),
        type: t.type,
        paymentMethod: t.paymentMethod,
      });
      f.closeForm();
      toast.success(`Logged ${t.title} (${fmt(t.amount, t.currency)})`, {
        action: {
          label: "Undo",
          onClick: () => f.deleteExpense(saved.id),
        },
      });
      return;
    }
    setType(t.type);
    setAmount(String(t.amount));
    setCurrency(t.currency);
    setTitle(t.title);
    setNote(t.note);
    setCategory(t.category);
    setMethod(t.paymentMethod);
    if (t.note) setExtrasOpen(true);
    if (!topCategories.some((c) => c.id === t.category)) setAllCatsOpen(true);
    toast.success(`Filled “${t.title}”`);
  };

  const applySmart = (text: string) => {
    const r = parseSmartInput(text);
    if (r.amount !== undefined) setAmount(String(r.amount));
    if (r.title) setTitle(r.title);
    if (r.category) {
      setCategory(r.category);
      if (!topCategories.some((c) => c.id === r.category)) setAllCatsOpen(true);
    }
    if (r.currency) setCurrency(r.currency);
    if (r.type) setType(r.type);
    if (r.type === "transfer") {
      if (/cash/i.test(text)) setMethod("Cash");
      else if (/card|account|bank/i.test(text)) setMethod("Card");
    }
    if (r.amount !== undefined || r.title) { haptic(10); toast.success("Filled from your text"); }
    else toast.error("Try something like “45 coffee with team” or “transfer 50 to cash”");
  };

  const voice = () => {
    type SR = { lang: string; interimResults: boolean; onresult: (e: { results: { 0: { transcript: string } }[] }) => void; onerror: () => void; onend: () => void; start: () => void };
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) { toast.error("Voice input isn't supported on this device"); return; }
    const r = new Ctor(); r.lang = "en-US"; r.interimResults = false;
    r.onresult = (e) => { const t = e.results[0]?.[0]?.transcript.trim(); if (!t) return; setSmart(t); applySmart(t); };
    r.onerror = () => toast.error("Couldn't hear that — try again");
    r.onend = () => setListening(false);
    setListening(true); r.start();
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    try {
      const encoded = await readImage(file);
      setReceipt(encoded);
      if (f.storageWarning) {
        toast.warning("Receipt attached — device storage is nearly full, consider exporting a JSON backup.");
      } else {
        toast.success(`Receipt attached (~${estimateDataUrlKb(encoded)} KB)`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't attach receipt");
    }
  };

  const num = parseFloat(amount);
  const save = (forceSave = false) => {
    if (!num || num <= 0) { toast.error("Enter an amount greater than 0"); return; }

    const cat = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[CATEGORIES.length - 1];
    const defaultTitle =
      type === "transfer"
        ? (method === "Cash" ? "Transfer to Cash" : "Transfer to Account")
        : cat?.label ?? "Expense";
    const resolvedTitle = title.trim() || defaultTitle;
    const resolvedCategory = type === "transfer" ? "other" : category;
    const isoDate = date.toISOString();

    if (!editing && !forceSave) {
      const dup = findPotentialDuplicate(
        {
          title: resolvedTitle,
          note: note.trim(),
          amount: num,
          currency,
          type,
          paymentMethod: method,
          date: isoDate,
        },
        f.expenses,
      );
      if (dup) {
        setDuplicateWarning(dup);
        haptic([20, 40, 20]);
        return;
      }
    }

    setBusy(true);
    const saved = f.saveExpense({
      id: editing?.id,
      amount: num,
      currency,
      category: resolvedCategory,
      title: resolvedTitle,
      note: note.trim(),
      date: isoDate,
      type,
      paymentMethod: method,
      receipt,
    });
    if (type !== "transfer" && resolvedCategory !== "other") {
      const ruleSource = note.trim() || title.trim();
      if (ruleSource) f.saveCategoryRule(ruleSource, resolvedCategory);
    }
    setBusy(false);
    haptic([10, 30, 10]);
    f.closeForm();

    if (!editing && type === "expense" && resolvedCategory === "other") {
      toast("Saved under Other — pick a category anytime", {
        action: {
          label: "Categorise",
          onClick: () => f.openForm(saved),
        },
      });
    } else {
      toast.success(editing ? "Changes saved" : `${type === "income" ? "Income" : type === "transfer" ? "Transfer" : "Expense"} logged`);
    }
  };

  return (
    <Drawer open={f.formOpen.open} onOpenChange={(o) => !o && f.closeForm()}>
      <DrawerContent className="max-h-[94vh]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="font-display text-xl">
            {editing
              ? (type === "transfer" ? "Edit transfer" : type === "income" ? "Edit income" : "Edit expense")
              : (type === "transfer" ? "Move money" : type === "income" ? "Log income" : "Log expense")}
          </DrawerTitle>
          <DrawerDescription>
            {type === "transfer"
              ? "Transfer money between your cash and account."
              : type === "income"
                ? "Record money received."
                : "Record your spending."}
          </DrawerDescription>
        </DrawerHeader>
        <div className="space-y-4 overflow-y-auto px-4 pb-6">
          {/* type */}
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="Entry type">
            {(["expense", "income", "transfer"] as TxType[]).map((t) => (
              <Button variant="ghost" key={t} aria-pressed={type === t} onClick={() => changeType(t)}
                className={cn("min-h-10 rounded-xl py-2 text-sm font-semibold capitalize transition", type === t ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}>{t}</Button>
            ))}
          </div>

          {/* quick-repeat templates learned from frequent entries */}
          {!editing && type === "expense" && templates.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Quick repeat</p>
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                {templates.map((t) => (
                  <div key={t.key} className="flex shrink-0 items-center rounded-2xl border bg-muted/50 p-1 pl-2.5">
                    <button
                      type="button"
                      onClick={() => applyTemplate(t, false)}
                      className="flex flex-col items-start pr-2 text-left transition active:scale-95"
                    >
                      <span className="max-w-[140px] truncate text-xs font-semibold">
                        {t.title}{t.note ? ` · ${t.note}` : ""}
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {fmt(t.amount, t.currency)} · {t.paymentMethod}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTemplate(t, true)}
                      aria-label={`Log ${t.title} immediately`}
                      title="1-tap log now"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary transition hover:bg-primary hover:text-primary-foreground active:scale-90"
                    >
                      <Zap className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* smart quick-fill + voice */}
          <div className="flex items-center gap-1.5 rounded-2xl border bg-muted/50 p-1.5 pl-3">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" />
            <input
              value={smart}
              onChange={(e) => setSmart(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applySmart(smart); } }}
              placeholder={type === "transfer" ? "e.g. transfer 50 to cash" : "Quick fill: 45 coffee, $20 lunch, or tap mic"}
              aria-label="Smart input"
              className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
            <Button size="icon" variant="ghost" className={cn("h-9 w-9 rounded-xl", listening && "animate-pulse text-destructive")} onClick={voice} aria-label="Voice input"><Mic className="h-4 w-4" /></Button>
            <Button size="sm" className="h-9 rounded-xl" onClick={() => applySmart(smart)} disabled={!smart.trim()}>Fill</Button>
          </div>

          {/* amount */}
          <div>
            <div className="flex items-center gap-2">
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger className="h-16 w-24 rounded-2xl font-semibold" aria-label="Currency"><SelectValue /></SelectTrigger>
                <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.code}</SelectItem>)}</SelectContent>
              </Select>
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(sanitizeDecimal(e.target.value))} placeholder="0.00" aria-label="Amount"
                className="h-16 min-w-0 flex-1 rounded-2xl border bg-card px-4 font-display text-3xl font-bold outline-none focus:ring-2 focus:ring-ring" />
            </div>
            {currency !== f.currency && num > 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground"><ArrowRightLeft className="h-3.5 w-3.5" />≈ {fmt(convert(num, currency, f.currency), f.currency)} at estimated rates</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="title">Name</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === "transfer"
                  ? (method === "Cash" ? "Transfer to Cash (ATM)" : "Transfer to Account (Deposit)")
                  : type === "income"
                    ? "e.g. Salary, Refund, Gift, Carry-over"
                    : "What was it?"
              }
            />
          </div>

          {/* auto-categorisation suggestion banner */}
          {suggestion && suggestion.category !== category && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">
                  Suggested: <b>{getCategory(suggestion.category).label}</b>
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 shrink-0 rounded-xl px-2.5 text-xs font-semibold"
                onClick={() => {
                  haptic(5);
                  setCategory(suggestion.category);
                  if (type === "expense" && !topCategories.some((c) => c.id === suggestion.category)) {
                    setAllCatsOpen(true);
                  }
                }}
              >
                Apply
              </Button>
            </div>
          )}

          {/* categories: tailored per type */}
          {type === "income" ? (
            <div>
              <Label>Income category</Label>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {INCOME_CATEGORIES.map((c) => {
                  const Icon = c.icon;
                  const on = c.id === category;
                  return (
                    <Button
                      variant="ghost"
                      key={c.id}
                      onClick={() => { setCategory(c.id); haptic(5); }}
                      aria-pressed={on}
                      className={cn(
                        "h-auto min-h-14 flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition active:scale-95",
                        on ? "border-primary bg-primary/10" : "border-transparent bg-muted/60",
                      )}
                    >
                      <Icon className="h-5 w-5" style={{ color: c.color }} />{c.label}
                    </Button>
                  );
                })}
              </div>
            </div>
          ) : type === "expense" ? (
            <div>
              <div className="flex items-center justify-between">
                <Label>Category</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs text-primary"
                  onClick={() => setAllCatsOpen((o) => !o)}
                >
                  {allCatsOpen ? "Show top 4" : "All categories"}
                </Button>
              </div>
              {!allCatsOpen ? (
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {topCategories.map((c) => {
                    const Icon = c.icon;
                    const on = c.id === category;
                    return (
                      <Button
                        variant="ghost"
                        key={c.id}
                        onClick={() => { setCategory(c.id); haptic(5); }}
                        aria-pressed={on}
                        className={cn(
                          "h-auto min-h-14 flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition active:scale-95",
                          on ? "border-primary bg-primary/10" : "border-transparent bg-muted/60",
                        )}
                      >
                        <Icon className="h-5 w-5" style={{ color: c.color }} />{c.label}
                      </Button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {EXPENSE_CATEGORIES.map((c) => {
                    const Icon = c.icon;
                    const on = c.id === category;
                    return (
                      <Button
                        variant="ghost"
                        key={c.id}
                        onClick={() => { setCategory(c.id); haptic(5); }}
                        aria-pressed={on}
                        className={cn(
                          "h-auto min-h-14 flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition active:scale-95",
                          on ? "border-primary bg-primary/10" : "border-transparent bg-muted/60",
                        )}
                      >
                        <Icon className="h-5 w-5" style={{ color: c.color }} />{c.label}
                      </Button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
              <ArrowRightLeft className="h-4 w-4 shrink-0 text-primary" />
              <span>Internal transfer between your cash in hand and account / card.</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full justify-start font-normal"><CalIcon className="h-4 w-4" />{format(date, "MMM d, yyyy")}</Button>
                </PopoverTrigger>
                <PopoverContent className="w-[min(280px,85vw)] p-0" align="center">
                  <Calendar mode="single" selected={date} onSelect={(d) => d && setDate(d)} initialFocus className="pointer-events-auto p-3" />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-2">
              <Label>{type === "transfer" ? "Move to" : "Payment"}</Label>
              {type === "transfer" ? (
                <Select value={method === "Cash" ? "Cash" : "Card"} onValueChange={setMethod}>
                  <SelectTrigger aria-label="Move money to"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash (withdraw from account)</SelectItem>
                    <SelectItem value="Card">Account (deposit cash)</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <Select value={method} onValueChange={setMethod}>
                  <SelectTrigger aria-label="Payment method"><SelectValue /></SelectTrigger>
                  <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              )}
            </div>
          </div>

          <Button variant="ghost" className="w-full justify-between text-muted-foreground" aria-expanded={extrasOpen} aria-controls="expense-extras" onClick={() => setExtrasOpen(!extrasOpen)}>
            Note &amp; receipt<span aria-hidden="true">{extrasOpen ? "−" : "+"}</span>
          </Button>
          {extrasOpen && (
            <div id="expense-extras" className="space-y-4 border-t pt-4">
              <div className="space-y-2"><Label htmlFor="note">Note</Label><Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a description (e.g. route or merchant)" /></div>

              {/* receipt */}
              <div>
                <div className="flex items-center justify-between">
                  <Label>Receipt</Label>
                  {receipt && <span className="text-xs text-muted-foreground">~{estimateDataUrlKb(receipt)} KB</span>}
                </div>
                <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
                <input ref={gal} type="file" accept="image/*" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
                {receipt ? (
                  <div className="relative mt-2 overflow-hidden rounded-2xl border">
                    <img src={receipt} alt="Receipt preview" className="max-h-48 w-full object-cover" />
                    <Button size="icon" variant="secondary" className="absolute right-2 top-2 rounded-full" onClick={() => setReceipt(undefined)} aria-label="Remove receipt"><X className="h-4 w-4" /></Button>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button variant="outline" onClick={() => cam.current?.click()}><Camera className="h-4 w-4" />Camera</Button>
                    <Button variant="outline" onClick={() => gal.current?.click()}><ImagePlus className="h-4 w-4" />Gallery</Button>
                  </div>
                )}
              </div>
            </div>
          )}

          {duplicateWarning && (
            <div role="alert" className="space-y-2 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-warning">
                <AlertTriangle className="h-4 w-4 shrink-0" /> Possible duplicate entry
              </p>
              <p className="text-muted-foreground">
                “{duplicateWarning.title}” ({fmt(duplicateWarning.amount, duplicateWarning.currency)}) was already logged around this time.
              </p>
              <div className="flex gap-2">
                <Button size="sm" className="flex-1 rounded-xl" onClick={() => save(true)}>Save anyway</Button>
                <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setDuplicateWarning(null)}>Cancel</Button>
              </div>
            </div>
          )}

          {!duplicateWarning && (
            <Button size="lg" className="h-14 w-full rounded-2xl text-base" onClick={() => save(false)} disabled={busy}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : editing ? "Save changes" : type === "transfer" ? "Move funds" : type === "income" ? "Save income" : "Save expense"}
            </Button>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
