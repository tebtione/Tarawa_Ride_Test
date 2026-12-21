import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, Landmark, Lock, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  PassengerComplianceStatus,
  PassengerPaymentMethodRecord,
} from '../types/domain.ts';

interface UberCardModalProps {
  open: boolean;
  onClose: () => void;
  defaultHolderName?: string;
  countryName?: string;
  onLinked: (
    paymentMethod: PassengerPaymentMethodRecord,
    compliance?: PassengerComplianceStatus
  ) => void;
}

function isValidLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function isExpiryValid(expiry: string): boolean {
  const match = /^(\d{2})\/(\d{2})$/.exec(expiry.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

function detectBrand(digits: string, providerType: 'card' | 'anz_pacific'): string {
  if (providerType === 'anz_pacific') return 'ANZ Pacific';
  if (digits.startsWith('4')) return 'Visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) {
    return 'Mastercard';
  }
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

export function UberCardModal({
  open,
  onClose,
  defaultHolderName = '',
  countryName = 'Kiribati',
  onLinked,
}: UberCardModalProps) {
  const { authFetch } = useAuth();
  const [providerType, setProviderType] = useState<'card' | 'anz_pacific'>('card');
  const [holderName, setHolderName] = useState(defaultHolderName);

  useEffect(() => {
    if (open && defaultHolderName && !holderName) {
      setHolderName(defaultHolderName);
    }
  }, [open, defaultHolderName, holderName]);
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [nickname, setNickname] = useState('');
  const [makeDefault, setMakeDefault] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [secureCardEntryAvailable] = useState(false);

  const digits = useMemo(() => cardNumber.replace(/\D/g, ''), [cardNumber]);
  const brand = useMemo(() => detectBrand(digits, providerType), [digits, providerType]);
  const luhnValid = useMemo(
    () => (providerType === 'anz_pacific' ? digits.length >= 7 : isValidLuhn(digits)),
    [digits, providerType]
  );

  if (!open) return null;

  if (!secureCardEntryAvailable) {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Card payments unavailable"
      >
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-5 space-y-4 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-base font-bold text-slate-950 dark:text-white">Card payments unavailable</h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close payment notice"
              className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Secure provider-hosted card entry is not configured. This app will not collect card numbers or CVV.
          </p>
        </div>
      </div>
    );
  }

  const maskedPreview = (() => {
    if (!digits) return '•••• •••• •••• ••••';
    const padded = digits.padEnd(16, '•').slice(0, 16);
    return `${padded.slice(0, 4)} ${padded.slice(4, 8)} ${padded.slice(8, 12)} ${padded.slice(12, 16)}`;
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (holderName.trim().length < 2) {
      setErrorMsg('Enter the full name shown on your card or ANZ account.');
      return;
    }

    if (providerType === 'card') {
      if (!isValidLuhn(digits)) {
        setErrorMsg('Please enter a valid 13–19 digit Credit or Debit Card number.');
        return;
      }
      if (!isExpiryValid(expiry)) {
        setErrorMsg('Enter a valid, unexpired card expiry date (MM/YY).');
        return;
      }
      const cleanCvv = cvv.replace(/\D/g, '');
      if (cleanCvv.length < 3 || cleanCvv.length > 4) {
        setErrorMsg('Enter the 3 or 4 digit security code (CVV/CVC) on your card.');
        return;
      }
    } else {
      if (digits.length < 7 || digits.length > 19) {
        setErrorMsg('Enter a valid ANZ Pacific card or account number (7–19 digits).');
        return;
      }
      if (expiry.trim() && !isExpiryValid(expiry)) {
        setErrorMsg('Expiry must be a valid future date (MM/YY).');
        return;
      }
    }

    setBusy(true);
    try {
      const res = await authFetch('/api/passenger/payment-methods', {
        method: 'POST',
        body: JSON.stringify({
          providerType,
          holderName: holderName.trim(),
          accountOrCardNumber: digits,
          expiry: expiry.trim(),
          cvv: cvv.replace(/\D/g, ''),
          label: nickname.trim(),
          makeDefault,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not link card. Please check your details.');
        return;
      }

      setCardNumber('');
      setExpiry('');
      setCvv('');
      setNickname('');
      onLinked(data.paymentMethod, data.compliance);
      onClose();
    } catch {
      setErrorMsg('Network error while linking card. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Link payment card"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl my-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-950 dark:text-white">
              Add Payment Card
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Automatic fare authorization &amp; seamless checkout in {countryName}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card linking dialog"
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Uber-style Card Preview */}
        <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 text-white p-4 sm:p-5 space-y-4 border border-slate-800 shadow-inner">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-teal-300">
              Tarawa Ride Pay
            </span>
            <span className="text-xs font-mono font-bold tracking-wide text-white uppercase">
              {brand}
            </span>
          </div>
          <p className="font-mono text-base sm:text-lg tracking-[0.14em] tabular-nums text-slate-100">
            {maskedPreview}
          </p>
          <div className="flex items-end justify-between text-[11px]">
            <div className="min-w-0">
              <p className="text-slate-400 uppercase text-[10px]">Cardholder</p>
              <p className="font-semibold text-white truncate max-w-[180px]">
                {holderName.trim() || 'YOUR FULL NAME'}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-slate-400 uppercase text-[10px]">Expires</p>
              <p className="font-mono font-semibold text-white">{expiry || 'MM/YY'}</p>
            </div>
          </div>
        </div>

        {/* Provider Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => {
              setProviderType('card');
              setErrorMsg(null);
            }}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              providerType === 'card'
                ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Credit / Debit Card</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setProviderType('anz_pacific');
              setErrorMsg(null);
            }}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              providerType === 'anz_pacific'
                ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Landmark className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>ANZ Pacific</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-xs font-medium text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Inputs */}
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <label
              htmlFor="uber-card-holder"
              className="block font-semibold text-slate-700 dark:text-slate-200"
            >
              Cardholder Full Name
            </label>
            <input
              id="uber-card-holder"
              required
              autoComplete="cc-name"
              value={holderName}
              onChange={(e) => setHolderName(e.target.value)}
              placeholder="Full name as printed on card"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white text-sm"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="uber-card-number"
                className="font-semibold text-slate-700 dark:text-slate-200"
              >
                {providerType === 'anz_pacific'
                  ? 'ANZ Pacific Card or Account Number'
                  : 'Card Number (Visa / Mastercard / Amex)'}
              </label>
              {digits.length >= 13 && providerType === 'card' && (
                <span
                  className={`font-mono text-[11px] font-semibold inline-flex items-center gap-1 ${
                    luhnValid
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {luhnValid && <CheckCircle2 className="w-3 h-3" />}
                  {luhnValid ? `${brand} Verified` : 'Invalid card #'}
                </span>
              )}
            </div>
            <input
              id="uber-card-number"
              required
              inputMode="numeric"
              autoComplete="cc-number"
              value={cardNumber}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, '').slice(0, 19);
                const formatted = raw.replace(/(\d{4})(?=\d)/g, '$1 ');
                setCardNumber(formatted);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={
                providerType === 'anz_pacific'
                  ? '4532 8810 2201 4821'
                  : '4242 4242 4242 4242'
              }
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white font-mono text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="uber-card-expiry"
                className="block font-semibold text-slate-700 dark:text-slate-200"
              >
                {providerType === 'anz_pacific' ? 'Expiry (Optional)' : 'Expiry (MM/YY)'}
              </label>
              <input
                id="uber-card-expiry"
                required={providerType === 'card'}
                inputMode="numeric"
                autoComplete="cc-exp"
                value={expiry}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, '').slice(0, 4);
                  setExpiry(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
                }}
                placeholder="08/29"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white font-mono text-sm"
              />
            </div>

            {providerType === 'card' ? (
              <div className="space-y-1">
                <label
                  htmlFor="uber-card-cvv"
                  className="block font-semibold text-slate-700 dark:text-slate-200"
                >
                  Security Code (CVV)
                </label>
                <input
                  id="uber-card-cvv"
                  type="password"
                  required
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  maxLength={4}
                  value={cvv}
                  onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="123"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white font-mono text-sm"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <label
                  htmlFor="uber-card-nick"
                  className="block font-semibold text-slate-700 dark:text-slate-200"
                >
                  Label (Optional)
                </label>
                <input
                  id="uber-card-nick"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="ANZ Tarawa"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white text-sm"
                />
              </div>
            )}
          </div>

          <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={makeDefault}
              onChange={(e) => setMakeDefault(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Set as default automatic payment card for all rides</span>
          </label>
        </div>

        {/* PCI Safety Note */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
          <Lock className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
          <span>
            Encrypted checkout: only your card network, last 4 digits, and expiry are stored. Full
            card numbers and CVV are never saved.
          </span>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[46px] rounded-xl bg-slate-950 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>
            {busy
              ? 'Verifying & Linking Card...'
              : providerType === 'anz_pacific'
              ? 'Link ANZ Pacific Card'
              : 'Save & Link Payment Card'}
          </span>
        </button>
      </form>
    </div>
  );
}
