import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Car,
  Clock,
  FileText,
  Gift,
  History,
  MapPin,
  Navigation,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { OfflineCancellationAuditDiagnostics } from './OfflineCancellationAuditDiagnostics.tsx';
import { formatMoney, formatRideFare } from '../lib/pricing.ts';
import {
  CountryConfig,
  RideCancellationAuditRecord,
  RewardsSummary,
  RideRecord,
} from '../types/domain.ts';

export type ActivitySubTab = 'trips' | 'rewards';

interface ActivityViewProps {
  activeTab: ActivitySubTab;
  onChangeTab: (tab: ActivitySubTab) => void;
  countries: CountryConfig[];
  selectedCountry: CountryConfig;
  wsEvents: { event: string; payload: unknown; timestamp: number } | null;
  onGoHome: (mode?: 'passenger' | 'driver') => void;
  onApplyRewardToHome: (points: number, usdValue: number) => void;
}

const PROGRESS_WIDTH_STEPS = [
  'w-[8%]',
  'w-[15%]',
  'w-[25%]',
  'w-[35%]',
  'w-[45%]',
  'w-[55%]',
  'w-[65%]',
  'w-[75%]',
  'w-[85%]',
  'w-[95%]',
  'w-full',
] as const;

const OFFLINE_SYNTHETIC_BUILD = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';

function getProgressWidthClass(pct: number): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const idx = Math.min(PROGRESS_WIDTH_STEPS.length - 1, Math.round(clamped / 10));
  return PROGRESS_WIDTH_STEPS[idx];
}

