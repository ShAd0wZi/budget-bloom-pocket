import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect, useMemo } from "react";
import { format, isValid, subMonths } from "date-fns";
import {
  AlertTriangle, Bell, CheckCircle2, CloudUpload, Copy, Download, FileSpreadsheet, FileUp, Fingerprint,
  HardDrive, KeyRound, Lock, Moon, Palette, RotateCcw, ShieldCheck, Sparkles, Sun, SunMoon, Target, Trash2, TrendingUp, Upload, User,
} from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic, type Theme } from "@/lib/finance/store";
import { registerBiometric } from "@/lib/finance/biometrics";
import { CURRENCIES, EXPENSE_CATEGORIES, getCategory, isCorruptedId, sortByDateDesc, fmt, sanitizeDecimal } from "@/lib/finance/data";
import { findDuplicateGroups, parseLedgerlyCSV, type CSVImportPreview } from "@/lib/finance/analytics";
import { calculateSmartBudget } from "@/lib/finance/smartBudget";
import { useToday } from "@/lib/finance/use-today";
import { Bar, PageHeader } from "@/components/finance/ui";
import { ProfileSwitcher } from "@/components/finance/ProfileSwitcher";
import { ConnectSheetModal } from "@/components/finance/ConnectSheetModal";
import { exportCSV } from "./expenses";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type SettingsTab = "app" | "profile" | "budgets" | "data";

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => {
    const t = search["tab"];
    if (t === "app" || t === "profile" || t === "budgets" || t === "data") return { tab: t };
    return {};
  },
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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function Settings() {
  const f = useFinance();
  const today = useToday();
  const routeSearch = Route.useSearch();
  const [activeTab, setActiveTab] = useState<SettingsTab>(routeSearch.tab ?? "app");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [csvPreview, setCsvPreview] = useState<CSVImportPreview | null>(null);
  const [csvSkipDupes, setCsvSkipDupes] = useState(true);

  // Profile drafts (explicit save)
  const [nameDraft, setNameDraft] = useState(f.userName);
  const [emailDraft, setEmailDraft] = useState(f.email);

  // Security drafts
  const [currentPinSecret, setCurrentPinSecret] = useState("");
  const [newPinDraft, setNewPinDraft] = useState("");
  const [confirmPinDraft, setConfirmPinDraft] = useState("");
  const [pinBusy, setPinBusy] = useState(false);

  const [pwCurrentSecret, setPwCurrentSecret] = useState("");
  const [newPasswordDraft, setNewPasswordDraft] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  // Budget drafts (commit on blur / enter)
  const [monthlyBudgetDraft, setMonthlyBudgetDraft] = useState(String(f.monthlyBudget || ""));
  const [lowBalanceDraft, setLowBalanceDraft] = useState(String(f.lowBalance || ""));
  const [catDrafts, setCatDrafts] = useState<Record<string, string>>({});

  // Backend URL draft (explicit save)
  const [backendUrlDraft, setBackendUrlDraft] = useState(f.backendUrl || "");

  useEffect(() => {
    if (routeSearch.tab) setActiveTab(routeSearch.tab);
  }, [routeSearch.tab]);

  useEffect(() => {
    setNameDraft(f.userName);
    setEmailDraft(f.email);
  }, [f.profileId, f.userName, f.email]);

  useEffect(() => {
    setBackendUrlDraft(f.backendUrl || "");
  }, [f.profileId, f.backendUrl]);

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
  const allocatedTotal = EXPENSE_CATEGORIES.reduce((sum, c) => sum + (budgets[c.id] ?? 0), 0);
  const hasPrevBudgets = Object.values(prevBudgets).some((v) => v > 0);
  const duplicateGroups = useMemo(() => findDuplicateGroups(f.expenses), [f.expenses]);
  const duplicateCount = useMemo(() => duplicateGroups.reduce((s, g) => s + g.duplicates.length, 0), [duplicateGroups]);
  const corruptedIdCount = useMemo(() => f.expenses.filter((e) => isCorruptedId(e.id)).length, [f.expenses]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const c of EXPENSE_CATEGORIES) {
      const v = budgets[c.id];
      next[c.id] = v ? String(v) : "";
    }
    setCatDrafts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey, f.budgets, f.profileId]);

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = String(event.target?.result || "");
        const preview = parseLedgerlyCSV(text, f.expenses, f.currency);
        if (preview.totalRows === 0) {
          toast.error("No transaction rows found in that CSV file.");
          return;
        }
        setCsvSkipDupes(true);
        setCsvPreview(preview);
      } catch {
        toast.error("Could not read CSV file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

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

  const commitCategoryBudget = (cat: string) => {
    const raw = catDrafts[cat] ?? "";
    const num = parseFloat(raw);
    const amount = Number.isFinite(num) && num > 0 ? num : 0;
    if ((budgets[cat] ?? 0) !== amount) {
      f.saveBudget(cat, monthKey, amount);
    }
  };

  const copyPrevMonthBudgets = () => {
    let count = 0;
    for (const c of EXPENSE_CATEGORIES) {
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

  const saveProfileDetails = () => {
    const cleanName = nameDraft.trim();
    const cleanEmail = emailDraft.trim().toLowerCase();
    if (!cleanName) {
      toast.error("Enter your name");
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error("Enter a valid email address");
      return;
    }
    f.syncProfile({ name: cleanName, email: cleanEmail });
    haptic(8);
    toast.success("Profile saved");
  };

  const profileDirty = nameDraft.trim() !== f.userName || emailDraft.trim().toLowerCase() !== f.email;

  const handleUpdatePin = async () => {
    if (f.hasPin && !currentPinSecret) {
      toast.error("Enter your current PIN or password");
      return;
    }
    if (!/^\d{4}$/.test(newPinDraft)) {
      toast.error("Choose a 4-digit PIN");
      return;
    }
    if (newPinDraft !== confirmPinDraft) {
      toast.error("New PINs do not match");
      return;
    }
    setPinBusy(true);
    try {
      const res = await f.changePin(currentPinSecret, newPinDraft);
      if (!res.ok) {
        toast.error(res.error || "Could not update PIN");
        return;
      }
      setCurrentPinSecret("");
      setNewPinDraft("");
      setConfirmPinDraft("");
      haptic(10);
      toast.success(f.hasPin ? "PIN updated" : "PIN enabled");
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisablePin = async () => {
    if (!currentPinSecret) {
      toast.error("Enter your current PIN or password first");
      return;
    }
    setPinBusy(true);
    try {
      const res = await f.changePin(currentPinSecret, null);
      if (!res.ok) {
        toast.error(res.error || "Could not turn off PIN");
        return;
      }
      setCurrentPinSecret("");
      setNewPinDraft("");
      setConfirmPinDraft("");
      haptic(8);
      toast("PIN protection turned off");
    } finally {
      setPinBusy(false);
    }
  };

  const handleSaveRecoveryPassword = async () => {
    if ((f.hasPin || f.passwordHash) && !pwCurrentSecret) {
      toast.error("Enter your current PIN or password");
      return;
    }
    if (newPasswordDraft.length < 8) {
      toast.error("Use at least 8 characters for the recovery password");
      return;
    }
    setPwBusy(true);
    try {
      const res = await f.setRecoveryPassword(pwCurrentSecret, newPasswordDraft);
      if (!res.ok) {
        toast.error(res.error || "Could not save recovery password");
        return;
      }
      setPwCurrentSecret("");
      setNewPasswordDraft("");
      haptic(10);
      toast.success("Recovery password saved");
    } finally {
      setPwBusy(false);
    }
  };

  const themes: { id: Theme; label: string; icon: typeof Sun }[] = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "Auto", icon: SunMoon },
  ];

  const lastSyncDate = f.lastSync ? new Date(f.lastSync) : null;
  const lastSyncLabel = lastSyncDate && isValid(lastSyncDate) ? `Last: ${format(lastSyncDate, "MMM d, yyyy · h:mm a")}` : "Never synced";
  const storagePct = Math.min(100, Math.round((f.storageBytes / f.storageLimitBytes) * 100));
  const recentlyDeleted = f.recentlyDeleted ?? [];

  return (
    <div className="animate-rise">
      <PageHeader title="Settings" subtitle="App, profile, budgets & data" />
      <Tabs value={activeTab} onValueChange={(v) => { if (v === "app" || v === "profile" || v === "budgets" || v === "data") setActiveTab(v); }}>
        <TabsList aria-label="Preferences sections" className="mx-5 grid h-11 grid-cols-4">
          <TabsTrigger value="app">Settings</TabsTrigger>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="budgets">Budgets</TabsTrigger>
          <TabsTrigger value="data">Data</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Section icon={<User className="h-5 w-5 text-primary" />} title="Profile">
            <ProfileSwitcher />
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={nameDraft} maxLength={60} onChange={(e) => setNameDraft(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email (optional)</Label>
              <Input id="email" type="email" placeholder="you@example.com" value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} />
            </div>
            <Button className="w-full rounded-2xl" disabled={!profileDirty || !nameDraft.trim()} onClick={saveProfileDetails}>
              Save profile
            </Button>
            <div className="space-y-2 border-t pt-4">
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
          <Section icon={<Palette className="h-5 w-5 text-primary" />} title="Appearance & comfort">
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
                    className={cn("flex h-auto min-h-14 flex-col items-center gap-1.5 rounded-2xl border p-3 text-xs font-semibold transition active:scale-95", on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}
                  >
                    <Icon className="h-5 w-5" />{t.label}
                  </Button>
                );
              })}
            </div>
            <div className="space-y-3 border-t pt-3">
              <Row
                label="In-app balance pill"
                hint="Sticky balance capsule on other tabs"
                control={<Switch checked={f.glancePill} onCheckedChange={(v) => f.set({ glancePill: v })} aria-label="In-app balance pill" />}
              />
              <Row
                label="Haptic feedback"
                hint="Subtle vibration on taps and saves"
                control={<Switch checked={f.hapticsEnabled} onCheckedChange={(v) => f.set({ hapticsEnabled: v })} aria-label="Haptic feedback" />}
              />
              <Row
                label="Reduce motion"
                hint="Minimize animations and transitions"
                control={<Switch checked={f.reduceMotion} onCheckedChange={(v) => f.set({ reduceMotion: v })} aria-label="Reduce motion" />}
              />
            </div>
          </Section>

          <Section icon={<ShieldCheck className="h-5 w-5 text-primary" />} title="Security">
            <div className="space-y-3 rounded-2xl border bg-card p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">4-digit PIN</p>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", f.hasPin ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
                  {f.hasPin ? "Enabled" : "Off"}
                </span>
              </div>
              {f.hasPin && (
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Current PIN or password"
                  aria-label="Current PIN or password"
                  value={currentPinSecret}
                  onChange={(e) => setCurrentPinSecret(e.target.value)}
                />
              )}
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="New 4-digit PIN"
                  aria-label="New 4-digit PIN"
                  value={newPinDraft}
                  onChange={(e) => setNewPinDraft(e.target.value.replace(/\D/g, ""))}
                />
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Confirm PIN"
                  aria-label="Confirm new PIN"
                  value={confirmPinDraft}
                  onChange={(e) => setConfirmPinDraft(e.target.value.replace(/\D/g, ""))}
                />
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="flex-1 rounded-xl" disabled={pinBusy || newPinDraft.length !== 4} onClick={() => void handleUpdatePin()}>
                  {f.hasPin ? "Update PIN" : "Enable PIN"}
                </Button>
                {f.hasPin && (
                  <Button size="sm" variant="outline" className="rounded-xl text-destructive" disabled={pinBusy || !currentPinSecret} onClick={() => void handleDisablePin()}>
                    Turn off
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border bg-card p-4">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-sm font-semibold"><KeyRound className="h-4 w-4 text-primary" /> Recovery password</p>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", f.passwordHash ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
                  {f.passwordHash ? "Set" : "Not set"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">Used to reset your PIN on the lock screen if you ever forget it.</p>
              {(f.hasPin || f.passwordHash) && (
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Current PIN or password"
                  aria-label="Current PIN or password for recovery"
                  value={pwCurrentSecret}
                  onChange={(e) => setPwCurrentSecret(e.target.value)}
                />
              )}
              <Input
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                aria-label="New recovery password"
                value={newPasswordDraft}
                onChange={(e) => setNewPasswordDraft(e.target.value)}
              />
              <Button size="sm" variant="outline" className="w-full rounded-xl" disabled={pwBusy || newPasswordDraft.length < 8} onClick={() => void handleSaveRecoveryPassword()}>
                {f.passwordHash ? "Change recovery password" : "Set recovery password"}
              </Button>
            </div>

            <Row
              label="Biometric unlock"
              hint={f.hasPin ? "Face ID, Touch ID or device credential" : "Enable a PIN first to use biometrics"}
              control={
                <Switch
                  checked={f.biometric}
                  disabled={!f.hasPin && !f.biometric}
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
            <Button variant="outline" className="w-full" disabled={!f.hasPin && !f.passwordHash} onClick={() => f.lock()}>
              <Lock className="h-4 w-4" /> Lock now
            </Button>
            {!f.hasPin && !f.passwordHash && (
              <p className="text-xs text-muted-foreground">Set a PIN or recovery password above to lock the app.</p>
            )}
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
          <Section icon={<Target className="h-5 w-5 text-primary" />} title="Budgets">
            {/* Smart Budget Card */}
            <div className="space-y-3 rounded-3xl border bg-card p-4 shadow-sm">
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
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Income</span>
                          <p className="font-display text-xs font-bold text-success">+{fmt(smartBudget.monthlyIncome, f.currency)}</p>
                        </div>
                        <div className="border-x border-border/50">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Budget ({Math.round((f.budgetSpendingRatio ?? 0.75) * 100)}%)</span>
                          <p className="font-display text-xs font-bold text-primary">{fmt(smartBudget.recommendedBudget, f.currency)}</p>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Savings ({smartBudget.savingsRatePct}%)</span>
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
                                  active ? "border-primary bg-primary/10 font-bold text-primary shadow-sm" : "bg-card text-muted-foreground hover:text-foreground",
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
                  <span className="flex items-center gap-1 text-xs font-medium text-primary">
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
                onChange={(e) => setMonthlyBudgetDraft(sanitizeDecimal(e.target.value))}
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
                {EXPENSE_CATEGORIES.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 rounded-2xl border bg-muted/40 px-3 py-2">
                    <span className="flex-1 truncate text-xs font-semibold">{c.label}</span>
                    <input
                      inputMode="decimal"
                      aria-label={`${c.label} budget`}
                      value={catDrafts[c.id] ?? ""}
                      placeholder="0"
                      onChange={(e) => setCatDrafts((d) => ({ ...d, [c.id]: sanitizeDecimal(e.target.value) }))}
                      onBlur={() => commitCategoryBudget(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitCategoryBudget(c.id);
                          (e.target as HTMLElement).blur();
                        }
                      }}
                      className="w-20 rounded-lg border bg-card px-2 py-1.5 text-right text-xs font-bold outline-none focus:ring-2 focus:ring-ring"
                    />
                  </label>
                ))}
              </div>
            </div>
          </Section>
        </TabsContent>

        <TabsContent value="data">
          <Section icon={<CloudUpload className="h-5 w-5 text-primary" />} title="Google Sheets & sync">
            <div className="space-y-3 rounded-2xl border bg-muted/30 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-primary" />
                  <span className="text-sm font-bold">Google Sheets Backend (Code.gs)</span>
                </div>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", f.sheetConnected ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
                  {f.sheetConnected ? "Connected" : "Not connected"}
                </span>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="backend-url" className="text-xs">Web App URL</Label>
                <div className="flex gap-2">
                  <Input
                    id="backend-url"
                    placeholder="https://script.google.com/macros/s/…/exec"
                    value={backendUrlDraft}
                    onChange={(e) => setBackendUrlDraft(e.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={backendUrlDraft.trim() === (f.backendUrl || "")}
                    onClick={() => {
                      const val = backendUrlDraft.trim();
                      f.set({ backendUrl: val, sheetConnected: Boolean(val), sheetName: val ? (f.sheetName || "Google Sheets · Code.gs") : "" });
                      toast.success(val ? "Web App URL saved" : "Web App URL cleared");
                    }}
                  >
                    Save
                  </Button>
                </div>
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
                      setBackendUrlDraft("");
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

            {/* Device storage meter */}
            <div className="space-y-2 rounded-2xl border bg-card p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold">
                  <HardDrive className="h-4 w-4 text-primary" /> Device storage
                </span>
                <span className={cn("font-semibold tabular-nums", f.storageWarning ? "text-warning" : "text-muted-foreground")}>
                  {formatBytes(f.storageBytes)} / {formatBytes(f.storageLimitBytes)} ({storagePct}%)
                </span>
              </div>
              <Bar value={storagePct} color={f.storageWarning ? "var(--warning)" : "var(--primary)"} />
              <p className="text-[11px] text-muted-foreground">
                {f.receiptCount} receipt photo{f.receiptCount === 1 ? "" : "s"} stored locally.
              </p>
              {f.storageWarning && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Nearing browser storage limit — export a JSON backup or remove old receipt photos.
                </p>
              )}
            </div>

            {/* Recently deleted */}
            {recentlyDeleted.length > 0 && (
              <div className="space-y-2.5 rounded-2xl border bg-card p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Recently deleted ({recentlyDeleted.length})</p>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => { f.clearRecentlyDeleted(); toast("Trash cleared"); }}>
                    Clear
                  </Button>
                </div>
                <div className="max-h-56 divide-y overflow-y-auto">
                  {recentlyDeleted.map((entry, idx) => {
                    const label = entry.kind === "expense"
                      ? entry.item.title
                      : entry.kind === "subscription"
                        ? entry.item.name
                        : entry.kind === "split"
                          ? `${entry.item.person} (${entry.item.note})`
                          : entry.item.name;
                    const kindLabel = entry.kind === "expense" ? "Transaction" : entry.kind === "subscription" ? "Subscription" : entry.kind === "split" ? "Split" : "Goal";
                    return (
                      <div key={`${entry.kind}-${entry.item.id}-${idx}`} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{label}</p>
                          <p className="text-[11px] text-muted-foreground">{kindLabel}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 rounded-xl px-2.5 text-xs"
                          onClick={() => {
                            f.restoreDeleted(idx);
                            haptic(8);
                            toast.success(`Restored ${label}`);
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Restore
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Offline Backup &amp; Restore</p>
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

            {/* Duplicate Check & ID Repair */}
            <div className="space-y-2 rounded-2xl border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Duplicates &amp; corrupted IDs</span>
                {duplicateCount > 0 || corruptedIdCount > 0 ? (
                  <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                    {duplicateCount > 0 ? `${duplicateCount} duplicate${duplicateCount === 1 ? "" : "s"}` : ""}
                    {duplicateCount > 0 && corruptedIdCount > 0 ? " · " : ""}
                    {corruptedIdCount > 0 ? `${corruptedIdCount} bad ID${corruptedIdCount === 1 ? "" : "s"}` : ""}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs font-medium text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Clean
                  </span>
                )}
              </div>
              {(duplicateCount > 0 || corruptedIdCount > 0) && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="outline" className="w-full rounded-xl text-xs">
                      Clean &amp; merge ({duplicateCount + corruptedIdCount})
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
                    <AlertDialogHeader>
                      <AlertDialogTitle>Clean &amp; merge transactions?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This removes {duplicateCount} duplicate {duplicateCount === 1 ? "entry" : "entries"} (moved to Recently deleted so you can restore anytime) and repairs {corruptedIdCount} corrupted ID{corruptedIdCount === 1 ? "" : "s"}.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    {duplicateGroups.length > 0 && (
                      <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl bg-muted/50 p-2.5 text-xs">
                        {duplicateGroups.slice(0, 6).map((g, i) => (
                          <p key={i} className="truncate">
                            • <b>{g.keep.title}</b> ({fmt(g.keep.amount, g.keep.currency)}) ×{g.duplicates.length + 1} · {g.reason}
                          </p>
                        ))}
                      </div>
                    )}
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => {
                          const res = f.mergeDuplicates();
                          haptic(10);
                          toast.success(`Removed ${res.removedCount} duplicate${res.removedCount === 1 ? "" : "s"} and repaired ${res.repairedCount} ID${res.repairedCount === 1 ? "" : "s"}`);
                        }}
                      >
                        Clean &amp; merge
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="w-full text-xs" onClick={() => csvInputRef.current?.click()}>
                <FileUp className="mr-1.5 h-3.5 w-3.5" /> Import CSV
              </Button>
              <Button variant="outline" className="w-full text-xs" disabled={f.expenses.length === 0} onClick={() => { exportCSV(sortByDateDesc(f.expenses)); toast.success("CSV exported"); }}>
                <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
              </Button>
            </div>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleCsvFile}
            />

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

      <Dialog open={Boolean(csvPreview)} onOpenChange={(o) => !o && setCsvPreview(null)}>
        <DialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>CSV Import Preview</DialogTitle>
            <DialogDescription>
              Review parsed transactions before adding them to your ledger.
            </DialogDescription>
          </DialogHeader>
          {csvPreview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-muted/50 p-3 text-xs">
                <div>
                  <span className="text-muted-foreground">New rows</span>
                  <p className="font-display text-base font-bold text-primary">{csvPreview.newRows.length}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Duplicates found</span>
                  <p className="font-display text-base font-bold">{csvPreview.duplicateRows.length}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">IDs repaired</span>
                  <p className="font-display text-sm font-semibold">{csvPreview.repairedIdsCount}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Skipped invalid</span>
                  <p className="font-display text-sm font-semibold">{csvPreview.skippedInvalid}</p>
                </div>
              </div>

              {csvPreview.duplicateRows.length > 0 && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Skip detected duplicates</p>
                    <p className="text-[11px] text-muted-foreground">Recommended when restoring Sheets/Excel exports</p>
                  </div>
                  <Switch checked={csvSkipDupes} onCheckedChange={setCsvSkipDupes} aria-label="Skip detected duplicates" />
                </div>
              )}

              {csvPreview.newRows.length > 0 && (
                <div className="max-h-44 divide-y overflow-y-auto rounded-2xl border px-3">
                  {csvPreview.newRows.slice(0, 6).map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{item.title}</p>
                        <p className="text-[11px] text-muted-foreground">{getCategory(item.category).label} · {item.date.slice(0, 10)}</p>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums">{fmt(item.amount, item.currency)}</span>
                    </div>
                  ))}
                </div>
              )}

              {(() => {
                const toImport = csvSkipDupes
                  ? csvPreview.newRows
                  : [...csvPreview.newRows, ...csvPreview.duplicateRows.map((d) => d.row)];
                return (
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1 rounded-2xl" onClick={() => setCsvPreview(null)}>Cancel</Button>
                    <Button
                      className="flex-1 rounded-2xl"
                      disabled={toImport.length === 0}
                      onClick={() => {
                        const count = f.importExpenses(toImport);
                        setCsvPreview(null);
                        haptic(10);
                        toast.success(`Imported ${count} transaction${count === 1 ? "" : "s"}`);
                      }}
                    >
                      Import {toImport.length}
                    </Button>
                  </div>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
