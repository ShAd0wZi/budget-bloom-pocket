import { useEffect, useState } from 'react';
import { format, isValid } from 'date-fns';
import { ArrowLeftRight, Check, Pencil, Send, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useFinance, haptic } from '@/lib/finance/store';
import { getCategory, sanitizeDecimal } from '@/lib/finance/data';
import { CategoryIcon, useMoney } from './ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';

export function ExpenseDetail() {
  const f = useFinance();
  const { money } = useMoney();
  const [showSplit, setShowSplit] = useState(false);
  const [splitPerson, setSplitPerson] = useState('');
  const [splitAmount, setSplitAmount] = useState('');

  useEffect(() => {
    setShowSplit(false);
    setSplitPerson('');
    setSplitAmount('');
  }, [f.detailId]);

  const expense = f.expenses.find(e => e.id === f.detailId);
  if (!expense) return null;

  const splits = f.splits.filter(s => s.expenseId === expense.id);
  const isTransfer = expense.type === 'transfer';
  const isIncome = expense.type === 'income';
  const parsedDate = new Date(expense.date);
  const formattedDate = isValid(parsedDate) ? format(parsedDate, 'MMM d, yyyy · h:mm a') : expense.date;

  const handleSaveSplit = () => {
    const num = parseFloat(splitAmount);
    if (!splitPerson.trim()) { toast.error("Enter friend's name"); return; }
    if (!num || num <= 0) { toast.error("Enter an amount greater than 0"); return; }
    f.addSplit({
      person: splitPerson.trim(),
      note: `Split: ${expense.title}`,
      amount: num,
      expenseId: expense.id,
    });
    haptic([10, 30, 10]);
    toast.success(`Split of ${money(num)} added for ${splitPerson.trim()}`);
    setSplitPerson('');
    setSplitAmount('');
    setShowSplit(false);
  };

  const detailsList: [string, string][] = isTransfer
    ? [
        ['Date', formattedDate],
        ['Type', 'Internal Transfer'],
        ['Direction', expense.paymentMethod === 'Cash' ? 'Withdrawal to Cash (from Account)' : 'Deposit to Account (from Cash)'],
        ['Currency', expense.currency],
      ]
    : [
        ['Date', formattedDate],
        ['Category', getCategory(expense.category).label],
        ['Payment method', expense.paymentMethod],
        ['Currency', expense.currency],
      ];

  return (
    <Dialog open={Boolean(f.detailId)} onOpenChange={open => { if (!open) { setShowSplit(false); f.closeDetail(); } }}>
      <DialogContent className="max-h-[88dvh] max-w-[92vw] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isTransfer ? "Transfer details" : "Transaction details"}</DialogTitle>
          <DialogDescription className="capitalize">
            {isTransfer ? "Internal movement" : expense.type} · Saved on this device
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-4 border-b pb-5">
          {isTransfer ? (
            <span aria-label="Transfer" className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-muted text-primary">
              <ArrowLeftRight className="h-7 w-7" />
            </span>
          ) : (
            <CategoryIcon id={expense.category} size="lg" />
          )}
          <div className="min-w-0">
            <h2 className="break-words text-lg font-semibold">{expense.title}</h2>
            <p className="break-all font-display text-3xl font-bold">
              {isIncome ? '+' : isTransfer ? '' : '−'}{money(expense.amount, expense.currency)}
            </p>
          </div>
        </div>

        <dl className="space-y-3 text-sm">
          {detailsList.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>

        {expense.note && (
          <div>
            <h3 className="text-xs font-semibold uppercase text-muted-foreground">Note</h3>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{expense.note}</p>
          </div>
        )}

        {expense.receipt && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Receipt</h3>
            <img src={expense.receipt} alt={`Receipt for ${expense.title}`} className="max-h-64 w-full rounded-lg object-contain" />
          </div>
        )}

        {splits.length > 0 && (
          <div className="border-t pt-3">
            <h3 className="mb-2 text-sm font-semibold">Shared with</h3>
            {splits.map(s => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    haptic(6);
                    f.toggleSplit(s.id);
                    toast.success(s.settled ? 'Marked as open' : `${s.person} settled up`);
                  }}
                  aria-label={s.settled ? `Reopen split with ${s.person}` : `Mark ${s.person} as settled`}
                  className="flex min-w-0 items-center gap-1.5 truncate text-left hover:text-primary"
                >
                  <span className={cn('inline-grid h-5 w-5 shrink-0 place-items-center rounded-full border', s.settled ? 'border-success bg-success/15 text-success' : 'border-border text-muted-foreground')}>
                    {s.settled && <Check className="h-3 w-3" />}
                  </span>
                  <span className="truncate">{s.person} · {s.settled ? 'Settled' : 'Open'}</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className={cn('font-semibold', s.settled && 'text-muted-foreground line-through')}>{money(s.amount)}</span>
                  {!s.settled && (
                    <button
                      onClick={() => {
                        haptic(5);
                        const text = `Hey ${s.person}! Friendly reminder for our split on "${expense.title}": your share is ${money(s.amount)}. You can transfer whenever you're ready! 👍`;
                        if (typeof navigator !== 'undefined' && navigator.share) {
                          navigator.share({ title: `Split with ${s.person}`, text }).catch(() => {});
                        } else {
                          window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
                        }
                        toast.success(`Reminder ready for ${s.person}`);
                      }}
                      title={`Send reminder to ${s.person}`}
                      aria-label={`Send reminder to ${s.person}`}
                      className="rounded-lg p-1 text-muted-foreground hover:text-primary transition"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {showSplit && (
          <div className="space-y-3 rounded-2xl border bg-muted/40 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Split this expense</p>
              <div className="flex gap-1">
                {[2, 3, 4].map(div => (
                  <button
                    key={div}
                    type="button"
                    onClick={() => {
                      haptic(4);
                      setSplitAmount(String(Math.round((expense.amount / div) * 100) / 100));
                    }}
                    className="rounded-lg border bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground hover:border-primary hover:text-primary"
                  >
                    1/{div}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Input
                placeholder="Friend's name (e.g. Alex)"
                value={splitPerson}
                onChange={e => setSplitPerson(e.target.value)}
              />
              <Input
                inputMode="decimal"
                placeholder="Amount (e.g. half)"
                value={splitAmount}
                onChange={e => setSplitAmount(sanitizeDecimal(e.target.value))}
              />
            </div>
            <div className="flex gap-2">
              <Button size="sm" className="flex-1" onClick={handleSaveSplit}>Confirm split</Button>
              <Button size="sm" variant="ghost" onClick={() => setShowSplit(false)}>Cancel</Button>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => f.openForm(expense)}>
            <Pencil className="h-4 w-4" /> Edit
          </Button>

          {!isTransfer && !isIncome && !showSplit && (
            <Button
              variant="outline"
              onClick={() => {
                setShowSplit(true);
                setSplitAmount(String(Math.round((expense.amount / 2) * 100) / 100));
              }}
              title="Split this bill with someone"
            >
              <Users className="h-4 w-4" /> Split
            </Button>
          )}

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Delete transaction" className="text-destructive">
                <Trash2 className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-w-[92vw] sm:max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this transaction?</AlertDialogTitle>
                <AlertDialogDescription>{expense.title} will be removed. Any linked splits will remain.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => {
                  f.deleteExpense(expense.id);
                  f.closeDetail();
                  toast('Transaction deleted', { action: { label: 'Undo', onClick: () => f.restoreExpense(expense) } });
                }}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </DialogContent>
    </Dialog>
  );
}
