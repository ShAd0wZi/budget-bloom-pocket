import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { format } from "date-fns";
import {
  Bell, CloudUpload, Download, Fingerprint, KeyRound,
  Lock, Moon, Palette, ShieldCheck, Sun, SunMoon, Trash2, User,
} from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic, type Theme } from "@/lib/finance/store";
import { registerBiometric } from "@/lib/finance/biometrics";
import { CATEGORIES, CURRENCIES, sortByDateDesc } from "@/lib/finance/data";
import { PageHeader } from "@/components/finance/ui";
import { ProfileSwitcher } from "@/components/finance/ProfileSwitcher";
import { exportCSV } from "./expenses";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Ledgerly — Settings" },
      { name: "description", content: "App appearance, notifications and security preferences." },
      { property: "og:title", content: "Ledgerly — Settings" },
      { property: "og:description", content: "App appearance, notifications and security preferences." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Settings,
});

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 px-5">
      <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-bold">{icon}{title}</h2>
      <div className="space-y-4 border-t pt-4">{children}</div>
    </div>
  );
}

function Row({ label, hint, control }: { label: string; hint?: string; control: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {control}
    </div>
  );
}

function Settings() {
  const f = useFinance();
  const [pinDraft, setPinDraft] = useState("");
  const monthKey = format(new Date(), "yyyy-MM");
  const budgets = f.budgets[monthKey] ?? {};

  const setBudget = (cat: string, v: string) => {
    const num = parseFloat(v);
    f.set({ budgets: { ...f.budgets, [monthKey]: { ...budgets, [cat]: Number.isFinite(num) && num > 0 ? num : 0 } } });
  };

  const themes: { id: Theme; label: string; icon: typeof Sun }[] = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "Auto", icon: SunMoon },
  ];

  return (
    <div className="animate-rise">
      <PageHeader title="Preferences" subtitle="Your Ledgerly" />
      <Tabs defaultValue="app">
        <TabsList aria-label="Preferences sections" className="mx-5 grid h-11 grid-cols-4">
          <TabsTrigger value="app">Settings</TabsTrigger>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="budgets">Budgets</TabsTrigger>
          <TabsTrigger value="data">Data</TabsTrigger>
        </TabsList>
      <TabsContent value="profile">

      {/* profile */}
      <Section icon={<User className="h-5 w-5 text-primary" />} title="Profile">
        <ProfileSwitcher />
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <Input id="name" value={f.userName} onChange={(e) => f.set({ userName: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" value={f.email} onChange={(e) => f.set({ email: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>Base currency</Label>
          <Select value={f.currency} onValueChange={(v) => { f.set({ currency: v }); toast.success(`Totals now shown in ${v}`); }}>
            <SelectTrigger aria-label="Base currency"><SelectValue /></SelectTrigger>
            <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.code} · {c.symbol}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Demo exchange rates — for illustration only.</p>
        </div>
      </Section>

      </TabsContent>
      <TabsContent value="app">
      {/* appearance */}
      <Section icon={<Palette className="h-5 w-5 text-primary" />} title="Appearance">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
          {themes.map((t) => {
            const Icon = t.icon;
            const on = f.theme === t.id;
            return (
              <Button
                variant="ghost"
                key={t.id}
                role="radio"
                aria-checked={on}
                onClick={() => { f.set({ theme: t.id }); haptic(5); }}
                className={cn("flex h-auto flex-col items-center gap-1.5 rounded-2xl border p-3 text-xs font-semibold transition active:scale-95", on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}
              >
                <Icon className="h-5 w-5" />{t.label}
              </Button>
            );
          })}
        </div>
      </Section>

      {/* security */}
      <Section icon={<ShieldCheck className="h-5 w-5 text-primary" />} title="Security">
        <Row
          label="PIN protection"
          hint={f.pin ? "Vault locks on open" : "Off — anyone can open the app"}
          control={<Switch checked={!!f.pin} onCheckedChange={(v) => { if (!v) { f.set({ pin: null }); toast("PIN protection off"); } else setPinDraft("set"); }} aria-label="PIN protection" />}
        />
        {pinDraft === "set" && !f.pin && (
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              maxLength={4}
              placeholder="New 4-digit PIN"
              aria-label="New PIN"
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ""))}
            />
            <Button
              disabled={pinDraft.length !== 4}
              onClick={() => { f.set({ pin: pinDraft }); setPinDraft(""); toast.success("PIN set"); }}
            >Save</Button>
          </div>
        )}
        {f.pin && (
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              maxLength={4}
              placeholder="Change PIN"
              aria-label="Change PIN"
              value={pinDraft === "set" ? "" : pinDraft}
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ""))}
            />
            <Button
              variant="outline"
              disabled={pinDraft.length !== 4}
              onClick={() => { f.set({ pin: pinDraft }); setPinDraft(""); toast.success("PIN updated"); }}
            ><KeyRound className="h-4 w-4" />Update</Button>
          </div>
        )}
        <Row
          label="Biometric unlock"
          hint="Fingerprint or face on the lock screen"
          control={
            <Switch
              checked={f.biometric}
              onCheckedChange={async (v) => {
                if (v) {
                  try {
                    await registerBiometric(f.userName, f.email);
                    f.syncProfile({ biometric: true });
                    toast.success("Biometric unlock enabled");
                  } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed to enable biometrics");
                  }
                } else {
                  f.syncProfile({ biometric: false });
                  toast("Biometric unlock disabled");
                }
              }}
              aria-label="Biometric unlock"
            />
          }
        />
        <Button variant="outline" className="w-full" onClick={() => { haptic(8); f.lock(); toast("Locked"); }}>
          <Lock className="h-4 w-4" /> Lock now
        </Button>
      </Section>

      <Section icon={<Bell className="h-5 w-5 text-primary" />} title="Notifications">
        <Row label="Budget alerts" hint="Warn when a category passes its limit" control={<Switch checked={f.budgetAlerts} onCheckedChange={(v) => f.set({ budgetAlerts: v })} aria-label="Budget alerts" />} />
      </Section>
      </TabsContent>
      <TabsContent value="budgets">
      {/* budgets */}
      <Section icon={<Bell className="h-5 w-5 text-primary" />} title="Budgets">
        <div className="space-y-2">
          <Label htmlFor="mbudget">Monthly budget ({f.currency})</Label>
          <Input
            id="mbudget"
            inputMode="decimal"
            value={String(f.monthlyBudget)}
            onChange={(e) => f.set({ monthlyBudget: parseFloat(e.target.value) || 0 })}
          />
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">Category limits · {format(new Date(), "MMMM")}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CATEGORIES.filter((c) => c.id !== "salary").map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded-2xl border bg-muted/40 px-3 py-2">
                <span className="flex-1 truncate text-xs font-semibold">{c.label}</span>
                <input
                  inputMode="decimal"
                  aria-label={`${c.label} budget`}
                  value={budgets[c.id] ? String(budgets[c.id]) : ""}
                  placeholder="0"
                  onChange={(e) => setBudget(c.id, e.target.value.replace(/[^\d.]/g, ""))}
                  className="w-16 rounded-lg border bg-card px-2 py-1 text-right text-xs font-bold outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
            ))}
          </div>
        </div>
      </Section>

      </TabsContent>
      <TabsContent value="data">
      {/* data */}
      <Section icon={<CloudUpload className="h-5 w-5 text-primary" />} title="Data & export">
        <div className="space-y-2">
          <Label htmlFor="sheet-label">Sheet label</Label>
          <Input id="sheet-label" placeholder="My monthly expenses" value={f.sheetName} onChange={(e) => f.set({ sheetName: e.target.value, sheetConnected: Boolean(e.target.value.trim()) })} />
          <p className="text-xs text-muted-foreground">Local records only · no Google Sheets connection</p>
        </div>
        <Row
          label="Last local sync"
          hint={f.lastSync ? format(new Date(f.lastSync), "MMM d, yyyy · h:mm a") : "Never"}
          control={
            <Button variant="outline" size="sm" disabled={f.syncing} onClick={() => void f.sync()}>
              <CloudUpload className={cn("h-4 w-4", f.syncing && "animate-bounce")} />{f.syncing ? "Syncing…" : "Sync locally"}
            </Button>
          }
        />
        <Button variant="outline" className="w-full" onClick={() => { exportCSV(sortByDateDesc(f.expenses)); toast.success("CSV exported"); }}>
          <Download className="h-4 w-4" /> Export all data as CSV
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="w-full border-destructive/40 text-destructive hover:bg-destructive/10">
              <Trash2 className="h-4 w-4" /> Reset app data
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle>Reset everything?</AlertDialogTitle>
              <AlertDialogDescription>
                This wipes all profiles, expenses, budgets, splits and settings on this device and returns to setup. There's no undo.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep my data</AlertDialogCancel>
              <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { f.reset(); toast.success("All profiles removed — fresh start"); }}>
                Reset
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Fingerprint className="h-3.5 w-3.5" /> Everything is saved locally on this device — no account needed.
        </p>
      </Section>
      </TabsContent>
      </Tabs>
    </div>
  );
}
