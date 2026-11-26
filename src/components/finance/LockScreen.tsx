import { useEffect, useRef, useState } from "react";
import { Delete, Fingerprint, KeyRound, ScanFace, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useFinance, haptic } from "@/lib/finance/store";
import { authenticateBiometric } from "@/lib/finance/biometrics";
import { attemptsLeftBeforeLockout } from "@/lib/finance/data";
import { passwordDigest } from "@/lib/finance/profiles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { ProfileSwitcher } from "./ProfileSwitcher";

type Mode = "unlock" | "forgot" | "new-pin" | "confirm-pin";

export function LockScreen() {
  const f = useFinance();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState<Mode>("unlock");
  const [newPin, setNewPin] = useState("");
  const [password, setPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState("");
  const [verifiedResetPassword, setVerifiedResetPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const verifyingRef = useRef(false);
  const lockedFor = Math.max(0, Math.ceil((f.lockedUntil - now) / 1000));
  const hasPin = f.hasPin;

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  const biometric = async () => {
    if (lockedFor > 0 || scanning || verifyingRef.current) return;
    setScanning(true);
    setError("");
    haptic(15);
    try {
      const ok = await authenticateBiometric(f.email);
      if (ok) {
        haptic([10, 40, 10]);
        f.unlock();
        toast.success("Unlocked with biometrics");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Biometric authentication failed";
      if (!/cancel|notallowed/i.test(msg)) {
        setError(msg);
        haptic([40, 60, 40]);
      }
    } finally {
      setScanning(false);
    }
  };

  const fail = (msg: string) => {
    setError(msg);
    setShake(true);
    haptic([40, 60, 40]);
    setTimeout(() => { setShake(false); setPin(""); }, 420);
  };

  const press = (d: string) => {
    if (lockedFor > 0 || scanning || verifyingRef.current || pin.length >= 4) return;
    haptic(8);
    setError("");
    const next = pin + d;
    setPin(next);
    if (next.length < 4) return;
    verifyingRef.current = true;
    setTimeout(() => {
      void (async () => {
        try {
          if (mode === "new-pin") {
            setNewPin(next);
            setPin("");
            setMode("confirm-pin");
            return;
          }
          if (mode === "confirm-pin") {
            if (next !== newPin) {
              fail("PINs didn't match. Try again.");
              setMode("new-pin");
              return;
            }
            const res = await f.resetPinWithPassword(verifiedResetPassword, next);
            if (!res.ok) {
              fail(res.error || "Could not reset PIN");
              setMode("forgot");
              return;
            }
            setVerifiedResetPassword("");
            setResetPassword("");
            toast.success("PIN reset — welcome back");
            return;
          }
          const r = await f.tryPin(next);
          if (r === "ok") {
            haptic([10, 30, 10]);
            return;
          }
          if (r === "locked") {
            fail("Too many attempts. Temporarily locked.");
          } else {
            const left = attemptsLeftBeforeLockout(f.failedAttempts + 1);
            fail(`Incorrect PIN · ${left} attempt${left === 1 ? "" : "s"} before temporary lock`);
          }
        } finally {
          verifyingRef.current = false;
        }
      })();
    }, 120);
  };

  const keypad = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const showPad = mode === "unlock" || mode === "new-pin" || mode === "confirm-pin";
  const title = mode === "new-pin"
    ? "Create a new PIN"
    : mode === "confirm-pin"
      ? "Confirm your new PIN"
      : `Welcome back, ${f.userName}`;

  useEffect(() => {
    if (!showPad || lockedFor > 0 || scanning) return;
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
  }, [showPad, lockedFor, scanning, pin, mode, newPin, verifiedResetPassword]);

  if (!hasPin && mode === "unlock") {
    return (
      <Shell>
        <h1 className="text-2xl font-bold">Hi, {f.userName}</h1>
        {f.passwordHash ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">Enter your recovery password to open your vault.</p>
            <form
              className="mt-6 w-full space-y-3"
              onSubmit={async (event) => {
                event.preventDefault();
                setPasswordBusy(true);
                setError("");
                try {
                  const result = await f.tryPassword(password);
                  if (result !== "ok") {
                    setError(result === "locked" ? "Too many attempts. Temporarily locked." : "Incorrect password");
                    setPassword("");
                  }
                } catch {
                  setError("Could not verify password.");
                } finally {
                  setPasswordBusy(false);
                }
              }}
            >
              <Input
                type="password"
                autoComplete="current-password"
                aria-label="Profile password"
                placeholder="Enter password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
              <Button size="lg" className="w-full rounded-2xl" disabled={!password || passwordBusy || lockedFor > 0}>
                {passwordBusy ? "Checking…" : "Unlock vault"}
              </Button>
            </form>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">PIN protection is off. Add one in Settings to secure your vault.</p>
            <Button size="lg" className="mt-8 w-full rounded-2xl" onClick={() => f.unlock()}>Open my vault</Button>
          </>
        )}
        <div className="mt-4 w-full"><ProfileSwitcher /></div>
      </Shell>
    );
  }

  return (
    <Shell docked={showPad}>
      {showPad ? (
        <>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {lockedFor > 0
              ? `Try again in ${lockedFor}s`
              : mode === "unlock"
                ? "Enter your 4-digit PIN"
                : "Choose a new 4-digit PIN"}
          </p>
          <div className={cn("my-5 flex justify-center gap-4", shake && "animate-shake")} aria-label={`${pin.length} of 4 digits entered`}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={cn("h-4 w-4 rounded-full border-2 transition-all duration-200", i < pin.length ? "scale-110 border-primary bg-primary" : "border-muted-foreground/40", error && "border-destructive bg-destructive")} />
            ))}
          </div>
          <p role="alert" className="min-h-5 text-sm font-medium text-destructive">{error}</p>
          {mode === "unlock" && (
            <div className="mt-3 w-full space-y-2">
              {f.biometric && (
                <Button
                  variant="secondary"
                  className="h-11 w-full gap-2 rounded-2xl"
                  disabled={lockedFor > 0 || scanning}
                  onClick={biometric}
                >
                  {scanning ? <ScanFace className="h-4 w-4 animate-pulse text-primary" /> : <Fingerprint className="h-4 w-4 text-primary" />}
                  {scanning ? "Verifying biometrics…" : "Unlock with biometrics"}
                </Button>
              )}
              {f.passwordHash && !passwordOpen && (
                <Button variant="link" className="w-full" onClick={() => setPasswordOpen(true)}>
                  Use password instead
                </Button>
              )}
              {f.passwordHash && passwordOpen && (
                <form
                  className="space-y-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setPasswordBusy(true);
                    try {
                      const result = await f.tryPassword(password);
                      if (result !== "ok") {
                        setError(result === "locked" ? "Too many attempts. Temporarily locked." : "Incorrect password");
                        setPassword("");
                      }
                    } catch {
                      setError("Could not check password. Use your PIN.");
                    } finally {
                      setPasswordBusy(false);
                    }
                  }}
                >
                  <Input
                    type="password"
                    autoComplete="current-password"
                    aria-label="Profile password"
                    placeholder="Or enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button variant="secondary" className="flex-1" disabled={!password || passwordBusy || lockedFor > 0}>
                      {passwordBusy ? "Checking…" : "Sign in"}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => { setPasswordOpen(false); setPassword(""); }}>
                      Hide
                    </Button>
                  </div>
                </form>
              )}
              <ProfileSwitcher />
            </div>
          )}
          <div className="mt-auto flex w-full flex-col items-center pt-4">
            <div className="grid w-full max-w-xs grid-cols-3 gap-3">
              {keypad.map((k) => (
                <Key key={k} onClick={() => press(k)} disabled={lockedFor > 0 || scanning}>
                  {k}
                </Key>
              ))}
              {mode === "unlock" && f.biometric ? (
                <Key onClick={biometric} label="Use biometrics" disabled={lockedFor > 0 || scanning}>
                  {scanning ? <ScanFace className="h-7 w-7 animate-pulse text-primary" /> : <Fingerprint className="h-7 w-7 text-primary" />}
                </Key>
              ) : <span />}
              <Key onClick={() => press("0")} disabled={lockedFor > 0 || scanning}>0</Key>
              <Key
                onClick={() => { haptic(5); setPin((p) => p.slice(0, -1)); }}
                disabled={scanning}
                label="Delete digit"
              >
                <Delete className="h-6 w-6" />
              </Key>
            </div>
            {mode === "unlock" ? (
              <Button variant="link" className="mt-3 text-sm font-semibold" onClick={() => { setError(""); setPin(""); setMode("forgot"); }}>
                Forgot PIN?
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="mt-3 text-sm font-semibold"
                onClick={() => { setError(""); setPin(""); setNewPin(""); setVerifiedResetPassword(""); setMode("unlock"); }}
              >
                Back to PIN
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="w-full text-left animate-rise">
          <h1 className="text-2xl font-bold">Forgot PIN?</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Ledgerly keeps your data privately on this device with no cloud password server.
          </p>

          {f.passwordHash ? (
            <form
              className="mt-6 space-y-3 rounded-2xl border bg-card p-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setResetBusy(true);
                setError("");
                try {
                  const digest = await passwordDigest(resetPassword, f.passwordSalt);
                  if (digest !== f.passwordHash) {
                    setError("Incorrect recovery password");
                    haptic([40, 60, 40]);
                    return;
                  }
                  setVerifiedResetPassword(resetPassword);
                  setPin("");
                  setNewPin("");
                  setMode("new-pin");
                } catch {
                  setError("Could not verify recovery password");
                } finally {
                  setResetBusy(false);
                }
              }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <KeyRound className="h-4 w-4 text-primary" /> Reset with recovery password
              </div>
              <Input
                type="password"
                autoComplete="current-password"
                aria-label="Recovery password"
                placeholder="Enter your recovery password"
                value={resetPassword}
                onChange={(e) => { setResetPassword(e.target.value); setError(""); }}
              />
              {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
              <Button size="lg" className="w-full rounded-2xl" disabled={!resetPassword || resetBusy}>
                {resetBusy ? "Checking…" : "Continue"}
              </Button>
            </form>
          ) : (
            <div className="mt-6 rounded-2xl border bg-muted/40 p-4 text-xs text-muted-foreground space-y-2">
              <p className="font-semibold text-foreground">No recovery password is set</p>
              <p>
                Because there is no central server, a forgotten PIN without a recovery password cannot be bypassed. If you have a JSON backup or Google Sheet, you can reset this device and restore your account.
              </p>
            </div>
          )}

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="mt-4 w-full border-destructive/40 text-destructive hover:bg-destructive/10">
                <Trash2 className="h-4 w-4" /> Reset device &amp; start fresh
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-w-[92vw] rounded-3xl sm:max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>Erase local data &amp; reset?</AlertDialogTitle>
                <AlertDialogDescription>
                  This clears all profiles, expenses, budgets, and settings stored on this device and returns to setup so you can start fresh or restore from Google Sheets / a JSON backup.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => { f.reset(); toast.success("Device reset — ready for setup or restore"); }}
                >
                  Reset device
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Button variant="ghost" className="mt-3 w-full" onClick={() => { setError(""); setResetPassword(""); setMode("unlock"); }}>
            Back to PIN
          </Button>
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