import { useState, useEffect } from 'react';
import { FileSpreadsheet, Loader2, Link2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useFinance } from '@/lib/finance/store';
import { pingBackend, initDatabaseBackend } from '@/lib/finance/api';

export function ConnectSheetModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const f = useFinance();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setUrl(f.backendUrl || '');
      setName(f.sheetName || 'My Google Sheet');
    }
  }, [open, f.backendUrl, f.sheetName]);

  const save = async () => {
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      toast.error('Enter your Google Apps Script Web App URL');
      return;
    }

    if (!cleanUrl.startsWith('https://script.google.com/')) {
      toast.error('URL should start with https://script.google.com/');
      return;
    }

    setLoading(true);
    try {
      const isAlive = await pingBackend(cleanUrl);
      if (!isAlive) {
        throw new Error('Unable to reach Google Apps Script Web App. Please ensure it is deployed with "Who has access: Anyone".');
      }

      await initDatabaseBackend(cleanUrl);

      f.set({
        backendUrl: cleanUrl,
        sheetName: name.trim() || 'My Google Sheet',
        sheetConnected: true,
      });

      await f.sync(cleanUrl);

      onOpenChange(false);
      toast.success('Connected to Google Sheet backend!');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not connect to Google Sheet backend.');
    } finally {
      setLoading(false);
    }
  };

  const remove = () => {
    f.set({ backendUrl: '', sheetName: '', sheetConnected: false });
    setUrl('');
    setName('');
    onOpenChange(false);
    toast('Google Sheet connection removed');
  };

  return (
    <Dialog open={open} onOpenChange={v => { if (!loading) onOpenChange(v); }}>
      <DialogContent className="max-w-[92vw] sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary/10 text-primary">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <DialogTitle>Connect Google Sheet</DialogTitle>
              <DialogDescription>
                Sync expenses, budgets, recurring bills and splits directly with your Google Sheet via Apps Script.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="script-url">Web App URL (from Code.gs Deployment)</Label>
            <Input
              id="script-url"
              value={url}
              placeholder="https://script.google.com/macros/s/.../exec"
              onChange={e => setUrl(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Must end with <code className="rounded bg-muted px-1">/exec</code> and be deployed with access set to <strong>Anyone</strong>.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sheet-label">Sheet Label (optional)</Label>
            <Input
              id="sheet-label"
              value={name}
              placeholder="My Ledger Sheet"
              onChange={e => setName(e.target.value)}
            />
          </div>

          {f.sheetConnected && f.backendUrl && (
            <div className="flex items-center gap-2 rounded-2xl border bg-success/10 p-3 text-xs text-success-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              <span className="truncate">Connected: {f.sheetName || 'Google Sheet Backend'}</span>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Button disabled={loading || !url.trim()} onClick={save}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {loading ? 'Connecting & Syncing…' : f.sheetConnected ? 'Update Connection' : 'Connect Sheet'}
          </Button>

          {f.sheetConnected && (
            <Button variant="outline" disabled={loading} onClick={remove}>
              Disconnect Sheet
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
