import { useState, useRef } from 'react';
import { ArrowLeft, ArrowRight, Check, Cloud, CloudDownload, FileJson, Loader2, ShieldCheck, Sparkles, Upload, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useFinance } from '@/lib/finance/store';
import { CURRENCIES } from '@/lib/finance/data';
import { validateSetup, type ProfileSetup as SetupValues } from '@/lib/finance/profiles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export function ProfileSetup() {
  const f = useFinance();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'create' | 'restore'>('create');
  const [restoreTab, setRestoreTab] = useState<'cloud' | 'file'>('cloud');
  const [restoreUrl, setRestoreUrl] = useState(f.backendUrl || '');
  const [restoreId, setRestoreId] = useState('');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState('');
  const [values, setValues] = useState<SetupValues>({
    name: '',
    email: '',
    currency: f.currency,
    theme: f.theme,
    pin: '',
    password: '',
    sheetName: '',
    biometric: false,
    demoData: false,
  });

  const update = (patch: Partial<SetupValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setError('');
  };

  const next = () => {
    const message = validateSetup({ ...values, pin: '', password: '' }, f.profiles.map((p) => p.email));
    if (message) {
      setError(message);
      return;
    }
    setError('');
    setStep(1);
  };

  const finish = async () => {
    const message = validateSetup(values, f.profiles.map((p) => p.email));
    if (message) {
      setError(message);
      return;
    }
    if (values.pin && values.pin !== confirm) {
      setError('PINs must match');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await f.completeSetup(values);
      toast.success(`Welcome, ${values.name.trim()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFromCloud = async () => {
    const url = restoreUrl.trim() || f.backendUrl;
    if (!url) {
      setError('Please provide your Google Apps Script Web App URL');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await f.restoreFromBackend(url, restoreId.trim());
      toast.success(`Welcome back, ${res.name}! Account restored from cloud.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore from Google Sheets');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const ok = f.restoreBackup(text);
        if (ok) {
          toast.success('Account successfully restored from backup file!');
        } else {
          setError('Invalid backup file. Please select a valid Ledgerly JSON backup.');
        }
      } catch {
        setError('Failed to parse backup file');
      } finally {
        setBusy(false);
      }
    };
    reader.onerror = () => {
      setError('Failed to read backup file');
      setBusy(false);
    };
    reader.readAsText(file);
  };

  return (
    <main className="mx-auto min-h-screen max-w-md bg-background px-6 pb-10 pt-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Wallet />
          </span>
          <span className="font-display text-xl font-bold">Ledgerly</span>
        </div>
        {f.creatingProfile && (
          <Button variant="ghost" onClick={f.cancelProfile} disabled={busy}>
            Cancel
          </Button>
        )}
      </div>

      {!f.creatingProfile && (
        <div className="mt-6 flex rounded-xl bg-muted p-1 text-xs font-semibold">
          <button
            type="button"
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 transition-all',
              mode === 'create' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              setMode('create');
              setError('');
            }}
          >
            <Sparkles className="h-3.5 w-3.5" /> New Profile
          </button>
          <button
            type="button"
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 transition-all',
              mode === 'restore' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              setMode('restore');
              setError('');
            }}
          >
            <CloudDownload className="h-3.5 w-3.5" /> Restore Account
          </button>
        </div>
      )}

      {mode === 'restore' && !f.creatingProfile ? (
        <div className="mt-6 space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold">Welcome back</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Restore your profile, transactions, and budgets from Google Sheets or a backup file.
            </p>
          </div>

          <div className="flex rounded-lg border bg-card p-1 text-xs font-medium">
            <button
              type="button"
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 transition-all',
                restoreTab === 'cloud' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => {
                setRestoreTab('cloud');
                setError('');
              }}
            >
              <Cloud className="h-3.5 w-3.5" /> Google Sheets
            </button>
            <button
              type="button"
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 transition-all',
                restoreTab === 'file' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => {
                setRestoreTab('file');
                setError('');
              }}
            >
              <FileJson className="h-3.5 w-3.5" /> Backup File
            </button>
          </div>

          {restoreTab === 'cloud' ? (
            <div className="space-y-4 rounded-2xl border bg-card p-4">
              <div className="space-y-2">
                <Label htmlFor="restore-url">Web App URL</Label>
                <Input
                  id="restore-url"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  value={restoreUrl}
                  onChange={(e) => setRestoreUrl(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Your Google Apps Script deployment URL.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="restore-id">Email or Profile ID (optional)</Label>
                <Input
                  id="restore-id"
                  placeholder="you@example.com"
                  value={restoreId}
                  onChange={(e) => setRestoreId(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Leave blank to load the primary profile in your sheet.
                </p>
              </div>

              <Button
                className="h-11 w-full gap-2"
                disabled={busy}
                onClick={handleRestoreFromCloud}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
                Restore from Google Sheets
              </Button>
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border bg-card p-6 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Upload className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-semibold">Import JSON Backup</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose a previously exported Ledgerly backup file (.json) from your device or Google Drive.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleFileUpload}
              />

              <Button
                variant="outline"
                className="h-11 w-full gap-2"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileJson className="h-4 w-4" />}
                Choose Backup File
              </Button>
            </div>
          )}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4" /> All imported data is stored locally and securely
          </p>
        </div>
      ) : (
        <>
          <div className="mb-8 mt-6 flex items-center gap-2" aria-label={`Setup step ${step + 1} of 2`}>
            {['Basics', 'Finish'].map((label, index) => (
              <div key={label} className="flex flex-1 flex-col gap-2">
                <span className={index <= step ? 'h-1 rounded-full bg-primary' : 'h-1 rounded-full bg-muted'} />
                <span className="text-xs font-semibold text-muted-foreground">{label}</span>
              </div>
            ))}
          </div>
          <h1 className="font-display text-2xl font-bold">
            {step === 0
              ? f.creatingProfile
                ? 'Add a profile'
                : 'Your money. Your space.'
              : 'Make it yours'}
          </h1>
          <p className="mb-6 mt-2 text-sm text-muted-foreground">
            {step === 0
              ? 'Just your name and currency to get started.'
              : 'Pick your look and optionally add a quick PIN lock.'}
          </p>
          <div className="space-y-5">
            {step === 0 && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="setup-name">Name</Label>
                  <Input
                    id="setup-name"
                    autoComplete="name"
                    placeholder="Your name"
                    value={values.name}
                    maxLength={60}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Currency</Label>
                  <Select value={values.currency} onValueChange={(currency) => update({ currency })}>
                    <SelectTrigger aria-label="Setup currency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} · {c.symbol}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4">
                  <div className="min-w-0">
                    <Label htmlFor="setup-demo" className="text-sm font-semibold">Start with sample data</Label>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Try Ledgerly with realistic example expenses, budgets &amp; a savings goal
                    </p>
                  </div>
                  <Switch
                    id="setup-demo"
                    checked={values.demoData}
                    onCheckedChange={(demoData) => update({ demoData })}
                  />
                </div>
              </>
            )}
            {step === 1 && (
              <>
                <div className="space-y-2">
                  <Label>Appearance</Label>
                  <Select
                    value={values.theme}
                    onValueChange={(theme) => {
                      if (theme === 'dark' || theme === 'light' || theme === 'system') update({ theme });
                    }}
                  >
                    <SelectTrigger aria-label="Setup appearance">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dark">Dark</SelectItem>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="system">System</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="setup-pin">4-digit PIN (optional)</Label>
                  <Input
                    id="setup-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="new-password"
                    placeholder="Leave blank to skip"
                    value={values.pin}
                    onChange={(e) => {
                      const nextPin = e.target.value.replace(/\D/g, '');
                      update({ pin: nextPin });
                      if (!nextPin) setConfirm('');
                    }}
                  />
                </div>
                {values.pin.length > 0 && (
                  <div className="space-y-2">
                    <Label htmlFor="setup-confirm">Confirm PIN</Label>
                    <Input
                      id="setup-confirm"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      autoComplete="new-password"
                      placeholder="Re-enter 4-digit PIN"
                      value={confirm}
                      onChange={(e) => {
                        setConfirm(e.target.value.replace(/\D/g, ''));
                        setError('');
                      }}
                    />
                  </div>
                )}
                <div className="border-y py-4">
                  <p className="font-semibold">{values.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {values.currency} · {values.demoData ? 'Sample data' : 'Clean slate'} · {values.pin ? 'PIN enabled' : 'No PIN (add anytime in Settings)'}
                  </p>
                </div>
              </>
            )}
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
          <div className="mt-8 flex gap-3">
            {step > 0 && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous setup step"
                disabled={busy}
                onClick={() => {
                  setError('');
                  setStep(0);
                }}
              >
                <ArrowLeft />
              </Button>
            )}
            <Button className="h-11 flex-1" disabled={busy} onClick={step === 0 ? next : finish}>
              {busy ? <Loader2 className="animate-spin" /> : step === 1 ? <Check /> : <ArrowRight />}
              {step === 1 ? 'Open Ledgerly' : 'Continue'}
            </Button>
          </div>
          <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4" /> Profiles and data stay on this device. Connect Google Sheets anytime in Settings.
          </p>
        </>
      )}
    </main>
  );
}
