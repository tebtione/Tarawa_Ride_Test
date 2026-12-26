import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  Moon,
  Phone,
  Search,
  Share,
  ShieldCheck,
  Smartphone,
  Sun,
  UserSearch,
} from 'lucide-react';
import tarawaBeachImg from '../assets/images/tarawa_island_beach_1796804987135.jpg';
import { FindAccountResult } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { canAttemptAuthentication, offlineAuthMessage } from '../lib/offlineAuthPolicy.ts';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { formatPhoneForCountry, validatePhoneForCountry } from '../lib/countryFormats.ts';
import { LegalPageKind } from './LegalPages.tsx';

interface LoginGateProps {
  loading: boolean;
  authError: string | null;
  onClearError: () => void;
  onSignInWithGoogle: () => Promise<void>;
  onSignInWithEmail: (email: string, password: string) => Promise<boolean>;
  onRegisterWithEmail: (params: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<boolean>;
  onSignInWithPhone: (phone: string, password: string) => Promise<boolean>;
  onRegisterWithPhone: (params: {
    fullName: string;
    phone: string;
    password: string;
  }) => Promise<boolean>;
  onFindAccount: (query: string) => Promise<FindAccountResult | null>;
  onOpenLegal?: (kind: LegalPageKind) => void;
}

type AuthViewMode = 'choose' | 'phone' | 'email' | 'find';
type FormSubMode = 'signin' | 'register';

function GoogleGMark() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v2.98h3.88c2.27-2.09 3.54-5.17 3.54-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-2.98c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.07C3.24 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.3A7.22 7.22 0 0 1 4.89 12c0-.8.14-1.57.38-2.3V6.63H1.26A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.26 5.37l4.01-3.07z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.23 0 12 0 7.31 0 3.24 2.7 1.26 6.63l4.01 3.07C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

export function LoginGate({
  loading,
  authError,
  onClearError,
  onSignInWithGoogle,
  onSignInWithEmail,
  onRegisterWithEmail,
  onSignInWithPhone,
  onRegisterWithPhone,
  onFindAccount,
  onOpenLegal,
}: LoginGateProps) {
  const { theme, setTheme } = useTheme();
  const [view, setView] = useState<AuthViewMode>('choose');
  const [subMode, setSubMode] = useState<FormSubMode>('signin');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Kiribati Phone state
  const [phoneInput, setPhoneInput] = useState('+686 ');
  const [phoneName, setPhoneName] = useState('');
  const [phonePassword, setPhonePassword] = useState('');

  // Email state
  const [emailInput, setEmailInput] = useState('');
  const [emailName, setEmailName] = useState('');
  const [emailOptionalPhone, setEmailOptionalPhone] = useState('');
  const [emailPassword, setEmailPassword] = useState('');

  // Find my account state
  const [findQuery, setFindQuery] = useState('');
  const [findResult, setFindResult] = useState<FindAccountResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showIosInstallHelp, setShowIosInstallHelp] = useState(false);

  const { isIOS, isInstalled, isInstallable, isSafariOnIOS, install } = usePWAInstall();

  const displayedError = localError || authError;

  const switchView = (next: AuthViewMode, nextSubMode: FormSubMode = 'signin') => {
    onClearError();
    setLocalError(null);
    setShowPassword(false);
    setSubMode(nextSubMode);
    if (next !== 'find') {
      setFindResult(null);
    }
    setView(next);
  };

