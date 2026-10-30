// Biometric Authentication helper for Ledgerly
// Uses native Android/iOS BiometricPrompt via Capacitor when running on mobile,
// and falls back to native WebAuthn (Fingerprint, Face ID, Windows Hello) on web.

import { Capacitor } from '@capacitor/core';
import { BiometricAuth, BiometryErrorType } from '@aparajita/capacitor-biometric-auth';

const CRED_KEY_PREFIX = 'ledgerly_bio_cred_';

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function isBiometricAvailable(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await BiometricAuth.checkBiometry();
      return Boolean(result.isAvailable || result.strongBiometryIsAvailable);
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    return false;
  }
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export async function registerBiometric(userName: string, email: string): Promise<boolean> {
  const available = await isBiometricAvailable();
  if (!available) {
    throw new Error('Biometric authentication is not supported or available on this device.');
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await BiometricAuth.authenticate({
        reason: 'Verify your biometric identity to enable unlock for Ledgerly',
        cancelTitle: 'Cancel',
        androidTitle: 'Biometric Enrollment',
        androidSubtitle: 'Confirm your fingerprint or face to enable biometric unlock',
        allowDeviceCredential: true,
      });

      const key = `${CRED_KEY_PREFIX}${email || 'default'}`;
      localStorage.setItem(key, 'native_biometric_enabled');
      return true;
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string };
      if (error?.code === BiometryErrorType.userCancel || error?.code === BiometryErrorType.appCancel) {
        throw new Error('Biometric prompt was cancelled.');
      }
      throw new Error(error?.message || 'Failed to register biometrics.');
    }
  }

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);

  const userIdBytes = new TextEncoder().encode(email || 'user@ledgerly');

  const creationOptions: PublicKeyCredentialCreationOptions = {
    challenge,
    rp: {
      name: 'Ledgerly',
      id: window.location.hostname || 'localhost',
    },
    user: {
      id: userIdBytes,
      name: email || 'user@ledgerly',
      displayName: userName || 'Ledgerly User',
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' },  // ES256
      { alg: -257, type: 'public-key' }, // RS256
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      userVerification: 'required',
      requireResidentKey: false,
    },
    timeout: 60000,
  };

  try {
    const credential = (await navigator.credentials.create({
      publicKey: creationOptions,
    })) as PublicKeyCredential | null;

    if (credential) {
      const rawId = bufferToBase64(credential.rawId);
      const key = `${CRED_KEY_PREFIX}${email || 'default'}`;
      localStorage.setItem(key, rawId);
      return true;
    }
    return false;
  } catch (err: unknown) {
    if (err instanceof Error) {
      if (err.name === 'NotAllowedError') {
        throw new Error('Biometric prompt was cancelled or timed out.');
      }
      throw new Error(err.message);
    }
    throw new Error('Failed to register biometrics.');
  }
}

export async function authenticateBiometric(email?: string): Promise<boolean> {
  const available = await isBiometricAvailable();
  if (!available) {
    throw new Error('Biometric authentication is not available on this device.');
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await BiometricAuth.authenticate({
        reason: 'Unlock your Ledgerly vault',
        cancelTitle: 'Use PIN',
        androidTitle: 'Unlock Ledgerly',
        androidSubtitle: 'Touch fingerprint sensor or look at screen',
        allowDeviceCredential: true,
      });
      return true;
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string };
      if (error?.code === BiometryErrorType.userCancel || error?.code === BiometryErrorType.appCancel) {
        throw new Error('Biometric verification cancelled or failed.');
      }
      if (error?.code === BiometryErrorType.biometryLockout) {
        throw new Error('Biometrics locked due to too many failed attempts.');
      }
      throw new Error(error?.message || 'Biometric authentication failed.');
    }
  }

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);

  const key = `${CRED_KEY_PREFIX}${email || 'default'}`;
  const storedCredIdBase64 = localStorage.getItem(key);

  const requestOptions: PublicKeyCredentialRequestOptions = {
    challenge,
    timeout: 60000,
    userVerification: 'required',
    rpId: window.location.hostname || 'localhost',
  };

  if (storedCredIdBase64) {
    try {
      const credBuffer = base64ToBuffer(storedCredIdBase64);
      requestOptions.allowCredentials = [
        {
          id: credBuffer,
          type: 'public-key',
          transports: ['internal'],
        },
      ];
    } catch {
      // Ignore if stored credential parsing fails
    }
  }

  try {
    const assertion = await navigator.credentials.get({
      publicKey: requestOptions,
    });

    return Boolean(assertion);
  } catch (err: unknown) {
    if (err instanceof Error) {
      if (err.name === 'NotAllowedError') {
        throw new Error('Biometric verification cancelled or failed.');
      }
      throw new Error(err.message);
    }
    throw new Error('Biometric authentication failed.');
  }
}
