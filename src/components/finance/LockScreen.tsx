import { useEffect, useRef, useState } from "react";
import { Delete, Fingerprint, ScanFace, ShieldCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic } from "@/lib/finance/store";
import { authenticateBiometric } from "@/lib/finance/biometrics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ProfileSwitcher } from "./ProfileSwitcher";

type Mode = "unlock" | "forgot-email" | "forgot-code" | "new-pin" | "confirm-pin";

export function LockScreen() {
  const f = useFinance();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState<Mode>("unlock");
  const [code, setCode] = useState("");
  const [sentCode, setSentCode] = useState("");
  const [newPin, setNewPin] = useState("");
  const [password, setPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const autoPrompted = useRef(false);
  const lockedFor = Math.max(0, Math.ceil((f.lockedUntil - now) / 1000));
  const hasPin = !!f.pin;

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  const biometric = async () => {
    if (lockedFor > 0 || scanning) return;
    setScanning(true); haptic(15);
    try {
      const ok = await authenticateBiometric(f.email);
      if (ok) {
        haptic([10, 40, 10]);
        f.unlock();
        toast.success("Unlocked with biometrics");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Biometric authentication failed";
      setError(msg);
      haptic([40, 60, 40]);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (f.biometric && mode === "unlock" && lockedFor === 0 && !autoPrompted.current) {
      autoPrompted.current = true;
      biometric();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.biometric, mode, lockedFor]);

  const fail = (msg: string) => { setError(msg); setShake(true); haptic([40, 60, 40]); setTimeout(() => { setShake(false); setPin(""); }, 420); };

  const press = (d: string) => {
    if (lockedFor > 0 || pin.length >= 4) return;
    haptic(8); setError("");
    const next = pin + d; setPin(next);
    if (next.length < 4) return;
    setTimeout(() => {
      if (mode === "new-pin") { setNewPin(next); setPin(""); setMode("confirm-pin"); return; }
      if (mode === "confirm-pin") {
        if (next !== newPin) { fail("PINs didn't match. Try again."); setMode("new-pin"); return; }
        f.syncProfile({ pin: next }); f.set({ failedAttempts: 0, lockedUntil: 0 }); f.unlock(); toast.success("PIN reset — welcome back"); return;
      }
      const r = f.tryPin(next);
      if (r === "ok") { haptic([10, 30, 10]); return; }
      if (r === "locked") fail("Too many attempts. Temporarily locked.");
      else {
        const left = 5 - ((f.failedAttempts + 1) % 5);
        fail(`Incorrect PIN · ${left} attempt${left === 1 ? "" : "s"} left`);
      }
    }, 120);
  };

  const keypad = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const showPad = mode === "unlock" || mode === "new-pin" || mode === "confirm-pin";
  const title = mode === "new-pin" ? "Create a new PIN" : mode === "confirm-pin" ? "Confirm your new PIN" : `Welcome back, ${f.userName}`;

  useEffect(() => {
    if (!showPad || lockedFor > 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        press(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        haptic(5);
        setPin((p) => p.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPad, lockedFor, pin, mode, newPin]);

  if (!hasPin && mode === "unlock") {
    return (
      <Shell>
        <h1 className="text-2xl font-bold">Hi, {f.userName}</h1>
        <p className="mt-2 text-sm text-muted-foreground">PIN protection is off. Add one in Settings to secure your vault.</p>
        <Button size="lg" className="mt-8 w-full rounded-2xl" onClick={() => f.unlock()}>Open my vault</Button>
        <div className="mt-4 w-full"><ProfileSwitcher /></div>
      </Shell>
    );
  }

  return (
    <Shell docked={showPad}>
      {showPad ? (
        <>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{lockedFor > 0 ? `Try again in ${lockedFor}s` : "Enter your 4-digit PIN"}</p>
          <div className={cn("my-5 flex justify-center gap-4", shake && "animate-shake")} aria-label={`${pin.length} of 4 digits entered`}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={cn("h-4 w-4 rounded-full border-2 transition-all duration-200", i < pin.length ? "scale-110 border-primary bg-primary" : "border-muted-foreground/40", error && "border-destructive bg-destructive")} />
            ))}
          </div>
          <p role="alert" className="h-5 text-sm font-medium text-destructive">{error}</p>
          {mode === 'unlock' && <div className="mt-3 w-full space-y-2">
            {f.passwordHash && !passwordOpen && <Button variant="link" className="w-full" onClick={() => setPasswordOpen(true)}>Use password instead</Button>}
            {f.passwordHash && passwordOpen && <form className="space-y-2" onSubmit={async event => {
              event.preventDefault(); setPasswordBusy(true);
              try { const result = await f.tryPassword(password); if (result !== 'ok') { setError(result === 'locked' ? 'Too many attempts. Temporarily locked.' : 'Incorrect password'); setPassword(''); } }
              catch { setError('Could not check password. Use your PIN.'); }
              finally { setPasswordBusy(false); }
            }}><Input type="password" autoComplete="current-password" aria-label="Profile password" placeholder="Or enter your password" value={password} onChange={event => setPassword(event.target.value)} /><Button variant="secondary" className="w-full" disabled={!password || passwordBusy || lockedFor > 0}>{passwordBusy ? 'Checking…' : 'Sign in with password'}</Button></form>}
            <ProfileSwitcher />
          </div>}
          <div className="mt-auto flex w-full flex-col items-center pt-4">
          <div className="grid w-full max-w-xs grid-cols-3 gap-3">
            {keypad.map((k) => <Key key={k} onClick={() => press(k)} disabled={lockedFor > 0}>{k}</Key>)}
            {mode === "unlock" && f.biometric ? (
              <Key onClick={biometric} label="Use biometrics" disabled={lockedFor > 0 || scanning}>
                {scanning ? <ScanFace className="h-7 w-7 animate-pulse text-primary" /> : <Fingerprint className="h-7 w-7 text-primary" />}
              </Key>
            ) : <span />}
            <Key onClick={() => press("0")} disabled={lockedFor > 0}>0</Key>
            <Key onClick={() => { haptic(5); setPin((p) => p.slice(0, -1)); }} label="Delete digit"><Delete className="h-6 w-6" /></Key>
          </div>
          {mode === "unlock" && (
            <Button variant="link" className="mt-3 text-sm font-semibold" onClick={() => setMode("forgot-email")}>Forgot PIN?</Button>
          )}
          {scanning && <p className="mt-2 text-sm text-muted-foreground">Verifying biometrics…</p>}
          </div>

        </>
      ) : mode === "forgot-email" ? (
        <div className="w-full text-left animate-rise">
          <h1 className="text-2xl font-bold">Reset your PIN</h1>
          <p className="mt-2 text-sm text-muted-foreground">We'll send a 6-digit code to <b className="text-foreground">{f.email}</b>.</p>
          <Button size="lg" className="mt-8 w-full rounded-2xl" onClick={() => {
            const c = String(Math.floor(100000 + Math.random() * 900000)); setSentCode(c);
            toast.info(`Demo code: ${c}`, { description: "In the real app this arrives by email.", duration: 15000 }); setMode("forgot-code");
          }}>Send code</Button>
          <Button variant="ghost" className="mt-2 w-full" onClick={() => setMode("unlock")}>Back</Button>
        </div>
      ) : (
        <div className="w-full text-left animate-rise">
          <h1 className="text-2xl font-bold">Enter code</h1>
          <p className="mt-2 text-sm text-muted-foreground">Check the notification for your demo code.</p>
          <Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="mt-6 h-14 text-center text-2xl tracking-[0.5em]" aria-label="Verification code" />
          <Button size="lg" className="mt-6 w-full rounded-2xl" disabled={code.length !== 6} onClick={() => {
            if (code !== sentCode) { toast.error("That code isn't right"); return; }
            setCode(""); setPin(""); setMode("new-pin");
          }}>Verify</Button>
          <Button variant="ghost" className="mt-2 w-full" onClick={() => setMode("unlock")}>Cancel</Button>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children, docked = false }: { children: React.ReactNode; docked?: boolean }) {
  return (
    <div className={cn("fixed inset-0 z-50 overflow-y-auto bg-background text-center", docked ? "lock-screen" : "flex flex-col items-center justify-center px-8 py-10")}>
      <div className={cn("grid shrink-0 place-items-center rounded-3xl bg-hero text-hero-foreground shadow-card", docked ? "mb-4 h-12 w-12" : "mb-6 h-16 w-16")}>
        <Wallet className="h-8 w-8" />
      </div>
      <div className={cn("flex w-full max-w-xs flex-col items-center", docked && "flex-1")}>{children}</div>
      <p className={cn("flex shrink-0 items-center gap-1 text-xs text-muted-foreground", docked ? "mt-3" : "mt-10")}><ShieldCheck className="h-3.5 w-3.5" /> Data stays on this device</p>
    </div>
  );
}

function Key({ children, onClick, disabled, label }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; label?: string }) {
  return (
    <Button
      variant="secondary"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-[64px] w-full max-w-[72px] place-items-center justify-self-center rounded-full bg-secondary font-display text-2xl font-semibold transition active:scale-90 active:bg-primary active:text-primary-foreground disabled:opacity-40"
    >
      {children}
    </Button>
  );
}