  const handleGoogleSignIn = async () => {
    if (busy || loading) return;
    onClearError();
    setLocalError(null);
    setBusy(true);
    try {
      await onSignInWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  const handleKiribatiPhoneChange = (raw: string) => {
    setLocalError(null);
    if (!raw.trim()) {
      setPhoneInput('');
      return;
    }
    setPhoneInput(formatPhoneForCountry(raw, 'KI'));
  };

  const handleOptionalKiribatiPhoneChange = (raw: string) => {
    setLocalError(null);
    if (!raw.trim()) {
      setEmailOptionalPhone('');
      return;
    }
    setEmailOptionalPhone(formatPhoneForCountry(raw, 'KI'));
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (typeof navigator !== 'undefined' && !canAttemptAuthentication(navigator.onLine)) {
      setLocalError(offlineAuthMessage('sign-in'));
      return;
    }
    if (busy) return;
    onClearError();
    setLocalError(null);

    const check = validatePhoneForCountry(phoneInput, 'KI');
    if (!check.valid) {
      setLocalError(check.error || 'Enter a valid Kiribati phone number (e.g. +686 7300 4120).');
      return;
    }

    if (subMode === 'register' && phoneName.trim().length < 2) {
      setLocalError('Please enter your full name.');
      return;
    }

    if (phonePassword.length < 6) {
      setLocalError('Please enter a passcode or password of at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (subMode === 'register') {
        await onRegisterWithPhone({
          fullName: phoneName.trim(),
          phone: check.formatted,
          password: phonePassword,
        });
      } else {
        await onSignInWithPhone(check.formatted, phonePassword);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (typeof navigator !== 'undefined' && !canAttemptAuthentication(navigator.onLine)) {
      setLocalError(offlineAuthMessage('register'));
      return;
    }
    if (busy) return;
    onClearError();
    setLocalError(null);

    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (subMode === 'register') {
      if (emailName.trim().length < 2) {
        setLocalError('Please enter your full name.');
        return;
      }
      if (emailPassword.length < 8) {
        setLocalError('Password must be at least 8 characters long.');
        return;
      }
      if (emailOptionalPhone.trim()) {
        const phoneCheck = validatePhoneForCountry(emailOptionalPhone, 'KI');
        if (!phoneCheck.valid) {
          setLocalError(phoneCheck.error || 'Invalid Kiribati mobile number.');
          return;
        }
      }
    } else if (!emailPassword) {
      setLocalError('Please enter your password.');
      return;
    }

    setBusy(true);
    try {
      if (subMode === 'register') {
        await onRegisterWithEmail({
          fullName: emailName.trim(),
          email: cleanEmail,
          password: emailPassword,
          phone: emailOptionalPhone.trim() || undefined,
        });
      } else {
        await onSignInWithEmail(cleanEmail, emailPassword);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (typeof navigator !== 'undefined' && !canAttemptAuthentication(navigator.onLine)) {
      setLocalError(offlineAuthMessage('find-account'));
      return;
    }
    if (busy) return;
    onClearError();
    setLocalError(null);
    setFindResult(null);

    const trimmed = findQuery.trim();
    if (!trimmed) {
      setLocalError('Enter your email address or Kiribati mobile number (e.g. +686 7300 4120).');
      return;
    }

    setBusy(true);
    try {
      const result = await onFindAccount(trimmed);
      if (result) {
        setFindResult(result);
      }
    } finally {
      setBusy(false);
    }
  };

  const phoneValidation = validatePhoneForCountry(phoneInput, 'KI');
  const queryLooksLikePhone =
    findQuery.trim().length > 0 && !findQuery.includes('@') && /[\d+]/.test(findQuery);

  return (
    <div className="min-h-screen min-h-[100dvh] w-full relative overflow-hidden flex items-center justify-center p-4 sm:p-6 bg-gradient-to-b from-sky-200 via-cyan-100 to-amber-100 dark:from-slate-950 dark:via-cyan-950 dark:to-slate-900">
      {/* Daytime / Nighttime quick switcher */}
      <div
        role="group"
        aria-label="Daytime and Nighttime mode"
        className="fixed top-4 right-4 z-20 inline-flex items-center p-1 rounded-xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-white/80 dark:border-slate-700 shadow-sm"
      >
        <button
          type="button"
          onClick={() => setTheme('light')}
          aria-pressed={theme === 'light'}
          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            theme === 'light'
              ? 'bg-white text-slate-950 shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <Sun className={`w-3.5 h-3.5 ${theme === 'light' ? 'text-amber-500' : ''}`} />
          <span>Daytime</span>
        </button>
        <button
          type="button"
          onClick={() => setTheme('dark')}
          aria-pressed={theme === 'dark'}
          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            theme === 'dark'
              ? 'bg-slate-950 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <Moon className={`w-3.5 h-3.5 ${theme === 'dark' ? 'text-teal-400' : ''}`} />
          <span>Nighttime</span>
        </button>
      </div>

      {/* Island beach photograph with one close-by coconut palm tree + animated rolling waves */}
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none"
        aria-hidden="true"
      >
        <img
          src={tarawaBeachImg}
          alt=""
          referrerPolicy="no-referrer"
          className="tarawa-beach-photo w-full h-full object-cover object-right sm:object-center"
        />

        {/* Soft daylight sun-glint / dark twilight lagoon atmospheric overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-sky-900/10 via-transparent to-cyan-950/20 dark:from-slate-950/75 dark:via-cyan-950/55 dark:to-slate-950/80" />

        {/* Subtle sunlit lagoon shimmer across mid-horizon water */}
        <div className="tarawa-water-shimmer absolute inset-x-0 top-[46%] h-24 bg-gradient-to-r from-transparent via-white/30 to-transparent dark:via-teal-200/15 blur-xl" />

        {/* Layer 1: Deeper rolling turquoise lagoon swell */}
        <svg
          className="tarawa-wave-layer tarawa-wave-back"
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
        >
          <path
            d="M0,72 C220,26 420,118 680,74 C940,30 1160,108 1440,62 L1440,160 L0,160 Z"
            className="fill-cyan-600/25 dark:fill-teal-700/30"
          />
          <path
            d="M0,74 C220,28 420,120 680,76 C940,32 1160,110 1440,64"
            fill="none"
            strokeWidth="3"
            className="stroke-white/40 dark:stroke-teal-200/25"
          />
        </svg>

        {/* Layer 2: Translucent shallow aqua wave rolling toward sand */}
        <svg
          className="tarawa-wave-layer tarawa-wave-mid"
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
        >
          <path
            d="M0,84 C260,126 520,34 800,82 C1060,124 1260,46 1440,86 L1440,160 L0,160 Z"
            className="fill-teal-400/28 dark:fill-cyan-800/35"
          />
          <path
            d="M0,84 C260,126 520,34 800,82 C1060,124 1260,46 1440,86"
            fill="none"
            strokeWidth="4"
            className="stroke-white/60 dark:stroke-cyan-200/35"
          />
        </svg>

        {/* Layer 3: Frothy white seafoam crest washing smoothly onto the sandy shore */}
        <svg
          className="tarawa-wave-layer tarawa-wave-foam"
          viewBox="0 0 1440 150"
          preserveAspectRatio="none"
        >
          <path
            d="M0,78 C180,44 360,104 580,72 C800,40 1040,106 1260,70 C1340,58 1400,66 1440,72 L1440,150 L0,150 Z"
            className="fill-white/40 dark:fill-cyan-200/18"
          />
          <path
            d="M0,78 C180,44 360,104 580,72 C800,40 1040,106 1260,70 C1340,58 1400,66 1440,72"
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            className="stroke-white/85 dark:stroke-cyan-100/45"
          />
        </svg>
      </div>

      {/* Centered Welcome & Sign-In Card */}
      <main className="relative z-10 w-full max-w-[416px] rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/85 dark:border-slate-700/75 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.34)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.82)] p-6 sm:p-8 space-y-5">
        {/* Header Branding */}
        <div className="text-center space-y-2.5">
          <div className="w-[72px] h-[72px] mx-auto rounded-2xl overflow-hidden shadow-md border border-slate-200/80 dark:border-slate-700 bg-white qr-white-surface">
            <img
              src="/assets/aistudio/Car_Ride_App_Icon_794b37ff.png"
              alt="Tarawa Ride"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="space-y-1">
            <h1 className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white font-display">
              Welcome to Tarawa Ride
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {view === 'choose' && 'Choose how you would like to sign in.'}
              {view === 'phone' && 'Sign in using your Kiribati mobile number (+686).'}
              {view === 'email' && 'Sign in or create an account with your email.'}
              {view === 'find' && 'Locate your account by email or Kiribati phone.'}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-6 flex flex-col items-center justify-center gap-2.5 text-slate-600 dark:text-slate-300">
            <Loader2 className="w-6 h-6 animate-spin text-teal-700 dark:text-teal-400" />
            <span className="text-xs font-medium">Checking your session...</span>
          </div>
        ) : (
          <>
            {/* MODE 1: MAIN LOGIN OPTIONS HUB */}
            {view === 'choose' && (
              <div className="space-y-3">
                {/* 1. Log in with Gmail */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-slate-950 hover:bg-slate-800 active:scale-[0.99] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-3 shadow-md transition-all disabled:opacity-65 cursor-pointer"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Signing in with Gmail...</span>
                    </>
                  ) : (
                    <>
                      <GoogleGMark />
                      <span className="whitespace-nowrap dark:text-black!">Sign in with Gmail</span>
                    </>
                  )}
                </button>

                <div className="flex items-center gap-3 py-0.5">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700/80" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    or continue with
                  </span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700/80" />
                </div>

                {/* 2. Log in with Kiribati Phone Number */}
                <button
                  type="button"
                  onClick={() => switchView('phone', 'signin')}
                  disabled={busy}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-between gap-2 shadow-sm transition-all disabled:opacity-65 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Phone className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">Phone Number</span>
                  </span>
                  <span className="text-xs font-mono font-semibold bg-white/20 px-2 py-0.5 rounded-md whitespace-nowrap">
                    KI +686
                  </span>
                </button>

                {/* 3. Log in with Email */}
                <button
                  type="button"
                  onClick={() => switchView('email', 'signin')}
                  disabled={busy}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-white hover:bg-slate-50 active:scale-[0.99] dark:bg-slate-800/90 dark:hover:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 font-semibold text-sm flex items-center justify-center gap-2.5 transition-all disabled:opacity-65 cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                  <span className="whitespace-nowrap">Log in with Email</span>
                </button>

                {/* 4. Find my account */}
                <button
                  type="button"
                  onClick={() => switchView('find')}
                  disabled={busy}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-teal-800 hover:text-teal-950 hover:bg-teal-50/80 dark:text-teal-300 dark:hover:text-teal-200 dark:hover:bg-teal-950/50 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <UserSearch className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">Find my account</span>
                </button>
              </div>
            )}

            {/* MODE 2: KIRIBATI PHONE LOGIN / REGISTER */}
            {view === 'phone' && (
              <form onSubmit={handlePhoneSubmit} className="space-y-4 text-left">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => switchView('choose')}
                    className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All sign-in options</span>
                  </button>
                  <span className="text-[11px] font-mono font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/70 border border-teal-200 dark:border-teal-800 px-2 py-0.5 rounded-md">
                    Kiribati +686
                  </span>
                </div>

                {/* Sign In / Create Account Switcher */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      onClearError();
                      setLocalError(null);
                      setSubMode('signin');
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      subMode === 'signin'
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearError();
                      setLocalError(null);
                      setSubMode('register');
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      subMode === 'register'
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {subMode === 'register' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="ki-phone-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Full Name
                    </label>
                    <input
                      id="ki-phone-name"
                      type="text"
                      value={phoneName}
                      onChange={(e) => setPhoneName(e.target.value)}
                      placeholder="e.g. Tebakaro Tione"
                      autoComplete="name"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="ki-phone-number"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Kiribati Mobile Number
                  </label>
                  <input
                    id="ki-phone-number"
                    type="tel"
                    inputMode="tel"
                    value={phoneInput}
                    onChange={(e) => handleKiribatiPhoneChange(e.target.value)}
                    placeholder="+686 7300 4120"
                    autoComplete="tel"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">
                      Format: +686 7300 4120 (5 or 8 local digits)
                    </span>
                    {phoneInput.trim().length > 5 && phoneValidation.valid && (
                      <span className="text-teal-700 dark:text-teal-400 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Valid
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ki-phone-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {subMode === 'register' ? 'Create Password / Passcode' : 'Password / Passcode'}
                  </label>
                  <div className="relative">
                    <input
                      id="ki-phone-password"
                      type={showPassword ? 'text' : 'password'}
                      value={phonePassword}
                      onChange={(e) => setPhonePassword(e.target.value)}
                      placeholder={subMode === 'register' ? 'At least 6 characters' : 'Enter password'}
                      autoComplete={subMode === 'register' ? 'new-password' : 'current-password'}
                      required
                      minLength={6}
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-65 cursor-pointer"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{subMode === 'register' ? 'Creating account...' : 'Signing in...'}</span>
                    </>
                  ) : (
                    <span>
                      {subMode === 'register' ? 'Create Kiribati Phone Account' : 'Sign in with Phone'}
                    </span>
                  )}
                </button>
              </form>
            )}

            {/* MODE 3: EMAIL LOGIN / REGISTER */}
            {view === 'email' && (
              <form onSubmit={handleEmailSubmit} className="space-y-4 text-left">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => switchView('choose')}
                    className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All sign-in options</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchView('find')}
                    className="text-xs font-semibold text-teal-700 hover:text-teal-900 dark:text-teal-400 cursor-pointer"
                  >
                    Find my account?
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      onClearError();
                      setLocalError(null);
                      setSubMode('signin');
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      subMode === 'signin'
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearError();
                      setLocalError(null);
                      setSubMode('register');
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      subMode === 'register'
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {subMode === 'register' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="email-full-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Full Name
                    </label>
                    <input
                      id="email-full-name"
                      type="text"
                      value={emailName}
                      onChange={(e) => setEmailName(e.target.value)}
                      placeholder="Your full name"
                      autoComplete="name"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Email Address
                  </label>
                  <input
                    id="login-email-input"
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                {subMode === 'register' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="email-optional-phone"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Kiribati Mobile Number <span className="text-slate-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="email-optional-phone"
                      type="tel"
                      inputMode="tel"
                      value={emailOptionalPhone}
                      onChange={(e) => handleOptionalKiribatiPhoneChange(e.target.value)}
                      placeholder="+686 7300 4120"
                      autoComplete="tel"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-email-password"
                      type={showPassword ? 'text' : 'password'}
                      value={emailPassword}
                      onChange={(e) => setEmailPassword(e.target.value)}
                      placeholder={subMode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                      autoComplete={subMode === 'register' ? 'new-password' : 'current-password'}
                      required
                      minLength={subMode === 'register' ? 8 : 1}
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-65 cursor-pointer"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{subMode === 'register' ? 'Creating account...' : 'Signing in...'}</span>
                    </>
                  ) : (
                    <span>{subMode === 'register' ? 'Create Email Account' : 'Sign in with Email'}</span>
                  )}
                </button>
              </form>
            )}

            {/* MODE 4: FIND MY ACCOUNT */}
            {view === 'find' && (
              <div className="space-y-4 text-left">
                <button
                  type="button"
                  onClick={() => switchView('choose')}
                  className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All sign-in options</span>
                </button>

                <form onSubmit={handleFindSubmit} className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="find-account-query"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Email or Kiribati Phone Number
                    </label>
                    <input
                      id="find-account-query"
                      type="text"
                      value={findQuery}
                      onChange={(e) => {
                        setLocalError(null);
                        onClearError();
                        setFindQuery(e.target.value);
                      }}
                      placeholder="you@example.com or +686 7300 4120"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    {queryLooksLikePhone && (
                      <p className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                        Kiribati format preview: {formatPhoneForCountry(findQuery, 'KI')}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-65 cursor-pointer"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Searching...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>Search Account</span>
                      </>
                    )}
                  </button>
                </form>

                {findResult && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70 p-4 space-y-3">
                    {findResult.found ? (
                      <>
                        <div className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                          <div className="space-y-1 min-w-0">
                            <p className="text-sm font-bold text-slate-950 dark:text-white">
                              Account found ({findResult.maskedName})
                            </p>
                            {findResult.maskedEmail && (
                              <p className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
                                Email: {findResult.maskedEmail}
                              </p>
                            )}
                            {findResult.maskedPhone && (
                              <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                                Phone: {findResult.maskedPhone}
                              </p>
                            )}
                            {findResult.hint && (
                              <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 leading-relaxed">
                                {findResult.hint}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          {findResult.signInMethods?.includes('gmail') && (
                            <button
                              type="button"
                              onClick={handleGoogleSignIn}
                              disabled={busy}
                              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <GoogleGMark />
                              <span>Continue with Gmail</span>
                            </button>
                          )}
                          {findResult.signInMethods?.includes('phone') && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!findQuery.includes('@')) {
                                  setPhoneInput(formatPhoneForCountry(findQuery, 'KI'));
                                }
                                switchView('phone', 'signin');
                              }}
                              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              <span>Sign in with Phone</span>
                            </button>
                          )}
                          {findResult.signInMethods?.includes('email') && (
                            <button
                              type="button"
                              onClick={() => {
                                if (findQuery.includes('@')) {
                                  setEmailInput(findQuery.trim());
                                }
                                switchView('email', 'signin');
                              }}
                              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>Sign in with Email</span>
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                          {findResult.message || 'No matching account was found.'}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => switchView('phone', 'register')}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Register +686
                          </button>
                          <button
                            type="button"
                            onClick={() => switchView('email', 'register')}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Register Email
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Shared Error Banner */}
            {displayedError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 text-left leading-relaxed"
              >
                {displayedError}
              </div>
            )}

            {/* Mobile / iPhone Home Screen Install Helper (visible immediately after scanning QR) */}
            {!isInstalled && (isIOS || isInstallable) && (
              <div className="pt-1 space-y-2">
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={() => {
                      void install();
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-950 border border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Install Tarawa Ride App</span>
                  </button>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowIosInstallHelp((prev) => !prev)}
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Smartphone className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                      <span>
                        {showIosInstallHelp
                          ? 'Hide iPhone Install Steps'
                          : 'Add Tarawa Ride to iPhone Home Screen'}
                      </span>
                    </button>

                    {showIosInstallHelp && (
                      <div className="rounded-xl bg-slate-50/95 dark:bg-slate-800/85 border border-slate-200 dark:border-slate-700 p-3 text-left space-y-2 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                        {!isSafariOnIOS && (
                          <p className="text-amber-800 dark:text-amber-300 font-medium">
                            For best results on iPhone, tap the browser menu and open this page in{' '}
                            <strong>Safari</strong>.
                          </p>
                        )}
                        <ol className="list-decimal list-inside space-y-1">
                          <li>
                            In <strong>Safari</strong>, tap the{' '}
                            <Share className="w-3 h-3 inline text-teal-700 dark:text-teal-400 -mt-0.5" />{' '}
                            <strong>Share</strong> button.
                          </li>
                          <li>
                            Scroll down and tap <strong>Add to Home Screen</strong> →{' '}
                            <strong>Add</strong>.
                          </li>
                        </ol>
                        <a
                          href="/api/public/ios-profile"
                          className="w-full min-h-[38px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Or Download iPhone App Profile</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Protected sign-in · South Tarawa, Kiribati</span>
              </div>
              <div className="flex items-center justify-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <a
                  href="/privacy"
                  onClick={(e) => {
                    if (onOpenLegal) {
                      e.preventDefault();
                      onOpenLegal('privacy');
                    }
                  }}
                  className="hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2 transition-colors"
                >
                  Privacy Policy
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/terms"
                  onClick={(e) => {
                    if (onOpenLegal) {
                      e.preventDefault();
                      onOpenLegal('terms');
                    }
                  }}
                  className="hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2 transition-colors"
                >
                  Terms of Service
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/delete-account"
                  onClick={(e) => {
                    if (onOpenLegal) {
                      e.preventDefault();
                      onOpenLegal('delete-account');
                    }
                  }}
                  className="hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2 transition-colors"
                >
                  Account Deletion
                </a>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