export function ActivityView({
  activeTab,
  onChangeTab,
  countries,
  selectedCountry,
  wsEvents,
  onGoHome,
  onApplyRewardToHome,
}: ActivityViewProps) {
  const { firebaseUser, authFetch } = useAuth();
  const [myRides, setMyRides] = useState<RideRecord[]>([]);
  const [cancellationEvents, setCancellationEvents] = useState<RideCancellationAuditRecord[]>([]);
  const [ridesLoading, setRidesLoading] = useState(true);
  const [rewards, setRewards] = useState<RewardsSummary | null>(null);
  const [rewardsLoading, setRewardsLoading] = useState(true);
  const [receiptRide, setReceiptRide] = useState<RideRecord | null>(null);
  const [ratingVal, setRatingVal] = useState(5);
  const [tipUsd, setTipUsd] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const cancellationEventsByRideId = new Map<number, RideCancellationAuditRecord>();
  for (const event of cancellationEvents) {
    cancellationEventsByRideId.set(event.rideId, event);
  }

  const loadRides = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const res = await authFetch('/api/passenger/rides');
      if (res.ok) {
        const data = await res.json();
        setMyRides(data.rides || []);
        setCancellationEvents(Array.isArray(data.cancellationEvents) ? data.cancellationEvents : []);
      }
    } catch {
      // Keep previous list on transient error
    } finally {
      setRidesLoading(false);
    }
  }, [firebaseUser, authFetch]);

  const loadRewards = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const res = await authFetch('/api/passenger/rewards');
      if (res.ok) {
        const data: RewardsSummary = await res.json();
        setRewards(data);
      }
    } catch {
      // Keep previous summary on transient error
    } finally {
      setRewardsLoading(false);
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    void loadRides();
    void loadRewards();
  }, [loadRides, loadRewards]);

  useEffect(() => {
    if (!wsEvents) return;
    if (
      wsEvents.event === 'ride:updated' ||
      wsEvents.event === 'ride:completed' ||
      wsEvents.event === 'ride:created'
    ) {
      void loadRides();
      void loadRewards();
    }
  }, [wsEvents, loadRides, loadRewards]);

  const activeRide = myRides.find((r) =>
    ['requested', 'accepted', 'arriving', 'in_progress'].includes(r.status)
  );
  const completedCount = myRides.filter((r) => r.status === 'completed').length;

  const handleSubmitRating = async () => {
    if (!receiptRide || submittingRating) return;
    setSubmittingRating(true);
    setRatingError(null);
    try {
      const res = await authFetch(`/api/rides/${receiptRide.id}/rate`, {
        method: 'POST',
        body: JSON.stringify({
          rating: ratingVal,
          tipUsd,
          reviewText: reviewText.trim(),
        }),
      });
      if (res.ok) {
        setStatusMessage(`Saved ${ratingVal}-star rating for trip ${receiptRide.rideCode}.`);
        setReceiptRide(null);
        setReviewText('');
        setTipUsd(0);
        await loadRides();
      } else {
        const data = await res.json().catch(() => ({}));
        setRatingError(data.error || 'Unable to save rating.');
      }
    } catch {
      setRatingError('Network error while saving rating.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const progressPct =
    rewards && rewards.nextTier
      ? Math.round(
          (rewards.lifetimeEarned / Math.max(1, rewards.lifetimeEarned + rewards.pointsToNextTier)) *
            100
        )
      : 100;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
      {/* Category Header & Sub-Navigation */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white font-display">
            Activity
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Review your past trips and receipts, rate drivers, and redeem Tarawa Ride Rewards points.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Activity sections"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 gap-1 self-start md:self-auto"
        >
          {(
            [
              ['trips', `Trips & Receipts (${myRides.length})`, History],
              ['rewards', rewards ? `Rewards · ${rewards.balance} pts` : 'Rewards', Award],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-label={label}
              aria-selected={activeTab === key}
              onClick={() => onChangeTab(key)}
              className={`min-h-[42px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === key
                  ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{label}</span>
              <span className="sm:hidden">{key === 'trips' ? 'Trips' : 'Rewards'}</span>
            </button>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between gap-3">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {OFFLINE_SYNTHETIC_BUILD && <OfflineCancellationAuditDiagnostics />}

      {/* TAB 1: TRIPS & RECEIPTS */}
      {activeTab === 'trips' && (
        <div className="space-y-6">
          {/* Quick Summary Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Trips</p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {myRides.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {completedCount} completed · {activeRide ? '1 live now' : 'None active'}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">Rewards Balance</p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {(rewards?.balance ?? 0).toLocaleString()} pts
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Worth{' '}
                {formatMoney(
                  (rewards?.balance ?? 0) / 100,
                  selectedCountry.currencyCode,
                  selectedCountry.currencySymbol,
                  selectedCountry.exchangeRateToUsd
                )}{' '}
                in fare credit
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Quick Launch</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                  Jump straight to Passenger or Driver on Home
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onGoHome('passenger')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Book Ride</span>
                </button>
                <button
                  type="button"
                  onClick={() => onGoHome('driver')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Car className="w-3.5 h-3.5" />
                  <span>Driver Mode</span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Live Trip Banner */}
          {activeRide && (
            <div className="p-5 rounded-2xl bg-slate-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-mono text-teal-400">
                  Live Trip · {activeRide.rideCode} · {activeRide.status.replace('_', ' ')}
                </p>
                <h2 className="text-lg font-bold truncate">
                  {activeRide.pickupAddress} → {activeRide.dropoffAddress}
                </h2>
                <p className="text-xs text-slate-300">
                  {activeRide.driverName
                    ? `Driver: ${activeRide.driverName}`
                    : 'Matching you with the closest verified driver'}
                  {activeRide.pickupPin ? ` · Pickup PIN: ${activeRide.pickupPin}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onGoHome('passenger')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
              >
                <span>Track Live on Home</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Trip History List */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Past Trips &amp; Receipts
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {myRides.length} {myRides.length === 1 ? 'trip' : 'trips'}
              </span>
            </div>

            {ridesLoading ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading your trips...
              </div>
            ) : myRides.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Clock className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No rides recorded yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Your completed rides, receipts, and driver ratings will appear here after your first booking.
                </p>
                <button
                  type="button"
                  onClick={() => onGoHome('passenger')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Book Your First Ride</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {myRides.map((r) => (
                  <div
                    key={r.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {r.rideCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{r.status.replace('_', ' ')}</span>
                        {r.paymentStatus === 'simulated' && (
                          <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                            SIMULATED · NOT PAID
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(
                            cancellationEventsByRideId.get(r.id)?.occurredAt ??
                              r.cancelledAt ??
                              r.createdAt
                          ).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {cancellationEventsByRideId.get(r.id) && (
                          <span className="sr-only">
                            Synthetic cancellation event{' '}
                            {cancellationEventsByRideId.get(r.id)?.eventId}.
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                        {r.dropoffAddress}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 shrink-0 text-teal-600" />
                        <span>From {r.pickupAddress}</span>
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <div className="text-left sm:text-right">
                        <p className="text-base font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                          {formatRideFare(r, countries, selectedCountry)}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          ${r.grossFareUsd.toFixed(2)} USD · {r.distanceKm} km
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setReceiptRide(r);
                          setRatingVal(r.driverRating || 5);
                          setTipUsd(0);
                          setReviewText(r.reviewText || '');
                          setRatingError(null);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-teal-700 dark:text-teal-300 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>
                          {r.status === 'completed' && r.driverRating == null
                            ? 'Receipt & Rate'
                            : 'View Receipt'}
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: TARAWA RIDE REWARDS */}
      {activeTab === 'rewards' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-5">
            {/* Balance Hero Card */}
            <div className="p-6 rounded-2xl bg-slate-950 text-white space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-amber-400">
                    Tarawa Ride Rewards · {rewards?.tier || 'Island Bronze'}
                  </p>
                  <p className="text-4xl font-extrabold font-mono tabular-nums mt-1">
                    {(rewards?.balance ?? 0).toLocaleString()}{' '}
                    <span className="text-base font-semibold text-slate-300">pts</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-mono font-semibold text-teal-300">
                    {rewards?.multiplier.toFixed(2) || '1.00'}x Earn Rate
                  </p>
                  <p className="text-xs text-slate-300 font-mono tabular-nums mt-1">
                    Worth{' '}
                    {formatMoney(
                      (rewards?.balance ?? 0) / 100,
                      selectedCountry.currencyCode,
                      selectedCountry.currencySymbol,
                      selectedCountry.exchangeRateToUsd
                    )}
                  </p>
                </div>
              </div>

              {rewards?.nextTier ? (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Progress to {rewards.nextTier}</span>
                    <span className="font-mono tabular-nums">
                      {rewards.pointsToNextTier.toLocaleString()} pts to go
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full bg-amber-400 rounded-full transition-all ${getProgressWidthClass(
                        progressPct
                      )}`}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-amber-300 font-medium">
                  Top Tier Unlocked — You earn 2.0x points on every Tarawa Ride trip.
                </p>
              )}
            </div>

            {/* Redeem Fare Vouchers */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-950 dark:text-white flex items-center gap-2">
                  <Gift className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Redeem Fare Vouchers</span>
                </h2>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  100 pts = $1.00
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { pts: 100, usd: 1, label: 'Quick Hop' },
                  { pts: 250, usd: 2.5, label: 'Island Saver' },
                  { pts: 500, usd: 5, label: 'Lagoon Pass' },
                  { pts: 1000, usd: 10, label: 'VIP Ride Credit' },
                ].map((voucher) => {
                  const canAfford = (rewards?.balance ?? 0) >= voucher.pts;
                  return (
                    <button
                      key={voucher.pts}
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onApplyRewardToHome(voucher.pts, voucher.usd)}
                      className="min-h-[72px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-teal-600 hover:bg-teal-50/40 dark:hover:bg-teal-950/40 disabled:opacity-45 text-left space-y-1 transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-bold text-slate-950 dark:text-white font-mono tabular-nums">
                          −
                          {formatMoney(
                            voucher.usd,
                            selectedCountry.currencyCode,
                            selectedCountry.currencySymbol,
                            selectedCountry.exchangeRateToUsd
                          )}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-400">
                          {voucher.pts} pts
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{voucher.label}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Points Ledger */}
          <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Points Activity Ledger
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Lifetime: {(rewards?.lifetimeEarned ?? 0).toLocaleString()} pts
              </span>
            </div>

            {rewardsLoading ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading rewards history...
              </div>
            ) : !rewards || rewards.transactions.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No points activity yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Earn 10 points per $1 USD on every Tarawa Ride trip.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
                {rewards.transactions.map((txn) => (
                  <div
                    key={txn.id}
                    className="px-5 py-3.5 flex items-start justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-white leading-snug">
                        {txn.description}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                        {new Date(txn.createdAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-bold tabular-nums shrink-0 ${
                        txn.pointsDelta >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {txn.pointsDelta >= 0 ? `+${txn.pointsDelta}` : txn.pointsDelta} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Trip Receipt & Rating Modal */}
      {receiptRide && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {receiptRide.rideCode}
                </p>
                <h3 className="text-lg font-bold text-slate-950 dark:text-white">
                  Trip Receipt &amp; Rating
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptRide(null)}
                aria-label="Close receipt"
                className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
              {receiptRide.paymentStatus === 'simulated' && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                  Development test receipt only. No payment was made and no driver wallet credit was created.
                </p>
              )}
              <p>From: {receiptRide.pickupAddress}</p>
              <p>To: {receiptRide.dropoffAddress}</p>
              <p className="font-mono tabular-nums">
                Distance: {receiptRide.distanceKm} km · Duration: {receiptRide.durationMin} min ·{' '}
                {receiptRide.paymentStatus === 'simulated' ? 'Simulated via' : 'Paid via'}{' '}
                {receiptRide.paymentMethod}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-900 dark:text-white">
                <span>
                  {receiptRide.paymentStatus === 'simulated'
                    ? 'Simulated Fare (USD)'
                    : 'Total Charged (USD)'}
                </span>
                <span className="font-mono font-bold tabular-nums">
                  ${receiptRide.grossFareUsd.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Booking &amp; Service Fees</span>
                <span className="font-mono tabular-nums">
                  ${(receiptRide.bookingFeeUsd + receiptRide.serviceFeeUsd).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Tip Included</span>
                <span className="font-mono tabular-nums">${receiptRide.tipUsd.toFixed(2)}</span>
              </div>
              {Number(receiptRide.rewardDiscountUsd || 0) > 0 && (
                <div className="flex justify-between text-amber-700 dark:text-amber-400 font-medium">
                  <span>Rewards Redeemed ({receiptRide.pointsRedeemed} pts)</span>
                  <span className="font-mono tabular-nums">
                    −${Number(receiptRide.rewardDiscountUsd).toFixed(2)}
                  </span>
                </div>
              )}
              {Number(receiptRide.pointsEarned || 0) > 0 && (
                <div className="flex justify-between text-teal-700 dark:text-teal-400 font-semibold pt-1.5 border-t border-slate-200 dark:border-slate-700">
                  <span>Rewards Earned</span>
                  <span className="font-mono tabular-nums">+{receiptRide.pointsEarned} pts</span>
                </div>
              )}
            </div>

            {receiptRide.driverRating != null ? (
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1 text-xs">
                <p className="font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                  <span>You rated this trip {receiptRide.driverRating} / 5</span>
                </p>
                {receiptRide.reviewText && (
                  <p className="text-emerald-800 dark:text-emerald-300">
                    &ldquo;{receiptRide.reviewText}&rdquo;
                  </p>
                )}
              </div>
            ) : receiptRide.status !== 'completed' ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Driver rating and tipping become available once this trip is completed.
              </p>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Rate Driver
                  </span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRatingVal(n)}
                        aria-label={`Rate ${n} stars`}
                        className={`p-1.5 cursor-pointer ${
                          n <= ratingVal ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      >
                        <Star className="w-5 h-5 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Add Tip (USD):
                  </span>
                  {[0, 2, 5, 10].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTipUsd(amt)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-mono border cursor-pointer ${
                        tipUsd === amt
                          ? 'bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>

                <input
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Optional trip review..."
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />

                {ratingError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {ratingError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={submittingRating}
                  onClick={handleSubmitRating}
                  className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {submittingRating ? 'Saving Rating...' : 'Save Rating & Tip'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
