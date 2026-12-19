export const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
export const LAST_ACTIVITY_STORAGE_KEY = "fl-last-activity-at";
export const BIOMETRIC_DEVICE_STORAGE_KEY = "fl-biometric-device";
export const AUTO_LOCK_STORAGE_KEY = "fl-auto-lock-enabled";
export const AUTO_LOCK_CHANGED_EVENT = "fl-auto-lock-changed";

export interface StoredBiometricDevice {
  credentialId: string;
  email: string;
  userId?: string;
}

export function getAutoLockEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AUTO_LOCK_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setAutoLockEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTO_LOCK_STORAGE_KEY, enabled ? "true" : "false");
    if (enabled) {
      touchLastActivity(Date.now());
    } else {
      clearLastActivity();
    }
    window.dispatchEvent(new CustomEvent(AUTO_LOCK_CHANGED_EVENT, { detail: enabled }));
  } catch {
    // ignore storage errors
  }
}

export function touchLastActivity(now: number = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
  } catch {
    // ignore storage errors
  }
}

export function getLastActivity(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function clearLastActivity(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getStoredBiometricDevice(): StoredBiometricDevice | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BIOMETRIC_DEVICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBiometricDevice>;
    if (typeof parsed.credentialId === "string" && parsed.credentialId.length > 0) {
      return {
        credentialId: parsed.credentialId,
        email: typeof parsed.email === "string" ? parsed.email : "",
        userId: typeof parsed.userId === "string" ? parsed.userId : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredBiometricDevice(device: StoredBiometricDevice): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BIOMETRIC_DEVICE_STORAGE_KEY, JSON.stringify(device));
  } catch {
    // ignore
  }
}

export function clearStoredBiometricDevice(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BIOMETRIC_DEVICE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function isPlatformBiometricSupported(): Promise<{
  supported: boolean;
  secureContext: boolean;
}> {
  if (typeof window === "undefined") {
    return { supported: false, secureContext: false };
  }
  const secureContext = Boolean(window.isSecureContext);
  if (!secureContext || typeof window.PublicKeyCredential === "undefined") {
    return { supported: false, secureContext };
  }
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function") {
      const available =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      return { supported: available, secureContext: true };
    }
    return { supported: true, secureContext: true };
  } catch {
    return { supported: false, secureContext: true };
  }
}

export function getDeviceDisplayLabel(): string {
  if (typeof navigator === "undefined") return "This Device";
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows";
  return "This Device";
}
