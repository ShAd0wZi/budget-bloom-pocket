import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { Calendar as CalIcon, Camera, ImagePlus, Mic, Sparkles, X, Loader2, ArrowRightLeft } from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORIES, CURRENCIES, PAYMENT_METHODS, convert, fmt, parseSmartInput, sanitizeDecimal, type CategoryId, type TxType } from "@/lib/finance/data";
import { useFinance, haptic } from "@/lib/finance/store";
import { cn } from "@/lib/utils";

async function readImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn't read that image")); i.src = url; });
    const scale = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = img.width * scale; c.height = img.height * scale;
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  } finally { URL.revokeObjectURL(url); }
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
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!f.formOpen.open) return;
    const e = editing;
    const initialType = e?.type ?? f.formOpen.initialType ?? "expense";
    const parsedDate = e ? new Date(e.date) : new Date();
    setSmart("");
    setAmount(e ? String(e.amount) : "");
    setCurrency(e?.currency ?? f.currency);
    setCategory(
      e?.category ??
        (initialType === "transfer" ? "other" : initialType === "income" ? "salary" : "food"),
    );
    setTitle(e?.title ?? "");
    setNote(e?.note ?? "");
    setDate(isNaN(parsedDate.getTime()) ? new Date() : parsedDate);
    setType(initialType);
    setMethod(e?.paymentMethod ?? "Card");
    setReceipt(e?.receipt);
    setExtrasOpen(Boolean(e?.note || e?.receipt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.formOpen]);

  const changeType = (nextType: TxType) => {
    setType(nextType);
    if (!editing) {
      if (nextType === "income" && (category === "food" || category === "other")) {
        setCategory("salary");
      } else if (nextType === "expense" && (category === "salary" || category === "other")) {
        setCategory("food");
      }
    }
  };

  const applySmart = (text: string) => {
    const r = parseSmartInput(text);
    if (r.amount !== undefined) setAmount(String(r.amount));
    if (r.title) setTitle(r.title);
    if (r.category) setCategory(r.category);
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
    try { setReceipt(await readImage(file)); toast.success("Receipt attached"); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Couldn't attach receipt"); }
  };

  const num = parseFloat(amount);
  const save = () => {
    if (!num || num <= 0) { toast.error("Enter an amount greater than 0"); return; }
    setBusy(true);
    const cat = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[CATEGORIES.length - 1];
    const defaultTitle =
      type === "transfer"
        ? (method === "Cash" ? "Transfer to Cash" : "Transfer to Account")
        : cat?.label ?? "Expense";
    f.saveExpense({
      id: editing?.id,
      amount: num,
      currency,
      category: type === "transfer" ? "other" : category,
      title: title.trim() || defaultTitle,
      note: note.trim(),
      date: date.toISOString(),
      type,
      paymentMethod: method,
      receipt,
    });
    setBusy(false);
    haptic([10, 30, 10]);
    f.closeForm();
    toast.success(editing ? "Changes saved" : `${type === "income" ? "Income" : type === "transfer" ? "Transfer" : "Expense"} logged`);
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
        <div className="space-y-5 overflow-y-auto px-4 pb-6">
          {/* type */}
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="Entry type">
            {(["expense", "income", "transfer"] as TxType[]).map((t) => (
              <Button variant="ghost" key={t} aria-pressed={type === t} onClick={() => changeType(t)}
                className={cn("rounded-xl py-2 text-sm font-semibold capitalize transition", type === t ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}>{t}</Button>
            ))}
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
              <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground"><ArrowRightLeft className="h-3.5 w-3.5" />≈ {fmt(convert(num, currency, f.currency), f.currency)} at demo rates</p>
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
                    ? "e.g. Salary, Freelance, Bonus"
                    : "What was it?"
              }
            />
          </div>

          {/* category grid */}
          {type !== "transfer" ? (
            <div>
              <Label>Category</Label>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {CATEGORIES.map((c) => { const Icon = c.icon; const on = c.id === category; return (
                  <Button variant="ghost" key={c.id} onClick={() => { setCategory(c.id); haptic(5); }} aria-pressed={on}
                    className={cn("h-auto min-h-14 flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition active:scale-95", on ? "border-primary bg-primary/10" : "border-transparent bg-muted/60")}>
                    <Icon className="h-5 w-5" style={{ color: c.color }} />{c.label}
                  </Button>); })}
              </div>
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

          <Button variant="ghost" className="w-full justify-between text-muted-foreground" aria-expanded={extrasOpen} aria-controls="expense-extras" onClick={() => setExtrasOpen(!extrasOpen)}>Smart fill, note &amp; receipt<span aria-hidden="true">{extrasOpen ? "−" : "+"}</span></Button>
          {extrasOpen && <div id="expense-extras" className="space-y-4 border-t pt-4">
          {/* smart bar */}
          <div className="flex items-center gap-2 rounded-2xl border bg-muted/50 p-1.5 pl-3">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" />
            <input value={smart} onChange={(e) => setSmart(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applySmart(smart); } }}
              placeholder={type === "transfer" ? "e.g. transfer 50 to cash" : "45 coffee with team"} aria-label="Smart input" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            <Button size="icon" variant="ghost" className={cn("rounded-xl", listening && "animate-pulse text-destructive")} onClick={voice} aria-label="Voice input"><Mic className="h-4 w-4" /></Button>
            <Button size="sm" className="rounded-xl" onClick={() => applySmart(smart)} disabled={!smart.trim()}>Fill</Button>
          </div>

          <div className="space-y-2"><Label htmlFor="note">Note</Label><Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a description" /></div>

          {/* receipt */}
          <div>
            <Label>Receipt</Label>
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

          </div>}

          <Button size="lg" className="h-14 w-full rounded-2xl text-base" onClick={save} disabled={busy}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : editing ? "Save changes" : type === "transfer" ? "Move funds" : type === "income" ? "Save income" : "Save expense"}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
