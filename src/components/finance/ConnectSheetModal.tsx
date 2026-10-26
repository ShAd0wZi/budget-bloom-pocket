import { useState } from "react";
import { FileSpreadsheet, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFinance } from "@/lib/finance/store";

export function ConnectSheetModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const f = useFinance();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const valid = /docs\.google\.com\/spreadsheets|^[\w-]{20,}$/.test(url.trim());

  const connect = async () => {
    if (!valid) { toast.error("Paste a Google Sheets link"); return; }
    setLoading(true);
    await new Promise((r) => setTimeout(r, 1500));
    f.set({ sheetConnected: true, sheetName: "Ledgerly · Expenses", lastSync: new Date().toISOString() });
    setLoading(false); onOpenChange(false); setUrl("");
    toast.success("Sheet connected (demo)");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-2 grid h-14 w-14 place-items-center rounded-2xl bg-success/15 text-success"><FileSpreadsheet className="h-7 w-7" /></div>
          <DialogTitle className="text-center">{f.sheetConnected ? "Google Sheet connected" : "Connect Google Sheet"}</DialogTitle>
          <DialogDescription className="text-center">
            {f.sheetConnected ? "Your expenses mirror to this sheet whenever you sync." : "This is a preview — no data leaves your device."}
          </DialogDescription>
        </DialogHeader>
        {f.sheetConnected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-muted p-4"><CheckCircle2 className="h-5 w-5 text-success" /><span className="font-medium">{f.sheetName}</span></div>
            <Button variant="outline" className="w-full" onClick={() => { f.set({ sheetConnected: false, sheetName: "" }); toast("Sheet disconnected"); onOpenChange(false); }}>Disconnect</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sheet">Sheet link</Label>
              <Input id="sheet" placeholder="https://docs.google.com/spreadsheets/d/…" value={url} onChange={(e) => setUrl(e.target.value)} />
              <button type="button" className="text-xs font-medium text-primary" onClick={() => setUrl("https://docs.google.com/spreadsheets/d/demo-ledgerly-sheet")}>Use a demo sheet</button>
            </div>
            <Button className="w-full" disabled={loading} onClick={connect}>
              {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Connecting…</> : "Connect"}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => { f.set({ sheetConnected: false }); onOpenChange(false); toast("Staying in Demo mode"); }}>Continue in Demo mode</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
