import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { BiometricAuth, BiometryErrorType } from '@aparajita/capacitor-biometric-auth';
import { isBiometricAvailable, registerBiometric, authenticateBiometric } from './biometrics';

vi.mock('@aparajita/capacitor-biometric-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@aparajita/capacitor-biometric-auth')>();
  return {
    ...actual,
    BiometricAuth: {
      checkBiometry: vi.fn(),
      authenticate: vi.fn(),
      setBiometryType: vi.fn(),
      addResumeListener: vi.fn(),
    },
  };
});

describe('biometrics lib', () => {
  const originalPublicKeyCredential = window.PublicKeyCredential;
  const originalCredentials = navigator.credentials;

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    window.PublicKeyCredential = originalPublicKeyCredential;
    Object.defineProperty(navigator, 'credentials', {
      value: originalCredentials,
      writable: true,
      configurable: true,
    });
  });

  describe('web WebAuthn fallback', () => {
    beforeEach(() => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    });

    it('returns false when PublicKeyCredential is not available', async () => {
      // @ts-expect-error mocking window
      delete window.PublicKeyCredential;
      const available = await isBiometricAvailable();
      expect(available).toBe(false);
    });

    it('returns true when PublicKeyCredential user verification is available', async () => {
      // @ts-expect-error mocking window
      window.PublicKeyCredential = {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      };
      const available = await isBiometricAvailable();
      expect(available).toBe(true);
    });

    it('registers biometric credential successfully', async () => {
      // @ts-expect-error mocking window
      window.PublicKeyCredential = {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      };

      const mockCredential = {
        rawId: new Uint8Array([1, 2, 3, 4]).buffer,
      };

      Object.defineProperty(navigator, 'credentials', {
        value: {
          create: vi.fn().mockResolvedValue(mockCredential),
        },
        writable: true,
        configurable: true,
      });

      const result = await registerBiometric('Alice', 'alice@example.com');
      expect(result).toBe(true);
      expect(localStorage.getItem('ledgerly_bio_cred_alice@example.com')).toBeTruthy();
    });

    it('authenticates biometric credential successfully', async () => {
      // @ts-expect-error mocking window
      window.PublicKeyCredential = {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      };

      Object.defineProperty(navigator, 'credentials', {
        value: {
          get: vi.fn().mockResolvedValue({ id: 'mock_assertion' }),
        },
        writable: true,
        configurable: true,
      });

      const result = await authenticateBiometric('alice@example.com');
      expect(result).toBe(true);
    });

    it('handles user cancellation during authentication', async () => {
      // @ts-expect-error mocking window
      window.PublicKeyCredential = {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      };

      const notAllowedError = new Error('The operation was canceled.');
      notAllowedError.name = 'NotAllowedError';

      Object.defineProperty(navigator, 'credentials', {
        value: {
          get: vi.fn().mockRejectedValue(notAllowedError),
        },
        writable: true,
        configurable: true,
      });

      await expect(authenticateBiometric('alice@example.com')).rejects.toThrow(
        'Biometric verification cancelled or failed.'
      );
    });
  });

  describe('native Capacitor mobile platform', () => {
    beforeEach(() => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    });

    it('returns true when native biometry is available', async () => {
      vi.mocked(BiometricAuth.checkBiometry).mockResolvedValue({
        isAvailable: true,
        strongBiometryIsAvailable: true,
        biometryType: 3,
        deviceTypes: [3],
      } as any);

      const available = await isBiometricAvailable();
      expect(available).toBe(true);
    });

    it('returns false when native biometry is unavailable', async () => {
      vi.mocked(BiometricAuth.checkBiometry).mockResolvedValue({
        isAvailable: false,
        strongBiometryIsAvailable: false,
        biometryType: 0,
        deviceTypes: [],
      } as any);

      const available = await isBiometricAvailable();
      expect(available).toBe(false);
    });

    it('registers biometric credential on native device', async () => {
      vi.mocked(BiometricAuth.checkBiometry).mockResolvedValue({
        isAvailable: true,
        strongBiometryIsAvailable: true,
        biometryType: 3,
        deviceTypes: [3],
      } as any);

      vi.mocked(BiometricAuth.authenticate).mockResolvedValue(undefined);

      const result = await registerBiometric('Alice', 'alice@example.com');
      expect(result).toBe(true);
      expect(BiometricAuth.authenticate).toHaveBeenCalledWith(expect.objectContaining({
        allowDeviceCredential: true,
      }));
      expect(localStorage.getItem('ledgerly_bio_cred_alice@example.com')).toBe('native_biometric_enabled');
    });

    it('authenticates biometric on native device', async () => {
      vi.mocked(BiometricAuth.checkBiometry).mockResolvedValue({
        isAvailable: true,
        strongBiometryIsAvailable: true,
        biometryType: 3,
        deviceTypes: [3],
      } as any);

      vi.mocked(BiometricAuth.authenticate).mockResolvedValue(undefined);

      const result = await authenticateBiometric('alice@example.com');
      expect(result).toBe(true);
      expect(BiometricAuth.authenticate).toHaveBeenCalledWith(expect.objectContaining({
        reason: 'Unlock your Ledgerly vault',
      }));
    });

    it('handles cancellation on native device', async () => {
      vi.mocked(BiometricAuth.checkBiometry).mockResolvedValue({
        isAvailable: true,
        strongBiometryIsAvailable: true,
        biometryType: 3,
        deviceTypes: [3],
      } as any);

      vi.mocked(BiometricAuth.authenticate).mockRejectedValue({
        code: BiometryErrorType.userCancel,
        message: 'User cancelled',
      });

      await expect(authenticateBiometric('alice@example.com')).rejects.toThrow(
        'Biometric verification cancelled or failed.'
      );
    });
  });
});
