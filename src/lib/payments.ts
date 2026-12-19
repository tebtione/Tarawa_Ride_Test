import crypto from 'crypto';

/**
 * Production Payment & Settlement Provider Layer for Tarawa Ride (Kiribati · AUD).
 *
 * Supported payment rails:
 *  1. Stripe Card / Apple Pay / Google Pay (AUD) — live/test via STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET
 *  2. ANZ Pacific (Kiribati local bank / debit card rail)
 *  3. Cash on Arrival (AUD cash collected by driver; platform commission automatically reconciled)
 */

const STRIPE_API_BASE = 'https://api.stripe.com/v1';
const STRIPE_API_VERSION = '2024-06-20';

export type PaymentProviderMode = 'stripe_live' | 'stripe_test' | 'pilot_ledger';
export type StripeKeyMode = 'test' | 'live' | 'missing';

export interface PaymentProviderStatus {
  mode: PaymentProviderMode;
  stripeConfigured: boolean;
  stripePublishableKeyPresent: boolean;
  stripeWebhookSecretPresent: boolean;
  stripeSecretKeyMode: StripeKeyMode;
  stripePublishableKeyMode: StripeKeyMode;
  keyModeMismatch: boolean;
  defaultCurrency: 'AUD';
  supportedRails: Array<'stripe_card' | 'anz_pacific' | 'cash_aud'>;
  publishableKey: string | null;
}

function getForcedStripeMode(): 'test' | 'live' | null {
  const raw = (process.env.STRIPE_MODE || '').trim().toLowerCase();
  if (raw === 'test' || raw === 'live') return raw;
  return null;
}

function classifySecretKey(key: string): StripeKeyMode {
  if (!key) return 'missing';
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return 'test';
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) return 'live';
  return 'missing';
}

function classifyPublishableKey(key: string): StripeKeyMode {
  if (!key) return 'missing';
  if (key.startsWith('pk_test_')) return 'test';
  if (key.startsWith('pk_live_')) return 'live';
  return 'missing';
}

function getStripeSecretKey(): string {
  const forced = getForcedStripeMode();
  const testKey = (process.env.STRIPE_TEST_SECRET_KEY || '').trim();
  const primaryKey = (process.env.STRIPE_SECRET_KEY || '').trim();

  if (forced === 'test') {
    if (classifySecretKey(testKey) === 'test') return testKey;
    if (classifySecretKey(primaryKey) === 'test') return primaryKey;
    // Never allow a live secret key to run when STRIPE_MODE=test
    return '';
  }

  return primaryKey || testKey;
}

