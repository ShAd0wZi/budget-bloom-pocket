import { format } from 'date-fns';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useFinance } from '@/lib/finance/store';
import { getCategory } from '@/lib/finance/data';
import { CategoryIcon, useMoney } from './ui';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';

export function ExpenseDetail() {
  const f = useFinance();
  const { money } = useMoney();
  const expense = f.expenses.find(e => e.id === f.detailId);
  if (!expense) return null;
  const splits = f.splits.filter(s => s.expenseId === expense.id);
  return <Dialog open={Boolean(f.detailId)} onOpenChange={open => { if (!open) f.closeDetail(); }}>
    <DialogContent className="max-h-[88dvh] max-w-[92vw] overflow-y-auto sm:max-w-md">
      <DialogHeader><DialogTitle>Transaction details</DialogTitle><DialogDescription className="capitalize">{expense.type} · Saved on this device</DialogDescription></DialogHeader>
      <div className="flex items-center gap-4 border-b pb-5"><CategoryIcon id={expense.category} size="lg" /><div className="min-w-0"><h2 className="break-words text-lg font-semibold">{expense.title}</h2><p className="break-all font-display text-3xl font-bold">{expense.type === 'income' ? '+' : expense.type === 'expense' ? '−' : ''}{money(expense.amount, expense.currency)}</p></div></div>
      <dl className="space-y-3 text-sm">{[['Date', format(new Date(expense.date), 'MMM d, yyyy · h:mm a')], ['Category', getCategory(expense.category).label], ['Payment method', expense.paymentMethod], ['Currency', expense.currency]].map(([label, value]) => <div key={label} className="flex justify-between gap-4"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>
      {expense.note && <div><h3 className="text-xs font-semibold uppercase text-muted-foreground">Note</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm">{expense.note}</p></div>}
      {expense.receipt && <div><h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Receipt</h3><img src={expense.receipt} alt={`Receipt for ${expense.title}`} className="max-h-64 w-full rounded-lg object-contain" /></div>}
      {splits.length > 0 && <div className="border-t pt-3"><h3 className="mb-2 text-sm font-semibold">Shared with</h3>{splits.map(s => <div key={s.id} className="flex justify-between gap-3 py-1 text-sm"><span className="truncate">{s.person} · {s.settled ? 'Settled' : 'Open'}</span><span>{money(s.amount)}</span></div>)}</div>}
      <div className="flex gap-3"><Button className="flex-1" onClick={() => f.openForm(expense)}><Pencil /> Edit</Button><AlertDialog><AlertDialogTrigger asChild><Button variant="outline" size="icon" aria-label="Delete transaction" className="text-destructive"><Trash2 /></Button></AlertDialogTrigger><AlertDialogContent className="max-w-[92vw] sm:max-w-md"><AlertDialogHeader><AlertDialogTitle>Delete this transaction?</AlertDialogTitle><AlertDialogDescription>{expense.title} will be removed. Any linked splits will remain.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => { f.deleteExpense(expense.id); f.closeDetail(); toast('Transaction deleted', { action: { label: 'Undo', onClick: () => f.restoreExpense(expense) } }); }}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>
    </DialogContent>
  </Dialog>;
}
