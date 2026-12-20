import React, { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Landmark,
  Lock,
  Phone,
  Plus,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatPhoneForCountry,
  getCountryFormatSpec,
  validatePhoneForCountry,
} from '../lib/countryFormats.ts';
import {
  CountryConfig,
  CityConfig,
  PassengerComplianceStatus,
  PassengerPaymentMethodRecord,
} from '../types/domain.ts';
import { UberCardModal } from './UberCardModal.tsx';

interface PassengerVerificationGateProps {
  selectedCountry: CountryConfig;
  selectedCity: CityConfig;
  paymentMethods: PassengerPaymentMethodRecord[];
  compliance: PassengerComplianceStatus;
  onRefresh: () => Promise<void>;
}

export function PassengerVerificationGate({
  selectedCountry,
  selectedCity,
  paymentMethods,
  compliance,
  onRefresh,
}: PassengerVerificationGateProps) {
  const { profile, authFetch, refreshProfile } = useAuth();
  const countryFormat = getCountryFormatSpec(selectedCountry.code);

  const [fullName, setFullName] = useState(
    profile?.fullName && profile.fullName !== 'Traveler' ? profile.fullName : ''
  );
  const [phone, setPhone] = useState(
    profile?.phone ? formatPhoneForCountry(profile.phone, selectedCountry.code) : ''
  );

  React.useEffect(() => {
    if (profile?.fullName && profile.fullName !== 'Traveler' && !fullName) {
      setFullName(profile.fullName);
    }
    if (profile?.phone && !phone) {
      setPhone(formatPhoneForCountry(profile.phone, selectedCountry.code));
    }
  }, [profile?.fullName, profile?.phone, selectedCountry.code]);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [showCardModal, setShowCardModal] = useState(false);
  const [refusalBlocked, setRefusalBlocked] = useState(false);

  const profileComplete = compliance.hasFullName && compliance.hasVerifiedPhone;
  const cashAllowed = compliance.cashAllowed ?? selectedCountry.cashAllowed;
  const cardComplete = compliance.hasLinkedCard;
  const completedSteps = [profileComplete, cardComplete || cashAllowed].filter(Boolean).length;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileMsg(null);
    setRefusalBlocked(false);

    if (fullName.trim().length < 2) {
      setProfileError('Enter your full name.');
      return;
    }
    const phoneCheck = validatePhoneForCountry(phone, selectedCountry.code);
    if (!phoneCheck.valid) {
      setProfileError(
        phoneCheck.error || `Enter a valid ${selectedCountry.name} mobile number.`
      );
      return;
    }

    setProfileBusy(true);
    try {
      const res = await authFetch('/api/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phoneCheck.formatted,
          countryCode: selectedCountry.code,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.error || 'Could not save passenger profile.');
        return;
      }
      setPhone(phoneCheck.formatted);
      setProfileMsg(`Verified passenger contact saved (${phoneCheck.formatted}).`);
      await refreshProfile();
      await onRefresh();
    } catch {
      setProfileError('Network error while saving passenger details.');
    } finally {
      setProfileBusy(false);
    }
  };

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Quick Passenger Setup Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-950 text-white border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Passenger Setup Required · {completedSteps}/2 Completed</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight font-display">
              {cashAllowed
                ? 'Complete Your Passenger Profile to Ride'
                : 'Complete Your Passenger Profile & Payment Card to Ride'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              {cashAllowed
                ? `Add your contact details to book rides across ${selectedCity.name}. Cash (${selectedCountry.currencyCode}) is already ready — linking a payment card is optional.`
                : `Add your contact details and link an active payment card to book rides across ${selectedCity.name} with automatic checkout.`}
            </p>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <p className="text-3xl font-extrabold font-mono tabular-nums text-teal-400">
              {Math.round((completedSteps / 2) * 100)}%
            </p>
            <p className="text-[11px] text-slate-400">Setup Progress</p>
          </div>
        </div>

        {/* 2 Step Status Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
          <div
            className={`p-3 rounded-xl border flex items-center gap-2.5 ${
              profileComplete
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                profileComplete ? 'text-emerald-400' : 'text-slate-500'
              }`}
            />
            <span>1. Name &amp; {selectedCountry.name} Phone</span>
          </div>
          <div
            className={`p-3 rounded-xl border flex items-center gap-2.5 ${
              cardComplete || cashAllowed
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                cardComplete || cashAllowed ? 'text-emerald-400' : 'text-slate-500'
              }`}
            />
            <span>
              {cardComplete
                ? '2. Linked Payment Card'
                : cashAllowed
                  ? `2. Cash (${selectedCountry.currencyCode}) Ready · Optional Card`
                  : '2. Linked Payment Card'}
            </span>
          </div>
        </div>
      </div>

      {/* Explicit Refusal Block Alert */}
      {refusalBlocked && (
        <div
          role="alert"
          className="p-4 sm:p-5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 space-y-2"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h2 className="text-sm font-bold text-red-900 dark:text-red-200">
                Setup Needed — Ride Booking Cannot Continue Yet
              </h2>
              <p className="text-xs text-red-800 dark:text-red-300 leading-relaxed">
                Complete the items below so your driver can contact you and fares can be billed
                automatically:
              </p>
              <ul className="list-disc pl-5 text-xs text-red-800 dark:text-red-300 space-y-0.5">
                {compliance.missingRequirements.map((req) => (
                  <li key={req}>{req}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* STEP 1: PROFILE & KIRIBATI PHONE */}
      <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <User className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              Step 1 · Passenger Name &amp; Verified Mobile
            </h2>
          </div>
          <span
            className={`text-xs font-semibold ${
              profileComplete
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {profileComplete ? 'Completed' : 'Required'}
          </span>
        </div>

        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5 space-y-1">
            <label
              htmlFor="gate-passenger-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Full Name
            </label>
            <input
              id="gate-passenger-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter your full name"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-950 dark:text-white"
            />
          </div>

          <div className="sm:col-span-4 space-y-1">
            <label
              htmlFor="gate-passenger-phone"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Mobile ({selectedCountry.name} · {countryFormat.phoneExample})
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="gate-passenger-phone"
                required
                type="tel"
                value={phone}
                onChange={(e) => {
                  setProfileError(null);
                  setPhone(
                    e.target.value.trim()
                      ? formatPhoneForCountry(e.target.value, selectedCountry.code)
                      : ''
                  );
                }}
                placeholder={countryFormat.phoneExample}
                className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={profileBusy}
              className="w-full min-h-[44px] px-4 rounded-xl bg-slate-950 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {profileBusy ? 'Saving...' : 'Save Passenger Info'}
            </button>
          </div>
        </form>

        {profileError && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">{profileError}</p>
        )}
        {profileMsg && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{profileMsg}</p>
        )}
      </section>

      {/* STEP 2: LINK PAYMENT CARD (UBER-LIKE AUTO-PAY) */}
      <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CreditCard className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-1 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Step 2 · Link Payment Card (Automatic Ride Billing)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Fares are pre-authorized when you request a ride and charged automatically upon
                arrival. Cancelled rides release holds automatically.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCardModal(true)}
            className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{cardComplete ? 'Add Another Card' : 'Link Payment Card'}</span>
          </button>
        </div>

        {paymentMethods.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {paymentMethods.map((pm) => (
              <div
                key={pm.id}
                className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {pm.providerType === 'anz_pacific' ? (
                    <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  ) : (
                    <CreditCard className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-slate-950 dark:text-white truncate">{pm.label}</p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {pm.holderName}
                      {pm.expiry ? ` · Exp ${pm.expiry}` : ''}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                  {pm.isDefault ? 'Default · Auto-Pay' : 'Linked'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              {cashAllowed
                ? `Cash (${selectedCountry.currencyCode}) is enabled for ${selectedCity.name} rides. You can also link a Visa, Mastercard, Amex, or ANZ Pacific card anytime for automatic instant billing.`
                : 'No payment card linked yet. Add a Visa, Mastercard, Amex, or ANZ Pacific card to activate ride booking.'}
            </span>
          </div>
        )}
      </section>

      {/* Action Footer */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setRefusalBlocked(true)}
          className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-red-50 dark:hover:bg-red-950/30 hover:border-red-300 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 transition-colors cursor-pointer"
        >
          Skip Setup
        </button>

        <button
          type="button"
          disabled={!compliance.isReadyToRide}
          onClick={onRefresh}
          className="min-h-[46px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Lock className="w-4 h-4" />
          <span>
            {compliance.isReadyToRide
              ? 'Continue to Ride Booking'
              : cashAllowed
                ? 'Save Your Name & Mobile Number Above to Unlock Rides'
                : `Complete Both Steps to Unlock Rides (${completedSteps}/2)`}
          </span>
        </button>
      </div>

      <UberCardModal
        open={showCardModal}
        onClose={() => setShowCardModal(false)}
        defaultHolderName={fullName || profile?.fullName || ''}
        countryName={selectedCountry.name}
        onLinked={async () => {
          setRefusalBlocked(false);
          await onRefresh();
        }}
      />
    </div>
  );
}
