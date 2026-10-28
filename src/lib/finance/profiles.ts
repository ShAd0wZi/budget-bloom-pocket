import { uid } from './data';

export type ProfileSetup = {
  name: string; email: string; currency: string; theme: 'dark' | 'light' | 'system';
  pin: string; password: string; sheetName: string; biometric: boolean; demoData: boolean;
};
export function validateSetup(input: ProfileSetup, emails: string[] = []) {
  if (!input.name.trim()) return 'Enter your name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return 'Enter a valid email';
  if (emails.some(email => email.toLowerCase() === input.email.trim().toLowerCase())) return 'A profile with this email already exists';
  if (!/^\d{4}$/.test(input.pin)) return 'Choose a 4-digit PIN';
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
export function removeSplit<T extends { id: string }>(splits: T[], id: string) {
  return splits.filter(split => split.id !== id);
}
