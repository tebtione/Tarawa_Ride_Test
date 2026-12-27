import type { CountryConfig, RideRecord } from '../types/domain.ts';

export interface FareRuleInput {
  baseFareUsd: number;
  perKmUsd: number;
  perMinUsd: number;
  bookingFeeUsd: number;
  serviceFeePct: number;
  commissionPct: number;
  minFareUsd: number;
  surgeMultiplier: number;
}

export interface FareBreakdown {
  distanceKm: number;
  durationMin: number;
  baseAndDistanceUsd: number;
  bookingFeeUsd: number;
  serviceFeeUsd: number;
  promoDiscountUsd: number;
  rewardDiscountUsd: number;
  grossFareUsd: number;
  paymentProcessingFeeUsd: number;
  commissionPct: number;
  commissionAmountUsd: number;
  driverEarningsUsd: number;
  netCompanyProfitUsd: number;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 1000) / 1000;
}

export function calculateFareBreakdown(params: {
  distanceKm: number;
  durationMin: number;
  rule: FareRuleInput;
  promoDiscountPct?: number;
  promoMaxDiscountUsd?: number;
  rewardDiscountUsd?: number;
  paymentMethod?: string;
  tipUsd?: number;
}): FareBreakdown {
  const {
    distanceKm,
    durationMin,
    rule,
    promoDiscountPct = 0,
    promoMaxDiscountUsd = 15,
    rewardDiscountUsd: requestedRewardDiscountUsd = 0,
    paymentMethod = 'card',
    tipUsd = 0,
  } = params;

  const rawRideFare =
    (rule.baseFareUsd +
      distanceKm * rule.perKmUsd +
      durationMin * rule.perMinUsd) *
    Math.max(1, rule.surgeMultiplier);

  const baseAndDistanceUsd = round2(Math.max(rule.minFareUsd, rawRideFare));
  const bookingFeeUsd = round2(rule.bookingFeeUsd);
  const serviceFeeUsd = round2((baseAndDistanceUsd * rule.serviceFeePct) / 100);

  const prePromoTotal = round2(baseAndDistanceUsd + bookingFeeUsd + serviceFeeUsd);
  const rawPromo =
    promoDiscountPct > 0 ? (prePromoTotal * promoDiscountPct) / 100 : 0;
  const promoDiscountUsd = round2(Math.min(rawPromo, promoMaxDiscountUsd));

  const afterPromo = round2(Math.max(1.0, prePromoTotal - promoDiscountUsd));
  const maxAllowedReward = round2(Math.max(0, afterPromo - 1.0));
  const rewardDiscountUsd = round2(
    Math.max(0, Math.min(requestedRewardDiscountUsd, maxAllowedReward))
  );

  const grossFareUsd = round2(Math.max(1.0, afterPromo - rewardDiscountUsd));

  const isCash = paymentMethod.toLowerCase().includes('cash');
  // Payment gateway processing cost: ~2.9% + $0.30 for cards/wallets, 0 for cash
  const paymentProcessingFeeUsd = isCash
    ? 0
    : round2((grossFareUsd + tipUsd) * 0.029 + 0.3);

  const commissionAmountUsd = round2(
    (baseAndDistanceUsd * rule.commissionPct) / 100
  );
  const driverEarningsUsd = round2(
    Math.max(0, baseAndDistanceUsd - commissionAmountUsd + tipUsd)
  );

  // Company Net Revenue before opex allocation = commission + bookingFee + serviceFee - processingFee - promoSubsidy - rewardSubsidy
  const netCompanyProfitUsd = round2(
    commissionAmountUsd +
      bookingFeeUsd +
      serviceFeeUsd -
      paymentProcessingFeeUsd -
      promoDiscountUsd -
      rewardDiscountUsd
  );

  return {
    distanceKm: round2(distanceKm),
    durationMin: Math.max(3, Math.round(durationMin)),
    baseAndDistanceUsd,
    bookingFeeUsd,
    serviceFeeUsd,
    promoDiscountUsd,
    rewardDiscountUsd,
    grossFareUsd,
    paymentProcessingFeeUsd,
    commissionPct: rule.commissionPct,
    commissionAmountUsd,
    driverEarningsUsd,
    netCompanyProfitUsd,
  };
}

export function formatMoney(
  amountUsd: number,
  currencyCode: string,
  currencySymbol: string,
  exchangeRateToUsd: number
): string {
  const local = amountUsd * exchangeRateToUsd;
  return `${currencySymbol}${local.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRideFare(
  ride: Pick<RideRecord, 'countryCode' | 'currencyCode' | 'exchangeRate' | 'grossFareUsd'>,
  countries: CountryConfig[],
  fallbackCountry: CountryConfig
): string {
  const rideCountry = countries.find(
    (country) => country.code === ride.countryCode && country.currencyCode === ride.currencyCode
  ) || countries.find((country) => country.currencyCode === ride.currencyCode);
  const currencyCode = ride.currencyCode || rideCountry?.currencyCode || fallbackCountry.currencyCode;
  const currencySymbol = rideCountry?.currencySymbol || (currencyCode === 'USD' ? '$' : currencyCode);
  const exchangeRate = Number.isFinite(ride.exchangeRate) && ride.exchangeRate > 0
    ? ride.exchangeRate
    : rideCountry?.exchangeRateToUsd || fallbackCountry.exchangeRateToUsd;

  return formatMoney(ride.grossFareUsd, currencyCode, currencySymbol, exchangeRate);
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}
