import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  CreditCard,
  Download,
  FileText,
  Globe,
  LayoutDashboard,
  Loader2,
  LogOut,
  Map as MapIcon,
  MessageSquarePlus,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { LANGUAGE_LABELS } from '../i18n/translations.ts';
import {
  formatPhoneForCountry,
  getCountryFormatSpec,
  validatePhoneForCountry,
} from '../lib/countryFormats.ts';
import { copyTextSafely } from '../lib/publicUrl.ts';
import {
  CityConfig,
  CountryConfig,
  PassengerPaymentMethodRecord,
} from '../types/domain.ts';
import { AdminDashboard } from './AdminDashboard.tsx';
import { ArchitectureDocsView } from './ArchitectureDocsView.tsx';
import { LegalPageKind } from './LegalPages.tsx';
import { MobileAppQrCard } from './MobileAppQrCard.tsx';
import { UberCardModal } from './UberCardModal.tsx';

export type AccountSubView = 'overview' | 'admin' | 'docs';

interface AccountViewProps {
  subView: AccountSubView;
  onChangeSubView: (view: AccountSubView) => void;
  canAccessAdminAndDocs: boolean;
  countries: CountryConfig[];
  cities: CityConfig[];
  selectedCountry: CountryConfig;
  selectedCity: CityConfig;
  language: string;
  mapProvider: 'google' | 'osm_offline';
  lowBandwidth: boolean;
  hasGoogleKey: boolean;
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  onSelectCountry: (code: string) => void;
  onSelectCity: (cityId: number) => void;
  onSelectLanguage: (lang: string) => void;
  onToggleMapProvider: (provider: 'google' | 'osm_offline') => void;
  onToggleLowBandwidth: () => void;
  onTriggerInstall: () => void;
  onCatalogRefresh: () => void;
  onOpenLegal?: (kind: LegalPageKind) => void;
  autoOpenDeleteModal?: boolean;
  onConsumeAutoOpenDeleteModal?: () => void;
}

