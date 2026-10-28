import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useFinance } from '@/lib/finance/store';

export function ConnectSheetModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const f = useFinance();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const save = async () => {
    if (!name.trim()) { toast.error('Enter a sheet name'); return; }
    setLoading(true);
    await new Promise(resolve => setTimeout(resolve, 600));
    f.set({ sheetName: name.trim(), sheetConnected: true, backendUrl: '' });
    setLoading(false); onOpenChange(false); toast.success('Demo sheet preference saved');
  };
  return <Dialog open={open} onOpenChange={value => { if (!loading) onOpenChange(value); }}><DialogContent className="max-w-[92vw] sm:max-w-md"><DialogHeader><FileSpreadsheet className="h-8 w-8 text-primary" /><DialogTitle>Sheet preference</DialogTitle><DialogDescription>Frontend demo only — no Google Sheet is connected or updated.</DialogDescription></DialogHeader>
    <div className="space-y-2"><Label htmlFor="sheet-name">Sheet name</Label><Input id="sheet-name" value={name} placeholder={f.sheetName || 'My monthly expenses'} onChange={e => setName(e.target.value)} /></div>
    {f.sheetName && <p className="break-words text-sm text-muted-foreground">Current: {f.sheetName}</p>}
    <Button disabled={loading || !name.trim()} onClick={save}>{loading && <Loader2 className="animate-spin" />}{loading ? 'Saving…' : 'Save preference'}</Button>
    {f.sheetConnected && <Button variant="outline" disabled={loading} onClick={() => { f.set({ sheetName: '', sheetConnected: false }); onOpenChange(false); toast('Sheet preference removed'); }}>Remove preference</Button>}
  </DialogContent></Dialog>;
}
