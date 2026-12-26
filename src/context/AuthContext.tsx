import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { DriverRecord, UserProfile } from '../types/domain.ts';

function isIOSBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return (
    /iPhone|iPad|iPod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  );
}

function isIOSStandalonePWA(): boolean {
  if (!isIOSBrowser()) return false;
  return (
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export interface AuthSessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
  phoneNumber?: string | null;
  authProvider: 'google' | 'email' | 'phone';
}

export interface FindAccountResult {
  found: boolean;
  message?: string;
  maskedName?: string;
  maskedEmail?: string | null;
  maskedPhone?: string | null;
  signInMethods?: Array<'gmail' | 'email' | 'phone'>;
  hint?: string;
}

interface EmailRegisterParams {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
}

interface PhoneRegisterParams {
  fullName: string;
  phone: string;
  password: string;
}

interface AuthContextValue {
  firebaseUser: AuthSessionUser | null;
  profile: UserProfile | null;
  driverProfile: DriverRecord | null;
  isOwner: boolean;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  registerWithEmail: (params: EmailRegisterParams) => Promise<boolean>;
  signInWithPhone: (phone: string, password: string) => Promise<boolean>;
  registerWithPhone: (params: PhoneRegisterParams) => Promise<boolean>;
  findAccount: (query: string) => Promise<FindAccountResult | null>;
  signOut: () => Promise<void>;
  deleteAccount: (confirmText: string) => Promise<{ ok: boolean; error?: string }>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  getAccessToken: () => Promise<string | null>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OFFLINE_SYNTHETIC = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';
const SYNTHETIC_USER: AuthSessionUser = {
  uid: 'synthetic-offline-user',
  email: 'synthetic@example.test',
  displayName: 'Synthetic Test Traveler',
  photoURL: null,
  phoneNumber: '+68670000000',
  authProvider: 'email',
};
const SYNTHETIC_PROFILE: UserProfile = {
  id: 900001,
  uid: SYNTHETIC_USER.uid,
  email: SYNTHETIC_USER.email || 'synthetic@example.test',
  fullName: SYNTHETIC_USER.displayName || 'Synthetic Test Traveler',
  phone: '+68670000000',
  role: 'passenger',
  countryCode: 'KI',
  preferredCityId: 1,
  preferredLanguage: 'en',
  preferredCurrency: 'AUD',
  referralCode: 'TR-SYNTHETIC',
  rating: 5,
  rewardPoints: 0,
  avatarUrl: '',
};
const SYNTHETIC_DRIVER: DriverRecord = {
  id: 900002,
  uid: SYNTHETIC_USER.uid,
  fullName: SYNTHETIC_USER.displayName || 'Synthetic Test Driver',
  email: SYNTHETIC_USER.email || 'synthetic@example.test',
  phone: '+68670000001',
  countryCode: 'KI',
  cityId: 1,
  vehicleCategorySlug: 'economy',
  vehicleMake: 'Synthetic',
  vehicleModel: 'Test Vehicle',
  vehicleYear: 2026,
  vehicleColor: 'Blue',
  passengerCapacity: 4,
  plateNumber: 'SYNTH-001',
  verificationStatus: 'approved',
  backgroundCheckStatus: 'passed',
  isOnline: false,
  currentLat: 1.3291,
  currentLng: 172.979,
  heading: 0,
  lastLocationAt: null,
  lastAvailabilityAt: null,
  rating: 5,
  totalTrips: 0,
  availableBalanceUsd: 0,
  avatarUrl: '',
  safetyRulesAcceptedAt: new Date().toISOString(),
  safetyChecklistDone: true,
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<AuthSessionUser | null>(OFFLINE_SYNTHETIC ? SYNTHETIC_USER : null);
  const [profile, setProfile] = useState<UserProfile | null>(OFFLINE_SYNTHETIC ? SYNTHETIC_PROFILE : null);
  const [driverProfile, setDriverProfile] = useState<DriverRecord | null>(OFFLINE_SYNTHETIC ? SYNTHETIC_DRIVER : null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(OFFLINE_SYNTHETIC ? false : true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Keep auth tokens strictly in JS memory (never in localStorage or sessionStorage)
  const tokenRef = useRef<string | null>(null);
  const customTokenRef = useRef<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const getFreshToken = useCallback(async (): Promise<string | null> => {
    if (customTokenRef.current) {
      return customTokenRef.current;
    }
    const current = auth.currentUser;
    if (!current) return null;
    const token = await current.getIdToken();
    tokenRef.current = token;
    return token;
  }, []);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      if (OFFLINE_SYNTHETIC) {
        return new Response(JSON.stringify({
          ok: false,
          syntheticOnly: true,
          error: 'Offline synthetic build: live backend unavailable.',
        }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
      const token = (await getFreshToken()) || tokenRef.current;
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (!headers.has('X-Requested-With')) {
        headers.set('X-Requested-With', 'XMLHttpRequest');
      }
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(input, { ...init, headers, credentials: 'same-origin' });
    },
    [getFreshToken]
  );

  const refreshProfile = useCallback(async () => {
    const maxAttempts = 3;
    let retriedFreshGoogleToken = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await authFetch('/api/me');
        if (res.ok) {
          const data = await res.json();
          setProfile(data.user);
          setDriverProfile(data.driverProfile);
          setIsOwner(Boolean(data.isOwner));
          if (!auth.currentUser && data.user) {
            const provider: 'google' | 'email' | 'phone' =
              data.authMethod === 'phone' || data.authMethod === 'email'
                ? data.authMethod
                : 'email';
            const isPlaceholderPhoneEmail = data.user.email?.endsWith('@phone.tarawaride.ki');
            setFirebaseUser({
              uid: data.user.uid,
              email: isPlaceholderPhoneEmail ? null : data.user.email,
              displayName: data.user.fullName,
              photoURL: data.user.avatarUrl || null,
              phoneNumber: data.user.phone || null,
              authProvider: provider,
            });
          }
          return;
        }

        if (res.status === 401 && auth.currentUser && !retriedFreshGoogleToken) {
          retriedFreshGoogleToken = true;
          tokenRef.current = await auth.currentUser.getIdToken(true);
          continue;
        }

        if ((res.status === 503 || res.status === 502) && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
          continue;
        }

        if (res.status === 401 && !auth.currentUser) {
          customTokenRef.current = null;
          setFirebaseUser(null);
          setProfile(null);
          setDriverProfile(null);
          setIsOwner(false);
        }
        return;
      } catch (err) {
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
          continue;
        }
        console.error('Failed to synchronize user profile:', err);
      }
    }
  }, [authFetch]);

  useEffect(() => {
    if (OFFLINE_SYNTHETIC) {
      setFirebaseUser(SYNTHETIC_USER);
      setProfile(SYNTHETIC_PROFILE);
      setDriverProfile(SYNTHETIC_DRIVER);
      setIsOwner(false);
      setLoading(false);
      return;
    }
    let active = true;

    // Safety guard so iPhone Safari / Private Mode never hangs indefinitely on "Checking your session..."
    const loadingGuard = window.setTimeout(() => {
      if (active) {
        setLoading(false);
      }
    }, 3500);

    // Complete pending iOS Safari Google redirect sign-in if returning from OAuth redirect
    getRedirectResult(auth)
      .then(async (redirectResult) => {
        if (!active || !redirectResult?.user) return;
        customTokenRef.current = null;
        tokenRef.current = await redirectResult.user.getIdToken();
        await refreshProfile();
      })
      .catch((err: unknown) => {
        if (!active) return;
        const code = (err as { code?: string })?.code || '';
        if (code && code !== 'auth/no-auth-event') {
          setAuthError(
            'Gmail redirect sign-in could not complete in this browser. Try opening in Safari or sign in with your Kiribati phone number (+686) or email.'
          );
        }
      });

    const unsub = onAuthStateChanged(
      auth,
      async (user) => {
        if (!active) return;
        window.clearTimeout(loadingGuard);
        try {
          if (user) {
            customTokenRef.current = null;
            setFirebaseUser({
              uid: user.uid,
              email: user.email,
              displayName: user.displayName,
              photoURL: user.photoURL,
              phoneNumber: user.phoneNumber,
              authProvider: 'google',
            });
            tokenRef.current = await user.getIdToken();
            await refreshProfile();
          } else if (!customTokenRef.current) {
            tokenRef.current = null;
            // Check whether an HttpOnly phone/email session cookie is active across reloads
            await refreshProfile();
          }
        } catch (err) {
          console.error('Auth state sync error:', err);
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      },
      () => {
        if (active) {
          window.clearTimeout(loadingGuard);
          setLoading(false);
        }
      }
    );

    return () => {
      active = false;
      window.clearTimeout(loadingGuard);
      unsub();
    };
  }, [refreshProfile]);

  const applyCustomAuthSession = useCallback(
    (
      data: {
        token: string;
        user: UserProfile;
        driverProfile: DriverRecord | null;
        isOwner: boolean;
      },
      provider: 'email' | 'phone'
    ) => {
      customTokenRef.current = data.token;
      tokenRef.current = null;
      const isPlaceholderPhoneEmail = data.user.email?.endsWith('@phone.tarawaride.ki');
      setFirebaseUser({
        uid: data.user.uid,
        email: isPlaceholderPhoneEmail ? null : data.user.email,
        displayName: data.user.fullName,
        photoURL: data.user.avatarUrl || null,
        phoneNumber: data.user.phone || null,
        authProvider: provider,
      });
      setProfile(data.user);
      setDriverProfile(data.driverProfile || null);
      setIsOwner(Boolean(data.isOwner));
      setAuthError(null);
    },
    []
  );

  const signInWithGoogle = useCallback(async () => {
    if (OFFLINE_SYNTHETIC) {
      setAuthError('Offline synthetic build: live Google authentication is disabled.');
      return;
    }
    setAuthError(null);
    try {
      // iPhone Home Screen Web Clips block window.open popups reliably; use redirect directly
      if (isIOSStandalonePWA()) {
        await signInWithRedirect(auth, googleAuthProvider);
        return;
      }

      const result = await signInWithPopup(auth, googleAuthProvider);
      customTokenRef.current = null;
      tokenRef.current = await result.user.getIdToken();
      await refreshProfile();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const shouldFallbackToRedirect =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        (isIOSBrowser() &&
          (code === 'auth/cancelled-popup-request' || code === 'auth/internal-error'));

      if (shouldFallbackToRedirect) {
        try {
          await signInWithRedirect(auth, googleAuthProvider);
          return;
        } catch {
          setAuthError(
            'iPhone blocked the Gmail sign-in window. Please open Tarawa Ride directly in Safari, or sign in using your Kiribati Phone (+686) or Email.'
          );
          return;
        }
      }

      const message =
        code === 'auth/popup-closed-by-user'
          ? 'Gmail sign-in was closed before completing.'
          : code === 'auth/unauthorized-domain'
            ? 'Gmail sign-in is not yet authorized on this preview link. Please sign in using your Kiribati Phone Number (+686) or Email instead.'
            : code === 'auth/network-request-failed'
              ? 'Weak or offline connection while contacting Google. Please check your signal or use Phone (+686) / Email sign-in.'
              : err instanceof Error
                ? err.message
                : 'Gmail Sign-In cancelled or blocked.';
      setAuthError(message);
    }
  }, [refreshProfile]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      if (OFFLINE_SYNTHETIC) {
        setAuthError('Offline synthetic build: email authentication is disabled.');
        return false;
      }
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/email/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.error || 'Unable to sign in with email.');
          return false;
        }
        applyCustomAuthSession(data, 'email');
        return true;
      } catch {
        setAuthError('Network error while signing in. Please try again.');
        return false;
      }
    },
    [applyCustomAuthSession]
  );

  const registerWithEmail = useCallback(
    async (params: EmailRegisterParams): Promise<boolean> => {
      if (OFFLINE_SYNTHETIC) {
        setAuthError('Offline synthetic build: email registration is disabled.');
        return false;
      }
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/email/register', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.error || 'Unable to create email account.');
          return false;
        }
        applyCustomAuthSession(data, 'email');
        return true;
      } catch {
        setAuthError('Network error while creating account. Please try again.');
        return false;
      }
    },
    [applyCustomAuthSession]
  );

  const signInWithPhone = useCallback(
    async (phone: string, password: string): Promise<boolean> => {
      if (OFFLINE_SYNTHETIC) {
        setAuthError('Offline synthetic build: phone authentication is disabled.');
        return false;
      }
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/phone/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.error || 'Unable to sign in with Kiribati phone number.');
          return false;
        }
        applyCustomAuthSession(data, 'phone');
        return true;
      } catch {
        setAuthError('Network error while signing in. Please try again.');
        return false;
      }
    },
    [applyCustomAuthSession]
  );

  const registerWithPhone = useCallback(
    async (params: PhoneRegisterParams): Promise<boolean> => {
      if (OFFLINE_SYNTHETIC) {
        setAuthError('Offline synthetic build: phone registration is disabled.');
        return false;
      }
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/phone/register', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.error || 'Unable to create Kiribati phone account.');
          return false;
        }
        applyCustomAuthSession(data, 'phone');
        return true;
      } catch {
        setAuthError('Network error while creating account. Please try again.');
        return false;
      }
    },
    [applyCustomAuthSession]
  );

  const findAccount = useCallback(async (query: string): Promise<FindAccountResult | null> => {
    if (OFFLINE_SYNTHETIC) {
      setAuthError('Offline synthetic build: account lookup is disabled.');
      return null;
    }
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/find-account', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Unable to look up account.');
        return null;
      }
      return data as FindAccountResult;
    } catch {
      setAuthError('Network error while searching for your account.');
      return null;
    }
  }, []);

  const signOut = useCallback(async () => {
    if (OFFLINE_SYNTHETIC) {
      setFirebaseUser(SYNTHETIC_USER);
      setProfile(SYNTHETIC_PROFILE);
      setDriverProfile(SYNTHETIC_DRIVER);
      setIsOwner(false);
      setAuthError(null);
      return;
    }
    if (driverProfile) {
      try {
        await authFetch('/api/driver/availability', {
          method: 'PATCH',
          body: JSON.stringify({ isOnline: false }),
        });
      } catch {
        // Server-side stale-location expiry remains the fallback if logout is offline.
      }
    }
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Ignore network errors during logout
    }
    customTokenRef.current = null;
    tokenRef.current = null;
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
    setFirebaseUser(null);
    setProfile(null);
    setDriverProfile(null);
    setIsOwner(false);
    setAuthError(null);
  }, [authFetch, driverProfile]);

  const deleteAccount = useCallback(
    async (confirmText: string): Promise<{ ok: boolean; error?: string }> => {
      if (OFFLINE_SYNTHETIC) {
        return { ok: false, error: 'Offline synthetic build: account deletion is disabled.' };
      }
      try {
        const res = await authFetch('/api/me', {
          method: 'DELETE',
          body: JSON.stringify({ confirmText }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            error: data.error || 'Unable to delete your account right now.',
          };
        }
        customTokenRef.current = null;
        tokenRef.current = null;
        if (auth.currentUser) {
          try {
            await firebaseSignOut(auth);
          } catch {
            // Ignore secondary sign-out error after server deletion
          }
        }
        setFirebaseUser(null);
        setProfile(null);
        setDriverProfile(null);
        setIsOwner(false);
        setAuthError(null);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'Network error while deleting account. Please check your connection and retry.',
        };
      }
    },
    [authFetch]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        driverProfile,
        isOwner,
        loading,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        signInWithPhone,
        registerWithPhone,
        findAccount,
        signOut,
        deleteAccount,
        authFetch,
        getAccessToken: getFreshToken,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