export function AccountView({
  subView,
  onChangeSubView,
  canAccessAdminAndDocs,
  countries,
  cities,
  selectedCountry,
  selectedCity,
  language,
  mapProvider,
  lowBandwidth,
  hasGoogleKey,
  isInstalled,
  onSelectCountry,
  onSelectCity,
  onSelectLanguage,
  onToggleMapProvider,
  onToggleLowBandwidth,
  onTriggerInstall,
  onCatalogRefresh,
  onOpenLegal,
  autoOpenDeleteModal,
  onConsumeAutoOpenDeleteModal,
}: AccountViewProps) {
  const { firebaseUser, profile, authFetch, refreshProfile, signOut, deleteAccount } = useAuth();

  const countryFormat = getCountryFormatSpec(selectedCountry.code);
  const emergencyDialNumber = selectedCountry.emergencyNumber || '192';
  const cityList = cities.filter((c) => c.countryCode === selectedCountry.code);

  // Phone verification state
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneSavedMsg, setPhoneSavedMsg] = useState<string | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);

  // Profile edit state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileNameInput, setProfileNameInput] = useState(profile?.fullName || '');
  const [profilePhoneInput, setProfilePhoneInput] = useState(profile?.phone || '');
  const [profileCityIdInput, setProfileCityIdInput] = useState(
    profile?.preferredCityId || selectedCity.id
  );
  const [profileAvatarInput, setProfileAvatarInput] = useState(profile?.avatarUrl || '');
  const [profileEditError, setProfileEditError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Payment methods state
  const [paymentMethods, setPaymentMethods] = useState<PassengerPaymentMethodRecord[]>([]);
  const [showLinkModal, setShowLinkModal] = useState(false);

  // Misc states
  const [copiedCode, setCopiedCode] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Trial Demo Feedback state
  const [fbRating, setFbRating] = useState<number>(5);
  const [fbTopic, setFbTopic] = useState<string>('Works Well');
  const [fbMessage, setFbMessage] = useState<string>('');
  const [fbSending, setFbSending] = useState<boolean>(false);
  const [fbSent, setFbSent] = useState<boolean>(false);
  const [fbError, setFbError] = useState<string | null>(null);

  // Permanent Account Deletion modal state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (autoOpenDeleteModal) {
      setShowDeleteModal(true);
      onConsumeAutoOpenDeleteModal?.();
    }
  }, [autoOpenDeleteModal, onConsumeAutoOpenDeleteModal]);

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (deleteConfirmInput.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE in all caps to confirm.');
      return;
    }
    setDeletingAccount(true);
    const result = await deleteAccount(deleteConfirmInput.trim().toUpperCase());
    setDeletingAccount(false);
    if (!result.ok) {
      setDeleteError(result.error || 'Unable to delete account right now.');
    }
  };

  useEffect(() => {
    if (profile?.phone) {
      setPhoneInput(profile.phone);
    }
  }, [profile?.phone]);

  const loadPaymentMethods = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const res = await authFetch('/api/passenger/payment-methods');
      if (res.ok) {
        const data = await res.json();
        setPaymentMethods(data.paymentMethods || []);
      }
    } catch {
      // Ignore transient error
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    void loadPaymentMethods();
  }, [loadPaymentMethods]);

  const handleSavePhone = async () => {
    setPhoneError(null);
    setPhoneSavedMsg(null);
    const check = validatePhoneForCountry(phoneInput, selectedCountry.code);
    if (!check.valid) {
      setPhoneError(check.error || 'Enter a valid phone number.');
      return;
    }
    setSavingPhone(true);
    try {
      const res = await authFetch('/api/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          phone: check.formatted,
          countryCode: selectedCountry.code,
        }),
      });
      if (res.ok) {
        setPhoneInput(check.formatted);
        setPhoneSavedMsg(`Saved verified mobile number: ${check.formatted}`);
        await refreshProfile();
      } else {
        const data = await res.json().catch(() => ({}));
        setPhoneError(data.error || 'Unable to save phone number.');
      }
    } catch {
      setPhoneError('Network error while saving phone number.');
    } finally {
      setSavingPhone(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileEditError(null);
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profileNameInput,
          phone: profilePhoneInput,
          preferredCityId: profileCityIdInput,
          avatarUrl: profileAvatarInput,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileEditError(data.error || 'Unable to save profile changes.');
        return;
      }
      await refreshProfile();
      onSelectCity(profileCityIdInput);
      setEditingProfile(false);
      setBannerMessage('Profile changes saved successfully.');
    } catch {
      setProfileEditError('Network error while saving profile changes. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleEditProfile = () => {
    setProfileNameInput(profile?.fullName || '');
    setProfilePhoneInput(profile?.phone || '');
    setProfileCityIdInput(profile?.preferredCityId || selectedCity.id);
    setProfileAvatarInput(profile?.avatarUrl || '');
    setProfileEditError(null);
    setEditingProfile(true);
  };

  const handleSetDefault = async (id: number) => {
    try {
      const res = await authFetch(`/api/passenger/payment-methods/${id}/default`, { method: 'PATCH' });
      if (res.ok) {
        await loadPaymentMethods();
        setBannerMessage('Updated default automatic payment card.');
      } else {
        const data = await res.json().catch(() => ({}));
        setBannerMessage(data.error || 'Unable to update default payment card.');
      }
    } catch {
      setBannerMessage('Network error updating default payment card.');
    }
  };

  const handleRemovePayment = async (id: number) => {
    try {
      const res = await authFetch(`/api/passenger/payment-methods/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await loadPaymentMethods();
        setBannerMessage('Removed payment card from wallet.');
      } else {
        const data = await res.json().catch(() => ({}));
        setBannerMessage(data.error || 'Unable to remove payment card.');
      }
    } catch {
      setBannerMessage('Network error removing payment card.');
    }
  };

  const handleLogSos = async () => {
    try {
      const res = await authFetch('/api/safety/incidents', {
        method: 'POST',
        body: JSON.stringify({
          countryCode: selectedCountry.code,
          severity: 'critical',
          category: 'sos',
          reporterRole: 'passenger',
          description: `Emergency SOS triggered from Account Safety Center (${selectedCity.name})`,
          lat: selectedCity.centerLat,
          lng: selectedCity.centerLng,
        }),
      });
      if (res.ok) {
        setSosSent(true);
        setBannerMessage(
          `Safety Desk alerted. For immediate response, call ${emergencyDialNumber}.`
        );
      } else {
        setBannerMessage(
          `Could not log online SOS alert. Please call ${emergencyDialNumber} directly.`
        );
      }
    } catch {
      setBannerMessage(`Unable to reach Safety Desk online. Call ${emergencyDialNumber} directly.`);
    }
  };

  const handleCopyReferral = async () => {
    const code = profile?.referralCode || 'TRW-KIRIBATI';
    const copied = await copyTextSafely(code);
    if (copied) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleSubmitTrialFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbError(null);
    if (fbMessage.trim().length < 4) {
      setFbError('Please write a short note about your experience or any issue found.');
      return;
    }
    setFbSending(true);
    try {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const deviceHint = /iPhone|iPad/i.test(ua)
        ? 'iPhone / iOS'
        : /Android/i.test(ua)
          ? 'Android'
          : 'Desktop';
      const res = await authFetch('/api/trial-feedback', {
        method: 'POST',
        body: JSON.stringify({
          rating: fbRating,
          topic: fbTopic,
          message: fbMessage.trim(),
          deviceHint,
        }),
      });
      if (res.ok) {
        setFbSent(true);
        setFbMessage('');
        setBannerMessage('Thank you! Your trial demo feedback was sent to the Tarawa Ride team.');
      } else {
        const data = await res.json().catch(() => ({}));
        setFbError(data.error || 'Unable to submit feedback right now.');
      }
    } catch {
      setFbError('Network error while submitting feedback.');
    } finally {
      setFbSending(false);
    }
  };

  // Owner / Admin nested views (strictly restricted to owner/admin)
  if (subView === 'admin' && canAccessAdminAndDocs) {
    return (
      <div className="space-y-4">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-5">
          <button
            type="button"
            onClick={() => onChangeSubView('overview')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Account</span>
          </button>
        </div>
        <AdminDashboard
          hasGoogleKey={hasGoogleKey}
          mapProvider={mapProvider}
          onCatalogRefresh={onCatalogRefresh}
        />
      </div>
    );
  }

  if (subView === 'docs' && canAccessAdminAndDocs) {
    return (
      <div className="space-y-4">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-5">
          <button
            type="button"
            onClick={() => onChangeSubView('overview')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Account</span>
          </button>
        </div>
        <ArchitectureDocsView />
      </div>
    );
  }

  const displayName = profile?.fullName || firebaseUser?.displayName || 'Tarawa Ride Member';
  const displayEmail =
    profile?.email && !profile.email.endsWith('@phone.tarawaride.ki')
      ? profile.email
      : firebaseUser?.email || null;
  const displayPhone = profile?.phone || firebaseUser?.phoneNumber || null;
  const authProviderLabel =
    firebaseUser?.authProvider === 'phone'
      ? 'Kiribati Phone (+686)'
      : firebaseUser?.authProvider === 'email'
      ? 'Email Account'
      : 'Gmail Account';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
      {/* Account Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-teal-700 text-white flex items-center justify-center text-lg font-extrabold shrink-0 overflow-hidden">
            {profile?.avatarUrl || firebaseUser?.photoURL ? (
              <img
                src={profile?.avatarUrl || firebaseUser?.photoURL || ''}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-6 h-6" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white font-display truncate">
              {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 truncate">
              {[displayEmail, displayPhone, authProviderLabel].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 self-start sm:self-auto">
          {!editingProfile && (
            <button
              type="button"
              onClick={handleEditProfile}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>Edit Profile</span>
            </button>
          )}
          <button
            type="button"
            onClick={signOut}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {editingProfile && (
        <section
          aria-labelledby="edit-profile-title"
          className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-900 space-y-4"
        >
          <div>
            <h2 id="edit-profile-title" className="text-base font-bold text-slate-950 dark:text-white">
              Edit Passenger Profile
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Update your contact details and preferred area. Your registered email stays read-only.
            </p>
          </div>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="profile-full-name" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full name
                </label>
                <input
                  id="profile-full-name"
                  type="text"
                  autoComplete="name"
                  maxLength={100}
                  required
                  value={profileNameInput}
                  onChange={(e) => setProfileNameInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-950 dark:text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="profile-email" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Registered email (read-only)
                </label>
                <input
                  id="profile-email"
                  type="text"
                  value={displayEmail || 'Not provided'}
                  readOnly
                  aria-readonly="true"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-500 dark:text-slate-400"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="profile-phone" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Phone number
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                  value={profilePhoneInput}
                  onChange={(e) => setProfilePhoneInput(e.target.value)}
                  placeholder={countryFormat.phoneExample}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-950 dark:text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="profile-preferred-city" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Preferred city
                </label>
                <select
                  id="profile-preferred-city"
                  value={profileCityIdInput}
                  onChange={(e) => setProfileCityIdInput(Number(e.target.value))}
                  required
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-950 dark:text-white"
                >
                  {cityList.filter((city) => city.isActive).map((city) => (
                    <option key={city.id} value={city.id}>{city.name}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="profile-avatar-url" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Profile picture URL
                </label>
                <input
                  id="profile-avatar-url"
                  type="text"
                  inputMode="url"
                  maxLength={2048}
                  value={profileAvatarInput}
                  onChange={(e) => setProfileAvatarInput(e.target.value)}
                  placeholder="https://example.com/your-photo.jpg"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-950 dark:text-white"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Use an HTTPS image URL. Leaving this blank uses your sign-in provider&apos;s picture, if available.
                </p>
              </div>
            </div>
            {profileEditError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {profileEditError}
              </p>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => {
                  setEditingProfile(false);
                  setProfileEditError(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingProfile ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </section>
      )}

      {bannerMessage && (
        <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between gap-3">
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Two-Column Organized Account Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Profile, Payment Wallet, Safety */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Profile & Contact */}
          <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Contact &amp; Referral
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {selectedCountry.name}
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="account-phone-input"
                  className="font-semibold text-slate-700 dark:text-slate-200"
                >
                  Verified Mobile Number
                </label>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Format: {countryFormat.phoneExample}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="account-phone-input"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneError(null);
                      setPhoneSavedMsg(null);
                      setPhoneInput(
                        e.target.value.trim()
                          ? formatPhoneForCountry(e.target.value, selectedCountry.code)
                          : ''
                      );
                    }}
                    placeholder={countryFormat.phoneExample}
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingPhone}
                  onClick={handleSavePhone}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-950 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {savingPhone ? 'Saving...' : 'Verify & Save'}
                </button>
              </div>
              {phoneError && <p className="text-xs font-medium text-red-600">{phoneError}</p>}
              {phoneSavedMsg && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {phoneSavedMsg}
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Invite Friends · Referral Code
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Share your code so both riders receive credit after their first trip.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {profile?.referralCode || 'TRW-KIRIBATI'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyReferral}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-teal-700 dark:text-teal-400 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* 2. Payment Wallet */}
          <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Payment Wallet</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Manage linked ANZ Pacific accounts and Visa or Mastercard cards.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLinkModal(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Card</span>
              </button>
            </div>

            {paymentMethods.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No payment card linked yet. Add a Visa, Mastercard, Amex, or ANZ Pacific card for
                automatic ride checkout.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {paymentMethods.map((pm) => (
                  <div
                    key={pm.id}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-950 dark:text-white truncate">
                        {pm.label}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {pm.holderName} · {pm.cardBrand}
                        {pm.expiry ? ` · Exp ${pm.expiry}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {pm.isDefault ? (
                        <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                          Default
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSetDefault(pm.id)}
                          className="min-h-[36px] px-2 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemovePayment(pm.id)}
                        aria-label="Remove payment method"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Safety & Emergency Center */}
          <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <span>Safety &amp; Emergency</span>
            </h2>

            <div className="p-4 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 space-y-3">
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-950 dark:text-white">
                  Police &amp; Emergency Help ({selectedCountry.name})
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selectedCountry.complianceNotes ||
                    'Direct emergency support for riders and drivers across South Tarawa.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`tel:${emergencyDialNumber}`}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>Call Police / Help {emergencyDialNumber}</span>
                </a>
                <button
                  type="button"
                  onClick={handleLogSos}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {sosSent ? 'Safety Desk Alerted' : 'Log SOS Alert'}
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/50 space-y-1.5">
              <p className="text-sm font-bold text-slate-950 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span>Child &amp; Youth Passenger Protection Policy</span>
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Young and minor passengers are strictly prohibited from riding alone and must be
                accompanied by an adult (18+) at pickup and throughout the trip.
              </p>
            </div>
          </section>

          {/* 3b. Trial Demo Feedback */}
          <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-2">
                  <MessageSquarePlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Trial Demo Feedback</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Testing Tarawa Ride? Share what worked well or report any bug before public launch.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitTrialFeedback} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => {
                        setFbRating(star);
                        setFbSent(false);
                      }}
                      aria-label={`Rate ${star} out of 5`}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= fbRating
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Feedback category"
                  value={fbTopic}
                  onChange={(e) => {
                    setFbTopic(e.target.value);
                    setFbSent(false);
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
                >
                  <option value="Works Well">Works Well</option>
                  <option value="Bug / Glitch">Bug / Glitch</option>
                  <option value="Ride / Driver Flow">Ride / Driver Flow</option>
                  <option value="Payment / Verification">Payment / Verification</option>
                  <option value="Map / GPS">Map / GPS</option>
                  <option value="Suggestion">Suggestion</option>
                </select>
              </div>

              <textarea
                rows={3}
                value={fbMessage}
                onChange={(e) => {
                  setFbError(null);
                  setFbSent(false);
                  setFbMessage(e.target.value);
                }}
                placeholder="Tell us what went smoothly or anything that felt confusing or broken..."
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />

              {fbError && <p className="text-xs font-medium text-red-600">{fbError}</p>}
              {fbSent && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Feedback recorded — thank you for helping test Tarawa Ride!
                </p>
              )}

              <button
                type="submit"
                disabled={fbSending}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{fbSending ? 'Sending...' : 'Send Trial Feedback'}</span>
              </button>
            </form>
          </section>
        </div>

        {/* RIGHT COLUMN: Preferences, Mobile Install, Owner Controls */}
        <div className="lg:col-span-5 space-y-6">
          {/* 4. App Preferences */}
          <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              App Preferences
            </h2>

            {/* Region & Language */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <span>Country / Region</span>
                </label>
                <div className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between">
                  <span>{selectedCountry.name} ({selectedCountry.currencyCode})</span>
                  <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400">KI · +686</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="acct-city"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Operating Area
                </label>
                <select
                  id="acct-city"
                  value={selectedCity.id}
                  onChange={(e) => onSelectCity(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
                >
                  {cityList.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="acct-language"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Language
              </label>
              <select
                id="acct-language"
                value={language === 'gil' ? 'gil' : 'en'}
                onChange={(e) => onSelectLanguage(e.target.value === 'gil' ? 'gil' : 'en')}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
              >
                {Object.entries(LANGUAGE_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {/* Map Engine & Low Bandwidth */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <MapIcon className="w-3.5 h-3.5 text-slate-400" />
                <span>Map Engine &amp; Data Saver</span>
              </p>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 gap-1">
                <button
                  type="button"
                  onClick={() => onToggleMapProvider('google')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mapProvider === 'google'
                      ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Google Maps
                </button>
                <button
                  type="button"
                  onClick={() => onToggleMapProvider('osm_offline')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mapProvider === 'osm_offline'
                      ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Offline Vector Map
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleLowBandwidth}
                className={`w-full min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                  lowBandwidth
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4" />
                  <span>Low-Bandwidth Island Mode</span>
                </span>
                <span>{lowBandwidth ? 'On' : 'Off'}</span>
              </button>
            </div>
          </section>

          {/* 5. Mobile App Install */}
          <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Install Mobile App
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add Tarawa Ride to your iPhone or Android home screen.
                </p>
              </div>
              {!isInstalled && (
                <button
                  type="button"
                  onClick={onTriggerInstall}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install</span>
                </button>
              )}
            </div>
            <MobileAppQrCard compact roleHint="passenger" />
          </section>

          {/* 6. Privacy, Legal & Account Deletion (Google Play & App Store compliance) */}
          <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Privacy, Legal &amp; Account Deletion
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review our policies or permanently remove your Tarawa Ride account and data.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href="/privacy"
                onClick={(e) => {
                  if (onOpenLegal) {
                    e.preventDefault();
                    onOpenLegal('privacy');
                  }
                }}
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-teal-600 text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Privacy Policy</span>
              </a>
              <a
                href="/terms"
                onClick={(e) => {
                  if (onOpenLegal) {
                    e.preventDefault();
                    onOpenLegal('terms');
                  }
                }}
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-teal-600 text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2 transition-colors"
              >
                <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Terms of Service</span>
              </a>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 p-3.5 space-y-2.5">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Delete Account Permanently</span>
                  </p>
                  <p className="text-[11px] text-rose-800/90 dark:text-rose-300/90 leading-relaxed">
                    Permanently erases your profile, login credentials, saved payment cards, driver
                    documents, rewards, and chat messages. Completed trip receipts are anonymized.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmInput('');
                    setDeleteError(null);
                    setShowDeleteModal(true);
                  }}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Account</span>
                </button>
              </div>
            </div>
          </section>

          {/* 7. Owner & Administrator Tools (HIDDEN for all regular users) */}
          {canAccessAdminAndDocs && (
            <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Owner &amp; Administrator Controls
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Visible only to the platform owner and administrators.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onChangeSubView('admin')}
                  className="min-h-[52px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-teal-600 text-left flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <LayoutDashboard className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-950 dark:text-white">
                      Admin Operations
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Fleet, ledger &amp; rules
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSubView('docs')}
                  className="min-h-[52px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-teal-600 text-left flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <BookOpen className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-950 dark:text-white">
                      System Architecture
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Platform specifications
                    </p>
                  </div>
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Uber-like Link Payment Card Modal */}
      <UberCardModal
        open={showLinkModal}
        onClose={() => setShowLinkModal(false)}
        defaultHolderName={profile?.fullName || ''}
        countryName={selectedCountry.name}
        onLinked={async (pm) => {
          await loadPaymentMethods();
          setBannerMessage(`Linked ${pm.label} to your Tarawa Ride payment wallet.`);
        }}
      />

      {/* Permanent Account Deletion Confirmation Modal */}
      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="delete-account-modal-title"
                    className="text-base font-bold text-slate-950 dark:text-white"
                  >
                    Delete Tarawa Ride Account?
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    This action is immediate and cannot be undone.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!deletingAccount) setShowDeleteModal(false);
                }}
                aria-label="Close delete account dialog"
                className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 leading-relaxed">
              <p className="font-semibold text-slate-900 dark:text-white">
                Deleting your account will immediately remove:
              </p>
              <ul className="list-disc list-inside space-y-1 text-[11px]">
                <li>Your profile, phone number, email, and sign-in credentials</li>
                <li>All linked payment cards and reward points</li>
                <li>Driver registration and uploaded verification documents</li>
                <li>Sent ride chat messages and open unaccepted ride requests</li>
              </ul>
            </div>

            <form onSubmit={handleConfirmDeleteAccount} className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="confirm-delete-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Type <span className="font-mono font-bold text-rose-700 dark:text-rose-400">DELETE</span> to confirm
                </label>
                <input
                  id="confirm-delete-input"
                  type="text"
                  autoComplete="off"
                  value={deleteConfirmInput}
                  onChange={(e) => {
                    setDeleteConfirmInput(e.target.value);
                    if (deleteError) setDeleteError(null);
                  }}
                  placeholder="DELETE"
                  disabled={deletingAccount}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {deleteError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-800 dark:text-rose-200"
                >
                  {deleteError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setShowDeleteModal(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    deletingAccount || deleteConfirmInput.trim().toUpperCase() !== 'DELETE'
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {deletingAccount ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Permanently</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
