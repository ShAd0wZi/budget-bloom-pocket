import { NativeBiometric } from '@capgo/capacitor-native-biometric';
import { Capacitor } from '@capacitor/core';

const CRED_KEY_PREFIX = 'ledgerly_bio_cred_';

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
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
      const result = await NativeBiometric.isAvailable();
      return result.isAvailable;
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
      await NativeBiometric.verifyIdentity({
        reason: 'Enroll biometrics for Ledgerly',
        title: 'Biometric Security',
        subtitle: 'Log in using fingerprint or face unlock',
        description: 'Verify your identity to enable biometric unlock',
      });
      const key = `${CRED_KEY_PREFIX}${email || 'default'}`;
      localStorage.setItem(key, 'native_enrolled');
      return true;
    } catch (err: unknown) {
      if (err instanceof Error) {
        throw new Error(err.message);
      }
      throw new Error('Biometric enrollment cancelled or failed.');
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
      await NativeBiometric.verifyIdentity({
        reason: 'Unlock Ledgerly vault',
        title: 'Ledgerly Unlock',
        subtitle: 'Verify fingerprint or face to open vault',
        description: 'Scan your fingerprint or face to proceed',
      });
      return true;
    } catch (err: unknown) {
      if (err instanceof Error) {
        throw new Error(err.message);
      }
      throw new Error('Biometric verification cancelled or failed.');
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

  if (storedCredIdBase64 && storedCredIdBase64 !== 'native_enrolled') {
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
