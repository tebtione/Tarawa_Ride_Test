const FALLBACK_ORIGIN =
  'https://ais-dev-gvj7xabbmq24ubvd6ayatt-937000821494.us-east1.run.app';
const CUSTOM_APP_ORIGIN_KEY = 'tarawa_ride_custom_app_url';

export interface VerifiedAppOrigin {
  origin: string;
  sharedOrigin?: string;
  devOrigin?: string;
  isSharedPublic: boolean;
  isDevPreview: boolean;
}

export function isAiStudioDevHost(origin: string): boolean {
  return /^https?:\/\/ais-dev-/i.test(origin.trim());
}

/**
 * Builds an iPhone/Safari-safe URL for QR codes and shared links.
 * On private AI Studio `ais-dev-*` preview hosts, appending `__storage_access_granted=1`
 * instructs the proxy to skip the client-side `/__cookie_check.html` JS cookie test
 * (which fails on older iOS/Safari with "blocking a required security cookie") and set
 * the session cookie server-side instead. Published/shared hosts stay completely clean.
 */
export function buildMobileSafeAppUrl(
  origin: string,
  params?: Record<string, string | undefined>
): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  const search = new URLSearchParams();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value) search.set(key, value);
    }
  }
  if (isAiStudioDevHost(cleanOrigin)) {
    search.set('__storage_access_granted', '1');
  }
  const qs = search.toString();
  return qs ? `${cleanOrigin}/?${qs}` : `${cleanOrigin}/`;
}

/**
 * Validates and normalizes an HTTPS origin entered by the user (e.g. a deployed Cloud Run
 * or AI Studio shared URL) so QR codes always point to a safe, clean origin.
 */
export function normalizeHttpsOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
      return null;
    }
    return `https://${parsed.host}`;
  } catch {
    return null;
  }
}

export function getCustomAppOrigin(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(CUSTOM_APP_ORIGIN_KEY);
    if (!stored) return null;
    return normalizeHttpsOrigin(stored);
  } catch {
    return null;
  }
}

export function setCustomAppOrigin(rawUrl: string): string | null {
  const normalized = normalizeHttpsOrigin(rawUrl);
  if (!normalized) return null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_APP_ORIGIN_KEY, normalized);
    } catch {
      // Ignore storage errors in restricted webviews
    }
  }
  return normalized;
}

export function clearCustomAppOrigin(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CUSTOM_APP_ORIGIN_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns the live origin currently serving this app without blindly rewriting
 * to an unpublished `ais-pre-*` host (which returns HTTP 404 before sharing/publishing).
 */
export function getPublicAppOrigin(): string {
  const custom = getCustomAppOrigin();
  if (custom) return custom;

  if (typeof window === 'undefined' || !window.location?.origin) {
    return FALLBACK_ORIGIN;
  }

  const origin = window.location.origin.trim().replace(/\/+$/, '');
  if (!origin || origin === 'null') {
    return FALLBACK_ORIGIN;
  }

  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
      return FALLBACK_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return FALLBACK_ORIGIN;
  }
}

/**
 * Queries `/api/public/app-url` to verify whether the public `ais-pre-*` Shared App URL
 * is actually live. If published, returns the public shared URL; otherwise returns the
 * live running origin so QR codes never open a 404 page.
 */
export async function fetchVerifiedAppOrigin(forceRefresh = false): Promise<VerifiedAppOrigin> {
  const localOrigin = getPublicAppOrigin();
  const isDevLocal = /^https?:\/\/ais-dev-/i.test(localOrigin);
  try {
    const endpoint = forceRefresh ? '/api/public/app-url?refresh=1' : '/api/public/app-url';
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as Partial<VerifiedAppOrigin>;
      if (typeof data.origin === 'string' && data.origin.startsWith('http')) {
        return {
          origin: data.origin.replace(/\/+$/, ''),
          sharedOrigin:
            typeof data.sharedOrigin === 'string'
              ? data.sharedOrigin.replace(/\/+$/, '')
              : undefined,
          devOrigin:
            typeof data.devOrigin === 'string' ? data.devOrigin.replace(/\/+$/, '') : undefined,
          isSharedPublic: Boolean(data.isSharedPublic),
          isDevPreview: Boolean(data.isDevPreview),
        };
      }
    }
  } catch {
    // Fall back to current live window origin
  }
  return {
    origin: localOrigin,
    isSharedPublic: !isDevLocal,
    isDevPreview: isDevLocal,
  };
}

/**
 * Copies text safely across modern browsers and older iOS Safari (iPhone 7 / iOS 15.8).
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand copy for older iOS Safari / restricted contexts
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
