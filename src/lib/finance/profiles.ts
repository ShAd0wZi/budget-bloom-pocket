import { uid } from './data';

export type ProfileSetup = {
  name: string; email: string; currency: string; theme: 'dark' | 'light' | 'system';
  pin: string; password: string; sheetName: string; biometric: boolean; demoData: boolean;
};

export function validateSetup(input: ProfileSetup, emails: string[] = []) {
  if (!input.name.trim()) return 'Enter your name';
  const email = input.email.trim();
  if (email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email';
    if (emails.some(existing => existing.trim().toLowerCase() === email.toLowerCase())) {
      return 'A profile with this email already exists';
    }
  }
  if (input.pin && !/^\d{4}$/.test(input.pin)) return 'Choose a 4-digit PIN';
  if (input.password && input.password.length < 8) return 'Use at least 8 characters for the password';
  return null;
}

export async function passwordDigest(password: string, salt: string) {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function createCredential(password: string) {
  const passwordSalt = uid() + uid();
  return { passwordSalt, passwordHash: password ? await passwordDigest(password, passwordSalt) : '' };
}

export async function pinDigest(pin: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`pin:${salt}:${pin}`);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function createPinCredential(pin: string | null): Promise<{ pinHash: string; pinSalt: string }> {
  if (!pin) return { pinHash: '', pinSalt: '' };
  const pinSalt = uid() + uid();
  return { pinSalt, pinHash: await pinDigest(pin, pinSalt) };
}

export async function verifyPinCredential(
  pin: string,
  pinHash: string,
  pinSalt: string,
  legacyPin?: string | null,
): Promise<boolean> {
  if (pinHash && pinSalt) {
    return (await pinDigest(pin, pinSalt)) === pinHash;
  }
  if (legacyPin) {
    return pin === legacyPin;
  }
  return false;
}

export function parseRemotePinHash(raw?: string | null): { pin: string | null; pinHash: string; pinSalt: string } {
  const value = (raw ?? '').trim();
  const saltedMatch = value.match(/^([a-zA-Z0-9_-]+):([a-f0-9]{64})$/);
  if (saltedMatch) {
    return { pin: null, pinSalt: saltedMatch[1]!, pinHash: saltedMatch[2]! };
  }
  if (/^\d{4}$/.test(value)) {
    return { pin: value, pinHash: '', pinSalt: '' };
  }
  return { pin: null, pinHash: '', pinSalt: '' };
}

export function removeSplit<T extends { id: string }>(splits: T[], id: string) {
  return splits.filter(split => split.id !== id);
}
