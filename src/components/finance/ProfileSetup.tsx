import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2, ShieldCheck, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useFinance } from '@/lib/finance/store';
import { registerBiometric } from '@/lib/finance/biometrics';
import { CURRENCIES } from '@/lib/finance/data';
import { validateSetup, type ProfileSetup as SetupValues } from '@/lib/finance/profiles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function ProfileSetup() {
  const f = useFinance();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState('');
  const [values, setValues] = useState<SetupValues>({ name: '', email: '', currency: f.currency, theme: f.theme,
    pin: '', password: '', sheetName: '', biometric: false, demoData: false });
  const update = (patch: Partial<SetupValues>) => { setValues(v => ({ ...v, ...patch })); setError(''); };
  const next = () => {
    if (step === 0) {
      const message = validateSetup({ ...values, pin: '1234', password: '' }, f.profiles.map(p => p.email));
      if (message) { setError(message); return; }
    }
    if (step === 1) {
      const message = validateSetup(values);
      if (message) { setError(message); return; }
      if (values.pin !== confirm) { setError('PINs must match'); return; }
    }
    setError(''); setStep(s => s + 1);
  };
  const finish = async () => {
    setBusy(true); setError('');
    try { await f.completeSetup(values); toast.success(`Welcome, ${values.name.trim()}`); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save profile'); }
    finally { setBusy(false); }
  };
  return (
    <main className="mx-auto min-h-screen max-w-md bg-background px-6 pb-10 pt-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-primary text-primary-foreground"><Wallet /></span><span className="font-display text-xl font-bold">Ledgerly</span></div>
        {f.creatingProfile && <Button variant="ghost" onClick={f.cancelProfile} disabled={busy}>Cancel</Button>}
      </div>
      <div className="mb-8 mt-8 flex items-center gap-2" aria-label={`Setup step ${step + 1} of 3`}>
        {['You', 'Protection', 'Preferences'].map((label, index) => <div key={label} className="flex flex-1 flex-col gap-2"><span className={index <= step ? 'h-1 rounded-full bg-primary' : 'h-1 rounded-full bg-muted'} /><span className="text-xs font-semibold text-muted-foreground">{label}</span></div>)}
      </div>
      <h1 className="font-display text-2xl font-bold">{step === 0 ? (f.creatingProfile ? 'Add a profile' : 'Your money. Your space.') : step === 1 ? 'Protect your space' : 'Make it yours'}</h1>
      <p className="mb-6 mt-2 text-sm text-muted-foreground">{step === 0 ? 'Let’s start with you.' : step === 1 ? 'Local demo protection, not an online account.' : 'A few finishing touches before you begin.'}</p>
      <div className="space-y-5">
        {step === 0 && <>
          <div className="space-y-2"><Label htmlFor="setup-name">Name</Label><Input id="setup-name" autoComplete="name" placeholder="Your name" value={values.name} maxLength={60} onChange={e => update({ name: e.target.value })} /></div>
          <div className="space-y-2"><Label htmlFor="setup-email">Email</Label><Input id="setup-email" type="email" autoComplete="email" placeholder="you@example.com" value={values.email} onChange={e => update({ email: e.target.value })} /></div>
          <div className="space-y-2"><Label>Currency</Label><Select value={values.currency} onValueChange={currency => update({ currency })}><SelectTrigger aria-label="Setup currency"><SelectValue /></SelectTrigger><SelectContent>{CURRENCIES.map(c => <SelectItem key={c.code} value={c.code}>{c.code} · {c.symbol}</SelectItem>)}</SelectContent></Select></div>
        </>}
        {step === 1 && <>
          <div className="space-y-2"><Label htmlFor="setup-pin">4-digit PIN</Label><Input id="setup-pin" type="password" inputMode="numeric" maxLength={4} autoComplete="new-password" value={values.pin} onChange={e => update({ pin: e.target.value.replace(/\D/g, '') })} /></div>
          <div className="space-y-2"><Label htmlFor="setup-confirm">Confirm PIN</Label><Input id="setup-confirm" type="password" inputMode="numeric" maxLength={4} autoComplete="new-password" value={confirm} onChange={e => { setConfirm(e.target.value.replace(/\D/g, '')); setError(''); }} /></div>
          <div className="space-y-2"><Label htmlFor="setup-password">Password (optional)</Label><Input id="setup-password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={values.password} onChange={e => update({ password: e.target.value })} /></div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="setup-bio">Biometric unlock</Label>
            <Switch
              id="setup-bio"
              checked={values.biometric}
              onCheckedChange={async (biometric) => {
                if (biometric) {
                  try {
                    await registerBiometric(values.name, values.email);
                    update({ biometric: true });
                    toast.success("Biometrics enrolled");
                  } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed to enroll biometrics");
                    update({ biometric: false });
                  }
                } else {
                  update({ biometric: false });
                }
              }}
            />
          </div>
        </>}
        {step === 2 && <>
          <div className="space-y-2"><Label>Appearance</Label><Select value={values.theme} onValueChange={theme => { if (theme === 'dark' || theme === 'light' || theme === 'system') update({ theme }); }}><SelectTrigger aria-label="Setup appearance"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="dark">Dark</SelectItem><SelectItem value="light">Light</SelectItem><SelectItem value="system">System</SelectItem></SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="setup-sheet">Sheet name (optional)</Label><Input id="setup-sheet" placeholder="My monthly expenses" value={values.sheetName} onChange={e => update({ sheetName: e.target.value })} /><p className="text-xs text-muted-foreground">Just a label for your records — all data stays on this device.</p></div>
          <div className="border-y py-4"><p className="font-semibold">{values.name}</p><p className="break-all text-sm text-muted-foreground">{values.email}</p><p className="mt-2 text-xs text-muted-foreground">{values.currency} · Clean slate · PIN enabled</p></div>
        </>}
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      <div className="mt-8 flex gap-3">
        {step > 0 && <Button variant="outline" size="icon" aria-label="Previous setup step" disabled={busy} onClick={() => { setError(''); setStep(s => s - 1); }}><ArrowLeft /></Button>}
        <Button className="h-11 flex-1" disabled={busy} onClick={step < 2 ? next : finish}>{busy ? <Loader2 className="animate-spin" /> : step === 2 ? <Check /> : <ArrowRight />}{step === 2 ? 'Open Ledgerly' : 'Continue'}</Button>
      </div>
      <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4" /> Profiles and data stay on this device</p>
    </main>
  );
}
