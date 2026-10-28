import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isBiometricAvailable, registerBiometric, authenticateBiometric } from './biometrics';

describe('biometrics lib', () => {
  const originalPublicKeyCredential = window.PublicKeyCredential;
  const originalCredentials = navigator.credentials;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    window.PublicKeyCredential = originalPublicKeyCredential;
    Object.defineProperty(navigator, 'credentials', {
      value: originalCredentials,
      writable: true,
      configurable: true,
    });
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
