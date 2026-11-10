import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { format, isValid, subMonths } from "date-fns";
import {
  Bell, CloudUpload, Copy, Download, FileSpreadsheet, Fingerprint,
  Lock, Moon, Palette, ShieldCheck, Sun, SunMoon, Target, Trash2, Upload, User, Sparkles, TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic, type Theme } from "@/lib/finance/store";
import { registerBiometric } from "@/lib/finance/biometrics";
import { CATEGORIES, CURRENCIES, sortByDateDesc, fmt, sanitizeDecimal } from "@/lib/finance/data";
import { calculateSmartBudget } from "@/lib/finance/smartBudget";
import { useToday } from "@/lib/finance/use-today";
import { PageHeader } from "@/components/finance/ui";
import { ProfileSwitcher } from "@/components/finance/ProfileSwitcher";
import { ConnectSheetModal } from "@/components/finance/ConnectSheetModal";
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
      { name: "description", content: "App appearance, notifications, backend sync, and security preferences." },
      { property: "og:title", content: "Ledgerly — Settings" },
      { property: "og:description", content: "App appearance, notifications, backend sync, and security preferences." },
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
  const today = useToday();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pinDraft, setPinDraft] = useState("");
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [monthlyBudgetDraft, setMonthlyBudgetDraft] = useState(String(f.monthlyBudget || ""));
  const [lowBalanceDraft, setLowBalanceDraft] = useState(String(f.lowBalance || ""));

  useEffect(() => {
    setMonthlyBudgetDraft(String(f.monthlyBudget || ""));
  }, [f.monthlyBudget]);

  useEffect(() => {
    setLowBalanceDraft(String(f.lowBalance || ""));
  }, [f.lowBalance]);

  const smartBudget = calculateSmartBudget(f.expenses, f.subscriptions, f.currency, f.budgetSpendingRatio ?? 0.75);
  const currentMonthDate = today;
  const monthKey = format(currentMonthDate, "yyyy-MM");
  const prevMonthDate = subMonths(currentMonthDate, 1);
  const prevMonthKey = format(prevMonthDate, "yyyy-MM");
  const budgets = f.budgets[monthKey] ?? {};
  const prevBudgets = f.budgets[prevMonthKey] ?? {};
  const allocatedTotal = CATEGORIES.filter((c) => c.id !== "salary").reduce((sum, c) => sum + (budgets[c.id] ?? 0), 0);
  const hasPrevBudgets = Object.values(prevBudgets).some((v) => v > 0);

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const ok = f.restoreBackup(text);
        if (ok) {
          haptic([10, 30, 10]);
          toast.success("Backup restored successfully!");
        } else {
          toast.error("Invalid backup file. Please select a valid Ledgerly JSON backup.");
        }
      } catch {
        toast.error("Failed to parse backup file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const setBudget = (cat: string, v: string) => {
    const num = parseFloat(v);
    const amount = Number.isFinite(num) && num > 0 ? num : 0;
    f.saveBudget(cat, monthKey, amount);
  };

  const copyPrevMonthBudgets = () => {
    let count = 0;
    for (const c of CATEGORIES) {
      if (c.id === "salary") continue;
      const prevLimit = prevBudgets[c.id] ?? 0;
      if (prevLimit > 0) {
        f.saveBudget(c.id, monthKey, prevLimit);
        count++;
      }
    }
    if (count > 0) {
      haptic(8);
      toast.success(`Copied ${count} limit${count === 1 ? "" : "s"} from ${format(prevMonthDate, "MMMM")}`);
    }
  };

  const themes: { id: Theme; label: string; icon: typeof Sun }[] = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "Auto", icon: SunMoon },
  ];

  const lastSyncDate = f.lastSync ? new Date(f.lastSync) : null;
  const lastSyncLabel = lastSyncDate && isValid(lastSyncDate) ? `Last: ${format(lastSyncDate, "MMM d, yyyy · h:mm a")}` : "Never synced";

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
            <Input id="name" value={f.userName} onChange={(e) => f.syncProfile({ name: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={f.email} onChange={(e) => f.syncProfile({ email: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label>Currency</Label>
            <Select value={f.currency} onValueChange={(currency) => f.syncProfile({ currency })}>
              <SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>{c.code} ({c.symbol})</SelectItem>
                ))}
              </SelectContent>
            </Select>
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
          <div className="border-t pt-3">
            <Row
              label="In-app balance pill"
              hint="Sticky balance capsule on other tabs"
              control={<Switch checked={f.glancePill} onCheckedChange={(v) => f.set({ glancePill: v })} aria-label="In-app balance pill" />}
            />
          </div>
        </Section>

        {/* security */}
        <Section icon={<ShieldCheck className="h-5 w-5 text-primary" />} title="Security">
          <Row
            label="4-digit PIN"
            hint="Quick unlock for your active profile"
            control={
              <div className="flex items-center gap-2">
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="••••"
                  aria-label="New 4-digit PIN"
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ""))}
                  className="w-20 text-center font-mono tracking-widest"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pinDraft.length !== 4}
                  onClick={() => {
                    f.syncProfile({ pin: pinDraft });
                    setPinDraft("");
                    toast.success("PIN updated");
                  }}
                >
                  Save
                </Button>
              </div>
            }
          />
          <Row
            label="Biometric unlock"
            hint="Face ID, Touch ID or device credential"
            control={
              <Switch
                checked={f.biometric}
                onCheckedChange={async (on) => {
                  if (on) {
                    try {
                      await registerBiometric(f.userName, f.email);
                      f.syncProfile({ biometric: true });
                      toast.success("Biometrics enrolled");
                    } catch (err: unknown) {
                      toast.error(err instanceof Error ? err.message : "Failed to enroll biometrics");
                      f.syncProfile({ biometric: false });
                    }
                  } else {
                    f.syncProfile({ biometric: false });
                  }
                }}
                aria-label="Biometric unlock"
              />
            }
          />
          <Button variant="outline" className="w-full" onClick={() => f.lock()}>
            <Lock className="h-4 w-4" /> Lock now
          </Button>
        </Section>

        <Section icon={<Bell className="h-5 w-5 text-primary" />} title="Notifications">
          <Row label="Budget alerts" hint="Warn when category or monthly limits hit 80% or exceed 100%" control={<Switch checked={f.budgetAlerts} onCheckedChange={(v) => f.set({ budgetAlerts: v })} aria-label="Budget alerts" />} />
          <Row
            label="Low balance warning"
            hint={`Warn when cash or account drops below this (${f.currency}, 0 = off)`}
            control={
              <input
                aria-label="Low balance warning amount"
                inputMode="decimal"
                value={lowBalanceDraft}
                placeholder="0"
                onChange={(e) => {
                  setLowBalanceDraft(sanitizeDecimal(e.target.value));
                }}
                onBlur={() => {
                  const num = Math.max(0, parseFloat(lowBalanceDraft) || 0);
                  f.set({ lowBalance: num });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const num = Math.max(0, parseFloat(lowBalanceDraft) || 0);
                    f.set({ lowBalance: num });
                    toast.success("Low balance alert set");
                    (e.target as HTMLElement).blur();
                  }
                }}
                className="w-24 rounded-xl border bg-background px-3 py-1.5 text-right text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            }
          />
        </Section>
        </TabsContent>
        <TabsContent value="budgets">
        {/* budgets */}
        <Section icon={<Target className="h-5 w-5 text-primary" />} title="Budgets">
          {/* Smart Budget Card */}
          <div className="rounded-3xl border bg-card p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold">Smart Income Budgeting</h3>
                  <p className="text-xs text-muted-foreground">Auto-calculate budget based on your earnings</p>
                </div>
              </div>
              <Switch
                checked={f.autoBudget}
                onCheckedChange={(checked) => {
                  f.setAutoBudget(checked);
                  if (checked && smartBudget.hasIncomeData) {
                    const res = f.applySmartBudget();
                    setMonthlyBudgetDraft(String(res.recommendedBudget));
                    toast.success(`Smart budget updated to ${fmt(res.recommendedBudget, f.currency)}`);
                  }
                }}
              />
            </div>

            {f.autoBudget && (
              <div className="space-y-3 border-t pt-3">
                {smartBudget.hasIncomeData ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 rounded-2xl bg-muted/50 p-2.5 text-center">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Income</span>
                        <p className="font-display text-xs font-bold text-success">+{fmt(smartBudget.monthlyIncome, f.currency)}</p>
                      </div>
                      <div className="border-x border-border/50">
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Budget ({Math.round((f.budgetSpendingRatio ?? 0.75) * 100)}%)</span>
                        <p className="font-display text-xs font-bold text-primary">{fmt(smartBudget.recommendedBudget, f.currency)}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Savings ({smartBudget.savingsRatePct}%)</span>
                        <p className="font-display text-xs font-bold text-accent">{fmt(smartBudget.savingsTarget, f.currency)}</p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground">Recommended Ratio</Label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { ratio: 0.70, label: "70% · Fast Save", save: "30% save" },
                          { ratio: 0.75, label: "75% · Balanced", save: "25% save" },
                          { ratio: 0.80, label: "80% · Relaxed", save: "20% save" },
                        ].map((tier) => {
                          const active = Math.abs((f.budgetSpendingRatio ?? 0.75) - tier.ratio) < 0.01;
                          return (
                            <button
                              key={tier.ratio}
                              type="button"
                              onClick={() => {
                                f.setBudgetSpendingRatio(tier.ratio);
                                const res = f.applySmartBudget(tier.ratio);
                                setMonthlyBudgetDraft(String(res.recommendedBudget));
                                toast.success(`Budget ratio set to ${tier.label.split("·")[0]}`);
                              }}
                              className={cn(
                                "flex flex-col items-center justify-center rounded-xl border p-2 text-center transition active:scale-95",
                                active ? "border-primary bg-primary/10 text-primary font-bold shadow-sm" : "bg-card text-muted-foreground hover:text-foreground"
                              )}
                            >
                              <span className="text-xs">{tier.label.split("·")[0]}</span>
                              <span className="text-[10px] opacity-75">{tier.save}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-2xl border border-dashed p-3 text-center">
                    <p className="text-xs text-muted-foreground">
                      No income logged yet. When you log your paycheck or income, Ledgerly will automatically set a healthy 75% budget!
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2.5 h-8 gap-1.5 text-xs"
                      onClick={() => f.openForm(undefined, "income")}
                    >
                      <TrendingUp className="h-3.5 w-3.5 text-success" /> Log Income
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="mbudget">Monthly budget ({f.currency})</Label>
              {f.autoBudget && (
                <span className="text-xs text-primary font-medium flex items-center gap-1">
                  <Sparkles className="h-3 w-3" /> Auto-calculated
                </span>
              )}
            </div>
            <Input
              id="mbudget"
              inputMode="decimal"
              value={monthlyBudgetDraft}
              placeholder="0.00"
              disabled={f.autoBudget}
              onChange={(e) => {
                const clean = sanitizeDecimal(e.target.value);
                setMonthlyBudgetDraft(clean);
                const val = parseFloat(clean);
                if (Number.isFinite(val) && val >= 0) {
                  f.syncProfile({ monthlyBudget: val });
                }
              }}
              onBlur={() => {
                const val = Math.max(0, parseFloat(monthlyBudgetDraft) || 0);
                setMonthlyBudgetDraft(String(val));
                f.syncProfile({ monthlyBudget: val });
              }}
            />
            {f.autoBudget && (
              <p className="text-[11px] text-muted-foreground">
                Turn off auto-calculate above if you wish to set a custom fixed limit.
              </p>
            )}
          </div>
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Category limits · {format(currentMonthDate, "MMMM")}</p>
              <span className={cn("text-xs font-semibold tabular-nums", f.monthlyBudget > 0 && allocatedTotal > f.monthlyBudget ? "text-warning" : "text-muted-foreground")}>
                Allocated: {fmt(allocatedTotal, f.currency)}{f.monthlyBudget > 0 ? ` / ${fmt(f.monthlyBudget, f.currency)}` : ""}
              </span>
            </div>
            {allocatedTotal === 0 && hasPrevBudgets && (
              <Button variant="outline" size="sm" className="mb-3 w-full gap-1.5 rounded-xl text-xs" onClick={copyPrevMonthBudgets}>
                <Copy className="h-3.5 w-3.5" /> Copy limits from {format(prevMonthDate, "MMMM")}
              </Button>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CATEGORIES.filter((c) => c.id !== "salary").map((c) => (
                <label key={c.id} className="flex items-center gap-2 rounded-2xl border bg-muted/40 px-3 py-2">
                  <span className="flex-1 truncate text-xs font-semibold">{c.label}</span>
                  <input
                    inputMode="decimal"
                    aria-label={`${c.label} budget`}
                    value={budgets[c.id] ? String(budgets[c.id]) : ""}
                    placeholder="0"
                    onChange={(e) => setBudget(c.id, sanitizeDecimal(e.target.value))}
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
        <Section icon={<CloudUpload className="h-5 w-5 text-primary" />} title="Google Sheets & sync">
          <div className="rounded-2xl border bg-muted/30 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-primary" />
                <span className="text-sm font-bold">Google Sheets Backend (Code.gs)</span>
              </div>
              <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full", f.sheetConnected ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
                {f.sheetConnected ? "Connected" : "Not connected"}
              </span>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="backend-url" className="text-xs">Web App URL</Label>
              <Input
                id="backend-url"
                placeholder="https://script.google.com/macros/s/…/exec"
                value={f.backendUrl || ""}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  f.set({ backendUrl: val, sheetConnected: Boolean(val), sheetName: val ? (f.sheetName || "Google Sheets · Code.gs") : "" });
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                Deploy Code.gs in Google Sheets (Extensions &gt; Apps Script &gt; Deploy as Web App &gt; Access: Anyone).
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <Button size="sm" className="flex-1" onClick={() => setConnectModalOpen(true)}>
                <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
                {f.sheetConnected ? "Manage Sheet" : "Connect Guide"}
              </Button>
              {f.sheetConnected && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    f.set({ sheetConnected: false, backendUrl: "", sheetName: "" });
                    toast("Disconnected from Google Sheets");
                  }}
                >
                  Disconnect
                </Button>
              )}
            </div>
          </div>

          <Row
            label="Cloud sync"
            hint={lastSyncLabel}
            control={
              <Button variant="outline" size="sm" disabled={f.syncing || (!f.online && Boolean(f.backendUrl))} onClick={() => void f.sync()}>
                <CloudUpload className={cn("mr-1.5 h-4 w-4", f.syncing && "animate-bounce")} />
                {f.syncing ? "Syncing…" : !f.online && f.backendUrl ? "Offline" : "Sync now"}
              </Button>
            }
          />

          <div className="space-y-2 pt-2">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Offline Backup & Restore</p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="w-full text-xs"
                onClick={() => {
                  f.exportBackup();
                  toast.success("JSON backup downloaded");
                }}
              >
                <Download className="mr-1.5 h-3.5 w-3.5" /> Export JSON
              </Button>
              <Button
                variant="outline"
                className="w-full text-xs"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" /> Restore JSON
              </Button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleRestoreFile}
            />
          </div>

          <Button variant="outline" className="w-full" disabled={f.expenses.length === 0} onClick={() => { exportCSV(sortByDateDesc(f.expenses)); toast.success("CSV exported"); }}>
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
            <Fingerprint className="h-3.5 w-3.5" /> Offline-first — your data is stored locally and securely mirrors to your connected sheet.
          </p>
        </Section>
        </TabsContent>
      </Tabs>

      <ConnectSheetModal open={connectModalOpen} onOpenChange={setConnectModalOpen} />
    </div>
  );
}