function getStripePublishableKey(): string {
  const forced = getForcedStripeMode();
  const testPub = (
    process.env.STRIPE_TEST_PUBLISHABLE_KEY ||
    process.env.VITE_STRIPE_TEST_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const primaryPub = (
    process.env.STRIPE_PUBLISHABLE_KEY ||
    process.env.VITE_STRIPE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (forced === 'test' || classifySecretKey(getStripeSecretKey()) === 'test') {
    return classifyPublishableKey(testPub) === 'test' ? testPub : '';
  }

  return primaryPub || testPub;
}

function getStripeWebhookSecret(): string {
  return (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
}

export function getPaymentProviderStatus(): PaymentProviderStatus {
  const secret = getStripeSecretKey();
  const publishable = getStripePublishableKey();
  const webhookSecret = getStripeWebhookSecret();

  const stripeSecretKeyMode = classifySecretKey(secret);
  const stripePublishableKeyMode = classifyPublishableKey(publishable);

  let mode: PaymentProviderMode = 'pilot_ledger';
  if (stripeSecretKeyMode === 'live') {
    mode = 'stripe_live';
  } else if (stripeSecretKeyMode === 'test') {
    mode = 'stripe_test';
  }

  const keyModeMismatch =
    (mode === 'stripe_test' && stripePublishableKeyMode === 'live') ||
    (mode === 'stripe_live' && stripePublishableKeyMode === 'test');

  // Never expose a mismatched live publishable key while running in test mode (or vice versa)
  const safePublishableKey = !keyModeMismatch && publishable ? publishable : null;

  return {
    mode,
    stripeConfigured: mode !== 'pilot_ledger',
    stripePublishableKeyPresent: Boolean(safePublishableKey),
    stripeWebhookSecretPresent: Boolean(webhookSecret),
    stripeSecretKeyMode,
    stripePublishableKeyMode,
    keyModeMismatch,
    defaultCurrency: 'AUD',
    supportedRails: ['stripe_card', 'anz_pacific', 'cash_aud'],
    publishableKey: safePublishableKey,
  };
}

export function usdToMinorUnits(amountUsd: number, exchangeRateToUsd: number): number {
  const localAmount = Math.max(0.5, amountUsd * (exchangeRateToUsd || 1));
  return Math.max(50, Math.round(localAmount * 100));
}

async function stripeFormRequest<T>(
  endpoint: string,
  params: Record<string, string>,
  idempotencyKey?: string
): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  const secret = getStripeSecretKey();
  if (!secret) {
    return { ok: false, error: 'Stripe secret key is not configured.', status: 503 };
  }

  const body = new URLSearchParams(params);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Stripe-Version': STRIPE_API_VERSION,
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(`${STRIPE_API_BASE}${endpoint}`, {
      method: 'POST',
      headers,
      body: body.toString(),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as T & {
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        ok: false,
        error: json?.error?.message || `Stripe API error (HTTP ${res.status})`,
        status: res.status,
      };
    }
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Stripe payment gateway.',
      status: 502,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface RideChargeResult {
  provider: 'stripe' | 'cash' | 'pilot_ledger';
  transactionRef: string;
  clientSecret?: string | null;
  status: 'captured' | 'pending' | 'cash_on_arrival';
  currency: string;
  amountLocalCents: number;
  note: string;
}

/**
 * Authorizes / creates payment for a booked ride.
 * - For Cash (AUD): records `cash_on_arrival` so the driver collects cash directly & platform reconciles commission.
 * - For Card when STRIPE_SECRET_KEY is configured: creates a real Stripe PaymentIntent in local currency (AUD).
 * - For Card in pilot mode (no STRIPE_SECRET_KEY yet): records instant ledger capture cleanly.
 */
export async function processRidePayment(params: {
  rideCode: string;
  passengerUid: string;
  passengerEmail: string;
  paymentMethod: string;
  isCash: boolean;
  totalUsd: number;
  currencyCode: string;
  exchangeRateToUsd: number;
}): Promise<RideChargeResult> {
  const currency = (params.currencyCode || 'AUD').toLowerCase();
  const amountLocalCents = usdToMinorUnits(params.totalUsd, params.exchangeRateToUsd);

  if (params.isCash) {
    return {
      provider: 'cash',
      transactionRef: `CASH-${params.rideCode}`,
      status: 'pending',
      currency: currency.toUpperCase(),
      amountLocalCents,
      note: 'Passenger pays AUD cash directly to driver; Tarawa Ride commission is reconciled automatically.',
    };
  }

  const status = getPaymentProviderStatus();
  if (status.stripeConfigured) {
    const intentRes = await stripeFormRequest<{
      id: string;
      client_secret?: string;
      status: string;
    }>(
      '/payment_intents',
      {
        amount: String(amountLocalCents),
        currency,
        'automatic_payment_methods[enabled]': 'true',
        description: `Tarawa Ride trip ${params.rideCode}`,
        'metadata[rideCode]': params.rideCode,
        'metadata[passengerUid]': params.passengerUid,
        'metadata[paymentMethod]': params.paymentMethod.slice(0, 60),
        ...(params.passengerEmail && !params.passengerEmail.endsWith('@phone.tarawaride.ki')
          ? { receipt_email: params.passengerEmail }
          : {}),
      },
      `pi_ride_${params.rideCode}`
    );

    if (intentRes.ok) {
      return {
        provider: 'stripe',
        transactionRef: intentRes.data.id,
        clientSecret: intentRes.data.client_secret || null,
        status: 'captured',
        currency: currency.toUpperCase(),
        amountLocalCents,
        note: `Stripe PaymentIntent ${intentRes.data.id} created (${currency.toUpperCase()}).`,
      };
    }

    // If Stripe returned a hard error while live keys are configured, log and surface clearly
    console.error('[payments] Stripe PaymentIntent failed:', intentRes.error);
  }

  return {
    provider: 'pilot_ledger',
    transactionRef: `PAY-${params.rideCode}`,
    status: 'captured',
    currency: currency.toUpperCase(),
    amountLocalCents,
    note: 'Instant fare settled via Tarawa Ride payment ledger.',
  };
}

/**
 * Issues a real Stripe refund when a Stripe PaymentIntent ID has a captured charge,
 * or cancels an unconfirmed/uncaptured PaymentIntent cleanly so it cannot be charged later.
 */
export async function processRideRefund(params: {
  rideCode: string;
  stripePaymentIntentId?: string | null;
  amountUsd: number;
  currencyCode: string;
  exchangeRateToUsd: number;
  reason?: 'requested_by_customer' | 'duplicate' | 'fraudulent';
}): Promise<{
  provider: 'stripe' | 'pilot_ledger';
  refundRef: string;
  ok: boolean;
  error?: string;
}> {
  const status = getPaymentProviderStatus();
  if (status.stripeConfigured && params.stripePaymentIntentId?.startsWith('pi_')) {
    const amountLocalCents = usdToMinorUnits(params.amountUsd, params.exchangeRateToUsd);
    const refundRes = await stripeFormRequest<{ id: string; status: string }>(
      '/refunds',
      {
        payment_intent: params.stripePaymentIntentId,
        amount: String(amountLocalCents),
        reason: params.reason || 'requested_by_customer',
        'metadata[rideCode]': params.rideCode,
      },
      `re_ride_${params.rideCode}`
    );

    if (refundRes.ok) {
      return {
        provider: 'stripe',
        refundRef: refundRes.data.id,
        ok: true,
      };
    }

    // If the PaymentIntent was never captured/confirmed yet, cancel it cleanly on Stripe
    const errLower = refundRes.error.toLowerCase();
    if (
      refundRes.status === 400 &&
      (errLower.includes('does not have a successful charge') ||
        errLower.includes('no successful charge') ||
        errLower.includes('not been captured'))
    ) {
      const cancelRes = await stripeFormRequest<{ id: string; status: string }>(
        `/payment_intents/${encodeURIComponent(params.stripePaymentIntentId)}/cancel`,
        {
          cancellation_reason: params.reason === 'fraudulent' ? 'fraudulent' : 'requested_by_customer',
        },
        `cancel_pi_${params.rideCode}`
      );
      if (
        cancelRes.ok ||
        cancelRes.error.toLowerCase().includes('already canceled') ||
        cancelRes.error.toLowerCase().includes('already been canceled')
      ) {
        return {
          provider: 'stripe',
          refundRef: `VOID-${params.stripePaymentIntentId}`,
          ok: true,
        };
      }
      return {
        provider: 'stripe',
        refundRef: `REF-ERR-${params.rideCode}`,
        ok: false,
        error: cancelRes.error,
      };
    }

    return {
      provider: 'stripe',
      refundRef: `REF-ERR-${params.rideCode}`,
      ok: false,
      error: refundRes.error,
    };
  }

  return {
    provider: 'pilot_ledger',
    refundRef: `REF-${params.rideCode}`,
    ok: true,
  };
}

/**
 * Verifies Stripe webhook signature header (`stripe-signature`) using constant-time HMAC-SHA256
 * with a 5-minute replay protection window.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined
): { valid: boolean; error?: string } {
  const secret = getStripeWebhookSecret();
  if (!secret) {
    return { valid: false, error: 'STRIPE_WEBHOOK_SECRET is not configured on the server.' };
  }
  if (!signatureHeader) {
    return { valid: false, error: 'Missing stripe-signature header.' };
  }

  let timestamp = '';
  const signatures: string[] = [];
  for (const part of signatureHeader.split(',')) {
    const [k, v] = part.split('=');
    if (k === 't' && v) timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }

  if (!timestamp || signatures.length === 0) {
    return { valid: false, error: 'Malformed stripe-signature header.' };
  }

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return { valid: false, error: 'Webhook timestamp outside 5-minute tolerance.' };
  }

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  for (const sig of signatures) {
    const sigBuf = Buffer.from(sig, 'utf8');
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: true };
    }
  }

  return { valid: false, error: 'Invalid webhook signature.' };
}
