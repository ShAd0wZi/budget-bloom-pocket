import { useEffect, useState, useCallback } from "react";
import { ArrowDownLeft, ArrowLeftRight, Check, CreditCard, MessageSquare, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic } from "@/lib/finance/store";
import { parseBankSMS, type ParsedBankSMS } from "@/lib/finance/data";
import { useMoney } from "./ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const DISMISSED_KEY = "ledgerly-dismissed-sms-v1";

function loadDismissed(): Set<string> {
  try {
    if (typeof sessionStorage === "undefined") return new Set();
    const raw = sessionStorage.getItem(DISMISSED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function persistDismissed(next: Set<string>) {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...next].slice(-30)));
    }
  } catch {
    /* ignore storage quota */
  }
}

export function BankSmsDetector() {
  const f = useFinance();
  const { money } = useMoney();
  const [detected, setDetected] = useState<ParsedBankSMS | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [manualText, setManualText] = useState("");
  const [dismissedHashes, setDismissedHashes] = useState<Set<string>>(loadDismissed);

  const markDismissed = useCallback((raw: string) => {
    setDismissedHashes((prev) => {
      const next = new Set(prev).add(raw);
      persistDismissed(next);
      return next;
    });
  }, []);

  const checkText = useCallback((text: string) => {
    if (!text || text.trim().length < 15) return;
    const clean = text.trim();
    if (dismissedHashes.has(clean)) return;

    const parsed = parseBankSMS(clean);
    if (parsed) {
      const parsedTime = new Date(parsed.date).getTime();
      const alreadyLogged = f.expenses.some((e) => {
        if (e.amount !== parsed.amount || e.type !== parsed.type || e.title !== parsed.title) return false;
        const t = new Date(e.date).getTime();
        return !isNaN(t) && !isNaN(parsedTime) && Math.abs(t - parsedTime) < 60_000;
      });
      if (!alreadyLogged) {
        setDetected(parsed);
      }
    }
  }, [dismissedHashes, f.expenses]);

  // Check clipboard on mount and when app regains focus
  useEffect(() => {
    const tryReadClipboard = async () => {
      try {
        if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.readText === "function") {
          const clip = await navigator.clipboard.readText();
          if (clip) checkText(clip);
        }
      } catch {
        // Clipboard read blocked without explicit user activation; silently ignore
      }
    };

    void tryReadClipboard();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void tryReadClipboard();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", tryReadClipboard);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", tryReadClipboard);
    };
  }, [checkText]);

  const handleDismiss = () => {
    haptic(5);
    if (detected) {
      markDismissed(detected.rawText);
    }
    setDetected(null);
  };

  const handleLog = () => {
    if (!detected) return;
    haptic([10, 30, 10]);

    const expensePayload = {
      title: detected.title,
      amount: detected.amount,
      currency: detected.currency || f.currency,
      category: detected.category,
      paymentMethod: detected.paymentMethod,
      type: detected.type,
      date: detected.date,
      note: detected.note,
    };

    f.saveExpense(expensePayload);
    markDismissed(detected.rawText);
    setDetected(null);

    const typeLabel =
      detected.type === "transfer"
        ? "ATM Withdrawal"
        : detected.type === "income"
          ? "Income"
          : "Expense";

    toast.success(`Logged ${typeLabel}: ${detected.title} (${money(detected.amount, detected.currency)})`);
  };

  const handleManualTrigger = async () => {
    haptic(5);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.readText === "function") {
        const clip = await navigator.clipboard.readText();
        if (clip) {
          const parsed = parseBankSMS(clip.trim());
          if (parsed) {
            setDetected(parsed);
            toast.success("Bank alert found in clipboard!");
            return;
          }
        }
      }
    } catch {
      // Permission denied or unavailable
    }
    setManualText("");
    setDialogOpen(true);
  };

  const handleManualParse = () => {
    const parsed = parseBankSMS(manualText.trim());
    if (parsed) {
      setDetected(parsed);
      setDialogOpen(false);
      setManualText("");
      haptic(8);
      toast.success("Bank alert detected!");
    } else {
      toast.error("Could not recognize bank format. Check text and try again.");
    }
  };

  if (detected) {
    const isIncome = detected.type === "income";
    const isTransfer = detected.type === "transfer";

    return (
      <div className="rounded-3xl border-2 border-primary/30 bg-primary/5 p-4 shadow-sm animate-rise">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
            <Sparkles className="h-3.5 w-3.5" /> Detected Bank Alert
          </span>
          <button
            onClick={handleDismiss}
            aria-label="Dismiss alert"
            className="rounded-xl p-1 text-muted-foreground hover:bg-muted hover:text-foreground active:scale-90"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            {isTransfer ? (
              <ArrowLeftRight className="h-5 w-5" />
            ) : isIncome ? (
              <ArrowDownLeft className="h-5 w-5" />
            ) : (
              <CreditCard className="h-5 w-5" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="truncate text-sm font-semibold">{detected.title}</p>
              <p
                className={`shrink-0 font-display text-base font-bold ${
                  isIncome ? "text-success" : isTransfer ? "text-primary" : "text-foreground"
                }`}
              >
                {isIncome ? "+" : isTransfer ? "⇄ " : "−"}
                {money(detected.amount, detected.currency)}
              </p>
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {isTransfer ? "ATM Cash Withdrawal" : isIncome ? "Account Credit" : `${detected.category} · ${detected.paymentMethod}`}
              {detected.note ? ` · ${detected.note}` : ""}
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex items-center gap-2">
          <Button size="sm" className="flex-1 rounded-2xl" onClick={handleLog}>
            <Check className="mr-1.5 h-4 w-4" />
            {isTransfer ? "Log ATM Withdrawal" : isIncome ? "Log as Income" : "Log as Expense"}
          </Button>
          <Button size="sm" variant="outline" className="rounded-2xl" onClick={handleDismiss}>
            Dismiss
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <details className="border-t pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Import a bank message</summary>
        <div className="mt-3">
          <button
            onClick={handleManualTrigger}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-border py-2.5 text-xs font-semibold text-muted-foreground transition hover:border-primary/40 hover:bg-muted/50 hover:text-foreground active:scale-98"
          >
            <MessageSquare className="h-3.5 w-3.5 text-primary" />
            Paste bank SMS or ATM slip to auto-log
          </button>
        </div>
      </details>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Paste Bank SMS or e-Receipt</DialogTitle>
            <DialogDescription>
              Paste SMS alert from HNB or any bank. Ledgerly will automatically detect the amount, type, location, and date.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Textarea
              rows={4}
              placeholder="e.g. HNB SMS ALERT: PURCHASE... or HNB ATM Withdrawal e-Receipt... or LKR ... credited to Ac..."
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              className="resize-none text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={!manualText.trim()} onClick={handleManualParse}>
                Detect & Auto-Fill
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
