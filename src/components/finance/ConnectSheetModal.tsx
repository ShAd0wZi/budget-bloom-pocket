import { useEffect, useState } from "react";
import { FileSpreadsheet, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFinance } from "@/lib/finance/store";
import { pingBackend, initDatabaseBackend } from "@/lib/finance/api";

export function ConnectSheetModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const f = useFinance();
  const [url, setUrl] = useState(f.backendUrl || "");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) setUrl(f.backendUrl || "");
  }, [open, f.backendUrl]);

  const clean = url.trim();
  const isAppsScriptUrl = /script\.google\.com\/macros\/s\/[^\s/]+/i.test(clean);
  const isSheetUrl = /docs\.google\.com\/spreadsheets/i.test(clean);
  const isDeploymentId = /^AKfycb[\w-]{20,}$/.test(clean);
  const valid = isAppsScriptUrl || isSheetUrl || isDeploymentId || clean.length >= 20;

  const connect = async () => {
    if (!valid) {
      toast.error("Paste a Google Apps Script Web App link or Sheet link");
      return;
    }
    setLoading(true);

    try {
      let targetUrl = clean;
      if (isDeploymentId) {
        targetUrl = `https://script.google.com/macros/s/${clean}/exec`;
      }

      // If user pasted a Google Sheet URL directly
      if (isSheetUrl && !isAppsScriptUrl) {
        const envUrl = typeof import.meta !== "undefined" && import.meta.env ? (import.meta.env['VITE_APPS_SCRIPT_URL'] as string | undefined) : undefined;
        if (envUrl) {
          targetUrl = envUrl;
        } else {
          toast.info("Google Sheets detected!", {
            description:
              "Deploy Code.gs in Extensions > Apps Script (Deploy > Web App > Access: Anyone), then paste the Web App URL here.",
            duration: 8000,
          });
          f.set({
            sheetConnected: true,
            sheetName: "Google Sheets · Linked",
            lastSync: new Date().toISOString(),
          });
          setLoading(false);
          onOpenChange(false);
          return;
        }
      }

      // Test real connection to Google Apps Script backend
      const isAlive = await pingBackend(targetUrl);
      if (!isAlive) {
        toast.error("Could not reach Google Apps Script", {
          description: "Ensure you deployed as Web App with 'Who has access: Anyone'.",
          duration: 6000,
        });
        setLoading(false);
        return;
      }

      // Initialize database sheets and default categories
      await initDatabaseBackend(targetUrl).catch((err) => {
        console.warn("Init database warning:", err);
      });

      // Update state and pull down real data from sheet
      f.set({
        sheetConnected: true,
        sheetName: "Google Sheets · Code.gs",
        backendUrl: targetUrl,
        lastSync: new Date().toISOString(),
      });

      await f.sync(targetUrl);

      setLoading(false);
      onOpenChange(false);
      toast.success("Connected to Google Sheets backend!");
    } catch (err: unknown) {
      console.error("Connect error:", err);
      const msg = err instanceof Error ? err.message : "Failed to connect to Google Apps Script";
      toast.error(msg);
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-2 grid h-14 w-14 place-items-center rounded-2xl bg-success/15 text-success">
            <FileSpreadsheet className="h-7 w-7" />
          </div>
          <DialogTitle className="text-center">
            {f.sheetConnected ? "Google Sheet connected" : "Connect Google Sheet"}
          </DialogTitle>
          <DialogDescription className="text-center">
            {f.sheetConnected
              ? "Your expenses mirror to this sheet whenever you sync."
              : "Connect your Google Sheet Apps Script backend (Code.gs)."}
          </DialogDescription>
        </DialogHeader>
        {f.sheetConnected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-muted p-4">
              <CheckCircle2 className="h-5 w-5 text-success" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{f.sheetName}</p>
                <p className="truncate text-xs text-muted-foreground">{f.backendUrl || "Configured via environment"}</p>
              </div>
            </div>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                f.set({ sheetConnected: false, sheetName: "", backendUrl: "" });
                toast("Sheet disconnected");
                onOpenChange(false);
              }}
            >
              Disconnect
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sheet-url">Google Apps Script Web App URL</Label>
              <Input
                id="sheet-url"
                placeholder="https://script.google.com/macros/s/…/exec"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                In Google Sheets, go to Extensions &gt; Apps Script &gt; paste Code.gs &gt; Deploy as Web App with Access: Anyone.
              </p>
            </div>
            <Button className="w-full" disabled={loading} onClick={connect}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Connecting…
                </>
              ) : (
                "Connect & Sync"
              )}
            </Button>
            <Button
              variant="ghost"
              className="w-full text-xs text-muted-foreground"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
