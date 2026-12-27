import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, desc, eq, gte, ilike, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import { canRunRehearsalStartup } from './src/lib/startupIsolation.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { canChangeUserRole } from './src/lib/authorization.ts';
import { accountDeletionDeliveryAllowed } from './src/lib/accountDeletionAccess.ts';
import { provisionGooglePassenger, registerCanonicalUser, updateCanonicalProfile } from './src/lib/accountRegistration.ts';
import { verifyTrustedGoogleToken } from './src/lib/firebaseTokenVerification.ts';
import { approveIdentityMapping, requestIdentityMapping } from './src/lib/identityMappingTransactions.ts';
import {
  cities,
  commissionRules,
  countries,
  driverDocuments,
  drivers,
  financialLedger,
  accountDeletionJobs,
  accountDeletionIdentityOutbox,
  googleIdentityLinks,
  identityApprovalAudit,
  identityApprovalRequests,
  operatingExpenses,
  passengerDocuments,
  passengerPaymentMethods,
  payoutRequests,
  promoCampaigns,
  rewardTransactions,
  rideMessages,
  rides,
  safetyIncidents,
  userCredentials,
  users,
  vehicleCategories,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  AuthRequest,
  OWNER_EMAIL,
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  createRateLimiter,
  enforceCookieCsrf,
  hashPassword,
  isCanonicalAccountAccessible,
  isSessionSecretConfigured,
  parseCookieValue,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  verifyAuthToken,
  verifyPassword,
} from './src/middleware/auth.ts';
import {
  getPaymentProviderStatus,
  isDevelopmentPaymentSimulationAuthorized,
  PaymentProcessingError,
  processRidePayment,
  processRideRefund,
  verifyStripeWebhookSignature,
} from './src/lib/payments.ts';
import { calculateFareBreakdown, haversineKm } from './src/lib/pricing.ts';
import {
  canDriverGoOnline,
  canDriverGoOnlineInArea,
  canDriverReceiveNewRides,
  DRIVER_LOCATION_TIMEOUT_MS,
  isLocationFresh,
  isSameOperatingArea,
  isValidDriverLocation,
} from './src/lib/driverAvailability.ts';
import { isDevelopmentLocationSimulationAllowed } from './src/lib/locationSimulation.ts';
import { shouldRecordFinancialSettlement } from './src/lib/paymentPolicy.ts';
import { isDriverProfilePatchAllowed } from './src/lib/driverProfile.ts';
import { isInsideOperatingArea } from './src/lib/operatingArea.ts';
import {
  canUseOperatingCountry,
  isAuthorizedDevelopmentTestAccount,
  isUtahTestAreaEnabled,
  UTAH_TEST_COUNTRY_CODE,
} from './src/lib/developmentTestArea.ts';
import { OFFLINE_GAZETTEER } from './src/data/offlineGazetteer.ts';
import {
  getCountryFormatSpec,
  validateLicenseForCountry,
  validatePhoneForCountry,
  validatePlateForCountry,
} from './src/lib/countryFormats.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SERVER_STARTED_AT = Date.now();
const serverMetrics = {
  totalApiRequests: 0,
  totalApiErrors: 0,
  recentLatencyMs: [] as number[],
  recentErrors: [] as Array<{ time: string; method: string; path: string; status: number }>,
};

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security headers (preserve iframe compatibility; avoid X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(self)');
  next();
});

// Capture raw body for Stripe webhook cryptographic signature verification before JSON parsing
app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      if ((req as express.Request).originalUrl?.startsWith('/api/webhooks/stripe')) {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      }
    },
  })
);

// Lightweight API monitoring & latency tracking
app.use('/api', (req, res, next) => {
  const start = Date.now();
  serverMetrics.totalApiRequests += 1;
  res.on('finish', () => {
    const duration = Date.now() - start;
    serverMetrics.recentLatencyMs.push(duration);
    if (serverMetrics.recentLatencyMs.length > 100) {
      serverMetrics.recentLatencyMs.shift();
    }
    if (res.statusCode >= 500) {
      serverMetrics.totalApiErrors += 1;
      serverMetrics.recentErrors.push({
        time: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: res.statusCode,
      });
      if (serverMetrics.recentErrors.length > 25) {
        serverMetrics.recentErrors.shift();
      }
    }
  });
  next();
});

// Enforce same-origin CSRF check on all cookie-authenticated mutating API calls
app.use('/api', enforceCookieCsrf);

// Rate limiters for sensitive auth & account-lookup endpoints
const authRateLimiter = createRateLimiter({
  keyPrefix: 'auth',
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many sign-in attempts. Please wait a few minutes before trying again.',
});
const lookupRateLimiter = createRateLimiter({
  keyPrefix: 'find_account',
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many account lookup attempts. Please wait a few minutes.',
});
const payoutRateLimiter = createRateLimiter({
  keyPrefix: 'payout',
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: 'Too many payout requests in a short period. Please wait a moment.',
});

// Authenticated WebSocket Client Registry
interface WsClient {
  ws: WebSocket;
  isAuthenticated: boolean;
  uid?: string;
  role?: string;
  isAvailableDriver?: boolean;
  lastLocationHeartbeatAt?: number;
  cityId?: number;
  countryCode?: string;
  deliveryTail?: Promise<void>;
  pendingDeliveries?: number;
}

const wsClients = new Set<WsClient>();

function isAdminWsClient(c: WsClient): boolean {
  return c.isAuthenticated && (c.role === 'owner' || c.role === 'admin');
}

function syncDriverWsAvailability(uid: string, isAvailable: boolean, cityId?: number, countryCode?: string) {
  for (const client of wsClients) {
    if (client.isAuthenticated && client.uid === uid) {
      client.isAvailableDriver = isAvailable;
      client.lastLocationHeartbeatAt = isAvailable ? Date.now() : undefined;
      client.cityId = cityId;
      if (countryCode) client.countryCode = countryCode;
    }
  }
}

function logPassengerAreaDiagnostic(event: string, details: Record<string, unknown>) {
  if (process.env.NODE_ENV === 'development') {
    console.info(`[passenger-area] ${event}`, details);
  }
}

async function expireStaleDrivers() {
  const staleBefore = new Date(Date.now() - DRIVER_LOCATION_TIMEOUT_MS);
  const expiredAt = new Date();
  const staleDrivers = await db
    .update(drivers)
    .set({ isOnline: false, lastAvailabilityAt: expiredAt, updatedAt: expiredAt })
    .where(
      and(
        eq(drivers.isOnline, true),
        or(isNull(drivers.lastLocationAt), lt(drivers.lastLocationAt, staleBefore))
      )
    )
    .returning({ uid: drivers.uid, lastAvailabilityAt: drivers.lastAvailabilityAt });

  if (staleDrivers.length === 0) return;
  for (const driver of staleDrivers) {
    syncDriverWsAvailability(driver.uid, false);
    broadcastEvent(
      'driver:location',
      { uid: driver.uid, isOnline: false, lastAvailabilityAt: driver.lastAvailabilityAt },
      (client) => client.isAuthenticated
    );
  }
  broadcastEvent('catalog:updated', { reason: 'stale_driver_expired' });
}

function broadcastEvent(event: string, payload: unknown, filter?: (c: WsClient) => boolean) {
  const message = JSON.stringify({ event, payload, timestamp: Date.now() });
  for (const client of wsClients) {
    if (client.ws.readyState !== WebSocket.OPEN || (filter && !filter(client))) continue;
    if (!client.isAuthenticated) {
      client.ws.send(message);
      continue;
    }
    client.pendingDeliveries = (client.pendingDeliveries || 0) + 1;
    if (client.pendingDeliveries > 100) {
      client.ws.close(1013, 'Delivery unavailable');
      continue;
    }
    const deliver = async () => {
      try {
        const allowed = await accountDeletionDeliveryAllowed(client, isCanonicalAccountAccessible);
        if (!allowed) {
          client.isAuthenticated = false;
          client.uid = undefined;
          client.role = undefined;
          client.isAvailableDriver = false;
          client.ws.close(1008, 'Account access unavailable');
          return;
        }
        if (client.ws.readyState === WebSocket.OPEN && (!filter || filter(client))) client.ws.send(message);
      } finally {
        client.pendingDeliveries = Math.max(0, (client.pendingDeliveries || 1) - 1);
      }
    };
    client.deliveryTail = (client.deliveryTail || Promise.resolve()).then(deliver).catch(() => {
      client.isAuthenticated = false;
      client.ws.close(1011, 'Delivery unavailable');
    });
  }
}

function broadcastToParticipants(
  event: string,
  payload: unknown,
  participantUids: Array<string | null | undefined>,
  options: {
    includeAvailableDrivers?: boolean;
    rideCityId?: number;
    rideCountryCode?: string;
    includeAdmins?: boolean;
  } = {}
) {
  const allowed = new Set(participantUids.filter((u): u is string => Boolean(u)));
  const includeAdmins = options.includeAdmins ?? true;
  broadcastEvent(event, payload, (c) => {
    if (!c.isAuthenticated || !c.uid) return false;
    if (allowed.has(c.uid)) return true;
    if (includeAdmins && isAdminWsClient(c)) return true;
    if (
      options.includeAvailableDrivers &&
      c.isAvailableDriver &&
      c.lastLocationHeartbeatAt != null &&
      Date.now() - c.lastLocationHeartbeatAt < DRIVER_LOCATION_TIMEOUT_MS &&
      (options.rideCityId == null || c.cityId === options.rideCityId) &&
      (options.rideCountryCode == null || c.countryCode === options.rideCountryCode)
    ) {
      return true;
    }
    return false;
  });
}

async function enrichRidesWithDriver<T extends typeof rides.$inferSelect>(rideList: T[]) {
  const driverUids = Array.from(
    new Set(rideList.map((r) => r.driverUid).filter((u): u is string => Boolean(u)))
  );
  if (driverUids.length === 0) {
    return rideList.map((r) => ({
      ...r,
      driverLat: null,
      driverLng: null,
      driverHeading: null,
      driverVehicle: null,
      driverPlate: null,
    }));
  }
  const driverRows = await db.select().from(drivers).where(inArray(drivers.uid, driverUids));
  const byUid = new Map(driverRows.map((d) => [d.uid, d]));
  return rideList.map((r) => {
    const d = r.driverUid ? byUid.get(r.driverUid) : undefined;
    return {
      ...r,
      driverLat: d?.currentLat ?? null,
      driverLng: d?.currentLng ?? null,
      driverHeading: d?.heading ?? 0,
      driverVehicle: d ? `${d.vehicleYear} ${d.vehicleMake} ${d.vehicleModel}` : null,
      driverPlate: d?.plateNumber ?? null,
    };
  });
}

function redactRidePinForDriver<T extends { pickupPin?: string; shareToken?: string }>(
  ride: T
): Omit<T, 'pickupPin' | 'shareToken'> {
  const { pickupPin: _omittedPin, shareToken: _omittedShare, ...safeRide } = ride;
  return safeRide;
}

// Resolve an active city only within the requested, authorized market.
async function resolveOperatingCity(countryCode: string, requestedCityId?: unknown) {
  const activeCities = await db
    .select()
    .from(cities)
    .where(and(eq(cities.countryCode, countryCode), eq(cities.isActive, true)));
  const parsed = Number(requestedCityId);
  if (Number.isInteger(parsed) && parsed > 0) {
    const exact = activeCities.find((c) => c.id === parsed);
    if (exact) return exact;
  }
  return activeCities[0] || null;
}

function isInsideOperatingCity(lat: number, lng: number, city: typeof cities.$inferSelect): boolean {
  return isInsideOperatingArea(lat, lng, city);
}

function isDevelopmentLocationSimulationEnabled(): boolean {
  return isDevelopmentLocationSimulationAllowed(
    process.env.NODE_ENV,
    process.env.ENABLE_DRIVER_LOCATION_SIMULATION
  );
}

// Helper: Resolve best matching commission rule for country/city/vehicle/serviceType
async function resolvePricingRule(params: {
  countryCode: string;
  cityId: number;
  vehicleCategorySlug: string;
  serviceType: string;
}) {
  const [cats, rules, resolvedCity] = await Promise.all([
    db.select().from(vehicleCategories).where(eq(vehicleCategories.slug, params.vehicleCategorySlug)),
    db.select().from(commissionRules).where(eq(commissionRules.isActive, true)),
    resolveOperatingCity(params.countryCode, params.cityId),
  ]);

  const cat = cats[0];
  if (!cat) {
    throw new Error('Selected vehicle category is unavailable.');
  }
  const city = resolvedCity;

  // Score rules by specificity (country + city + vehicle + serviceType)
  let bestRule: typeof commissionRules.$inferSelect | null = null;
  let bestScore = -1;
  for (const r of rules) {
    if (r.countryCode && r.countryCode !== params.countryCode) continue;
    if (r.cityId && r.cityId !== params.cityId) continue;
    if (r.vehicleCategorySlug && r.vehicleCategorySlug !== params.vehicleCategorySlug) continue;
    if (r.serviceType && r.serviceType !== params.serviceType) continue;
    const score =
      (r.countryCode ? 4 : 0) +
      (r.cityId ? 8 : 0) +
      (r.vehicleCategorySlug ? 2 : 0) +
      (r.serviceType === params.serviceType ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestRule = r;
    }
  }

  return {
    category: cat,
    surgeMultiplier: city?.surgeMultiplier ?? 1.0,
    rule: {
      baseFareUsd: cat.baseFareUsd,
      perKmUsd: cat.perKmUsd,
      perMinUsd: cat.perMinUsd,
      bookingFeeUsd: bestRule ? bestRule.bookingFeeUsd : cat.bookingFeeUsd,
      serviceFeePct: bestRule ? bestRule.serviceFeePct : cat.serviceFeePct,
      commissionPct: bestRule ? bestRule.commissionPct : cat.commissionPct,
      minFareUsd: bestRule ? bestRule.minFareUsd : 1.95,
      surgeMultiplier: city?.surgeMultiplier ?? 1.0,
    },
  };
}

// ------------------------------------------------------------------
// PUBLIC BOOTSTRAP & CATALOG ROUTES (Read-only, non-sensitive)
// ------------------------------------------------------------------

app.get('/api/health', async (_req, res) => {
  const dbStart = Date.now();
  let dbOk = false;
  let dbLatencyMs = 0;
  try {
    await db.execute(sql`SELECT 1`);
    dbOk = true;
    dbLatencyMs = Date.now() - dbStart;
  } catch {
    dbOk = false;
  }
  res.status(dbOk ? 200 : 503).json({
    ok: dbOk,
    service: 'tarawa-ride',
    dbOk,
    dbLatencyMs,
    uptimeSec: Math.floor((Date.now() - SERVER_STARTED_AT) / 1000),
  });
});

// Authenticated capability response; simulation availability is derived server-side.
app.get('/api/payments/config', requireAuth, async (req: AuthRequest, res) => {
  try {
    const countryCode = req.dbUser!.countryCode || 'KI';
    const [country] = await db
      .select({ currencyCode: countries.currencyCode, cashAllowed: countries.cashAllowed })
      .from(countries)
      .where(eq(countries.code, countryCode))
      .limit(1);
    const developmentAuthorization = await getDevelopmentPaymentAuthorization(req.dbUser!);
    const status = getPaymentProviderStatus();
    res.setHeader('Cache-Control', 'no-store, private');
    res.json({
      ...status,
      defaultCurrency: country?.currencyCode || status.defaultCurrency,
      cashAllowed: country?.cashAllowed ?? false,
      supportedRails: [],
      cardPaymentsAvailable: false,
      developmentLedgerAvailable:
        isDevelopmentPaymentSimulationAuthorized(developmentAuthorization),
    });
  } catch (error) {
    console.error('Payment configuration lookup failed:', error);
    res.status(500).json({ error: 'Unable to load payment options.' });
  }
});

// Stripe Webhook Receiver (verifies HMAC-SHA256 stripe-signature against STRIPE_WEBHOOK_SECRET)
app.post('/api/webhooks/stripe', async (req, res) => {
  try {
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody) {
      return res.status(400).json({ error: 'Raw webhook body required.' });
    }
    const sigCheck = verifyStripeWebhookSignature(
      rawBody,
      req.headers['stripe-signature'] as string | undefined
    );
    if (!sigCheck.valid) {
      return res.status(400).json({ error: sigCheck.error || 'Invalid signature.' });
    }

    const event = JSON.parse(rawBody.toString('utf8')) as {
      id?: string;
      type?: string;
      data?: { object?: { id?: string; metadata?: { rideCode?: string } } };
    };
    const rideCode = event.data?.object?.metadata?.rideCode;

    if (rideCode) {
      if (event.type === 'payment_intent.succeeded') {
        await db
          .update(rides)
          .set({ paymentStatus: 'captured' })
          .where(eq(rides.rideCode, rideCode));
      } else if (event.type === 'payment_intent.payment_failed') {
        await db
          .update(rides)
          .set({ paymentStatus: 'pending' })
          .where(eq(rides.rideCode, rideCode));
      } else if (event.type === 'charge.refunded') {
        await db
          .update(rides)
          .set({ paymentStatus: 'refunded' })
          .where(eq(rides.rideCode, rideCode));
      }
    }

    return res.json({ received: true, eventType: event.type || 'unknown' });
  } catch (error) {
    console.error('Stripe webhook handling failed:', error);
    return res.status(500).json({ error: 'Webhook processing error.' });
  }
});

// Cached PNG icon for iOS Web Clip (.mobileconfig) — works from iPhone 7 (iOS 15.8) to latest iOS
let cachedIosIconBase64: string | null = null;
function getIosIconBase64(): string {
  if (cachedIosIconBase64 !== null) return cachedIosIconBase64;
  const candidates = [
    path.join(__dirname, 'public', 'apple-touch-icon.png'),
    path.join(__dirname, 'dist', 'apple-touch-icon.png'),
  ];
  for (const iconPath of candidates) {
    try {
      if (fs.existsSync(iconPath)) {
        cachedIosIconBase64 = fs.readFileSync(iconPath).toString('base64');
        return cachedIosIconBase64;
      }
    } catch {
      // Try next candidate
    }
  }
  cachedIosIconBase64 = '';
  return cachedIosIconBase64;
}

interface LiveOriginInfo {
  origin: string;
  sharedOrigin?: string;
  devOrigin?: string;
  isSharedPublic: boolean;
  isDevPreview: boolean;
}

const sharedProbeCache = new Map<string, { ok: boolean; checkedAt: number }>();

async function isOriginLive(origin: string, forceRefresh = false): Promise<boolean> {
  const now = Date.now();
  const cached = sharedProbeCache.get(origin);
  if (!forceRefresh && cached) {
    const ttl = cached.ok ? 60_000 : 15_000;
    if (now - cached.checkedAt < ttl) {
      return cached.ok;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch(`${origin}/api/health`, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
    });
    const ok = resp.status >= 200 && resp.status < 400;
    sharedProbeCache.set(origin, { ok, checkedAt: now });
    return ok;
  } catch {
    sharedProbeCache.set(origin, { ok: false, checkedAt: now });
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeExternalHttpsOrigin(raw: string): { origin: string; host: string } | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
      return null;
    }
    return { origin: `https://${parsed.host}`, host };
  } catch {
    return null;
  }
}

const DEFAULT_DEV_APP_ORIGIN = 'https://ais-dev-gvj7xabbmq24ubvd6ayatt-937000821494.us-east1.run.app';
const DEFAULT_SHARED_APP_ORIGIN = 'https://ais-pre-gvj7xabbmq24ubvd6ayatt-937000821494.us-east1.run.app';

function getAllowedPublicAppHosts(): Set<string> {
  const hosts = new Set<string>([
    new URL(DEFAULT_DEV_APP_ORIGIN).host.toLowerCase(),
    new URL(DEFAULT_SHARED_APP_ORIGIN).host.toLowerCase(),
    'tarawaride.com',
    'www.tarawaride.com',
  ]);
  const envOrigins = [
    process.env.APP_URL || '',
    process.env.SHARED_APP_URL || '',
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
  ];
  for (const raw of envOrigins) {
    const parsed = normalizeExternalHttpsOrigin(raw);
    if (parsed) {
      hosts.add(parsed.host.toLowerCase());
      if (parsed.host.toLowerCase().startsWith('ais-dev-')) {
        hosts.add(parsed.host.toLowerCase().replace(/^ais-dev-/, 'ais-pre-'));
      }
    }
  }
  return hosts;
}

function isAllowedPublicAppHost(host: string): boolean {
  const lower = host.trim().toLowerCase();
  if (!lower) return false;
  const allowed = getAllowedPublicAppHosts();
  return allowed.has(lower) || lower.endsWith('.tarawaride.com');
}

async function resolveLiveAppOrigin(
  req: express.Request,
  forceRefresh = false
): Promise<LiveOriginInfo> {
  if (process.env.SHARED_APP_URL) {
    const shared = normalizeExternalHttpsOrigin(process.env.SHARED_APP_URL);
    if (shared && isAllowedPublicAppHost(shared.host) && (await isOriginLive(shared.origin, forceRefresh))) {
      return {
        origin: shared.origin,
        sharedOrigin: shared.origin,
        isSharedPublic: true,
        isDevPreview: false,
      };
    }
  }

  const forwardedHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();

  const forwardedCandidate = forwardedHost
    ? normalizeExternalHttpsOrigin(`${forwardedProto}://${forwardedHost}`)
    : null;
  const trustedForwarded =
    forwardedCandidate && isAllowedPublicAppHost(forwardedCandidate.host) ? forwardedCandidate : null;

  const envAppCandidate = process.env.APP_URL ? normalizeExternalHttpsOrigin(process.env.APP_URL) : null;
  const trustedEnvApp =
    envAppCandidate && isAllowedPublicAppHost(envAppCandidate.host) ? envAppCandidate : null;

  const current = trustedForwarded || trustedEnvApp;

  if (!current) {
    if (await isOriginLive(DEFAULT_SHARED_APP_ORIGIN, forceRefresh)) {
      return {
        origin: DEFAULT_SHARED_APP_ORIGIN,
        sharedOrigin: DEFAULT_SHARED_APP_ORIGIN,
        devOrigin: DEFAULT_DEV_APP_ORIGIN,
        isSharedPublic: true,
        isDevPreview: false,
      };
    }
    return {
      origin: DEFAULT_DEV_APP_ORIGIN,
      sharedOrigin: DEFAULT_SHARED_APP_ORIGIN,
      devOrigin: DEFAULT_DEV_APP_ORIGIN,
      isSharedPublic: false,
      isDevPreview: true,
    };
  }

  if (current.host.startsWith('ais-dev-')) {
    const sharedCandidate = current.origin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-');
    const sharedParsed = normalizeExternalHttpsOrigin(sharedCandidate);
    if (sharedParsed && isAllowedPublicAppHost(sharedParsed.host) && (await isOriginLive(sharedParsed.origin, forceRefresh))) {
      return {
        origin: sharedParsed.origin,
        sharedOrigin: sharedParsed.origin,
        devOrigin: current.origin,
        isSharedPublic: true,
        isDevPreview: false,
      };
    }
    return {
      origin: current.origin,
      sharedOrigin: sharedCandidate,
      devOrigin: current.origin,
      isSharedPublic: false,
      isDevPreview: true,
    };
  }

  return {
    origin: current.origin,
    sharedOrigin: current.origin,
    isSharedPublic: true,
    isDevPreview: false,
  };
}

app.get('/api/public/app-url', async (req, res) => {
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const info = await resolveLiveAppOrigin(req, forceRefresh);
  res.setHeader('Cache-Control', 'no-store');
  res.json(info);
});

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Dynamic Apple Configuration Profile (.mobileconfig) for iPhone 7 (iOS 15.8) through latest iOS
app.get('/api/public/ios-profile', async (req, res) => {
  const mode = req.query.mode === 'driver' ? 'driver' : 'passenger';
  const liveOrigin = await resolveLiveAppOrigin(req);
  const baseOrigin = liveOrigin.origin;
  const isDevHost = /^https?:\/\/ais-dev-/i.test(baseOrigin);
  const clipParams = new URLSearchParams();
  if (mode === 'driver') clipParams.set('m', 'd');
  if (isDevHost) clipParams.set('__storage_access_granted', '1');
  const clipQs = clipParams.toString();
  const targetUrl = clipQs ? `${baseOrigin}/?${clipQs}` : `${baseOrigin}/`;
  const appLabel = mode === 'driver' ? 'Tarawa Driver' : 'Tarawa Ride';
  const iconBase64 = getIosIconBase64();
  const iconEntry = iconBase64
    ? `      <key>Icon</key>\n      <data>${iconBase64}</data>\n`
    : '';

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
${iconEntry}      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>${escapeXml(appLabel)}</string>
      <key>PayloadDescription</key>
      <string>Installs ${escapeXml(appLabel)} Web App on iPhone Home Screen (iPhone 7 / iOS 15.8 to latest iOS).</string>
      <key>PayloadDisplayName</key>
      <string>${escapeXml(appLabel)} Home Screen App</string>
      <key>PayloadIdentifier</key>
      <string>com.tarawaride.webclip.${mode}</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>${mode === 'driver' ? 'A4D8B912-3F21-4B61-9B9A-7D6C84F1E201' : 'E9F3C418-2B74-4E19-8A5C-4D2B71E9A102'}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapeXml(targetUrl)}</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Adds Tarawa Ride to your iPhone Home Screen. Compatible with iPhone 7 (iOS 15.8) through the newest iOS.</string>
  <key>PayloadDisplayName</key>
  <string>${escapeXml(appLabel)} App</string>
  <key>PayloadIdentifier</key>
  <string>com.tarawaride.profile.${mode}</string>
  <key>PayloadOrganization</key>
  <string>Tarawa Ride</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${mode === 'driver' ? 'B7C1E345-8A12-4C88-B231-91F204E7C303' : 'C1D2F567-9E45-4A77-8C12-84A391B6D404'}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>`;

  res.setHeader('Content-Type', 'application/x-apple-aspen-config');
  res.setHeader('Content-Disposition', `inline; filename="tarawa-ride-${mode}.mobileconfig"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(Buffer.from(xml, 'utf8'));
});

// Tarawa Ride Rewards loyalty tier & conversion helper (100 pts = $1.00 USD)
function computeRewardsMeta(balance: number, lifetimeEarned: number) {
  if (lifetimeEarned >= 3500) {
    return {
      balance,
      lifetimeEarned,
      tier: 'Tarawa Platinum' as const,
      multiplier: 2.0,
      nextTier: null as string | null,
      pointsToNextTier: 0,
      usdValue: Math.round((balance / 100) * 100) / 100,
    };
  }
  if (lifetimeEarned >= 1500) {
    return {
      balance,
      lifetimeEarned,
      tier: 'Pacific Gold' as const,
      multiplier: 1.5,
      nextTier: 'Tarawa Platinum',
      pointsToNextTier: 3500 - lifetimeEarned,
      usdValue: Math.round((balance / 100) * 100) / 100,
    };
  }
  if (lifetimeEarned >= 500) {
    return {
      balance,
      lifetimeEarned,
      tier: 'Lagoon Silver' as const,
      multiplier: 1.25,
      nextTier: 'Pacific Gold',
      pointsToNextTier: 1500 - lifetimeEarned,
      usdValue: Math.round((balance / 100) * 100) / 100,
    };
  }
  return {
    balance,
    lifetimeEarned,
    tier: 'Island Bronze' as const,
    multiplier: 1.0,
    nextTier: 'Lagoon Silver',
    pointsToNextTier: Math.max(0, 500 - lifetimeEarned),
    usdValue: Math.round((balance / 100) * 100) / 100,
  };
}

const PUBLIC_VEHICLE_DOC_TYPES = [
  'vehicle_photo',
  'roadworthy_inspection',
  'vehicle_registration',
  'dashcam_emergency_kit',
] as const;

const VEHICLE_DOC_PRIORITY: Record<string, number> = {
  vehicle_photo: 1,
  roadworthy_inspection: 2,
  vehicle_registration: 3,
  dashcam_emergency_kit: 4,
};

function selectBestVehicleDoc<
  T extends { id: number; docType: string; mimeType: string; docTitle: string; fileName: string; status: string }
>(docs: T[]): T | null {
  if (docs.length === 0) return null;
  const sorted = [...docs].sort((a, b) => {
    const aImg = a.mimeType.startsWith('image/') ? 0 : 1;
    const bImg = b.mimeType.startsWith('image/') ? 0 : 1;
    if (aImg !== bImg) return aImg - bImg;
    const aPrio = VEHICLE_DOC_PRIORITY[a.docType] ?? 99;
    const bPrio = VEHICLE_DOC_PRIORITY[b.docType] ?? 99;
    if (aPrio !== bPrio) return aPrio - bPrio;
    return b.id - a.id;
  });
  return sorted[0] || null;
}

// Public vehicle image endpoint serving ONLY approved vehicle-category document images (never IDs/licenses/police clearances)
app.get('/api/public/driver-vehicle-photo/:driverId', async (req, res) => {
  try {
    const driverId = Number(req.params.driverId);
    if (!Number.isInteger(driverId) || driverId <= 0) {
      return res.status(400).send('Invalid driver vehicle id');
    }
    const driverRows = await db
      .select({
        id: drivers.id,
        uid: drivers.uid,
        verificationStatus: drivers.verificationStatus,
        backgroundCheckStatus: drivers.backgroundCheckStatus,
      })
      .from(drivers)
      .where(eq(drivers.id, driverId))
      .limit(1);
    const driver = driverRows[0];
    if (
      !driver ||
      driver.verificationStatus !== 'approved' ||
      driver.backgroundCheckStatus !== 'passed'
    ) {
      return res.status(404).send('Vehicle photo not found');
    }

    const docs = await db
      .select({
        id: driverDocuments.id,
        docType: driverDocuments.docType,
        docTitle: driverDocuments.docTitle,
        fileName: driverDocuments.fileName,
        mimeType: driverDocuments.mimeType,
        dataUrl: driverDocuments.dataUrl,
        status: driverDocuments.status,
      })
      .from(driverDocuments)
      .where(
        and(
          or(eq(driverDocuments.driverId, driver.id), eq(driverDocuments.driverUid, driver.uid)),
          inArray(driverDocuments.docType, [...PUBLIC_VEHICLE_DOC_TYPES])
        )
      )
      .orderBy(desc(driverDocuments.uploadedAt));

    const allowedImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const imageDocs = docs.filter(
      (d) =>
        d.status === 'verified' &&
        allowedImageMimes.has(d.mimeType.trim().toLowerCase()) &&
        d.dataUrl.includes(';base64,')
    );
    const best = selectBestVehicleDoc(imageDocs);
    if (!best) {
      return res.status(404).send('No vehicle image uploaded');
    }

    const safeMime = best.mimeType.trim().toLowerCase();
    const base64Part = best.dataUrl.split(';base64,')[1] || '';
    const buf = Buffer.from(base64Part, 'base64');
    res.setHeader('Content-Type', safeMime);
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(buf);
  } catch (error) {
    console.error('Failed to serve driver vehicle photo:', error);
    return res.status(500).send('Unable to load vehicle photo');
  }
});

app.get('/api/public/catalog', async (_req, res) => {
  try {
    await ensureSeeded();
    const [countryList, cityList, categoryList, promoList, ruleList] =
      await Promise.all([
        db.select().from(countries).orderBy(countries.region, countries.name),
        db.select().from(cities).orderBy(cities.name),
        db.select().from(vehicleCategories).orderBy(vehicleCategories.baseFareUsd),
        db.select().from(promoCampaigns).where(eq(promoCampaigns.isActive, true)),
        db.select().from(commissionRules).where(eq(commissionRules.isActive, true)),
      ]);

    const activeCountries = countryList.filter((c) => c.isActive && c.code === 'KI');
    const activeCountryCodes = new Set(activeCountries.map((c) => c.code));

    res.json({
      countries: activeCountries,
      cities: cityList.filter((c) => activeCountryCodes.has(c.countryCode)),
      vehicleCategories: categoryList,
      driverVehicles: [],
      onlineDrivers: [],
      promos: promoList.filter((p) => !p.countryCode || activeCountryCodes.has(p.countryCode)),
      commissionRules: ruleList.filter((r) => !r.countryCode || activeCountryCodes.has(r.countryCode)),
      developmentLocationSimulationEnabled: isDevelopmentLocationSimulationEnabled(),
    });
  } catch (error) {
    console.error('Failed to load catalog:', error);
    res.status(500).json({ error: 'Unable to load regional catalog. Please try again.' });
  }
});

app.get('/api/development/operating-area', requireAuth, async (req: AuthRequest, res) => {
  try {
    const clientFlagEnabled = process.env.VITE_ENABLE_UTAH_TEST_AREA === 'true';
    const serverAreaEnabled = isUtahTestAreaEnabled();
    const accountAllowlisted = isAuthorizedDevelopmentTestAccount(req.dbUser!.uid);
    logPassengerAreaDiagnostic('development area access', {
      role: req.dbUser!.role,
      clientFlagEnabled,
      serverAreaEnabled,
      accountAllowlisted,
      authorized: clientFlagEnabled && serverAreaEnabled && accountAllowlisted,
    });
    if (
      !clientFlagEnabled ||
      !canUseOperatingCountry(req.dbUser!.uid, UTAH_TEST_COUNTRY_CODE)
    ) {
      return res.status(403).json({ enabled: false });
    }

    const [country] = await db
      .select()
      .from(countries)
      .where(and(eq(countries.code, UTAH_TEST_COUNTRY_CODE), eq(countries.isActive, true)))
      .limit(1);
    const activeCities = await db
      .select()
      .from(cities)
      .where(and(eq(cities.countryCode, UTAH_TEST_COUNTRY_CODE), eq(cities.isActive, true)));
    const activeCommissionRules = await db
      .select()
      .from(commissionRules)
      .where(and(eq(commissionRules.countryCode, UTAH_TEST_COUNTRY_CODE), eq(commissionRules.isActive, true)));
    if (!country || activeCities.length === 0) {
      logPassengerAreaDiagnostic('development area catalog missing', {
        countryFound: Boolean(country),
        activeCityIds: activeCities.map((city) => city.id),
      });
      return res.status(503).json({ enabled: false, error: 'Utah test areas are not seeded.' });
    }

    logPassengerAreaDiagnostic('development area catalog returned', {
      countryCode: country.code,
      cityIds: activeCities.map((city) => city.id),
      selectedCountryCode: req.dbUser!.countryCode,
      selectedCityId: req.dbUser!.preferredCityId,
    });

    res.json({
      enabled: true,
      country,
      cities: activeCities,
      commissionRules: activeCommissionRules,
      selectedCountryCode: req.dbUser!.countryCode,
      selectedCityId: req.dbUser!.preferredCityId,
    });
  } catch (error) {
    console.error('Development operating area lookup failed:', error);
    res.status(500).json({ enabled: false, error: 'Unable to load development operating areas.' });
  }
});

app.post('/api/development/operating-area', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (
      process.env.VITE_ENABLE_UTAH_TEST_AREA !== 'true' ||
      !isUtahTestAreaEnabled() ||
      !isAuthorizedDevelopmentTestAccount(req.dbUser!.uid)
    ) {
      return res.status(403).json({ error: 'Utah development testing is not authorized for this account.' });
    }

    const countryCode = String(req.body?.countryCode || UTAH_TEST_COUNTRY_CODE).trim().toUpperCase();
    const cityId = Number(req.body?.cityId);
    if (!['KI', UTAH_TEST_COUNTRY_CODE].includes(countryCode) || !canUseOperatingCountry(req.dbUser!.uid, countryCode)) {
      return res.status(403).json({ error: 'The selected operating area is not authorized for this account.' });
    }
    if (!Number.isInteger(cityId) || cityId <= 0) {
      return res.status(400).json({ error: 'Select a valid operating city.' });
    }
    const [country] = await db
      .select()
      .from(countries)
      .where(and(eq(countries.code, countryCode), eq(countries.isActive, true)))
      .limit(1);
    const [city] = await db
      .select()
      .from(cities)
      .where(
        and(
          eq(cities.id, cityId),
          eq(cities.countryCode, countryCode),
          eq(cities.isActive, true)
        )
      )
      .limit(1);
    if (!country || !city) {
      return res.status(403).json({ error: 'The selected operating area is not active.' });
    }

    const selection = await db.transaction(async (tx) => {
      const [driver] = await tx
        .select()
        .from(drivers)
        .where(eq(drivers.uid, req.dbUser!.uid))
        .for('update')
        .limit(1);
      if (driver) {
        const [activeRide] = await tx
          .select({ id: rides.id })
          .from(rides)
          .where(
            and(
              eq(rides.driverUid, driver.uid),
              inArray(rides.status, ['accepted', 'arriving', 'in_progress'])
            )
          )
          .limit(1);
        if (driver.isOnline || activeRide) return { error: true as const };
        await tx
          .update(drivers)
          .set({ countryCode, cityId: city.id, updatedAt: new Date() })
          .where(eq(drivers.id, driver.id));
      }
      const [updatedUser] = await tx
        .update(users)
        .set({
          countryCode,
          preferredCityId: city.id,
          preferredCurrency: country.currencyCode,
        })
        .where(eq(users.uid, req.dbUser!.uid))
        .returning();
      return { driver, profile: updatedUser };
    });
    if ('error' in selection) {
      return res.status(409).json({ error: 'Go offline and finish active trips before changing your operating area.' });
    }
    if (selection.driver) {
      syncDriverWsAvailability(selection.driver.uid, false, city.id, countryCode);
    }
    res.json({ country, city, profile: selection.profile });
  } catch (error) {
    console.error('Development operating area selection failed:', error);
    res.status(500).json({ error: 'Unable to select the development operating area.' });
  }
});

app.post('/api/passenger/operating-area', requireAuth, async (req: AuthRequest, res) => {
  try {
    const countryCode = String(req.body?.countryCode || '').trim().toUpperCase();
    const cityId = Number(req.body?.cityId);
    logPassengerAreaDiagnostic('passenger area save requested', {
      role: req.dbUser!.role,
      countryCode,
      cityId,
      authorized: canUseOperatingCountry(req.dbUser!.uid, countryCode),
    });
    if (!['KI', UTAH_TEST_COUNTRY_CODE].includes(countryCode) || !canUseOperatingCountry(req.dbUser!.uid, countryCode)) {
      return res.status(403).json({ error: 'The selected operating area is not authorized for this account.' });
    }
    if (
      countryCode === UTAH_TEST_COUNTRY_CODE &&
      (process.env.VITE_ENABLE_UTAH_TEST_AREA !== 'true' || !isUtahTestAreaEnabled())
    ) {
      return res.status(403).json({ error: 'Utah passenger testing is not enabled for this environment.' });
    }
    if (!Number.isSafeInteger(cityId) || cityId <= 0) {
      return res.status(400).json({ error: 'Select a valid operating area.' });
    }

    const [country] = await db
      .select()
      .from(countries)
      .where(and(eq(countries.code, countryCode), eq(countries.isActive, true)))
      .limit(1);
    const [city] = await db
      .select()
      .from(cities)
      .where(and(eq(cities.id, cityId), eq(cities.countryCode, countryCode), eq(cities.isActive, true)))
      .limit(1);
    if (!country || !city) {
      return res.status(400).json({ error: 'Select an active operating area.' });
    }

    const [profile] = await db
      .update(users)
      .set({
        countryCode,
        preferredCityId: city.id,
        preferredCurrency: country.currencyCode,
      })
      .where(eq(users.uid, req.dbUser!.uid))
      .returning();

    logPassengerAreaDiagnostic('passenger area saved', {
      countryCode: country.code,
      cityId: city.id,
      currencyCode: country.currencyCode,
      profileUpdated: Boolean(profile),
    });

    res.setHeader('Cache-Control', 'no-store, private');
    return res.json({ country, city, profile });
  } catch (error) {
    console.error('Passenger operating area selection failed:', error);
    return res.status(500).json({ error: 'Unable to save the passenger operating area.' });
  }
});

app.get('/api/passenger/available-drivers', requireAuth, async (req: AuthRequest, res) => {
  try {
    await expireStaleDrivers();
    const countryCode = req.dbUser!.countryCode || 'KI';
    if (!canUseOperatingCountry(req.dbUser!.uid, countryCode)) {
      return res.status(403).json({ error: 'Your account is not authorized for this operating area.' });
    }
    const activeCities = await db
      .select()
      .from(cities)
      .where(and(eq(cities.countryCode, countryCode), eq(cities.isActive, true)));
    const selectedCity = activeCities.find((city) => city.id === req.dbUser!.preferredCityId);
    logPassengerAreaDiagnostic('driver discovery area resolved', {
      passengerCountryCode: countryCode,
      passengerCityId: req.dbUser!.preferredCityId,
      activeCityMatch: Boolean(selectedCity),
      resolvedCityId: selectedCity?.id ?? null,
    });
    if (countryCode === UTAH_TEST_COUNTRY_CODE && !selectedCity) {
      return res.status(409).json({ error: 'Select an active Utah operating area before searching for drivers.' });
    }
    const [eligibleDrivers, activeRideRows] = await Promise.all([
      db
        .select()
        .from(drivers)
        .where(
          and(
            eq(drivers.countryCode, countryCode),
            ...(selectedCity ? [eq(drivers.cityId, selectedCity.id)] : []),
            eq(drivers.isOnline, true),
            eq(drivers.verificationStatus, 'approved'),
            eq(drivers.backgroundCheckStatus, 'passed')
          )
        ),
      db
        .select({ driverUid: rides.driverUid })
        .from(rides)
        .where(inArray(rides.status, ['accepted', 'arriving', 'in_progress'])),
    ]);
    const busyDriverUids = new Set(
      activeRideRows.map((ride) => ride.driverUid).filter((uid): uid is string => Boolean(uid))
    );

    const eligible = await Promise.all(
      eligibleDrivers.map(async (driver) => {
        const city = activeCities.find((item) => item.id === driver.cityId);
        if (!city || !isInsideOperatingCity(driver.currentLat, driver.currentLng, city)) {
          return null;
        }
        const compliance = await evaluateDriverCompliance(driver.uid);
        return canDriverReceiveNewRides(
          driver,
          compliance.compliance.isReadyToDrive,
          busyDriverUids.has(driver.uid)
        )
          ? driver
          : null;
      })
    );
    const availableDrivers = eligible.filter(
      (driver): driver is NonNullable<typeof driver> => driver !== null
    );
    logPassengerAreaDiagnostic('driver discovery filtered', {
      countryCode,
      cityId: selectedCity?.id ?? null,
      onlineApprovedCandidateCount: eligibleDrivers.length,
      eligibleAvailableDriverCount: availableDrivers.length,
    });
    const availableUids = availableDrivers.map((driver) => driver.uid);
    const vehicleDocs = availableUids.length
      ? await db
          .select({
            id: driverDocuments.id,
            driverId: driverDocuments.driverId,
            driverUid: driverDocuments.driverUid,
            docType: driverDocuments.docType,
            docTitle: driverDocuments.docTitle,
            fileName: driverDocuments.fileName,
            mimeType: driverDocuments.mimeType,
            status: driverDocuments.status,
          })
          .from(driverDocuments)
          .where(
            and(
              inArray(driverDocuments.driverUid, availableUids),
              inArray(driverDocuments.docType, [...PUBLIC_VEHICLE_DOC_TYPES]),
              eq(driverDocuments.status, 'verified')
            )
          )
          .orderBy(desc(driverDocuments.uploadedAt))
      : [];
    const docsByDriverUid = new Map<string, typeof vehicleDocs>();
    for (const doc of vehicleDocs) {
      const current = docsByDriverUid.get(doc.driverUid) || [];
      current.push(doc);
      docsByDriverUid.set(doc.driverUid, current);
    }

    const capacities = await db.select({ slug: vehicleCategories.slug, capacity: vehicleCategories.capacity }).from(vehicleCategories);
    const capacityBySlug = new Map(capacities.map((category) => [category.slug, category.capacity]));
    const onlineDrivers = availableDrivers.map((driver) => ({
      id: driver.id,
      uid: driver.uid,
      fullName: driver.fullName,
      countryCode: driver.countryCode,
      cityId: driver.cityId,
      vehicleCategorySlug: driver.vehicleCategorySlug,
      vehicleMake: driver.vehicleMake,
      vehicleModel: driver.vehicleModel,
      vehicleYear: driver.vehicleYear,
      plateNumber: driver.plateNumber,
      isOnline: true,
      currentLat: driver.currentLat,
      currentLng: driver.currentLng,
      heading: driver.heading,
      rating: driver.rating,
      totalTrips: driver.totalTrips,
      avatarUrl: driver.avatarUrl,
      lastLocationAt: driver.lastLocationAt,
    }));
    const driverVehicles = availableDrivers
      .map((driver) => {
        const bestDoc = selectBestVehicleDoc(docsByDriverUid.get(driver.uid) || []);
        const hasImageDoc = Boolean(bestDoc && bestDoc.mimeType.startsWith('image/'));
        return {
          driverId: driver.id,
          driverUid: driver.uid,
          driverName: driver.fullName,
          driverRating: driver.rating,
          totalTrips: driver.totalTrips,
          isOnline: true,
          countryCode: driver.countryCode,
          cityId: driver.cityId,
          vehicleCategorySlug: driver.vehicleCategorySlug || 'economy',
          vehicleMake: driver.vehicleMake,
          vehicleModel: driver.vehicleModel,
          vehicleYear: driver.vehicleYear,
          plateNumber: driver.plateNumber,
          capacity: capacityBySlug.get(driver.vehicleCategorySlug) ?? 4,
          imageUrl: hasImageDoc && bestDoc ? `/api/public/driver-vehicle-photo/${driver.id}?v=${bestDoc.id}` : null,
          documentType: bestDoc?.docType ?? null,
          documentTitle: bestDoc?.docTitle ?? null,
          documentFileName: bestDoc?.fileName ?? null,
          documentStatus: bestDoc?.status ?? null,
          hasVehicleDocument: Boolean(bestDoc),
        };
      })
      .sort((a, b) => b.driverRating - a.driverRating);

    logPassengerAreaDiagnostic('driver vehicles returned', {
      countryCode,
      cityId: selectedCity?.id ?? null,
      vehicleCount: driverVehicles.length,
    });

    res.setHeader('Cache-Control', 'no-store, private');
    res.json({
      count: onlineDrivers.length,
      onlineDrivers,
      driverVehicles,
    });
  } catch (error) {
    console.error('Load available drivers failed:', error);
    res.status(500).json({ error: 'Unable to load current driver availability.' });
  }
});

// Public live trip share view by opaque share token
app.get('/api/public/track/:shareToken', async (req, res) => {
  try {
    const token = String(req.params.shareToken || '');
    const found = await db
      .select({
        rideCode: rides.rideCode,
        status: rides.status,
        pickupAddress: rides.pickupAddress,
        dropoffAddress: rides.dropoffAddress,
        pickupLat: rides.pickupLat,
        pickupLng: rides.pickupLng,
        dropoffLat: rides.dropoffLat,
        dropoffLng: rides.dropoffLng,
        driverUid: rides.driverUid,
        driverName: rides.driverName,
        durationMin: rides.durationMin,
      })
      .from(rides)
      .where(eq(rides.shareToken, token))
      .limit(1);

    if (found.length === 0) {
      return res.status(404).json({ error: 'Shared trip link not found.' });
    }
    const trip = found[0];
    let driverLat: number | null = null;
    let driverLng: number | null = null;
    let driverHeading: number | null = null;
    if (trip.driverUid) {
      const dRows = await db.select().from(drivers).where(eq(drivers.uid, trip.driverUid)).limit(1);
      if (dRows[0]) {
        driverLat = dRows[0].currentLat;
        driverLng = dRows[0].currentLng;
        driverHeading = dRows[0].heading;
      }
    }
    res.json({ ...trip, driverLat, driverLng, driverHeading });
  } catch (error) {
    console.error('Share track failed:', error);
    res.status(500).json({ error: 'Unable to fetch shared trip.' });
  }
});

// ------------------------------------------------------------------
// EMAIL, KIRIBATI PHONE & FIND MY ACCOUNT AUTHENTICATION ROUTES
// ------------------------------------------------------------------

function normalizeEmailAddress(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmailFormat(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function maskEmailHint(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  if (local.length <= 2) return `${local[0]}*@${domain}`;
  return `${local[0]}${'•'.repeat(Math.min(4, local.length - 2))}${local[local.length - 1]}@${domain}`;
}

function maskPhoneHint(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '+686 ••••';
  const last4 = digits.slice(-4);
  return `+686 •••• ${last4}`;
}

function maskNameHint(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => (part.length <= 1 ? part : `${part[0]}${'•'.repeat(Math.min(4, part.length - 1))}`))
    .join(' ');
}

async function buildCustomAuthPayload(
  dbUser: typeof users.$inferSelect,
  authMethod: 'email' | 'phone'
) {
  if (!await isCanonicalAccountAccessible(dbUser.uid)) throw new Error('Account access is unavailable.');
  const driverRows = await db
    .select()
    .from(drivers)
    .where(eq(drivers.uid, dbUser.uid))
    .limit(1);

  const token = signSessionToken({
    uid: dbUser.uid,
    email: dbUser.email,
    phone: dbUser.phone || undefined,
    name: dbUser.fullName,
    authMethod,
    sessionId: crypto.randomUUID(),
    sessionVersion: dbUser.sessionVersion ?? 1,
  });

  return {
    token,
    user: dbUser,
    driverProfile: driverRows[0] || null,
    isOwner: dbUser.role === 'owner' || dbUser.role === 'admin',
  };
}

app.post('/api/auth/google/register-passenger', authRateLimiter, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const projectId = adminAuth.app.options.projectId;
    const decoded = await verifyTrustedGoogleToken(token, projectId, (value, checkRevoked) =>
      adminAuth.verifyIdToken(value, checkRevoked)
    );
    if (!decoded || !projectId || decoded.email_verified !== true || !decoded.email) {
      return res.status(401).json({ error: 'Unable to verify your Gmail identity.' });
    }
    const created = await provisionGooglePassenger({
      firebaseProjectId: projectId,
      firebaseUid: decoded.uid,
      verifiedEmail: decoded.email,
      fullName: String(decoded.name || '').trim().slice(0, 100),
      avatarUrl: String(decoded.picture || '').trim().slice(0, 2048),
    });
    if (!created) {
      return res.status(409).json({
        error: 'An existing account may match this Gmail identity. Use approved account recovery before linking.',
        code: 'existing_account_recovery_required',
      });
    }
    const payload = await buildCustomAuthPayload(created, 'email');
    setSessionCookie(res, payload.token, req);
    return res.status(201).json(payload);
  } catch (error) {
    console.error('Google passenger provisioning failed:', error);
    return res.status(503).json({ error: 'Account recovery approval is temporarily unavailable.' });
  }
});

app.post('/api/auth/identity-mappings/request', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.authMethod !== 'google' || !req.user || !('uid' in req.user)) {
      return res.status(403).json({ error: 'Approved identity mapping requires a verified Gmail sign-in.' });
    }
    const canonicalUid = String(req.body?.canonicalUid || '').trim();
    if (!canonicalUid) return res.status(400).json({ error: 'Canonical account UID is required.' });
    const decoded = req.user as DecodedIdToken;
    const projectId = adminAuth.app.options.projectId;
    if (!projectId) return res.status(503).json({ error: 'Firebase project configuration is unavailable.' });
    const proof = {
      projectId,
      firebaseUid: decoded.uid,
      emailVerified: decoded.email_verified === true,
      verifiedEmail: decoded.email,
      provider: 'google.com' as const,
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      evidenceType: 'existing-canonical-session' as const,
    };
    const result = await requestIdentityMapping({
      proof,
      canonicalUid,
      requesterUid: req.dbUser!.uid,
      trustedProjectId: projectId,
    });
    if (!result.ok) return res.status(409).json({ error: 'The identity mapping could not be requested.', code: result.reason });
    return res.status(202).json({ requestId: result.requestId, status: result.status });
  } catch (error) {
    console.error('Identity mapping request failed:', error);
    return res.status(503).json({ error: 'Identity approval is temporarily unavailable.' });
  }
});

app.post('/api/admin/identity-mappings/approve', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    if (req.authMethod !== 'google') {
      return res.status(403).json({ error: 'Independent identity approval requires an approved Gmail administrator session.' });
    }
    const requestId = Number(req.body?.requestId);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Valid identity request ID is required.' });
    }
    const projectId = adminAuth.app.options.projectId;
    if (!projectId) return res.status(503).json({ error: 'Firebase project configuration is unavailable.' });
    const result = await approveIdentityMapping({
      requestId,
      reviewerUid: req.dbUser!.uid,
      evidenceType: 'independent-admin-review',
      trustedProjectId: projectId,
    });
    if (!result.ok) return res.status(403).json({ error: 'Identity mapping approval was denied.', code: result.reason });
    return res.json({ ok: true, requestId });
  } catch (error) {
    console.error('Identity mapping approval failed:', error);
    return res.status(503).json({ error: 'Identity approval is temporarily unavailable.' });
  }
});

app.post('/api/auth/email/register', authRateLimiter, async (req, res) => {
  try {
    await ensureSeeded();
    const emailNormalized = normalizeEmailAddress(req.body?.email);
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();

    if (!fullName || fullName.length < 2 || fullName.length > 80) {
      return res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
    }
    if (!isValidEmailFormat(emailNormalized)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    if (emailNormalized === OWNER_EMAIL.toLowerCase()) {
      return res.status(403).json({
        error: 'This administrator account must sign in using Gmail.',
      });
    }

    let formattedPhone = '';
    if (rawPhone) {
      const phoneCheck = validatePhoneForCountry(rawPhone, 'KI');
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error });
      }
      formattedPhone = phoneCheck.formatted;
    }

    const uid = `em_${crypto.randomBytes(12).toString('hex')}`;
    const referralCode = `TRW-${uid.slice(3, 9).toUpperCase()}`;
    const createdUser = await registerCanonicalUser({
      uid,
      email: emailNormalized,
      fullName,
      phone: formattedPhone,
      referralCode,
      authMethod: 'email',
      emailNormalized,
      phoneNormalized: formattedPhone,
      passwordHash: hashPassword(password),
    });
    if (!createdUser) {
      return res.status(409).json({ error: 'An account with this email or phone already exists. Please sign in instead.' });
    }

    const payload = await buildCustomAuthPayload(createdUser, 'email');
    setSessionCookie(res, payload.token, req);
    return res.status(201).json(payload);
  } catch (error) {
    console.error('Email registration failed:', error);
    return res.status(500).json({ error: 'Unable to create account right now. Please try again.' });
  }
});

app.post('/api/auth/email/login', authRateLimiter, async (req, res) => {
  try {
    await ensureSeeded();
    const emailNormalized = normalizeEmailAddress(req.body?.email);
    const password = String(req.body?.password || '');

    if (!isValidEmailFormat(emailNormalized) || !password) {
      return res.status(400).json({ error: 'Please enter both your email address and password.' });
    }

    const creds = await db
      .select()
      .from(userCredentials)
      .where(eq(userCredentials.emailNormalized, emailNormalized))
      .limit(1);

    if (!creds[0] || !verifyPassword(password, creds[0].passwordHash)) {
      return res.status(401).json({
        error: 'Invalid email or password. If you signed up with Gmail, use Sign in with Gmail or Find my account.',
      });
    }

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, creds[0].userUid))
      .limit(1);

    if (!userRows[0]) {
      return res.status(401).json({ error: 'Account could not be loaded. Please try Find my account.' });
    }

    const payload = await buildCustomAuthPayload(userRows[0], 'email');
    setSessionCookie(res, payload.token, req);
    return res.json(payload);
  } catch (error) {
    console.error('Email sign-in failed:', error);
    return res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

app.post('/api/auth/phone/register', authRateLimiter, async (req, res) => {
  try {
    await ensureSeeded();
    const fullName = String(req.body?.fullName || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (!fullName || fullName.length < 2 || fullName.length > 80) {
      return res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
    }

    const phoneCheck = validatePhoneForCountry(rawPhone, 'KI');
    if (!phoneCheck.valid) {
      return res.status(400).json({ error: phoneCheck.error });
    }

    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Passcode or password must be at least 6 characters.' });
    }

    const phoneNormalized = phoneCheck.formatted;
    const uid = `ph_${crypto.randomBytes(12).toString('hex')}`;
    const digitsOnly = phoneNormalized.replace(/\D/g, '');
    const placeholderEmail = `ki-${digitsOnly}@phone.tarawaride.ki`;
    const referralCode = `TRW-${uid.slice(3, 9).toUpperCase()}`;

    const createdUser = await registerCanonicalUser({
      uid,
      email: placeholderEmail,
      fullName,
      phone: phoneNormalized,
      referralCode,
      authMethod: 'phone',
      emailNormalized: '',
      phoneNormalized,
      passwordHash: hashPassword(password),
    });
    if (!createdUser) {
      return res.status(409).json({
        error: 'This Kiribati phone number is already registered. Please sign in or use Find my account.',
      });
    }

    const payload = await buildCustomAuthPayload(createdUser, 'phone');
    setSessionCookie(res, payload.token, req);
    return res.status(201).json(payload);
  } catch (error) {
    console.error('Kiribati phone registration failed:', error);
    return res.status(500).json({ error: 'Unable to create phone account right now. Please try again.' });
  }
});

app.post('/api/auth/phone/login', authRateLimiter, async (req, res) => {
  try {
    await ensureSeeded();
    const rawPhone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    const phoneCheck = validatePhoneForCountry(rawPhone, 'KI');
    if (!phoneCheck.valid) {
      return res.status(400).json({ error: phoneCheck.error });
    }
    if (!password) {
      return res.status(400).json({ error: 'Please enter your password or passcode.' });
    }

    const creds = await db
      .select()
      .from(userCredentials)
      .where(eq(userCredentials.phoneNormalized, phoneCheck.formatted))
      .limit(1);

    if (!creds[0] || !verifyPassword(password, creds[0].passwordHash)) {
      return res.status(401).json({
        error: 'Invalid Kiribati phone number or password.',
      });
    }

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, creds[0].userUid))
      .limit(1);

    if (!userRows[0]) {
      return res.status(401).json({ error: 'Account could not be loaded. Please try Find my account.' });
    }

    const payload = await buildCustomAuthPayload(userRows[0], 'phone');
    setSessionCookie(res, payload.token, req);
    return res.json(payload);
  } catch (error) {
    console.error('Kiribati phone sign-in failed:', error);
    return res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

app.post('/api/auth/find-account', lookupRateLimiter, async (req, res) => {
  try {
    await ensureSeeded();
    const rawQuery = String(req.body?.query || '').trim();
    if (!rawQuery || rawQuery.length > 160) {
      return res.status(400).json({
        error: 'Enter your email address or Kiribati mobile number (e.g. +686 7300 4120).',
      });
    }

    let matchedUser: typeof users.$inferSelect | null = null;
    let matchedCred: typeof userCredentials.$inferSelect | null = null;

    if (rawQuery.includes('@')) {
      const emailNormalized = normalizeEmailAddress(rawQuery);
      if (!isValidEmailFormat(emailNormalized)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      const [credRows, userRows] = await Promise.all([
        db
          .select()
          .from(userCredentials)
          .where(eq(userCredentials.emailNormalized, emailNormalized))
          .limit(1),
        db
          .select()
          .from(users)
          .where(ilike(users.email, emailNormalized))
          .limit(1),
      ]);
      matchedCred = credRows[0] || null;
      matchedUser = userRows[0] || null;
      if (!matchedUser && matchedCred) {
        const byUid = await db
          .select()
          .from(users)
          .where(eq(users.uid, matchedCred.userUid))
          .limit(1);
        matchedUser = byUid[0] || null;
      }
    } else {
      const phoneCheck = validatePhoneForCountry(rawQuery, 'KI');
      if (!phoneCheck.valid) {
        return res.status(400).json({
          error: 'Enter a valid email address or Kiribati phone number (e.g. +686 7300 4120).',
        });
      }
      const phoneNormalized = phoneCheck.formatted;
      const [credRows, userRows] = await Promise.all([
        db
          .select()
          .from(userCredentials)
          .where(eq(userCredentials.phoneNormalized, phoneNormalized))
          .limit(1),
        db
          .select()
          .from(users)
          .where(eq(users.phone, phoneNormalized))
          .limit(1),
      ]);
      matchedCred = credRows[0] || null;
      matchedUser = userRows[0] || null;
      if (!matchedUser && matchedCred) {
        const byUid = await db
          .select()
          .from(users)
          .where(eq(users.uid, matchedCred.userUid))
          .limit(1);
        matchedUser = byUid[0] || null;
      }
    }

    if (!matchedUser) {
      return res.json({
        found: false,
        message: 'No Tarawa Ride account matched that email or Kiribati phone number.',
      });
    }

    if (!matchedCred) {
      const credByUid = await db
        .select()
        .from(userCredentials)
        .where(eq(userCredentials.userUid, matchedUser.uid))
        .limit(1);
      matchedCred = credByUid[0] || null;
    }

    const signInMethods: Array<'gmail' | 'email' | 'phone'> = [];
    if (matchedCred) {
      if (matchedCred.emailNormalized) signInMethods.push('email');
      if (matchedCred.phoneNormalized) signInMethods.push('phone');
    } else {
      signInMethods.push('gmail');
    }

    const isPlaceholderPhoneEmail = matchedUser.email.endsWith('@phone.tarawaride.ki');
    const maskedEmail =
      matchedUser.email && !isPlaceholderPhoneEmail
        ? maskEmailHint(matchedUser.email)
        : null;
    const maskedPhone = matchedUser.phone ? maskPhoneHint(matchedUser.phone) : null;

    let hint = 'Use your linked sign-in option below to access your account.';
    if (signInMethods.includes('gmail')) {
      hint = 'This account is linked to Google / Gmail. Tap "Continue with Gmail" to sign in.';
    } else if (signInMethods.includes('phone') && !signInMethods.includes('email')) {
      hint = 'This account uses your Kiribati mobile number (+686). Tap "Sign in with Phone" below.';
    } else if (signInMethods.includes('email')) {
      hint = 'This account uses email and password sign-in. Tap "Sign in with Email" below.';
    }

    return res.json({
      found: true,
      maskedName: maskNameHint(matchedUser.fullName),
      maskedEmail,
      maskedPhone,
      signInMethods,
      hint,
    });
  } catch (error) {
    console.error('Find my account failed:', error);
    return res.status(500).json({ error: 'Unable to look up account right now. Please try again.' });
  }
});

// ------------------------------------------------------------------
// AUTHENTICATED USER PROFILE & WORKSPACE
// ------------------------------------------------------------------

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const dbUser = req.dbUser!;
    const driverRows = await db
      .select()
      .from(drivers)
      .where(eq(drivers.uid, dbUser.uid))
      .limit(1);

    res.json({
      user: dbUser,
      driverProfile: driverRows[0] || null,
      authMethod: req.authMethod || 'google',
      isOwner:
        dbUser.role === 'owner' ||
        dbUser.role === 'admin',
    });
  } catch (error) {
    console.error('Failed to load profile:', error);
    res.status(500).json({ error: 'Unable to load profile.' });
  }
});

app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body: unknown = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Provide profile details to save.' });
    }

    const profileFields = new Set(['fullName', 'phone', 'preferredCityId', 'avatarUrl']);
    const entries = Object.entries(body);
    if (
      entries.length === 0 ||
      entries.some(([key]) => !profileFields.has(key))
    ) {
      return res.status(400).json({
        error: 'Only your name, phone number, preferred city and profile picture can be changed.',
      });
    }

    const updates: Partial<typeof users.$inferInsert> = {};
    for (const [key, value] of entries) {
      if (key === 'fullName') {
        if (typeof value !== 'string') {
          return res.status(400).json({ error: 'Enter a valid full name.' });
        }
        const fullName = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ');
        if (fullName.length < 2 || fullName.length > 100) {
          return res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
        }
        updates.fullName = fullName;
      } else if (key === 'phone') {
        if (
          typeof value !== 'string' ||
          value.length > 40 ||
          !/^[+\d\s().-]*$/.test(value)
        ) {
          return res.status(400).json({ error: 'Enter a valid Kiribati phone number.' });
        }
        if (!value.trim()) {
          if (req.authMethod === 'phone') {
            return res.status(400).json({
              error: 'A phone sign-in account must keep a valid phone number.',
            });
          }
          updates.phone = '';
        } else {
          const phoneCheck = validatePhoneForCountry(value, 'KI');
          if (!phoneCheck.valid) {
            return res.status(400).json({
              error: phoneCheck.error || 'Invalid phone number for Kiribati.',
              field: 'phone',
              example: phoneCheck.example,
            });
          }
          updates.phone = phoneCheck.formatted;
        }
      } else if (key === 'preferredCityId') {
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
          return res.status(400).json({ error: 'Select a valid preferred city.' });
        }
        const [city] = await db
          .select({ id: cities.id })
          .from(cities)
          .where(and(eq(cities.id, value), eq(cities.countryCode, 'KI'), eq(cities.isActive, true)))
          .limit(1);
        if (!city) {
          return res.status(400).json({ error: 'Select an active city in Kiribati.' });
        }
        updates.preferredCityId = city.id;
      } else if (key === 'avatarUrl') {
        if (typeof value !== 'string' || value.length > 2048) {
          return res.status(400).json({ error: 'Profile picture URL must be 2,048 characters or fewer.' });
        }
        const avatarUrl = value.trim();
        if (/[\u0000-\u001f\u007f]/.test(avatarUrl)) {
          return res.status(400).json({ error: 'Enter a valid profile picture URL.' });
        }
        if (avatarUrl) {
          if (avatarUrl.startsWith('/') && !avatarUrl.startsWith('//') && !avatarUrl.includes('\\')) {
            updates.avatarUrl = avatarUrl;
          } else {
            let parsedUrl: URL;
            try {
              parsedUrl = new URL(avatarUrl);
            } catch {
              return res.status(400).json({ error: 'Use an HTTPS URL or a same-site image path.' });
            }
            if (
              parsedUrl.protocol !== 'https:' ||
              parsedUrl.username ||
              parsedUrl.password
            ) {
              return res.status(400).json({ error: 'Profile picture URLs must use HTTPS.' });
            }
            updates.avatarUrl = parsedUrl.toString();
          }
        } else {
          updates.avatarUrl = '';
        }
      }
    }

    const uid = req.dbUser!.uid;
    const result = await updateCanonicalProfile(uid, updates, req.authMethod === 'phone');
    if (result.conflict) {
      return res.status(409).json({ error: 'That phone number is already linked to another account.' });
    }
    if (!result.user) {
      return res.status(404).json({ error: 'Your account profile could not be found.' });
    }
    return res.json({ user: result.user });
  } catch (error) {
    console.error('Failed to update profile:', error);
    return res.status(500).json({ error: 'Unable to save profile changes right now.' });
  }
});

// Permanent Account & Personal Data Deletion (Google Play & Apple App Store compliance)
app.delete('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    // Enforce same-origin CSRF check when request authenticates via HttpOnly session cookie
    const hasBearerToken = Boolean(
      req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
    );
    if (!hasBearerToken) {
      const originHeader = String(req.headers.origin || req.headers.referer || '');
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      let originHost = '';
      try {
        if (originHeader) {
          originHost = new URL(originHeader).host.toLowerCase();
        }
      } catch {
        originHost = '';
      }
      if (!originHost || !expectedHost || originHost !== expectedHost) {
        return res.status(403).json({
          error: 'Cross-site account deletion requests are not permitted.',
        });
      }
    }

    const confirmText = String(req.body?.confirmText || '').trim().toUpperCase();
    if (confirmText !== 'DELETE') {
      return res.status(400).json({
        error: 'Please type DELETE to confirm permanent account deletion.',
      });
    }

    const providerCleanupImplemented: boolean = false;
    if (!providerCleanupImplemented) {
      return res.status(503).json({ error: 'Account deletion is temporarily unavailable while secure cleanup is being completed.' });
    }

    const dbUser = req.dbUser!;
    const [approvalAudit] = await db
    .select({ id: identityApprovalAudit.id })
    .from(identityApprovalAudit)
    .where(eq(identityApprovalAudit.canonicalUid, dbUser.uid))
    .limit(1);
  if (approvalAudit) {
    return res.status(409).json({
      error: 'This identity has approval history and requires a separately reviewed retention-safe deletion procedure.',
    });
  }

  const identities = await db
    .select({ firebaseProjectId: googleIdentityLinks.firebaseProjectId, firebaseUid: googleIdentityLinks.firebaseUid })
    .from(googleIdentityLinks)
    .where(eq(googleIdentityLinks.canonicalUid, dbUser.uid));
  const currentProjectId = adminAuth.app.options.projectId;
  const externalIdentity = identities.find((identity) => identity.firebaseProjectId !== currentProjectId);
  if (externalIdentity) {
    return res.status(409).json({
      error: 'This account has identities in another Firebase project and requires a separately reviewed cross-project deletion procedure.',
    });
  }

  const uid = dbUser.uid;
    const userId = dbUser.id;
    const anonymizedUid = `deleted_${crypto
      .createHash('sha256')
      .update(uid)
      .digest('hex')
      .slice(0, 12)}`;

    let removedDriver = false;

    await db.transaction(async (tx) => {
      const [deletionJob] = await tx.insert(accountDeletionJobs).values({
        canonicalUid: uid,
        requestedByUid: uid,
        status: 'pending',
      }).returning();
      for (const identity of identities) {
        await tx.insert(accountDeletionIdentityOutbox).values({
          jobId: deletionJob.id,
          firebaseProjectId: identity.firebaseProjectId,
          firebaseUidFingerprint: crypto.createHash('sha256').update(identity.firebaseUid).digest('hex'),
          action: 'delete',
          status: 'pending',
        });
      }
      const ownedDrivers = await tx
        .select({ id: drivers.id })
        .from(drivers)
        .where(or(eq(drivers.uid, uid), eq(drivers.userId, userId)));
      const ownedDriverIds = ownedDrivers.map((d) => d.id);
      removedDriver = ownedDriverIds.length > 0;

      if (ownedDriverIds.length > 0) {
        await tx
          .delete(driverDocuments)
          .where(
            or(
              eq(driverDocuments.driverUid, uid),
              inArray(driverDocuments.driverId, ownedDriverIds)
            )
          );
      } else {
        await tx.delete(driverDocuments).where(eq(driverDocuments.driverUid, uid));
      }

      await tx.delete(drivers).where(or(eq(drivers.uid, uid), eq(drivers.userId, userId)));
      await tx.delete(passengerDocuments).where(eq(passengerDocuments.userUid, uid));
      await tx.delete(passengerPaymentMethods).where(eq(passengerPaymentMethods.userUid, uid));
      await tx.delete(rewardTransactions).where(eq(rewardTransactions.userUid, uid));
      await tx.delete(payoutRequests).where(eq(payoutRequests.driverUid, uid));
      await tx.delete(safetyIncidents).where(eq(safetyIncidents.reporterUid, uid));
      await tx.delete(rideMessages).where(eq(rideMessages.senderUid, uid));

      // Cancel unaccepted open requests created by this passenger and anonymize trip history
      await tx
        .update(rides)
        .set({
          status: 'cancelled',
          passengerUid: anonymizedUid,
          passengerName: 'Deleted Passenger',
        })
        .where(and(eq(rides.passengerUid, uid), eq(rides.status, 'requested')));

      await tx
        .update(rides)
        .set({
          passengerUid: anonymizedUid,
          passengerName: 'Deleted Passenger',
        })
        .where(eq(rides.passengerUid, uid));

      await tx
        .update(rides)
        .set({
          driverUid: null,
          driverName: 'Deleted Driver',
        })
        .where(eq(rides.driverUid, uid));

      await tx.delete(googleIdentityLinks).where(eq(googleIdentityLinks.canonicalUid, uid));
      await tx.delete(userCredentials).where(eq(userCredentials.userUid, uid));
      await tx
        .update(users)
        .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
        .where(eq(users.uid, uid));
      await tx.delete(users).where(eq(users.uid, uid));
      await tx
        .update(accountDeletionJobs)
        .set({ status: 'completed', completedAt: new Date(), updatedAt: new Date() })
        .where(eq(accountDeletionJobs.id, deletionJob.id));
      await tx
        .update(accountDeletionIdentityOutbox)
        .set({ status: 'completed', updatedAt: new Date() })
        .where(eq(accountDeletionIdentityOutbox.jobId, deletionJob.id));
    });

    if (req.authMethod === 'google') {
      try {
        const firebaseUid = ('uid' in req.user!) ? String(req.user.uid || '') : '';
        if (!firebaseUid) throw new Error('Missing verified Firebase UID');
        await adminAuth.revokeRefreshTokens(firebaseUid);
        await adminAuth.deleteUser(firebaseUid);
      } catch (firebaseErr) {
        console.warn('Firebase Auth deleteUser skipped or already removed:', firebaseErr);
      }
    }

    clearSessionCookie(res, req);

    if (removedDriver) {
      broadcastEvent('driver:location', { uid, isOnline: false }, (c) => c.isAuthenticated);
      broadcastEvent('catalog:updated', { reason: 'driver_deleted' });
    }

    return res.json({ ok: true, deleted: true });
  } catch (error) {
    console.error('Account deletion failed:', error);
    return res.status(500).json({
      error: 'Unable to delete your account right now. Please try again.',
    });
  }
});

// Server-side Reverse Geocoding & Nearby Destination Lookup (avoids client CORS & deprecated JS Geocoder)
// Reference: https://developers.google.com/maps/documentation/geocoding?utm_campaign=gmp_mcp_codeassist_v1_aistudio
app.get('/api/maps/reverse-geocode', requireAuth, async (req: AuthRequest, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const countryCode = req.dbUser!.countryCode || 'KI';
    if (!canUseOperatingCountry(req.dbUser!.uid, countryCode)) {
      return res.status(403).json({ error: 'Your account is not authorized for this operating area.' });
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    }

    const roundedLat = Math.round(lat * 100000) / 100000;
    const roundedLng = Math.round(lng * 100000) / 100000;

    // Compute closest known Kiribati landmarks so passenger can snap to a nearby destination
    const nearbySpots = OFFLINE_GAZETTEER.filter((place) => place.countryCode === countryCode).map((place) => ({
      id: place.id,
      name: place.name,
      address: `${place.name}, ${place.city}`,
      lat: place.lat,
      lng: place.lng,
      category: place.category,
      countryCode: place.countryCode,
      distanceKm: Math.round(haversineKm(roundedLat, roundedLng, place.lat, place.lng) * 100) / 100,
    }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 4);

    let exactAddress = '';
    let source: 'google_geocode' | 'nearby_landmark' | 'coordinates' = 'coordinates';
    let quotaExceeded = false;

    const apiKey = (
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();

    if (apiKey) {
      try {
        const geocodeUrl = new URL('https://geocode.googleapis.com/v4/geocode/location');
        geocodeUrl.searchParams.set('location.latitude', String(roundedLat));
        geocodeUrl.searchParams.set('location.longitude', String(roundedLng));
        geocodeUrl.searchParams.set('languageCode', 'en');
        geocodeUrl.searchParams.set('regionCode', countryCode);

        const geoRes = await fetch(geocodeUrl.toString(), {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,plusCode',
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          },
        });

        if (geoRes.status === 429) {
          quotaExceeded = true;
        } else if (geoRes.ok) {
          const geoData = (await geoRes.json()) as {
            results?: Array<{ formattedAddress?: string }>;
            plusCode?: { compoundCode?: string };
          };
          const topAddress = geoData.results?.[0]?.formattedAddress?.trim();
          const compound = geoData.plusCode?.compoundCode?.trim();
          if (topAddress) {
            exactAddress = topAddress;
            source = 'google_geocode';
          } else if (compound) {
            exactAddress = compound;
            source = 'google_geocode';
          }
        }
      } catch {
        // Gracefully fall back to nearby landmark / exact coordinates when offline or unreachable
      }
    }

    if (!exactAddress) {
      const closest = nearbySpots[0];
      if (closest && closest.distanceKm <= 0.35) {
        exactAddress = `${closest.name} (${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)})`;
        source = 'nearby_landmark';
      } else if (closest && closest.distanceKm <= 4.0) {
        exactAddress = `Near ${closest.name} (${closest.distanceKm.toFixed(1)} km · ${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)})`;
        source = 'nearby_landmark';
      } else {
        exactAddress = `Pinned Spot (${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)})`;
        source = 'coordinates';
      }
    }

    return res.json({
      lat: roundedLat,
      lng: roundedLng,
      exactAddress,
      source,
      quotaExceeded,
      nearbySpots: nearbySpots.map(({ id, name, address, lat: sLat, lng: sLng, distanceKm }) => ({
        id,
        name,
        address,
        lat: sLat,
        lng: sLng,
        distanceKm,
      })),
    });
  } catch (error) {
    console.error('Reverse geocode lookup failed:', error);
    return res.status(500).json({ error: 'Unable to look up pinned map spot right now.' });
  }
});

// Trial Demo Feedback & Bug Reports (stored in safety_incidents for Owner review in Admin Operations)
app.post('/api/trial-feedback', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating || 5))));
    const topic = String(req.body?.topic || 'General Trial Feedback').trim().slice(0, 60);
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    const deviceHint = String(req.body?.deviceHint || '').trim().slice(0, 80);

    if (message.length < 4) {
      return res.status(400).json({
        error: 'Please enter a short note about what worked well or what needs fixing.',
      });
    }

    const severity = rating <= 2 || /bug|error|broken|crash/i.test(topic) ? 'medium' : 'low';
    const description = `[TRIAL ${rating}/5 ★ · ${topic}] ${message}${deviceHint ? ` (${deviceHint})` : ''}`;

    const [inserted] = await db
      .insert(safetyIncidents)
      .values({
        reporterUid: req.dbUser!.uid,
        reporterName: req.dbUser!.fullName || 'Trial Tester',
        reporterRole: req.dbUser!.role || 'passenger',
        countryCode: req.dbUser!.countryCode || 'KI',
        severity,
        category: 'trial_feedback',
        description,
        status: 'open',
      })
      .returning();

    res.status(201).json({ ok: true, feedbackId: inserted.id });
  } catch (error) {
    console.error('Submit trial feedback failed:', error);
    res.status(500).json({ error: 'Unable to submit feedback right now. Please try again.' });
  }
});

app.patch('/api/me/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { countryCode, preferredLanguage, preferredCurrency, phone, fullName } = req.body;
    const requestedCountry = countryCode
      ? String(countryCode).trim().toUpperCase()
      : (req.dbUser!.countryCode || 'KI');
    if (
      requestedCountry !== (req.dbUser!.countryCode || 'KI') ||
      !canUseOperatingCountry(req.dbUser!.uid, requestedCountry)
    ) {
      return res.status(403).json({
        error: 'Use the authorized development area selector to change operating areas.',
      });
    }
    const effectiveCountry = requestedCountry;
    let formattedPhone: string | undefined;

    if (phone !== undefined && String(phone).trim() !== '') {
      const phoneCheck = validatePhoneForCountry(String(phone), effectiveCountry);
      if (!phoneCheck.valid) {
        return res.status(400).json({
          error: phoneCheck.error || 'Invalid phone number for selected country.',
          field: 'phone',
          example: phoneCheck.example,
        });
      }
      formattedPhone = phoneCheck.formatted;
    } else if (phone === '') {
      formattedPhone = '';
    }

    if (preferredLanguage !== undefined && !['en', 'gil'].includes(String(preferredLanguage))) {
      return res.status(400).json({
        error: 'Only English and Taetae ni Kiribati are supported.',
      });
    }

    const updated = await db
      .update(users)
      .set({
        ...(countryCode ? { countryCode: String(countryCode) } : {}),
        ...(preferredLanguage ? { preferredLanguage: String(preferredLanguage) } : {}),
        ...(preferredCurrency ? { preferredCurrency: String(preferredCurrency) } : {}),
        ...(formattedPhone !== undefined ? { phone: formattedPhone } : {}),
        ...(fullName ? { fullName: String(fullName) } : {}),
      })
      .where(eq(users.uid, req.dbUser!.uid))
      .returning();

    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Failed to update preferences:', error);
    res.status(500).json({ error: 'Unable to update preferences.' });
  }
});

// ------------------------------------------------------------------
// PASSENGER RIDE BOOKING, MESSAGING, RATINGS, SOS
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// PASSENGER LINKED PAYMENT METHODS (ANZ PACIFIC & CREDIT/DEBIT CARDS)
// ------------------------------------------------------------------

const REQUIRED_DRIVER_DOC_TYPES = [
  'drivers_license',
  'vehicle_registration',
  'commercial_insurance',
  'police_clearance',
  'roadworthy_inspection',
  'dashcam_emergency_kit',
] as const;

const DRIVER_DOC_LABELS: Record<string, string> = {
  vehicle_photo: 'Vehicle Exterior Photo (Shown to Passengers)',
  drivers_license: "Driver's License (Front & Back)",
  vehicle_registration: 'Vehicle Registration & PSV Permit',
  commercial_insurance: 'Commercial Ride-Hail Insurance',
  police_clearance: 'Police Clearance / Background Check',
  roadworthy_inspection: 'Roadworthiness & Safety Inspection',
  dashcam_emergency_kit: 'Dashcam & Emergency Safety Kit Proof',
};

function detectCardBrand(digits: string, providerType: string): string {
  if (providerType === 'anz_pacific') return 'ANZ Pacific';
  if (digits.startsWith('4')) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Debit / Credit Card';
}

function isValidLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (doubleNext) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}

function isCardExpiryValid(expiryRaw: string): boolean {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiryRaw.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

async function getDevelopmentPaymentAuthorization(userRow: typeof users.$inferSelect) {
  const databaseResult = await db.execute(sql`SELECT current_database() AS database_name`);
  const databaseName = String(
    (databaseResult.rows[0] as { database_name?: unknown } | undefined)?.database_name || ''
  );
  let operatingAreaAuthorized = false;
  if (userRow.countryCode === UTAH_TEST_COUNTRY_CODE && userRow.preferredCityId != null) {
    const [activeCity] = await db
      .select({ id: cities.id })
      .from(cities)
      .where(
        and(
          eq(cities.id, userRow.preferredCityId),
          eq(cities.countryCode, UTAH_TEST_COUNTRY_CODE),
          eq(cities.isActive, true)
        )
      )
      .limit(1);
    operatingAreaAuthorized = Boolean(activeCity);
  }

  return {
    uid: userRow.uid,
    countryCode: userRow.countryCode,
    operatingAreaAuthorized,
    databaseName,
  };
}

async function evaluatePassengerCompliance(
  userRow: typeof users.$inferSelect,
  knownDevelopmentAuthorization?: Awaited<ReturnType<typeof getDevelopmentPaymentAuthorization>>
) {
  const [freshUsers, methods, countryRows] = await Promise.all([
    db.select().from(users).where(eq(users.uid, userRow.uid)).limit(1),
    db
      .select()
      .from(passengerPaymentMethods)
      .where(eq(passengerPaymentMethods.userUid, userRow.uid))
      .orderBy(desc(passengerPaymentMethods.isDefault), desc(passengerPaymentMethods.createdAt)),
    db
      .select()
      .from(countries)
      .where(eq(countries.code, userRow.countryCode || 'KI'))
      .limit(1),
  ]);

  const user = freshUsers[0] || userRow;
  const developmentAuthorization =
    knownDevelopmentAuthorization || (await getDevelopmentPaymentAuthorization(user));
  const countryCashAllowed = countryRows[0]?.cashAllowed ?? true;
  const countryCode = user.countryCode || 'KI';
  const countryName = countryRows[0]?.name || 'selected market';
  const hasFullName = Boolean(
    user.fullName && user.fullName.trim().length >= 2 && user.fullName.trim() !== 'Traveler'
  );
  const phoneCheck = validatePhoneForCountry(user.phone || '', user.countryCode || 'KI');
  const hasVerifiedPhone = phoneCheck.valid;

  const defaultPaymentMethod = methods.find((m) => m.isDefault) || methods[0] || null;
  const hasLinkedCard = false;
  const hasDevelopmentTestLedger = isDevelopmentPaymentSimulationAuthorized(
    developmentAuthorization
  );

  const missingRequirements: string[] = [];
  if (!hasFullName) missingRequirements.push('Passenger full name');
  if (!hasVerifiedPhone) {
    const format = getCountryFormatSpec(countryCode);
    missingRequirements.push(`Verified ${countryName} mobile number (${format.dialCode})`);
  }
  if (!hasLinkedCard && !countryCashAllowed && !hasDevelopmentTestLedger) {
    missingRequirements.push('Linked payment card for test-mode checkout');
  }

  return {
    documents: [] as Array<typeof passengerDocuments.$inferSelect>,
    paymentMethods: methods,
    compliance: {
      hasFullName,
      hasVerifiedPhone,
      uploadedDocTypes: [] as string[],
      missingDocTypes: [] as string[],
      requiredDocCount: 0,
      uploadedDocCount: 0,
      hasLinkedCard,
      cashAllowed: countryCashAllowed,
      developmentTestPaymentAvailable: hasDevelopmentTestLedger,
      defaultPaymentMethod,
      isReadyToRide: hasFullName && hasVerifiedPhone && (hasLinkedCard || countryCashAllowed || hasDevelopmentTestLedger),
      missingRequirements,
    },
  };
}

const MIN_DRIVER_VEHICLE_YEAR = 2015;

function validateDriverVehicleYear(rawYear: unknown, vehicleModel?: string) {
  const maxYear = new Date().getFullYear();
  const parsedYear = Number(rawYear);
  if (!Number.isInteger(parsedYear) || parsedYear < MIN_DRIVER_VEHICLE_YEAR || parsedYear > maxYear) {
    return {
      valid: false as const,
      field: 'vehicleYear' as const,
      error: `Only vehicles manufactured from ${MIN_DRIVER_VEHICLE_YEAR} to ${maxYear} are allowed.`,
    };
  }
  const embeddedYears = String(vehicleModel || '').match(/\b(19\d{2}|20\d{2})\b/g) || [];
  for (const token of embeddedYears) {
    const y = Number(token);
    if (y < MIN_DRIVER_VEHICLE_YEAR || y > maxYear) {
      return {
        valid: false as const,
        field: 'vehicleModel' as const,
        error: `Vehicle model year ${y} is not eligible. Only ${MIN_DRIVER_VEHICLE_YEAR}–${maxYear} vehicles are allowed.`,
      };
    }
  }
  return { valid: true as const, year: parsedYear };
}

async function evaluateDriverCompliance(
  uid: string,
  executor: Pick<typeof db, 'select'> = db
) {
  const [driverRows, docs] = await Promise.all([
    executor.select().from(drivers).where(eq(drivers.uid, uid)).limit(1),
    executor
      .select()
      .from(driverDocuments)
      .where(eq(driverDocuments.driverUid, uid))
      .orderBy(desc(driverDocuments.uploadedAt)),
  ]);

  const driver = driverRows[0] || null;
  const driverCountryCode = driver?.countryCode || 'KI';
  const countryRows = await executor
    .select({ commercialInsuranceRequired: countries.commercialInsuranceRequired })
    .from(countries)
    .where(eq(countries.code, driverCountryCode))
    .limit(1);
  const commercialInsuranceRequired = Boolean(countryRows[0]?.commercialInsuranceRequired);

  const maxYear = new Date().getFullYear();
  const hasEligibleVehicleYear = Boolean(
    driver &&
      Number.isInteger(driver.vehicleYear) &&
      driver.vehicleYear >= MIN_DRIVER_VEHICLE_YEAR &&
      driver.vehicleYear <= maxYear
  );
  const hasInsurancePolicy = !commercialInsuranceRequired || Boolean(driver && driver.insurancePolicy.trim().length >= 3);
  const hasProfile = Boolean(
    driver &&
      driver.fullName.trim().length >= 2 &&
      driver.phone.trim().length >= 5 &&
      driver.vehicleMake.trim().length >= 2 &&
      driver.vehicleModel.trim().length >= 1 &&
      hasEligibleVehicleYear &&
      driver.plateNumber.trim().length >= 2 &&
      driver.licenseNumber.trim().length >= 3 &&
      hasInsurancePolicy
  );

  const requiredDocTypes = commercialInsuranceRequired
    ? [...REQUIRED_DRIVER_DOC_TYPES]
    : REQUIRED_DRIVER_DOC_TYPES.filter((t) => t !== 'commercial_insurance');
  const today = new Date().toISOString().slice(0, 10);
  const currentVerifiedDocs = docs.filter((doc) => {
    if (doc.status !== 'verified') return false;
    if (!doc.expiryDate) return true;
    return /^\d{4}-\d{2}-\d{2}$/.test(doc.expiryDate) && doc.expiryDate >= today;
  });
  const uploadedDocSet = new Set(currentVerifiedDocs.map((d) => d.docType));
  const missingDocTypes = requiredDocTypes.filter((t) => !uploadedDocSet.has(t));
  const safetyChecklistDone = Boolean(driver?.safetyChecklistDone);
  const verificationApproved = driver?.verificationStatus === 'approved';
  const backgroundCheckPassed = driver?.backgroundCheckStatus === 'passed';

  const isBlockedStatus =
    driver?.verificationStatus === 'suspended' || driver?.verificationStatus === 'rejected';

  const missingRequirements: string[] = [];
  if (isBlockedStatus) {
    missingRequirements.push(
      `Your driver account is currently ${driver?.verificationStatus}. Contact Tarawa Ride support.`
    );
  }
  if (!verificationApproved) {
    missingRequirements.push('Administrative driver approval is required before going online.');
  }
  if (!backgroundCheckPassed) {
    missingRequirements.push('The driver background check must be passed before going online.');
  }
  if (!hasProfile) {
    missingRequirements.push(
      commercialInsuranceRequired
        ? `Driver profile, eligible vehicle (${MIN_DRIVER_VEHICLE_YEAR}–${maxYear}), license ID, plate number & commercial insurance policy`
        : `Driver profile, eligible vehicle (${MIN_DRIVER_VEHICLE_YEAR}–${maxYear}), license ID & plate number`
    );
  }
  for (const docType of missingDocTypes) {
    missingRequirements.push(`Document: ${DRIVER_DOC_LABELS[docType] || docType}`);
  }
  if (!safetyChecklistDone) {
    missingRequirements.push('Signed Driver Safety & Passenger Protection Checklist');
  }

  return {
    driver,
    documents: docs,
    compliance: {
      hasProfile,
      commercialInsuranceRequired,
      verificationApproved,
      backgroundCheckPassed,
      uploadedDocTypes: Array.from(uploadedDocSet),
      missingDocTypes,
      requiredDocCount: requiredDocTypes.length,
      uploadedDocCount: requiredDocTypes.length - missingDocTypes.length,
      safetyChecklistDone,
      isReadyToDrive:
        hasProfile &&
        missingDocTypes.length === 0 &&
        safetyChecklistDone &&
        verificationApproved &&
        backgroundCheckPassed &&
        !isBlockedStatus,
      missingRequirements,
    },
  };
}

async function forceOfflineIfDriverIneligible(uid: string, reason: string): Promise<void> {
  const eligibility = await evaluateDriverCompliance(uid);
  if (eligibility.compliance.isReadyToDrive) return;

  const updatedAt = new Date();
  const [offlineDriver] = await db
    .update(drivers)
    .set({ isOnline: false, lastAvailabilityAt: updatedAt, updatedAt })
    .where(and(eq(drivers.uid, uid), eq(drivers.isOnline, true)))
    .returning({ uid: drivers.uid, lastAvailabilityAt: drivers.lastAvailabilityAt });
  if (!offlineDriver) return;

  syncDriverWsAvailability(uid, false);
  broadcastEvent(
    'driver:location',
    { uid, isOnline: false, lastAvailabilityAt: offlineDriver.lastAvailabilityAt },
    (client) => client.isAuthenticated
  );
  broadcastEvent('catalog:updated', { reason });
}

const handlePassengerReadiness = async (req: AuthRequest, res: express.Response) => {
  try {
    const result = await evaluatePassengerCompliance(req.dbUser!);
    res.json({
      documents: [],
      paymentMethods: result.paymentMethods,
      compliance: result.compliance,
    });
  } catch (error) {
    console.error('Load passenger readiness failed:', error);
    res.status(500).json({ error: 'Unable to load passenger readiness status.' });
  }
};

app.get('/api/passenger/readiness', requireAuth, handlePassengerReadiness);
app.get('/api/passenger/documents', requireAuth, handlePassengerReadiness);

app.get('/api/passenger/payment-methods', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await db
      .select()
      .from(passengerPaymentMethods)
      .where(eq(passengerPaymentMethods.userUid, req.dbUser!.uid))
      .orderBy(desc(passengerPaymentMethods.isDefault), desc(passengerPaymentMethods.createdAt));
    res.json({ paymentMethods: list });
  } catch (error) {
    console.error('List payment methods failed:', error);
    res.status(500).json({ error: 'Unable to load saved payment methods.' });
  }
});

app.post('/api/passenger/payment-methods', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.body?.providerType === 'anz_pacific') {
      return res.status(400).json({
        error: 'ANZ Pacific payments are not configured for this application.',
      });
    }
    if (req.body?.providerType === 'card') {
      return res.status(503).json({
        error: 'Secure provider-hosted card linking is unavailable. No card was saved.',
      });
    }

    const {
      providerType,
      accountOrCardNumber,
      expiry = '',
      cvv = '',
      holderName,
      label,
      makeDefault = true,
    } = req.body;

    if (providerType === 'anz_pacific') {
      return res.status(400).json({ error: 'ANZ Pacific payments are not configured for this application.' });
    }
    if (providerType !== 'card') {
      return res.status(400).json({ error: 'Choose Credit/Debit Card or ANZ Pacific.' });
    }

    const cleanHolder = String(holderName || '').trim();
    if (cleanHolder.length < 2) {
      return res.status(400).json({ error: 'Cardholder or account holder name is required.' });
    }

    const digits = String(accountOrCardNumber || '').replace(/\D/g, '');
    const cleanExpiry = String(expiry || '').trim();
    const cleanCvv = String(cvv || '').replace(/\D/g, '');

    if (providerType === 'anz_pacific') {
      if (digits.length < 7 || digits.length > 19) {
        return res.status(400).json({
          error: 'Enter a valid ANZ Pacific card or account number (7–19 digits).',
        });
      }
      if (cleanExpiry && !isCardExpiryValid(cleanExpiry)) {
        return res.status(400).json({ error: 'Card expiry must be a valid future MM/YY date.' });
      }
    } else {
      if (!isValidLuhn(digits)) {
        return res.status(400).json({
          error: 'Enter a valid Credit or Debit Card number (failed card checksum validation).',
        });
      }
      if (!isCardExpiryValid(cleanExpiry)) {
        return res.status(400).json({
          error: 'Enter a valid, unexpired card expiry date as MM/YY (e.g. 08/28).',
        });
      }
      if (cleanCvv.length < 3 || cleanCvv.length > 4) {
        return res.status(400).json({
          error: 'Enter the 3 or 4 digit security code (CVV/CVC) on your card.',
        });
      }
    }

    // PCI-safe storage: CVV and full PAN are NEVER persisted; only brand, last4, expiry, and holderName
    const last4 = digits.slice(-4);
    const cardBrand = detectCardBrand(digits, providerType);
    const cleanLabel =
      String(label || '').trim() ||
      (providerType === 'anz_pacific' ? `ANZ Pacific •••• ${last4}` : `${cardBrand} •••• ${last4}`);

    const existing = await db
      .select()
      .from(passengerPaymentMethods)
      .where(eq(passengerPaymentMethods.userUid, req.dbUser!.uid));

    const shouldBeDefault = Boolean(makeDefault) || existing.length === 0;
    if (shouldBeDefault && existing.length > 0) {
      await db
        .update(passengerPaymentMethods)
        .set({ isDefault: false })
        .where(eq(passengerPaymentMethods.userUid, req.dbUser!.uid));
    }

    const inserted = await db
      .insert(passengerPaymentMethods)
      .values({
        userUid: req.dbUser!.uid,
        providerType,
        label: cleanLabel.slice(0, 80),
        cardBrand,
        last4,
        expiry: cleanExpiry.slice(0, 10),
        holderName: cleanHolder.slice(0, 80),
        isDefault: shouldBeDefault,
      })
      .returning();

    const complianceResult = await evaluatePassengerCompliance(req.dbUser!);
    res.status(201).json({
      paymentMethod: inserted[0],
      compliance: complianceResult.compliance,
    });
  } catch (error) {
    console.error('Save payment method failed:', error);
    res.status(500).json({ error: 'Unable to link payment card.' });
  }
});

app.patch('/api/passenger/payment-methods/:id/default', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid payment method ID.' });
    }
    const found = await db
      .select()
      .from(passengerPaymentMethods)
      .where(and(eq(passengerPaymentMethods.id, id), eq(passengerPaymentMethods.userUid, req.dbUser!.uid)))
      .limit(1);
    if (!found[0]) {
      return res.status(404).json({ error: 'Payment method not found.' });
    }
    await db
      .update(passengerPaymentMethods)
      .set({ isDefault: false })
      .where(eq(passengerPaymentMethods.userUid, req.dbUser!.uid));
    const updated = await db
      .update(passengerPaymentMethods)
      .set({ isDefault: true })
      .where(and(eq(passengerPaymentMethods.id, id), eq(passengerPaymentMethods.userUid, req.dbUser!.uid)))
      .returning();
    res.json({ paymentMethod: updated[0] });
  } catch (error) {
    console.error('Set default payment method failed:', error);
    res.status(500).json({ error: 'Unable to set default payment method.' });
  }
});

app.delete('/api/passenger/payment-methods/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid payment method ID.' });
    }
    const deleted = await db
      .delete(passengerPaymentMethods)
      .where(and(eq(passengerPaymentMethods.id, id), eq(passengerPaymentMethods.userUid, req.dbUser!.uid)))
      .returning({ id: passengerPaymentMethods.id });
    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Payment method not found.' });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete payment method failed:', error);
    res.status(500).json({ error: 'Unable to remove payment method.' });
  }
});

// Meridian Rewards summary & ledger for authenticated passenger
app.get('/api/passenger/rewards', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.uid;
    const [userRow] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const currentBalance = userRow?.rewardPoints ?? 250;

    let txns = await db
      .select()
      .from(rewardTransactions)
      .where(eq(rewardTransactions.userUid, uid))
      .orderBy(desc(rewardTransactions.createdAt))
      .limit(40);

    if (txns.length === 0 && currentBalance > 0) {
      const inserted = await db
        .insert(rewardTransactions)
        .values({
          userUid: uid,
          rideId: null,
          type: 'welcome',
          pointsDelta: currentBalance,
          discountUsd: 0,
          description: 'Welcome bonus — Tarawa Ride Rewards',
        })
        .returning();
      txns = inserted;
    }

    const lifetimeEarned = txns
      .filter((t) => t.pointsDelta > 0)
      .reduce((sum, t) => sum + t.pointsDelta, 0);

    const meta = computeRewardsMeta(currentBalance, Math.max(currentBalance, lifetimeEarned));
    res.json({
      ...meta,
      transactions: txns,
    });
  } catch (error) {
    console.error('Failed to load Tarawa Ride Rewards:', error);
    res.status(500).json({ error: 'Unable to load Tarawa Ride Rewards.' });
  }
});

app.get('/api/passenger/rides', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await db
      .select()
      .from(rides)
      .where(eq(rides.passengerUid, req.dbUser!.uid))
      .orderBy(desc(rides.createdAt))
      .limit(30);
    const enriched = await enrichRidesWithDriver(list);
    res.json({ rides: enriched });
  } catch (error) {
    console.error('Failed to list passenger rides:', error);
    res.status(500).json({ error: 'Unable to load ride history.' });
  }
});

// Atomic, idempotent driver earnings settlement helper.
// Credits the driver's availableBalanceUsd and writes separated ledger entries
// exactly once per ride (on instant acceptance of a paid ride, or fallback on completion).
async function settleRideEarningsTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  ride: typeof rides.$inferSelect,
  driverUid: string | null | undefined,
  options: { incrementTrips?: boolean } = {}
) {
  if (!shouldRecordFinancialSettlement(ride.paymentStatus)) {
    let updatedDriver: typeof drivers.$inferSelect | null = null;
    if (driverUid) {
      const [driver] = await tx.select().from(drivers).where(eq(drivers.uid, driverUid)).limit(1);
      if (driver) {
        updatedDriver = driver;
        if (options.incrementTrips) {
          const [updated] = await tx
            .update(drivers)
            .set({ totalTrips: driver.totalTrips + 1, updatedAt: new Date() })
            .where(eq(drivers.id, driver.id))
            .returning();
          updatedDriver = updated || driver;
        }
      }
    }
    return { alreadySettled: true, creditedUsd: 0, updatedDriver };
  }

  const existingLedger = await tx
    .select({ id: financialLedger.id })
    .from(financialLedger)
    .where(and(eq(financialLedger.rideId, ride.id), eq(financialLedger.entryType, 'driver_payout')))
    .limit(1);

  const alreadySettled = existingLedger.length > 0;
  const isCashRide = ride.paymentMethod.toLowerCase().includes('cash');
  let updatedDriver: typeof drivers.$inferSelect | null = null;
  let creditedUsd = 0;

  if (!alreadySettled) {
    await tx.insert(financialLedger).values([
      {
        rideId: ride.id,
        entryType: 'gross_booking',
        countryCode: ride.countryCode,
        currencyCode: ride.currencyCode,
        amountUsd: ride.grossFareUsd,
        description: isCashRide
          ? `Ride ${ride.rideCode} gross booking (AUD Cash collected by driver)`
          : `Ride ${ride.rideCode} gross booking (instant payment)`,
      },
      {
        rideId: ride.id,
        entryType: 'driver_payout',
        countryCode: ride.countryCode,
        currencyCode: ride.currencyCode,
        amountUsd: ride.driverEarningsUsd,
        description: isCashRide
          ? `Driver cash earnings retained for ${ride.rideCode}`
          : `Instant driver earnings for ${ride.rideCode}`,
      },
      {
        rideId: ride.id,
        entryType: 'commission',
        countryCode: ride.countryCode,
        currencyCode: ride.currencyCode,
        amountUsd: ride.commissionAmountUsd,
        description: `${ride.commissionPct}% commission for ${ride.rideCode}${isCashRide ? ' (cash trip)' : ''}`,
      },
      {
        rideId: ride.id,
        entryType: 'booking_fee',
        countryCode: ride.countryCode,
        currencyCode: ride.currencyCode,
        amountUsd: ride.bookingFeeUsd,
        description: `Booking fee for ${ride.rideCode}`,
      },
      {
        rideId: ride.id,
        entryType: 'service_fee',
        countryCode: ride.countryCode,
        currencyCode: ride.currencyCode,
        amountUsd: ride.serviceFeeUsd,
        description: `Service fee for ${ride.rideCode}`,
      },
      ...(ride.paymentProcessingFeeUsd > 0
        ? [
            {
              rideId: ride.id,
              entryType: 'processing_cost',
              countryCode: ride.countryCode,
              currencyCode: ride.currencyCode,
              amountUsd: ride.paymentProcessingFeeUsd,
              description: `Payment gateway fee (${ride.paymentMethod})`,
            },
          ]
        : []),
      ...(ride.tipUsd > 0
        ? [
            {
              rideId: ride.id,
              entryType: 'tip',
              countryCode: ride.countryCode,
              currencyCode: ride.currencyCode,
              amountUsd: ride.tipUsd,
              description: `Pre-selected passenger tip for ${ride.rideCode}`,
            },
          ]
        : []),
    ]);
    // For digital rides, platform credits driverEarningsUsd into driver wallet.
    // For cash rides, driver collected full cash directly; deduct platform fee from digital settlement wallet (floored at 0).
    const platformFeeUsd =
      Math.round((ride.commissionAmountUsd + ride.bookingFeeUsd + ride.serviceFeeUsd) * 100) / 100;
    creditedUsd = isCashRide ? -platformFeeUsd : ride.driverEarningsUsd;
  }

  if (driverUid) {
    const dRows = await tx.select().from(drivers).where(eq(drivers.uid, driverUid)).limit(1);
    if (dRows[0]) {
      const nextBalance = alreadySettled
        ? dRows[0].availableBalanceUsd
        : Math.max(0, Math.round((dRows[0].availableBalanceUsd + creditedUsd) * 100) / 100);
      const nextTrips = options.incrementTrips ? dRows[0].totalTrips + 1 : dRows[0].totalTrips;
      if (!alreadySettled || options.incrementTrips) {
        const updatedRows = await tx
          .update(drivers)
          .set({
            availableBalanceUsd: nextBalance,
            totalTrips: nextTrips,
            updatedAt: new Date(),
          })
          .where(eq(drivers.id, dRows[0].id))
          .returning();
        updatedDriver = updatedRows[0] || dRows[0];
      } else {
        updatedDriver = dRows[0];
      }
    }
  }

  return { alreadySettled, creditedUsd, updatedDriver };
}

app.post('/api/rides', requireAuth, async (req: AuthRequest, res) => {
  try {
    const {
      countryCode,
      cityId,
      serviceType = 'ride',
      vehicleCategorySlug = 'economy',
      pickupAddress,
      pickupLat,
      pickupLng,
      dropoffAddress,
      dropoffLat,
      dropoffLng,
      distanceKm: clientDistanceKm,
      durationMin: clientDurationMin,
      paymentMethod = 'ANZ Pacific',
      linkedPaymentId,
      passengerPhone,
      tipUsd = 0,
      promoCode = '',
      pointsToRedeem = 0,
      scheduledFor,
      adultAccompaniedConfirmed = false,
      developmentSimulation,
    } = req.body;

    const pLat = Number(pickupLat);
    const pLng = Number(pickupLng);
    const dLat = Number(dropoffLat);
    const dLng = Number(dropoffLng);
    const cleanPickup = String(pickupAddress || '').trim().slice(0, 240);
    const cleanDropoff = String(dropoffAddress || '').trim().slice(0, 240);

    if (
      !cleanPickup ||
      !cleanDropoff ||
      !Number.isFinite(pLat) ||
      !Number.isFinite(pLng) ||
      !Number.isFinite(dLat) ||
      !Number.isFinite(dLng) ||
      pLat < -90 ||
      pLat > 90 ||
      dLat < -90 ||
      dLat > 90 ||
      pLng < -180 ||
      pLng > 180 ||
      dLng < -180 ||
      dLng > 180
    ) {
      return res.status(400).json({ error: 'Valid pickup and destination locations are required.' });
    }
    if (!['ride', 'scheduled', 'corporate', 'delivery'].includes(String(serviceType))) {
      return res.status(400).json({ error: 'Invalid service type selected.' });
    }
    if (
      developmentSimulation !== undefined &&
      typeof developmentSimulation !== 'boolean'
    ) {
      return res.status(400).json({ error: 'Development simulation must be a boolean value.' });
    }
    if (developmentSimulation === true && !isDevelopmentLocationSimulationEnabled()) {
      return res.status(403).json({ error: 'Development location simulation is disabled on this server.' });
    }
    if (adultAccompaniedConfirmed !== true) {
      return res.status(400).json({
        error:
          'Safety rule confirmation required: minor or young passengers cannot ride alone and must be accompanied by an adult.',
      });
    }

    const requestedCountryCode = String(countryCode || req.dbUser!.countryCode || 'KI').trim().toUpperCase();
    if (
      requestedCountryCode !== (req.dbUser!.countryCode || 'KI') ||
      !canUseOperatingCountry(req.dbUser!.uid, requestedCountryCode)
    ) {
      return res.status(403).json({
        error: 'Your account is not authorized to request rides in this operating area.',
      });
    }
    if (
      requestedCountryCode === UTAH_TEST_COUNTRY_CODE &&
      Number(cityId) !== req.dbUser!.preferredCityId
    ) {
      return res.status(403).json({
        error: 'Select the assigned Utah test city before creating a ride.',
      });
    }
    const countryRows = await db
      .select()
      .from(countries)
      .where(and(eq(countries.code, requestedCountryCode), eq(countries.isActive, true)))
      .limit(1);
    const country = countryRows[0];
    if (!country || !country.isActive) {
      return res.status(403).json({
        error: 'The selected operating area is not active.',
      });
    }
    // Fast inline passenger phone sync so checkout never stalls on a separate pre-booking request
    let activeUser = req.dbUser!;
    if (typeof passengerPhone === 'string' && passengerPhone.trim()) {
      const phoneCheck = validatePhoneForCountry(passengerPhone.trim(), country.code);
      if (phoneCheck.valid && phoneCheck.formatted && phoneCheck.formatted !== activeUser.phone) {
        const [updatedPhoneUser] = await db
          .update(users)
          .set({ phone: phoneCheck.formatted, countryCode: country.code })
          .where(eq(users.uid, activeUser.uid))
          .returning();
        if (updatedPhoneUser) activeUser = updatedPhoneUser;
      }
    }

    // STRICT SERVER-SIDE PASSENGER PROFILE & PAYMENT GATE (Supports Cash AUD + Linked Cards/Stripe)
    const developmentAuthorization = await getDevelopmentPaymentAuthorization(activeUser);
    const passengerStatus = await evaluatePassengerCompliance(
      activeUser,
      developmentAuthorization
    );
    if (!passengerStatus.compliance.isReadyToRide) {
      return res.status(403).json({
        error: 'Complete your passenger name, verified phone number, and eligible test payment method before booking.',
        missingRequirements: passengerStatus.compliance.missingRequirements,
        compliance: passengerStatus.compliance,
      });
    }

    const paymentChoice = String(paymentMethod || '').trim().toLowerCase();
    const requestedDevelopmentTestPayment = paymentChoice === 'development_test_ledger';
    const requestedCash =
      paymentChoice === 'cash' ||
      paymentChoice === `cash (${country.currencyCode.toLowerCase()})`;

    let resolvedPaymentLabel = '';
    let isCashPayment = false;

    if (requestedDevelopmentTestPayment) {
      if (!passengerStatus.compliance.developmentTestPaymentAvailable) {
        return res.status(403).json({
          error: 'Development Test Payment is not authorized for this account or environment.',
        });
      }
      resolvedPaymentLabel = 'Development Test Payment';
    } else if (requestedCash) {
      if (!country.cashAllowed) {
        return res.status(400).json({
          error: 'Cash payments are currently disabled in this market. Please select a linked card.',
        });
      }
      isCashPayment = true;
      resolvedPaymentLabel = `Cash (${country.currencyCode})`;
    } else {
      let selectedCard = passengerStatus.compliance.defaultPaymentMethod;
      if (linkedPaymentId != null) {
        const match = passengerStatus.paymentMethods.find((m) => m.id === Number(linkedPaymentId));
        if (!match) {
          return res.status(400).json({
            error: 'Selected linked payment card was not found. Link a valid card or choose Cash.',
          });
        }
        selectedCard = match;
      }

      if (!selectedCard) {
        if (country.cashAllowed) {
          isCashPayment = true;
          resolvedPaymentLabel = `Cash (${country.currencyCode})`;
        } else {
          return res.status(403).json({
            error: 'Add a payment method configured for Stripe test mode before booking a ride.',
          });
        }
      } else {
        if (selectedCard.providerType === 'anz_pacific') {
          return res.status(400).json({
            error: 'ANZ Pacific payments are not configured for this application.',
          });
        }
        if (
          selectedCard.providerType === 'card' &&
          selectedCard.expiry &&
          !isCardExpiryValid(selectedCard.expiry)
        ) {
          return res.status(400).json({
            error: `Your linked card (${selectedCard.label}) is expired. Please link a valid card.`,
          });
        }
        resolvedPaymentLabel = `${selectedCard.cardBrand} •••• ${selectedCard.last4}`;
      }
    }

    const safeTipUsd = Math.max(0, Math.min(200, Math.round(Number(tipUsd || 0) * 100) / 100));

    // Server-side fare integrity: never allow a malicious client to undercut actual haversine distance
    const haversineDist = Math.max(0.3, haversineKm(pLat, pLng, dLat, dLng));
    const parsedClientDist = Number(clientDistanceKm);
    const computedDistance =
      Number.isFinite(parsedClientDist) && parsedClientDist >= haversineDist * 0.9 && parsedClientDist <= 250
        ? Math.round(parsedClientDist * 100) / 100
        : Math.round(haversineDist * 100) / 100;

    const minPlausibleDuration = Math.max(4, Math.round((computedDistance / 55) * 60));
    const parsedClientDur = Number(clientDurationMin);
    const computedDuration =
      Number.isFinite(parsedClientDur) && parsedClientDur >= minPlausibleDuration && parsedClientDur <= 360
        ? Math.round(parsedClientDur)
        : Math.max(4, Math.round((computedDistance / 34) * 60));

    const resolvedCity = await resolveOperatingCity(country.code, cityId);
    const effectiveCityId = resolvedCity?.id ?? 0;
    if (country.code === UTAH_TEST_COUNTRY_CODE || developmentSimulation === true) {
      const [activeCity] = await db
        .select()
        .from(cities)
        .where(
          and(
            eq(cities.id, effectiveCityId),
            eq(cities.countryCode, country.code),
            eq(cities.isActive, true)
          )
        )
        .limit(1);
      if (
        !activeCity ||
        !isInsideOperatingCity(pLat, pLng, activeCity) ||
        (country.code === UTAH_TEST_COUNTRY_CODE && !isInsideOperatingCity(dLat, dLng, activeCity))
      ) {
        return res.status(403).json({
          error:
            country.code === UTAH_TEST_COUNTRY_CODE
              ? 'Pickup and destination must both be inside the selected active Utah test area.'
              : 'The simulated pickup must be inside the selected active operating area.',
        });
      }
    }

    const { rule } = await resolvePricingRule({
      countryCode: country.code,
      cityId: effectiveCityId,
      vehicleCategorySlug: String(vehicleCategorySlug),
      serviceType: String(serviceType),
    });

    let promoPct = 0;
    let promoMax = 15;
    let appliedPromoCode = '';
    if (promoCode) {
      const promos = await db
        .select()
        .from(promoCampaigns)
        .where(eq(promoCampaigns.code, String(promoCode).trim().toUpperCase()))
        .limit(1);
      const p = promos[0];
      if (p && p.isActive && p.usedCount < p.usageLimit && (!p.countryCode || p.countryCode === country.code)) {
        promoPct = p.discountPct;
        promoMax = p.maxDiscountUsd;
        appliedPromoCode = p.code;
        await db
          .update(promoCampaigns)
          .set({ usedCount: p.usedCount + 1 })
          .where(eq(promoCampaigns.id, p.id));
      }
    }

    // Validate Meridian Rewards points redemption & compute loyalty multiplier
    const [freshUser] = await db.select().from(users).where(eq(users.uid, req.dbUser!.uid)).limit(1);
    const availablePoints = freshUser?.rewardPoints ?? 0;
    const userTxns = await db
      .select({ pointsDelta: rewardTransactions.pointsDelta })
      .from(rewardTransactions)
      .where(eq(rewardTransactions.userUid, req.dbUser!.uid));
    const lifetimeEarned = Math.max(
      availablePoints,
      userTxns.filter((t) => t.pointsDelta > 0).reduce((s, t) => s + t.pointsDelta, 0)
    );
    const rewardsMeta = computeRewardsMeta(availablePoints, lifetimeEarned);

    const preRewardBreakdown = calculateFareBreakdown({
      distanceKm: computedDistance,
      durationMin: computedDuration,
      rule,
      promoDiscountPct: promoPct,
      promoMaxDiscountUsd: promoMax,
      paymentMethod: isCashPayment ? 'cash' : resolvedPaymentLabel,
    });

    const requestedPoints = Math.max(0, Math.floor(Number(pointsToRedeem || 0)));
    const maxRedeemableUsd = Math.max(0, Math.round((preRewardBreakdown.grossFareUsd - 1) * 100) / 100);
    const maxRedeemablePoints = Math.min(availablePoints, Math.floor(maxRedeemableUsd * 100));
    const actualPointsRedeemed = Math.min(requestedPoints, maxRedeemablePoints);
    const actualRewardDiscountUsd = Math.round((actualPointsRedeemed / 100) * 100) / 100;

    const breakdown = calculateFareBreakdown({
      distanceKm: computedDistance,
      durationMin: computedDuration,
      rule,
      promoDiscountPct: promoPct,
      promoMaxDiscountUsd: promoMax,
      rewardDiscountUsd: actualRewardDiscountUsd,
      paymentMethod: isCashPayment ? 'cash' : resolvedPaymentLabel,
    });

    const estimatedPointsEarned = Math.max(
      10,
      Math.round(breakdown.grossFareUsd * 10 * rewardsMeta.multiplier)
    );

    const rideCode = `TRW-${crypto.randomInt(100000, 999999)}`;
    const shareToken = `share_${country.code.toLowerCase()}_${crypto.randomBytes(6).toString('hex')}`;
    const pickupPin = String(crypto.randomInt(1000, 9999));

    const totalPaidUsd = Math.round((breakdown.grossFareUsd + safeTipUsd) * 100) / 100;

    // Process real payment via Stripe (when configured), Cash (AUD), or pilot ledger
    const chargeResult = await processRidePayment({
      rideCode,
      passengerUid: req.dbUser!.uid,
      passengerEmail: activeUser.email,
      paymentMethod: resolvedPaymentLabel,
      isCash: isCashPayment,
      developmentTestPaymentRequested: requestedDevelopmentTestPayment,
      developmentAuthorization,
      totalUsd: totalPaidUsd,
      currencyCode: country.currencyCode,
      exchangeRateToUsd: country.exchangeRateToUsd,
    });

    const inserted = await db
      .insert(rides)
      .values({
        rideCode,
        passengerUid: req.dbUser!.uid,
        passengerName: activeUser.fullName,
        countryCode: country.code,
        cityId: effectiveCityId,
        serviceType: String(serviceType),
        vehicleCategorySlug: String(vehicleCategorySlug),
        status: 'requested',
        pickupAddress: cleanPickup,
        pickupLat: pLat,
        pickupLng: pLng,
        dropoffAddress: cleanDropoff,
        dropoffLat: dLat,
        dropoffLng: dLng,
        distanceKm: breakdown.distanceKm,
        durationMin: breakdown.durationMin,
        scheduledFor: scheduledFor ? new Date(scheduledFor) : null,
        currencyCode: country.currencyCode,
        exchangeRate: country.exchangeRateToUsd,
        grossFareUsd: breakdown.grossFareUsd,
        bookingFeeUsd: breakdown.bookingFeeUsd,
        serviceFeeUsd: breakdown.serviceFeeUsd,
        tipUsd: safeTipUsd,
        promoCode: appliedPromoCode,
        promoDiscountUsd: breakdown.promoDiscountUsd,
        pointsRedeemed: actualPointsRedeemed,
        rewardDiscountUsd: breakdown.rewardDiscountUsd,
        pointsEarned: estimatedPointsEarned,
        paymentProcessingFeeUsd: breakdown.paymentProcessingFeeUsd,
        commissionPct: breakdown.commissionPct,
        commissionAmountUsd: breakdown.commissionAmountUsd,
        driverEarningsUsd: Math.round((breakdown.driverEarningsUsd + safeTipUsd) * 100) / 100,
        netCompanyProfitUsd: breakdown.netCompanyProfitUsd,
        paymentMethod: resolvedPaymentLabel,
        paymentStatus: chargeResult.status,
        shareToken,
        pickupPin,
      })
      .returning();

    const ride = inserted[0];

    // Record Stripe PaymentIntent ID in ledger metadata if created so refunds link directly to Stripe
    if (chargeResult.provider === 'stripe' && chargeResult.transactionRef.startsWith('pi_')) {
      await db.insert(financialLedger).values({
        rideId: ride.id,
        entryType: 'stripe_payment_ref',
        countryCode: country.code,
        currencyCode: country.currencyCode,
        amountUsd: 0,
        description: `Stripe PaymentIntent ${chargeResult.transactionRef} for ${ride.rideCode}`,
      });
    }

    if (actualPointsRedeemed > 0) {
      await db
        .update(users)
        .set({ rewardPoints: Math.max(0, availablePoints - actualPointsRedeemed) })
        .where(eq(users.uid, req.dbUser!.uid));
      await db.insert(rewardTransactions).values({
        userUid: req.dbUser!.uid,
        rideId: ride.id,
        type: 'ride_redeemed',
        pointsDelta: -actualPointsRedeemed,
        discountUsd: breakdown.rewardDiscountUsd,
        description: `Redeemed ${actualPointsRedeemed} pts (-$${breakdown.rewardDiscountUsd.toFixed(2)}) on ride ${ride.rideCode}`,
      });
      broadcastToParticipants('rewards:updated', { uid: req.dbUser!.uid }, [req.dbUser!.uid]);
    }

    const paymentReceipt = {
      status:
        ride.paymentStatus === 'captured'
          ? 'paid'
          : ride.paymentStatus === 'simulated'
            ? 'simulated'
            : 'cash_on_arrival',
      provider: chargeResult.provider,
      transactionRef: chargeResult.transactionRef,
      clientSecret: chargeResult.clientSecret || null,
      paymentMethod: resolvedPaymentLabel,
      totalPaidUsd,
      driverEarningsUsd: ride.driverEarningsUsd,
      paidAt: new Date().toISOString(),
      settlementStage: requestedDevelopmentTestPayment
        ? 'simulated_no_financial_transaction'
        : isCashPayment
          ? 'cash_collected_at_dropoff'
          : 'paid_ready_for_driver',
    };

    broadcastToParticipants('ride:created', redactRidePinForDriver(ride), [ride.passengerUid], {
      includeAvailableDrivers: true,
      rideCityId: ride.cityId,
      rideCountryCode: ride.countryCode,
      includeAdmins: true,
    });
    res.status(201).json({ ride, paymentReceipt });
  } catch (error) {
    if (error instanceof PaymentProcessingError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('Failed to create ride:', error);
    res.status(500).json({ error: 'Unable to book ride right now. Please try again.' });
  }
});

app.post('/api/rides/:id/rate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rideId = Number(req.params.id);
    if (!Number.isInteger(rideId) || rideId <= 0) {
      return res.status(400).json({ error: 'Invalid ride ID.' });
    }
    const { rating, reviewText = '', tipUsd = 0 } = req.body;
    const found = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
    const ride = found[0];
    if (!ride) return res.status(404).json({ error: 'Ride not found.' });
    if (ride.passengerUid !== req.dbUser!.uid && req.dbUser!.role !== 'owner') {
      return res.status(403).json({ error: 'Unauthorized.' });
    }
    if (ride.status !== 'completed') {
      return res.status(409).json({ error: 'You can only rate and tip a completed trip.' });
    }
    if (ride.driverRating != null) {
      return res.status(409).json({ error: 'You have already rated this trip.' });
    }

    const safeRating = Math.max(1, Math.min(5, Math.round(Number(rating || 5))));
    const parsedTip = Number(tipUsd || 0);
    const safeTip = Number.isFinite(parsedTip)
      ? Math.round(Math.max(0, Math.min(200, parsedTip)) * 100) / 100
      : 0;
    const newDriverEarnings = Math.round((ride.driverEarningsUsd + safeTip) * 100) / 100;

    const rateResult = await db.transaction(async (tx) => {
      const updated = await tx
        .update(rides)
        .set({
          driverRating: safeRating,
          reviewText: String(reviewText).slice(0, 500),
          tipUsd: Math.round((ride.tipUsd + safeTip) * 100) / 100,
          driverEarningsUsd: newDriverEarnings,
        })
        .where(and(eq(rides.id, rideId), isNull(rides.driverRating)))
        .returning();

      if (!updated[0]) {
        return { alreadyRated: true as const, ride: null, nextBalance: null as number | null };
      }

      let nextBalance: number | null = null;
      if (ride.driverUid) {
        const driverRows = await tx
          .select()
          .from(drivers)
          .where(eq(drivers.uid, ride.driverUid))
          .limit(1);
        if (driverRows[0]) {
          const ratedTrips = await tx
            .select({ driverRating: rides.driverRating })
            .from(rides)
            .where(and(eq(rides.driverUid, ride.driverUid), eq(rides.status, 'completed')));
          const numericRatings = ratedTrips
            .map((r) => r.driverRating)
            .filter((v): v is number => typeof v === 'number' && v >= 1 && v <= 5);
          const avgRating =
            numericRatings.length > 0
              ? Math.round(
                  (numericRatings.reduce((acc, v) => acc + v, 0) / numericRatings.length) * 100
                ) / 100
              : driverRows[0].rating;

          nextBalance =
            safeTip > 0
              ? Math.round((driverRows[0].availableBalanceUsd + safeTip) * 100) / 100
              : driverRows[0].availableBalanceUsd;

          await tx
            .update(drivers)
            .set({
              rating: avgRating,
              ...(safeTip > 0 ? { availableBalanceUsd: nextBalance } : {}),
              updatedAt: new Date(),
            })
            .where(eq(drivers.id, driverRows[0].id));
        }

        if (safeTip > 0) {
          await tx.insert(financialLedger).values({
            rideId: ride.id,
            entryType: 'tip',
            countryCode: ride.countryCode,
            currencyCode: ride.currencyCode,
            amountUsd: safeTip,
            description: `Passenger tip on ride ${ride.rideCode}`,
          });
        }
      }

      return { alreadyRated: false as const, ride: updated[0], nextBalance };
    });

    if (rateResult.alreadyRated || !rateResult.ride) {
      return res.status(409).json({ error: 'You have already rated this trip.' });
    }

    if (safeTip > 0 && ride.driverUid && rateResult.nextBalance != null) {
      broadcastToParticipants(
        'driver:earnings',
        {
          driverUid: ride.driverUid,
          rideId: ride.id,
          rideCode: ride.rideCode,
          passengerName: ride.passengerName,
          paymentMethod: ride.paymentMethod,
          deltaUsd: safeTip,
          availableBalanceUsd: rateResult.nextBalance,
          settledAt: new Date().toISOString(),
          kind: 'tip',
        },
        [ride.driverUid]
      );
    }

    res.json({ ride: rateResult.ride });
  } catch (error) {
    console.error('Failed to submit rating:', error);
    res.status(500).json({ error: 'Unable to submit rating.' });
  }
});

app.post('/api/rides/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rideId = Number(req.params.id);
    if (!Number.isInteger(rideId) || rideId <= 0) {
      return res.status(400).json({ error: 'Invalid ride ID.' });
    }
    const found = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
    const ride = found[0];
    if (!ride) return res.status(404).json({ error: 'Ride not found.' });
    if (
      ride.passengerUid !== req.dbUser!.uid &&
      ride.driverUid !== req.dbUser!.uid &&
      req.dbUser!.role !== 'owner' &&
      req.dbUser!.role !== 'admin'
    ) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    if (ride.status === 'completed') {
      return res.status(409).json({ error: 'Completed trips cannot be cancelled.' });
    }

    // Check if this ride has a linked Stripe PaymentIntent for real refund issuance
    const stripeRefRows = await db
      .select({ description: financialLedger.description })
      .from(financialLedger)
      .where(and(eq(financialLedger.rideId, ride.id), eq(financialLedger.entryType, 'stripe_payment_ref')))
      .limit(1);
    const piMatch = stripeRefRows[0]?.description.match(/\b(pi_[A-Za-z0-9_]+)\b/);
    const stripePaymentIntentId = piMatch ? piMatch[1] : null;

    const cancelResult = await db.transaction(async (tx) => {
      const updatedRows = await tx
        .update(rides)
        .set({
          status: 'cancelled',
        })
        .where(and(eq(rides.id, rideId), ne(rides.status, 'cancelled'), ne(rides.status, 'completed')))
        .returning();

      const cancelledRide = updatedRows[0] || ride;
      const didTransition = updatedRows.length > 0;
      let reversedDriver: typeof drivers.$inferSelect | null = null;
      let reversedAmountUsd = 0;

      if (didTransition) {
        const existingPayout = await tx
          .select({ id: financialLedger.id })
          .from(financialLedger)
          .where(and(eq(financialLedger.rideId, ride.id), eq(financialLedger.entryType, 'driver_payout')))
          .limit(1);

        const isCashRide = ride.paymentMethod.toLowerCase().includes('cash');

        if (existingPayout.length > 0 && ride.driverUid && !isCashRide) {
          const dRows = await tx.select().from(drivers).where(eq(drivers.uid, ride.driverUid)).limit(1);
          if (dRows[0]) {
            const nextBal = Math.max(
              0,
              Math.round((dRows[0].availableBalanceUsd - ride.driverEarningsUsd) * 100) / 100
            );
            const [rev] = await tx
              .update(drivers)
              .set({ availableBalanceUsd: nextBal, updatedAt: new Date() })
              .where(eq(drivers.id, dRows[0].id))
              .returning();
            reversedDriver = rev || null;
            reversedAmountUsd = ride.driverEarningsUsd;
          }
          await tx.insert(financialLedger).values({
            rideId: ride.id,
            entryType: 'refund',
            countryCode: ride.countryCode,
            currencyCode: ride.currencyCode,
            amountUsd: Math.abs(ride.grossFareUsd),
            description: `Instant refund & credit reversal for cancelled ride ${ride.rideCode}`,
          });
        }

        if (Number(ride.pointsRedeemed || 0) > 0) {
          const [pUser] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, ride.passengerUid))
            .limit(1);
          if (pUser) {
            await tx
              .update(users)
              .set({ rewardPoints: (pUser.rewardPoints ?? 0) + ride.pointsRedeemed })
              .where(eq(users.uid, ride.passengerUid));
            await tx.insert(rewardTransactions).values({
              userUid: ride.passengerUid,
              rideId: ride.id,
              type: 'refund',
              pointsDelta: ride.pointsRedeemed,
              discountUsd: 0,
              description: `Refunded ${ride.pointsRedeemed} pts from cancelled ride ${ride.rideCode}`,
            });
          }
        }
      }

      return { cancelledRide, didTransition, reversedDriver, reversedAmountUsd };
    });

    let refundSummary: { provider: string; refundRef: string; ok: boolean } | null = null;
    if (
      cancelResult.didTransition &&
      (ride.paymentStatus === 'captured' || ride.paymentStatus === 'authorized') &&
      !ride.paymentMethod.toLowerCase().includes('cash')
    ) {
      refundSummary = await processRideRefund({
        rideCode: ride.rideCode,
        stripePaymentIntentId,
        amountUsd: Math.round((ride.grossFareUsd + ride.tipUsd) * 100) / 100,
        currencyCode: ride.currencyCode,
        exchangeRateToUsd: ride.exchangeRate,
      });
      if (refundSummary.ok) {
        const [refundedRide] = await db
          .update(rides)
          .set({ paymentStatus: 'refunded' })
          .where(and(eq(rides.id, ride.id), eq(rides.paymentStatus, ride.paymentStatus)))
          .returning();
        if (refundedRide) cancelResult.cancelledRide = refundedRide;
      }
    }

    if (cancelResult.didTransition && Number(ride.pointsRedeemed || 0) > 0) {
      broadcastToParticipants('rewards:updated', { uid: ride.passengerUid }, [ride.passengerUid]);
    }
    if (cancelResult.reversedDriver && cancelResult.reversedAmountUsd > 0) {
      broadcastToParticipants(
        'driver:earnings',
        {
          driverUid: cancelResult.reversedDriver.uid,
          rideId: ride.id,
          rideCode: ride.rideCode,
          passengerName: ride.passengerName,
          paymentMethod: ride.paymentMethod,
          deltaUsd: -cancelResult.reversedAmountUsd,
          availableBalanceUsd: cancelResult.reversedDriver.availableBalanceUsd,
          settledAt: new Date().toISOString(),
          kind: 'refund',
        },
        [cancelResult.reversedDriver.uid]
      );
    }

    broadcastToParticipants(
      'ride:updated',
      redactRidePinForDriver(cancelResult.cancelledRide),
      [ride.passengerUid, ride.driverUid],
      {
        includeAvailableDrivers: ride.status === 'requested',
        rideCityId: ride.cityId,
        rideCountryCode: ride.countryCode,
        includeAdmins: true,
      }
    );
    res.json({ ride: cancelResult.cancelledRide, refund: refundSummary });
  } catch (error) {
    console.error('Cancel ride failed:', error);
    res.status(500).json({ error: 'Unable to cancel ride.' });
  }
});

// Ride Chat Messages (Strict participant & admin access control)
app.get('/api/rides/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rideId = Number(req.params.id);
    if (!Number.isInteger(rideId) || rideId <= 0) {
      return res.status(400).json({ error: 'Invalid ride ID.' });
    }
    const found = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
    const ride = found[0];
    if (!ride) return res.status(404).json({ error: 'Ride not found.' });

    const isParticipant =
      ride.passengerUid === req.dbUser!.uid ||
      ride.driverUid === req.dbUser!.uid ||
      req.dbUser!.role === 'owner' ||
      req.dbUser!.role === 'admin';
    if (!isParticipant) {
      return res.status(403).json({ error: 'Only trip participants can view ride messages.' });
    }

    const msgs = await db
      .select()
      .from(rideMessages)
      .where(eq(rideMessages.rideId, rideId))
      .orderBy(rideMessages.createdAt);
    res.json({ messages: msgs });
  } catch (error) {
    console.error('Load messages failed:', error);
    res.status(500).json({ error: 'Unable to load messages.' });
  }
});

app.post('/api/rides/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rideId = Number(req.params.id);
    if (!Number.isInteger(rideId) || rideId <= 0) {
      return res.status(400).json({ error: 'Invalid ride ID.' });
    }
    const found = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
    const ride = found[0];
    if (!ride) return res.status(404).json({ error: 'Ride not found.' });

    const isPassenger = ride.passengerUid === req.dbUser!.uid;
    const isDriver = ride.driverUid === req.dbUser!.uid;
    const isAdmin = req.dbUser!.role === 'owner' || req.dbUser!.role === 'admin';
    if (!isPassenger && !isDriver && !isAdmin) {
      return res.status(403).json({ error: 'Only trip participants can send ride messages.' });
    }

    const bodyText = String(req.body?.body || '').trim();
    if (!bodyText) {
      return res.status(400).json({ error: 'Message body required.' });
    }

    // Derive sender role authoritatively from the ride record
    const authoritativeRole = isDriver ? 'driver' : isPassenger ? 'passenger' : 'admin';

    const inserted = await db
      .insert(rideMessages)
      .values({
        rideId,
        senderUid: req.dbUser!.uid,
        senderName: req.dbUser!.fullName,
        senderRole: authoritativeRole,
        body: bodyText.slice(0, 500),
      })
      .returning();

    broadcastToParticipants('chat:message', inserted[0], [ride.passengerUid, ride.driverUid]);
    res.status(201).json({ message: inserted[0] });
  } catch (error) {
    console.error('Send message failed:', error);
    res.status(500).json({ error: 'Unable to send message.' });
  }
});

// Emergency SOS & Safety Incident Reporting
app.post('/api/safety/incidents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { rideId, countryCode, severity = 'medium', category = 'sos', description, lat, lng } = req.body;
    const safeSeverity = ['low', 'medium', 'high', 'critical'].includes(String(severity))
      ? String(severity)
      : 'medium';
    const safeCategory = ['sos', 'route_deviation', 'complaint', 'refund_dispute', 'document_flag'].includes(
      String(category)
    )
      ? String(category)
      : 'sos';
    const numLat = lat != null && Number.isFinite(Number(lat)) ? Number(lat) : null;
    const numLng = lng != null && Number.isFinite(Number(lng)) ? Number(lng) : null;

    const inserted = await db
      .insert(safetyIncidents)
      .values({
        rideId: rideId && Number.isInteger(Number(rideId)) ? Number(rideId) : null,
        reporterUid: req.dbUser!.uid,
        reporterName: req.dbUser!.fullName,
        reporterRole: req.dbUser!.role || 'passenger',
        countryCode: String(countryCode || 'KI').slice(0, 8),
        severity: safeSeverity,
        category: safeCategory,
        description: String(description || 'Emergency SOS triggered by rider').slice(0, 1000),
        lat: numLat,
        lng: numLng,
        status: 'open',
      })
      .returning();

    broadcastToParticipants('sos:alert', inserted[0], [req.dbUser!.uid], { includeAdmins: true });
    res.status(201).json({ incident: inserted[0] });
  } catch (error) {
    console.error('Create safety incident failed:', error);
    res.status(500).json({ error: 'Unable to record safety incident.' });
  }
});

// ------------------------------------------------------------------
// DRIVER PORTAL ROUTES (Onboarding, Dispatch, Status, Earnings, Payouts)
// ------------------------------------------------------------------

app.get('/api/driver/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const latQuery = req.query.lat;
    const lngQuery = req.query.lng;
    const gpsQueryProvided = latQuery !== undefined || lngQuery !== undefined;
    const hasGpsFix =
      typeof latQuery === 'string' &&
      latQuery.trim() !== '' &&
      typeof lngQuery === 'string' &&
      lngQuery.trim() !== '';
    if (gpsQueryProvided && !hasGpsFix) {
      return res.status(400).json({ error: 'Provide both valid GPS latitude and longitude values.' });
    }
    const gpsLocation = hasGpsFix
      ? { lat: Number(latQuery), lng: Number(lngQuery) }
      : null;
    if (hasGpsFix && !isValidDriverLocation(gpsLocation?.lat, gpsLocation?.lng)) {
      return res.status(400).json({ error: 'GPS coordinates must contain valid latitude and longitude.' });
    }

    const compliance = await evaluateDriverCompliance(req.dbUser!.uid);
    const driver = compliance.driver;
    if (!driver) {
      return res.status(404).json({
        error: 'No driver profile exists yet. Complete the existing driver onboarding form first.',
        compliance: compliance.compliance,
      });
    }
    if (!canUseOperatingCountry(req.dbUser!.uid, driver.countryCode)) {
      return res.status(403).json({ error: 'Your account is not authorized for its assigned operating area.' });
    }

    const [countryRows, cityRows, categoryRows, activeRideRows, residentialCityRows] = await Promise.all([
      db.select().from(countries).where(eq(countries.code, driver.countryCode)).limit(1),
      db.select().from(cities).where(
        and(eq(cities.id, driver.cityId), eq(cities.countryCode, driver.countryCode), eq(cities.isActive, true))
      ).limit(1),
      db.select().from(vehicleCategories).where(eq(vehicleCategories.slug, driver.vehicleCategorySlug)).limit(1),
      db.select({ id: rides.id }).from(rides).where(
        and(eq(rides.driverUid, driver.uid), inArray(rides.status, ['accepted', 'arriving', 'in_progress']))
      ).limit(1),
      req.dbUser!.preferredCityId
        ? db.select({ id: cities.id, name: cities.name })
            .from(cities)
            .where(and(
              eq(cities.id, req.dbUser!.preferredCityId),
              eq(cities.countryCode, req.dbUser!.countryCode)
            ))
            .limit(1)
        : Promise.resolve([]),
    ]);

    const country = countryRows[0] || null;
    const city = cityRows[0] || null;
    const activeAreaAssigned = Boolean(country?.isActive && city);
    const location = gpsLocation ?? { lat: Number.NaN, lng: Number.NaN };
    const gpsInsideAssignedArea = Boolean(
      activeAreaAssigned &&
        city &&
        gpsLocation &&
        isInsideOperatingCity(location.lat, location.lng, city)
    );
    const canGoOnline = canDriverGoOnlineInArea(
      driver,
      compliance.compliance.isReadyToDrive,
      activeAreaAssigned ? city : null,
      location
    ) && activeRideRows.length === 0;
    const verifiedDocTypes = new Set(compliance.compliance.uploadedDocTypes);
    const readiness = {
      profileCompleted: compliance.compliance.hasProfile,
      identityVerified:
        driver.verificationStatus === 'approved' && driver.backgroundCheckStatus === 'passed',
      licenseVerified: verifiedDocTypes.has('drivers_license'),
      vehicleApproved:
        driver.verificationStatus === 'approved' && verifiedDocTypes.has('vehicle_registration'),
      requiredDocumentsApproved: compliance.compliance.missingDocTypes.length === 0,
      safetyChecklistCompleted: compliance.compliance.safetyChecklistDone,
      operatingAreaAssigned: activeAreaAssigned,
      gpsPermissionGranted: hasGpsFix,
      gpsInsideAssignedArea,
      eligibleToGoOnline: canGoOnline,
      missingRequirements: [
        ...compliance.compliance.missingRequirements,
        ...(!activeAreaAssigned ? ['Assigned country and city must be active and match the driver profile.'] : []),
        ...(!hasGpsFix ? ['Allow device GPS access and refresh the location check.'] : []),
        ...(hasGpsFix && activeAreaAssigned && !gpsInsideAssignedArea
          ? [`Current GPS is outside the assigned operating area${city ? ` (${city.name}, ${country?.name})` : ''}.`]
          : []),
        ...(activeRideRows.length > 0 ? ['Finish the active trip before going online for new requests.'] : []),
      ],
    };

    let utahTestArea: { enabled: boolean; cities: typeof cities.$inferSelect[] } = {
      enabled: false,
      cities: [],
    };
    if (
      process.env.VITE_ENABLE_UTAH_TEST_AREA === 'true' &&
      isUtahTestAreaEnabled() &&
      isAuthorizedDevelopmentTestAccount(req.dbUser!.uid)
    ) {
      const utahCities = await db.select().from(cities).where(
        and(
          eq(cities.countryCode, UTAH_TEST_COUNTRY_CODE),
          eq(cities.isActive, true)
        )
      );
      utahTestArea = { enabled: utahCities.length > 0, cities: utahCities };
    }

    const [category] = categoryRows;
    res.setHeader('Cache-Control', 'no-store, private');
    res.json({
      user: req.dbUser,
      residential: {
        countryCode: req.dbUser!.countryCode,
        city: residentialCityRows[0] || null,
      },
      driver,
      country,
      city,
      vehicleCategory: category || null,
      passengerCapacity: category?.capacity ?? null,
      documents: compliance.documents.map(({ dataUrl: _privateData, ...document }) => document),
      compliance: compliance.compliance,
      readiness,
      gps: {
        permissionGranted: hasGpsFix,
        coordinates: gpsLocation,
        lastUpdatedAt: driver.lastLocationAt,
        insideAssignedArea: gpsInsideAssignedArea,
      },
      utahTestArea,
    });
  } catch (error) {
    console.error('Failed to load driver profile:', error);
    res.status(500).json({ error: 'Unable to load driver profile.' });
  }
});

app.patch('/api/driver/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body: unknown = req.body;
    if (!isDriverProfilePatchAllowed(body)) {
      return res.status(400).json({
        error: 'Only profile name, photo, language and permitted vehicle details can be changed here. Phone/email changes require secure account verification; operating area changes use the authorized area selector.',
      });
    }
    const entries = Object.entries(body);

    const existingCompliance = await evaluateDriverCompliance(req.dbUser!.uid);
    const existingDriver = existingCompliance.driver;
    if (!existingDriver) {
      return res.status(404).json({ error: 'Complete driver onboarding before editing a driver profile.' });
    }
    if (!canUseOperatingCountry(req.dbUser!.uid, existingDriver.countryCode)) {
      return res.status(403).json({ error: 'Your account is not authorized for its assigned operating area.' });
    }

    const userUpdates: Partial<typeof users.$inferInsert> = {};
    const driverUpdates: Partial<typeof drivers.$inferInsert> = {};
    for (const [key, value] of entries) {
      if (key === 'fullName') {
        if (typeof value !== 'string') return res.status(400).json({ error: 'Enter a valid full name.' });
        const fullName = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ');
        if (fullName.length < 2 || fullName.length > 100) {
          return res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
        }
        userUpdates.fullName = fullName;
        driverUpdates.fullName = fullName;
      } else if (key === 'preferredLanguage') {
        if (!['en', 'gil'].includes(String(value))) {
          return res.status(400).json({ error: 'Select a supported preferred language.' });
        }
        userUpdates.preferredLanguage = String(value);
      } else if (key === 'avatarUrl') {
        if (typeof value !== 'string' || value.length > 2048) {
          return res.status(400).json({ error: 'Profile picture URL must be 2,048 characters or fewer.' });
        }
        const avatarUrl = value.trim();
        if (/[\u0000-\u001f\u007f]/.test(avatarUrl)) {
          return res.status(400).json({ error: 'Enter a valid profile picture URL.' });
        }
        if (avatarUrl && !avatarUrl.startsWith('/') && !avatarUrl.startsWith('https://')) {
          return res.status(400).json({ error: 'Use an HTTPS profile picture URL or a same-site image path.' });
        }
        if (avatarUrl.startsWith('//') || avatarUrl.includes('\\')) {
          return res.status(400).json({ error: 'Enter a valid same-site profile picture path.' });
        }
        userUpdates.avatarUrl = avatarUrl;
        driverUpdates.avatarUrl = avatarUrl;
      } else if (key === 'vehicleMake' || key === 'vehicleModel') {
        if (typeof value !== 'string') return res.status(400).json({ error: 'Vehicle make and model must be text.' });
        const textValue = value.trim().replace(/\s+/g, ' ');
        if (textValue.length < 2 || textValue.length > 80) {
          return res.status(400).json({ error: 'Vehicle make and model must be between 2 and 80 characters.' });
        }
        if (key === 'vehicleMake') driverUpdates.vehicleMake = textValue;
        else driverUpdates.vehicleModel = textValue;
      } else if (key === 'vehicleYear') {
        const year = validateDriverVehicleYear(value);
        if (!year.valid) return res.status(400).json({ error: year.error, field: year.field });
        driverUpdates.vehicleYear = year.year;
      } else if (key === 'vehicleColor') {
        if (typeof value !== 'string') return res.status(400).json({ error: 'Vehicle color must be text.' });
        const color = value.trim().replace(/\s+/g, ' ');
        if (color.length < 2 || color.length > 40 || /[\u0000-\u001f\u007f]/.test(color)) {
          return res.status(400).json({ error: 'Vehicle color must be between 2 and 40 characters.' });
        }
        driverUpdates.vehicleColor = color;
      } else if (key === 'plateNumber') {
        if (typeof value !== 'string') return res.status(400).json({ error: 'Enter a valid registration plate.' });
        const plate = validatePlateForCountry(value, existingDriver.countryCode);
        if (!plate.valid) return res.status(400).json({ error: plate.error, field: key });
        driverUpdates.plateNumber = plate.formatted;
      } else if (key === 'licenseNumber') {
        if (typeof value !== 'string') return res.status(400).json({ error: 'Enter a valid driver license number.' });
        const license = validateLicenseForCountry(value, existingDriver.countryCode);
        if (!license.valid) return res.status(400).json({ error: license.error, field: key });
        driverUpdates.licenseNumber = license.formatted;
      } else if (key === 'insurancePolicy') {
        if (typeof value !== 'string' || value.length > 100) {
          return res.status(400).json({ error: 'Enter a valid insurance policy number.' });
        }
        const insurance = value.trim().toUpperCase();
        if (
          (existingCompliance.compliance.commercialInsuranceRequired && insurance.length < 3) ||
          (insurance.length > 0 && insurance.length < 3)
        ) {
          return res.status(400).json({ error: 'Insurance policy numbers must contain at least 3 characters.' });
        }
        driverUpdates.insurancePolicy = insurance;
      } else if (key === 'vehicleCategorySlug') {
        if (typeof value !== 'string' || value.length > 60) {
          return res.status(400).json({ error: 'Select an available vehicle category.' });
        }
        const [category] = await db.select({ slug: vehicleCategories.slug })
          .from(vehicleCategories)
          .where(and(eq(vehicleCategories.slug, value), eq(vehicleCategories.isActive, true)))
          .limit(1);
        if (!category) return res.status(400).json({ error: 'Selected vehicle category is unavailable.' });
        driverUpdates.vehicleCategorySlug = category.slug;
      }
    }

    const result = await db.transaction(async (tx) => {
      const [driver] = await tx.select().from(drivers)
        .where(eq(drivers.uid, req.dbUser!.uid))
        .for('update')
        .limit(1);
      if (!driver) return { error: 'Driver profile not found.', status: 404 as const };
      const [activeRide] = await tx.select({ id: rides.id }).from(rides)
        .where(and(
          eq(rides.driverUid, driver.uid),
          inArray(rides.status, ['accepted', 'arriving', 'in_progress'])
        ))
        .limit(1);
      if (driver.isOnline || activeRide) {
        return { error: 'Go offline and finish active trips before saving profile changes.', status: 409 as const };
      }

      const vehicleFields: Array<keyof typeof driverUpdates> = [
        'vehicleMake',
        'vehicleModel',
        'vehicleYear',
        'vehicleColor',
        'plateNumber',
        'vehicleCategorySlug',
        'insurancePolicy',
        'licenseNumber',
      ];
      const changedVehicleFields = vehicleFields.filter(
        (field) => driverUpdates[field] !== undefined && driverUpdates[field] !== driver[field as keyof typeof driver]
      );
      const nameChanged = driverUpdates.fullName !== undefined && driverUpdates.fullName !== driver.fullName;
      const needsReview = changedVehicleFields.length > 0 || nameChanged;
      const [updatedDriver] = await tx.update(drivers)
        .set({
          ...driverUpdates,
          ...(needsReview
            ? {
                verificationStatus: 'under_review',
                isOnline: false,
                lastAvailabilityAt: new Date(),
                lastLocationAt: null,
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(drivers.id, driver.id))
        .returning();
      const [updatedUser] = Object.keys(userUpdates).length > 0
        ? await tx.update(users)
            .set(userUpdates)
            .where(eq(users.uid, req.dbUser!.uid))
            .returning()
        : await tx.select().from(users).where(eq(users.uid, req.dbUser!.uid)).limit(1);

      if (needsReview) {
        if (changedVehicleFields.some((field) =>
          ['vehicleMake', 'vehicleModel', 'vehicleYear', 'vehicleColor', 'plateNumber', 'vehicleCategorySlug'].includes(field)
        )) {
          await tx.update(driverDocuments)
            .set({ status: 'submitted' })
            .where(and(
              eq(driverDocuments.driverUid, driver.uid),
              eq(driverDocuments.docType, 'vehicle_registration'),
              eq(driverDocuments.status, 'verified')
            ));
        }
        if (changedVehicleFields.includes('licenseNumber') || nameChanged) {
          await tx.update(driverDocuments)
            .set({ status: 'submitted' })
            .where(and(
              eq(driverDocuments.driverUid, driver.uid),
              eq(driverDocuments.docType, 'drivers_license'),
              eq(driverDocuments.status, 'verified')
            ));
        }
        if (changedVehicleFields.includes('insurancePolicy')) {
          await tx.update(driverDocuments)
            .set({ status: 'submitted' })
            .where(and(
              eq(driverDocuments.driverUid, driver.uid),
              eq(driverDocuments.docType, 'commercial_insurance'),
              eq(driverDocuments.status, 'verified')
            ));
        }
      }
      return { driver: updatedDriver, user: updatedUser, needsReview };
    });

    if ('error' in result) {
      const errorStatus =
        'status' in result && typeof result.status === 'number' ? result.status : 500;
      return res.status(errorStatus).json({ error: result.error });
    }
    syncDriverWsAvailability(result.driver.uid, false, result.driver.cityId, result.driver.countryCode);
    if (result.needsReview) broadcastEvent('catalog:updated', { reason: 'driver_profile_requires_review' });
    const updatedCompliance = await evaluateDriverCompliance(req.dbUser!.uid);
    res.setHeader('Cache-Control', 'no-store, private');
    res.json({
      user: result.user,
      driver: result.driver,
      compliance: updatedCompliance.compliance,
      requiresReverification: result.needsReview,
    });
  } catch (error) {
    console.error('Failed to update driver profile:', error);
    res.status(500).json({ error: 'Unable to save driver profile changes.' });
  }
});

app.get('/api/driver/workspace', requireAuth, async (req: AuthRequest, res) => {
  try {
    await expireStaleDrivers();
    const assignedCountry = req.dbUser!.countryCode || 'KI';
    const operatingCountry =
      canUseOperatingCountry(req.dbUser!.uid, assignedCountry) ? assignedCountry : 'KI';
    const [driverRows, openRequestsRaw, myTripsRaw, myPayouts, myDocuments, activeCountryRows, activeCityRows] = await Promise.all([
      db.select().from(drivers).where(eq(drivers.uid, req.dbUser!.uid)).limit(1),
      db.select().from(rides).where(eq(rides.status, 'requested')).orderBy(desc(rides.createdAt)).limit(30),
      db.select().from(rides).where(eq(rides.driverUid, req.dbUser!.uid)).orderBy(desc(rides.createdAt)).limit(25),
      db.select().from(payoutRequests).where(eq(payoutRequests.driverUid, req.dbUser!.uid)).orderBy(desc(payoutRequests.requestedAt)).limit(15),
      db.select().from(driverDocuments).where(eq(driverDocuments.driverUid, req.dbUser!.uid)).orderBy(desc(driverDocuments.uploadedAt)),
      db.select().from(countries).where(eq(countries.isActive, true)),
      db.select().from(cities).where(and(eq(cities.countryCode, operatingCountry), eq(cities.isActive, true))),
    ]);

    const activeCountryCodes = new Set(activeCountryRows.map((c) => c.code));
    const driver = driverRows[0] || null;
    const driverCity = driver ? activeCityRows.find((city) => city.id === driver.cityId) : null;
    const driverCompliance = await evaluateDriverCompliance(req.dbUser!.uid);
    const isAdminOrOwner =
      req.dbUser!.role === 'admin' ||
      req.dbUser!.role === 'owner';
    const canViewOpenRequests =
      isAdminOrOwner ||
      Boolean(
        driver &&
          canDriverReceiveNewRides(
            driver,
            driverCompliance.compliance.isReadyToDrive,
            myTripsRaw.some((ride) => ['accepted', 'arriving', 'in_progress'].includes(ride.status))
          ) &&
          driverCity &&
          isInsideOperatingCity(driver.currentLat, driver.currentLng, driverCity)
      );

    const qLat = driver?.currentLat ?? null;
    const qLng = driver?.currentLng ?? null;

    const openRequests = canViewOpenRequests
      ? openRequestsRaw
          .filter(
            (r) =>
              activeCountryCodes.has(r.countryCode) &&
              (!driver || r.countryCode === driver.countryCode) &&
              (isAdminOrOwner || (driver && r.cityId === driver.cityId))
          )
          .map((r) => {
            const dist =
              qLat != null && qLng != null && !Number.isNaN(qLat) && !Number.isNaN(qLng)
                ? haversineKm(qLat, qLng, r.pickupLat, r.pickupLng)
                : null;
            return { ...redactRidePinForDriver(r), distanceFromDriverKm: dist };
          })
          .sort((a, b) => {
            if (a.distanceFromDriverKm != null && b.distanceFromDriverKm != null) {
              return a.distanceFromDriverKm - b.distanceFromDriverKm;
            }
            return 0;
          })
      : [];

    const myTrips = (await enrichRidesWithDriver(myTripsRaw)).map((r) =>
      redactRidePinForDriver(r)
    );

    res.json({
      driver,
      openRequests,
      myTrips,
      myPayouts,
      documents: myDocuments,
      compliance: driverCompliance.compliance,
    });
  } catch (error) {
    console.error('Driver workspace failed:', error);
    res.status(500).json({ error: 'Unable to load driver workspace.' });
  }
});

app.post('/api/driver/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const {
      fullName,
      phone,
      countryCode,
      cityId,
      vehicleCategorySlug,
      vehicleMake,
      vehicleModel,
      vehicleYear,
      plateNumber,
      licenseNumber,
      insurancePolicy,
      lat,
      lng,
    } = req.body;

    if (!vehicleMake || !vehicleModel || !plateNumber || !licenseNumber || !phone) {
      return res.status(400).json({ error: 'Phone number, vehicle, license ID, and plate fields are required.' });
    }

    const effectiveCountry = String(countryCode || 'KI').trim().toUpperCase();
    if (
      effectiveCountry !== (req.dbUser!.countryCode || 'KI') ||
      !canUseOperatingCountry(req.dbUser!.uid, effectiveCountry)
    ) {
      return res.status(403).json({
        error: 'Driver onboarding is not authorized for the selected operating area.',
      });
    }
    const cRows = await db
      .select()
      .from(countries)
      .where(and(eq(countries.code, effectiveCountry), eq(countries.isActive, true)))
      .limit(1);
    if (!cRows[0] || !cRows[0].isActive) {
      return res.status(403).json({
        error: 'Driver onboarding is not available in the selected operating area.',
      });
    }

    const insuranceRequired = Boolean(cRows[0].commercialInsuranceRequired);
    const cleanInsurancePolicy = String(insurancePolicy || '').trim().toUpperCase();
    if (insuranceRequired && cleanInsurancePolicy.length < 3) {
      return res.status(400).json({
        error: 'Commercial insurance policy number is required for this market.',
        field: 'insurancePolicy',
      });
    }
    if (!insuranceRequired && cleanInsurancePolicy.length > 0 && cleanInsurancePolicy.length < 3) {
      return res.status(400).json({
        error: 'Enter at least 3 characters for your insurance policy #, or leave blank if none.',
        field: 'insurancePolicy',
      });
    }

    const phoneCheck = validatePhoneForCountry(String(phone), effectiveCountry);
    if (!phoneCheck.valid) {
      return res.status(400).json({ error: phoneCheck.error, field: 'phone' });
    }
    const licenseCheck = validateLicenseForCountry(String(licenseNumber), effectiveCountry);
    if (!licenseCheck.valid) {
      return res.status(400).json({ error: licenseCheck.error, field: 'licenseNumber' });
    }
    const plateCheck = validatePlateForCountry(String(plateNumber), effectiveCountry);
    if (!plateCheck.valid) {
      return res.status(400).json({ error: plateCheck.error, field: 'plateNumber' });
    }
    const vehicleYearCheck = validateDriverVehicleYear(vehicleYear, String(vehicleModel));
    if (!vehicleYearCheck.valid) {
      return res.status(400).json({
        error: vehicleYearCheck.error,
        field: vehicleYearCheck.field,
      });
    }

    const city = await resolveOperatingCity(effectiveCountry, cityId);
    if (!city) {
      return res.status(403).json({ error: 'Select an active city in your assigned operating area.' });
    }
    const resolvedCityId = city?.id ?? 0;
    await db
      .update(users)
      .set({
        countryCode: effectiveCountry,
        preferredCityId: resolvedCityId,
        preferredCurrency: cRows[0].currencyCode,
      })
      .where(eq(users.uid, req.dbUser!.uid));

    const existing = await db.select().from(drivers).where(eq(drivers.uid, req.dbUser!.uid)).limit(1);
    if (existing.length > 0) {
      const updated = await db
        .update(drivers)
        .set({
          fullName: String(fullName || req.dbUser!.fullName),
          phone: phoneCheck.formatted,
          countryCode: effectiveCountry,
          cityId: resolvedCityId,
          vehicleCategorySlug: String(vehicleCategorySlug || 'economy'),
          vehicleMake: String(vehicleMake),
          vehicleModel: String(vehicleModel),
          vehicleYear: vehicleYearCheck.year,
          plateNumber: plateCheck.formatted,
          licenseNumber: licenseCheck.formatted,
          insurancePolicy: cleanInsurancePolicy,
          verificationStatus: 'under_review',
          backgroundCheckStatus: 'pending',
          isOnline: false,
          lastLocationAt: null,
          lastAvailabilityAt: new Date(),
          ...(lat != null && lng != null ? { currentLat: Number(lat), currentLng: Number(lng) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(drivers.uid, req.dbUser!.uid))
        .returning();
      syncDriverWsAvailability(req.dbUser!.uid, false);
      broadcastEvent('catalog:updated', { reason: 'driver_vehicle_updated' });
      return res.json({ driver: updated[0] });
    }

    const inserted = await db
      .insert(drivers)
      .values({
        userId: req.dbUser!.id,
        uid: req.dbUser!.uid,
        fullName: String(fullName || req.dbUser!.fullName),
        email: req.dbUser!.email,
        phone: phoneCheck.formatted,
        countryCode: effectiveCountry,
        cityId: resolvedCityId,
        vehicleCategorySlug: String(vehicleCategorySlug || 'economy'),
        vehicleMake: String(vehicleMake),
        vehicleModel: String(vehicleModel),
        vehicleYear: vehicleYearCheck.year,
        plateNumber: plateCheck.formatted,
        licenseNumber: licenseCheck.formatted,
        insurancePolicy: cleanInsurancePolicy,
        verificationStatus: 'under_review',
        backgroundCheckStatus: 'pending',
        isOnline: false,
        lastAvailabilityAt: new Date(),
        currentLat: lat != null ? Number(lat) : city?.centerLat ?? 1.3291,
        currentLng: lng != null ? Number(lng) : city?.centerLng ?? 172.979,
        avatarUrl: req.dbUser!.avatarUrl || '/images/avatar_driver_pacific_1796076603685.jpg',
      })
      .returning();

    syncDriverWsAvailability(req.dbUser!.uid, false);
    broadcastEvent('catalog:updated', { reason: 'driver_vehicle_registered' });
    res.status(201).json({ driver: inserted[0] });
  } catch (error) {
    console.error('Driver registration failed:', error);
    res.status(500).json({ error: 'Unable to submit driver onboarding documents.' });
  }
});

app.patch('/api/driver/availability', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body: unknown = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Provide a valid availability state.' });
    }
    const fields = Object.entries(body);
    const allowedFields = new Set(['isOnline', 'lat', 'lng', 'heading', 'developmentSimulation']);
    if (
      fields.some(([key]) => !allowedFields.has(key)) ||
      typeof (body as { isOnline?: unknown }).isOnline !== 'boolean'
    ) {
      return res.status(400).json({ error: 'Availability accepts only a boolean isOnline value and location coordinates.' });
    }
    const payload = body as {
      isOnline: boolean;
      lat?: unknown;
      lng?: unknown;
      heading?: unknown;
      developmentSimulation?: unknown;
    };
    const targetOnline = payload.isOnline;

    const driverCheck = await evaluateDriverCompliance(req.dbUser!.uid);
    const reqDocCount = driverCheck.compliance.requiredDocCount;
    if (!driverCheck.driver) {
      return res.status(403).json({
        error: `A driver profile, vehicle registration, and all ${reqDocCount} required documents are needed before going online.`,
        compliance: driverCheck.compliance,
      });
    }

    if (payload.developmentSimulation === true && !isDevelopmentLocationSimulationEnabled()) {
      return res.status(403).json({
        error: 'Development location simulation is disabled on this server.',
      });
    }

    if (targetOnline) {
      if (
        !driverCheck.driver ||
        driverCheck.driver.countryCode !== (req.dbUser!.countryCode || 'KI') ||
        !canUseOperatingCountry(req.dbUser!.uid, driverCheck.driver.countryCode)
      ) {
        return res.status(403).json({
          error: 'Your account is not authorized to use its assigned operating area.',
          compliance: driverCheck.compliance,
        });
      }
      if (!driverCheck.compliance.isReadyToDrive) {
        return res.status(403).json({
          error: `Online access requires admin approval, a passed background check, all ${reqDocCount} verified legal/safety documents, and the safety checklist.`,
          compliance: driverCheck.compliance,
        });
      }
      if (
        payload.developmentSimulation !== undefined &&
        typeof payload.developmentSimulation !== 'boolean'
      ) {
        return res.status(400).json({ error: 'Development simulation must be a boolean value.' });
      }
      if (!isValidDriverLocation(payload.lat, payload.lng)) {
        return res.status(400).json({ error: 'Allow location access and provide valid GPS coordinates to go online.' });
      }
    }

    if (
      payload.heading !== undefined &&
      (typeof payload.heading !== 'number' ||
        !Number.isFinite(payload.heading) ||
        payload.heading < 0 ||
        payload.heading >= 360)
    ) {
      return res.status(400).json({ error: 'Heading must be a number from 0 to less than 360 degrees.' });
    }

    const availabilityResult = await db.transaction(async (tx) => {
      const [lockedDriver] = await tx
        .select()
        .from(drivers)
        .where(eq(drivers.uid, req.dbUser!.uid))
        .for('update')
        .limit(1);
      if (!lockedDriver) {
        return { error: 'Driver profile not found.', status: 404 as const };
      }

      let location: { lat: number; lng: number } | null = null;
      if (targetOnline) {
        const transactionCompliance = await evaluateDriverCompliance(lockedDriver.uid, tx);
        const [activeRide] = await tx
          .select({ id: rides.id })
          .from(rides)
          .where(
            and(
              eq(rides.driverUid, lockedDriver.uid),
              inArray(rides.status, ['accepted', 'arriving', 'in_progress'])
            )
          )
          .limit(1);
        if (activeRide) {
          return {
            error: 'Finish your active ride before becoming available for new requests.',
            status: 409 as const,
          };
        }
        if (
          !canDriverGoOnline(
            lockedDriver.verificationStatus,
            lockedDriver.backgroundCheckStatus,
            transactionCompliance.compliance.isReadyToDrive
          )
        ) {
          return {
            error: 'You must be approved and fully verified before going online.',
            status: 403 as const,
          };
        }
        const [city] = await tx
          .select()
          .from(cities)
          .where(
            and(
              eq(cities.id, lockedDriver.cityId),
              eq(cities.countryCode, lockedDriver.countryCode),
              eq(cities.isActive, true)
            )
          )
          .limit(1);
        if (!city) {
          return {
            error: `Assigned operating area ${lockedDriver.countryCode}/${lockedDriver.cityId} is not active.`,
            status: 403 as const,
          };
        }
        location = { lat: payload.lat as number, lng: payload.lng as number };
        if (!canDriverGoOnlineInArea(
          lockedDriver,
          transactionCompliance.compliance.isReadyToDrive,
          city,
          location
        )) {
          return {
            error: `GPS validation failed for ${city.name}, ${lockedDriver.countryCode}. Current GPS: ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}. Assigned operating area: ${lockedDriver.countryCode}/${city.name}.`,
            status: 403 as const,
          };
        }
      }

      const [updated] = await tx
        .update(drivers)
        .set({
          isOnline: targetOnline,
          lastAvailabilityAt: new Date(),
          ...(targetOnline && location
            ? {
                currentLat: location.lat,
                currentLng: location.lng,
                heading: typeof payload.heading === 'number' ? payload.heading : 0,
                lastLocationAt: new Date(),
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(drivers.id, lockedDriver.id))
        .returning();
      return updated
        ? { driver: updated }
        : { error: 'Unable to update driver availability.', status: 500 as const };
    });

    if ('error' in availabilityResult) {
      return res.status(availabilityResult.status || 500).json({
        error: availabilityResult.error,
        compliance: driverCheck.compliance,
      });
    }
    const updatedDriver = availabilityResult.driver;
    if (!updatedDriver) {
      if (targetOnline) {
        return res.status(403).json({
          error: 'You must be approved, fully verified, and inside your active Tarawa Ride operating area to go online.',
          compliance: driverCheck.compliance,
        });
      }
      return res.status(404).json({ error: 'Driver profile not found.' });
    }

    syncDriverWsAvailability(req.dbUser!.uid, updatedDriver.isOnline, updatedDriver.cityId, updatedDriver.countryCode);
    broadcastEvent(
      'driver:location',
      updatedDriver.isOnline
        ? {
            uid: updatedDriver.uid,
            fullName: updatedDriver.fullName,
            countryCode: updatedDriver.countryCode,
            cityId: updatedDriver.cityId,
            vehicleCategorySlug: updatedDriver.vehicleCategorySlug,
            vehicleMake: updatedDriver.vehicleMake,
            vehicleModel: updatedDriver.vehicleModel,
            vehicleYear: updatedDriver.vehicleYear,
            plateNumber: updatedDriver.plateNumber,
            rating: updatedDriver.rating,
            totalTrips: updatedDriver.totalTrips,
            avatarUrl: updatedDriver.avatarUrl,
            isOnline: true,
            currentLat: updatedDriver.currentLat,
            currentLng: updatedDriver.currentLng,
            lat: updatedDriver.currentLat,
            lng: updatedDriver.currentLng,
            heading: updatedDriver.heading,
            lastAvailabilityAt: updatedDriver.lastAvailabilityAt,
          }
        : {
            uid: updatedDriver.uid,
            isOnline: false,
            lastAvailabilityAt: updatedDriver.lastAvailabilityAt,
          },
      (c) => c.isAuthenticated && (c.countryCode === updatedDriver.countryCode || isAdminWsClient(c))
    );
    broadcastEvent('catalog:updated', { reason: 'driver_availability_changed' });
    res.json({ driver: updatedDriver, compliance: driverCheck.compliance });
  } catch (error) {
    console.error('Toggle availability failed:', error);
    res.status(500).json({ error: 'Unable to update driver status.' });
  }
});

app.post('/api/driver/location', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body: unknown = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Provide valid location coordinates.' });
    }
    const payload = body as {
      lat?: unknown;
      lng?: unknown;
      heading?: unknown;
      developmentSimulation?: unknown;
    };
    const allowedFields = new Set(['lat', 'lng', 'heading', 'developmentSimulation']);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return res.status(400).json({ error: 'Location updates accept only coordinates and heading.' });
    }
    if (payload.developmentSimulation === true && !isDevelopmentLocationSimulationEnabled()) {
      return res.status(403).json({ error: 'Development location simulation is disabled on this server.' });
    }
    if (
      payload.developmentSimulation !== undefined &&
      typeof payload.developmentSimulation !== 'boolean'
    ) {
      return res.status(400).json({ error: 'Development simulation must be a boolean value.' });
    }
    if (!isValidDriverLocation(payload.lat, payload.lng)) {
      return res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    }
    const numHeading = payload.heading === undefined ? 0 : payload.heading;
    if (
      typeof numHeading !== 'number' ||
      !Number.isFinite(numHeading) ||
      numHeading < 0 ||
      numHeading >= 360
    ) {
      return res.status(400).json({ error: 'Heading must be a number from 0 to less than 360 degrees.' });
    }

    const driverCheck = await evaluateDriverCompliance(req.dbUser!.uid);
    const canDrive = driverCheck.compliance.isReadyToDrive;
    const now = new Date();
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(drivers)
        .where(eq(drivers.uid, req.dbUser!.uid))
        .for('update')
        .limit(1);
      if (!existing) return { error: 'Driver profile not found.', status: 404 as const };
      if (
        existing.countryCode !== (req.dbUser!.countryCode || 'KI') ||
        !canUseOperatingCountry(req.dbUser!.uid, existing.countryCode)
      ) {
        return { error: 'Your account is not authorized to use its assigned operating area.', status: 403 as const };
      }

      const activeRides = await tx
        .select({ id: rides.id, passengerUid: rides.passengerUid })
        .from(rides)
        .where(
          and(
            eq(rides.driverUid, existing.uid),
            inArray(rides.status, ['accepted', 'arriving', 'in_progress'])
          )
        );
      if (!existing.isOnline && activeRides.length === 0) {
        return {
          error: 'Location tracking is available only while online or completing an active ride.',
          status: 403 as const,
        };
      }

      const [city] = await tx
        .select()
        .from(cities)
        .where(
          and(
            eq(cities.id, existing.cityId),
            eq(cities.countryCode, existing.countryCode),
            eq(cities.isActive, true)
          )
        )
        .limit(1);
      const location = { lat: payload.lat as number, lng: payload.lng as number };
      if (!city) {
        return { error: 'Your operating city is not active.', status: 403 as const };
      }

      const insideArea = Boolean(city && isInsideOperatingCity(location.lat, location.lng, city));
      const mayRemainOnline =
        existing.isOnline &&
        insideArea &&
        canDrive &&
        existing.verificationStatus === 'approved' &&
        existing.backgroundCheckStatus === 'passed';
      const [updated] = await tx
        .update(drivers)
        .set({
          currentLat: location.lat,
          currentLng: location.lng,
          heading: numHeading,
          isOnline: mayRemainOnline,
          ...(existing.isOnline !== mayRemainOnline ? { lastAvailabilityAt: now } : {}),
          lastLocationAt: now,
          updatedAt: now,
        })
        .where(eq(drivers.id, existing.id))
        .returning();

      return {
        driver: updated,
        activePassengerUids: activeRides.map((ride) => ride.passengerUid),
        becameOffline: existing.isOnline && !mayRemainOnline,
        locationOutsideArea: !insideArea,
        operatingCityName: city.name,
      };
    });

    if ('error' in result) {
      return res.status(result.status || 500).json({ error: result.error });
    }
    const updatedDriver = result.driver;
    syncDriverWsAvailability(updatedDriver.uid, updatedDriver.isOnline, updatedDriver.cityId, updatedDriver.countryCode);
    const locationEvent = {
      uid: updatedDriver.uid,
      fullName: updatedDriver.fullName,
      countryCode: updatedDriver.countryCode,
      cityId: updatedDriver.cityId,
      vehicleCategorySlug: updatedDriver.vehicleCategorySlug,
      vehicleMake: updatedDriver.vehicleMake,
      vehicleModel: updatedDriver.vehicleModel,
      vehicleYear: updatedDriver.vehicleYear,
      plateNumber: updatedDriver.plateNumber,
      rating: updatedDriver.rating,
      totalTrips: updatedDriver.totalTrips,
      avatarUrl: updatedDriver.avatarUrl,
      isOnline: updatedDriver.isOnline,
      currentLat: updatedDriver.currentLat,
      currentLng: updatedDriver.currentLng,
      lat: updatedDriver.currentLat,
      lng: updatedDriver.currentLng,
      heading: updatedDriver.heading,
      lastAvailabilityAt: updatedDriver.lastAvailabilityAt,
    };
    if (updatedDriver.isOnline) {
      broadcastEvent(
        'driver:location',
        locationEvent,
        (client) =>
          client.isAuthenticated &&
          (client.countryCode === updatedDriver.countryCode || isAdminWsClient(client))
      );
    } else if (result.activePassengerUids.length > 0) {
      broadcastToParticipants(
        'driver:location',
        locationEvent,
        [updatedDriver.uid, ...result.activePassengerUids],
        { includeAdmins: true }
      );
    } else if (result.becameOffline) {
      broadcastEvent(
        'driver:location',
        {
          uid: updatedDriver.uid,
          isOnline: false,
          lastAvailabilityAt: updatedDriver.lastAvailabilityAt,
        },
        (client) => client.isAuthenticated
      );
    }
    if (result.locationOutsideArea && result.becameOffline) {
      return res.json({
        driver: updatedDriver,
        warning: `GPS validation failed for ${result.operatingCityName}, ${updatedDriver.countryCode}. Current GPS: ${updatedDriver.currentLat.toFixed(5)}, ${updatedDriver.currentLng.toFixed(5)}. Driver was set offline.`,
      });
    }
    if (result.becameOffline) {
      broadcastEvent('catalog:updated', { reason: 'driver_left_operating_area' });
    }
    res.json({
      driver: updatedDriver,
      warning: result.becameOffline
        ? 'You left your approved operating area or no longer meet verification requirements, so you are offline for new ride requests.'
        : undefined,
    });
  } catch (error) {
    console.error('Update driver location failed:', error);
    res.status(500).json({ error: 'Unable to update driver location.' });
  }
});

app.post('/api/driver/rides/:id/accept', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rideId = Number(req.params.id);
    if (!Number.isInteger(rideId) || rideId <= 0) {
      return res.status(400).json({ error: 'Invalid ride ID.' });
    }
    const driverCheck = await evaluateDriverCompliance(req.dbUser!.uid);
    const driver = driverCheck.driver;

    if (
      driver &&
      (driver.countryCode !== (req.dbUser!.countryCode || 'KI') ||
        !canUseOperatingCountry(req.dbUser!.uid, driver.countryCode))
    ) {
      return res.status(403).json({ error: 'Your driver and passenger accounts must use the same authorized operating area.' });
    }

    if (!driver || !driverCheck.compliance.isReadyToDrive) {
      return res.status(403).json({
        error: 'Driver approval, a passed background check, all verified documents, and safety requirements are required before accepting rides.',
        compliance: driverCheck.compliance,
      });
    }

    // Atomically claim the ride and settle earnings (digital instant credit or cash commission reconciliation)
    const acceptResult = await db.transaction(async (tx) => {
      const [lockedDriver] = await tx
        .select()
        .from(drivers)
        .where(eq(drivers.uid, req.dbUser!.uid))
        .for('update')
        .limit(1);
      if (!lockedDriver) {
        return { error: 'Driver profile not found.', status: 404 as const };
      }
      const transactionCompliance = await evaluateDriverCompliance(lockedDriver.uid, tx);
      if (
        !canDriverReceiveNewRides(
          lockedDriver,
          transactionCompliance.compliance.isReadyToDrive,
          false
        )
      ) {
        return {
          error: 'You must be online, recently located in your approved operating area, and fully verified to accept a new ride.',
          status: 403 as const,
        };
      }

      const activeRides = await tx
        .select({ id: rides.id })
        .from(rides)
        .where(
          and(
            eq(rides.driverUid, lockedDriver.uid),
            inArray(rides.status, ['accepted', 'arriving', 'in_progress'])
          )
        );
      if (activeRides.length > 0) {
        return { error: 'Complete your active ride before accepting another request.', status: 409 as const };
      }

      const existingRows = await tx
        .select()
        .from(rides)
        .where(and(eq(rides.id, rideId), eq(rides.status, 'requested')))
        .limit(1);
      if (!existingRows[0]) return { error: 'Ride request is no longer available.', status: 409 as const };
      if (
        !isSameOperatingArea(existingRows[0], lockedDriver)
      ) {
        return { error: 'This ride is outside your assigned operating area.', status: 403 as const };
      }
      const [operatingCity] = await tx
        .select()
        .from(cities)
        .where(
          and(
            eq(cities.id, lockedDriver.cityId),
            eq(cities.countryCode, lockedDriver.countryCode),
            eq(cities.isActive, true)
          )
        )
        .limit(1);
      if (
        !operatingCity ||
        !isInsideOperatingCity(lockedDriver.currentLat, lockedDriver.currentLng, operatingCity)
      ) {
        return { error: 'Your current location is outside your active operating area.', status: 403 as const };
      }

      const isCashRide = existingRows[0].paymentMethod.toLowerCase().includes('cash');

      const updatedRows = await tx
        .update(rides)
        .set({
          status: 'accepted',
          driverUid: lockedDriver.uid,
          driverName: lockedDriver.fullName,
          paymentStatus:
            existingRows[0].paymentStatus === 'simulated'
              ? 'simulated'
              : isCashRide
                ? 'pending'
                : 'captured',
        })
        .where(and(eq(rides.id, rideId), eq(rides.status, 'requested')))
        .returning();

      if (!updatedRows[0]) {
        return { error: 'Ride request is no longer available.', status: 409 as const };
      }

      const acceptedRide = updatedRows[0];
      const availabilityChangedAt = new Date();
      const [offlineDriver] = await tx
        .update(drivers)
        .set({
          isOnline: false,
          lastAvailabilityAt: availabilityChangedAt,
          updatedAt: availabilityChangedAt,
        })
        .where(eq(drivers.id, lockedDriver.id))
        .returning();
      // Digital rides settle earnings immediately on accept; cash rides settle on dropoff completion
      if (isCashRide) {
        return {
          acceptedRide,
          alreadySettled: false,
          creditedUsd: 0,
          updatedDriver: offlineDriver || lockedDriver,
        };
      }

      const settled = await settleRideEarningsTx(tx, acceptedRide, lockedDriver.uid, {
        incrementTrips: false,
      });

      return { acceptedRide, ...settled };
    });

    if ('error' in acceptResult) {
      return res.status(acceptResult.status || 500).json({ error: acceptResult.error });
    }
    syncDriverWsAvailability(acceptResult.acceptedRide.driverUid!, false);
    broadcastEvent(
      'driver:location',
      {
        uid: acceptResult.acceptedRide.driverUid,
        isOnline: false,
        lastAvailabilityAt: acceptResult.updatedDriver?.lastAvailabilityAt,
      },
      (client) => client.isAuthenticated
    );
    broadcastEvent('catalog:updated', { reason: 'driver_assigned_to_ride' });

    const [enriched] = await enrichRidesWithDriver([acceptResult.acceptedRide]);
    const safeForDriver = redactRidePinForDriver(enriched);
    const settledAt = new Date().toISOString();

    const settlement = {
      creditedUsd: acceptResult.creditedUsd,
      alreadySettled: acceptResult.alreadySettled,
      newBalanceUsd: acceptResult.updatedDriver?.availableBalanceUsd ?? driver.availableBalanceUsd,
      rideId: acceptResult.acceptedRide.id,
      rideCode: acceptResult.acceptedRide.rideCode,
      passengerName: acceptResult.acceptedRide.passengerName,
      paymentMethod: acceptResult.acceptedRide.paymentMethod,
      settledAt,
    };

    broadcastToParticipants(
      'ride:updated',
      safeForDriver,
      [acceptResult.acceptedRide.passengerUid, acceptResult.acceptedRide.driverUid],
      { includeAdmins: true }
    );
    if (!acceptResult.alreadySettled && acceptResult.creditedUsd !== 0 && acceptResult.updatedDriver) {
      broadcastToParticipants(
        'driver:earnings',
        {
          driverUid: acceptResult.updatedDriver.uid,
          rideId: acceptResult.acceptedRide.id,
          rideCode: acceptResult.acceptedRide.rideCode,
          passengerName: acceptResult.acceptedRide.passengerName,
          paymentMethod: acceptResult.acceptedRide.paymentMethod,
          deltaUsd: acceptResult.creditedUsd,
          availableBalanceUsd: acceptResult.updatedDriver.availableBalanceUsd,
          settledAt,
          kind: 'ride_fare',
        },
        [acceptResult.updatedDriver.uid]
      );
    }

    res.json({
      ride: safeForDriver,
      driver: acceptResult.updatedDriver || driver,
      settlement,
    });
  } catch (error) {
    console.error('Accept ride failed:', error);
    res.status(500).json({ error: 'Unable to accept ride.' });
  }
});

app.post('/api/driver/rides/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rideId = Number(req.params.id);
    if (!Number.isInteger(rideId) || rideId <= 0) {
      return res.status(400).json({ error: 'Invalid ride ID.' });
    }
    const { status, pickupPin } = req.body;
    const allowed = ['arriving', 'in_progress', 'completed'];
    if (!allowed.includes(String(status))) {
      return res.status(400).json({ error: 'Invalid ride transition.' });
    }

    const found = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
    const ride = found[0];
    if (!ride) return res.status(404).json({ error: 'Ride not found.' });

    const isOwner = req.dbUser!.role === 'owner';
    if (ride.driverUid !== req.dbUser!.uid && !isOwner) {
      return res.status(403).json({ error: 'Only the assigned driver can advance this trip.' });
    }

    if (ride.status === 'cancelled' || ride.status === 'completed') {
      return res.status(409).json({
        error: `This ride is already ${ride.status} and cannot be modified.`,
      });
    }

    const nextStatus = String(status);
    const validTransitions: Record<string, string[]> = {
      accepted: ['arriving', 'in_progress'],
      arriving: ['in_progress'],
      in_progress: ['completed'],
    };
    const allowedNext = validTransitions[ride.status] || [];
    if (!allowedNext.includes(nextStatus)) {
      return res.status(409).json({
        error: `Cannot transition ride from '${ride.status}' to '${nextStatus}'.`,
      });
    }

    // Require passenger's 4-digit Pickup PIN before starting the trip to the destination
    if (nextStatus === 'in_progress' && ride.pickupPin && ride.pickupPin.length > 0 && !ride.pinVerifiedAt) {
      const submittedPin = String(pickupPin || '').trim();
      if (submittedPin !== ride.pickupPin) {
        return res.status(400).json({
          error:
            'Incorrect or missing 4-digit Passenger PIN. Ask the passenger for their Ride PIN to unlock the trip.',
        });
      }
    }

    if (
      nextStatus === 'completed' &&
      ride.pickupPin &&
      ride.pickupPin.length > 0 &&
      !ride.pinVerifiedAt &&
      ride.status !== 'in_progress'
    ) {
      return res.status(400).json({
        error: 'Verify the passenger 4-digit Pickup PIN and start the trip before completing.',
      });
    }

    const isStartingWithPin = nextStatus === 'in_progress' && !ride.pinVerifiedAt;
    const isCompleting = nextStatus === 'completed';

    const statusTxResult = await db.transaction(async (tx) => {
      const updatedRows = await tx
        .update(rides)
        .set({
          status: nextStatus,
          ...(isStartingWithPin ? { pinVerifiedAt: new Date() } : {}),
          ...(isCompleting
            ? {
                completedAt: new Date(),
                paymentStatus: ride.paymentStatus === 'simulated' ? 'simulated' : 'captured',
              }
            : {}),
        })
        .where(and(eq(rides.id, rideId), eq(rides.status, ride.status)))
        .returning();

      const updatedRide = updatedRows[0];
      if (!updatedRide) {
        return null;
      }
      let updatedDriver: typeof drivers.$inferSelect | null = null;
      let newlyCreditedUsd = 0;
      let alreadySettled = false;
      let awardedPoints = 0;

      if (isCompleting) {
        const settled = await settleRideEarningsTx(tx, updatedRide, updatedRide.driverUid, {
          incrementTrips: true,
        });
        updatedDriver = settled.updatedDriver;
        newlyCreditedUsd = settled.creditedUsd;
        alreadySettled = settled.alreadySettled;

        // Idempotent reward points award on ride completion
        const existingReward = await tx
          .select({ id: rewardTransactions.id })
          .from(rewardTransactions)
          .where(
            and(
              eq(rewardTransactions.rideId, updatedRide.id),
              eq(rewardTransactions.type, 'ride_earned')
            )
          )
          .limit(1);

        if (existingReward.length === 0) {
          const pointsToAward =
            Number(updatedRide.pointsEarned || 0) > 0
              ? Number(updatedRide.pointsEarned)
              : Math.max(10, Math.round(updatedRide.grossFareUsd * 10));
          const [pUser] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, updatedRide.passengerUid))
            .limit(1);
          if (pUser) {
            await tx
              .update(users)
              .set({ rewardPoints: (pUser.rewardPoints ?? 0) + pointsToAward })
              .where(eq(users.uid, updatedRide.passengerUid));
            await tx.insert(rewardTransactions).values({
              userUid: updatedRide.passengerUid,
              rideId: updatedRide.id,
              type: 'ride_earned',
              pointsDelta: pointsToAward,
              discountUsd: 0,
              description: `Earned +${pointsToAward} pts on completed ride ${updatedRide.rideCode}`,
            });
            awardedPoints = pointsToAward;
          }
        }
      }

      return { updatedRide, updatedDriver, newlyCreditedUsd, alreadySettled, awardedPoints };
    });

    if (!statusTxResult) {
      return res.status(409).json({ error: 'Ride status was already updated. Please refresh.' });
    }

    if (statusTxResult.awardedPoints > 0) {
      broadcastToParticipants(
        'rewards:updated',
        {
          uid: ride.passengerUid,
          pointsEarned: statusTxResult.awardedPoints,
        },
        [ride.passengerUid]
      );
    }

    if (statusTxResult.newlyCreditedUsd !== 0 && statusTxResult.updatedDriver) {
      broadcastToParticipants(
        'driver:earnings',
        {
          driverUid: statusTxResult.updatedDriver.uid,
          rideId: statusTxResult.updatedRide.id,
          rideCode: statusTxResult.updatedRide.rideCode,
          passengerName: statusTxResult.updatedRide.passengerName,
          paymentMethod: statusTxResult.updatedRide.paymentMethod,
          deltaUsd: statusTxResult.newlyCreditedUsd,
          availableBalanceUsd: statusTxResult.updatedDriver.availableBalanceUsd,
          settledAt: new Date().toISOString(),
          kind: 'ride_fare',
        },
        [statusTxResult.updatedDriver.uid]
      );
    }

    const [enriched] = await enrichRidesWithDriver([statusTxResult.updatedRide]);
    const safeForDriver = redactRidePinForDriver(enriched);
    broadcastToParticipants(
      'ride:updated',
      safeForDriver,
      [statusTxResult.updatedRide.passengerUid, statusTxResult.updatedRide.driverUid],
      { includeAdmins: true }
    );
    res.json({
      ride: safeForDriver,
      driver: statusTxResult.updatedDriver || undefined,
      alreadySettled: statusTxResult.alreadySettled,
    });
  } catch (error) {
    console.error('Update ride status failed:', error);
    res.status(500).json({ error: 'Unable to update trip status.' });
  }
});

app.post('/api/driver/payouts', requireAuth, payoutRateLimiter, async (req: AuthRequest, res) => {
  try {
    const rawAmount = Number(req.body?.amountUsd);
    const reqAmount = Math.round(rawAmount * 100) / 100;
    const payoutMethod = String(req.body?.payoutMethod || 'ANZ Kiribati Bank / Mobile Money')
      .trim()
      .slice(0, 120);

    if (!Number.isFinite(reqAmount) || reqAmount < 1 || reqAmount > 50_000) {
      return res.status(400).json({ error: 'Enter a valid payout amount ($1.00 – $50,000).' });
    }

    const txResult = await db.transaction(async (tx) => {
      const dRows = await tx.select().from(drivers).where(eq(drivers.uid, req.dbUser!.uid)).limit(1);
      const driver = dRows[0];
      if (!driver) return { error: 'Driver profile not found.', status: 404 as const };

      // Atomic conditional debit prevents concurrent double-withdrawal race conditions
      const debited = await tx
        .update(drivers)
        .set({
          availableBalanceUsd: sql`ROUND((${drivers.availableBalanceUsd} - ${reqAmount})::numeric, 2)::double precision`,
          updatedAt: new Date(),
        })
        .where(and(eq(drivers.id, driver.id), gte(drivers.availableBalanceUsd, reqAmount)))
        .returning();

      if (!debited[0]) {
        return {
          error: 'Requested payout amount exceeds your available balance.',
          status: 400 as const,
        };
      }

      const cRows = await tx.select().from(countries).where(eq(countries.code, driver.countryCode)).limit(1);
      const currency = cRows[0]?.currencyCode || 'AUD';

      const [payout] = await tx
        .insert(payoutRequests)
        .values({
          driverUid: driver.uid,
          driverName: driver.fullName,
          countryCode: driver.countryCode,
          currencyCode: currency,
          amountUsd: reqAmount,
          payoutMethod,
          status: 'pending',
        })
        .returning();

      return { payout, driver: debited[0] };
    });

    if ('error' in txResult) {
      return res.status(txResult.status ?? 400).json({ error: txResult.error });
    }

    res.status(201).json({ payout: txResult.payout, availableBalanceUsd: txResult.driver.availableBalanceUsd });
  } catch (error) {
    console.error('Payout request failed:', error);
    res.status(500).json({ error: 'Unable to submit payout request.' });
  }
});

// Driver Safety Rules Acknowledgement & Document Upload Center (Private, no-store protected)
app.get('/api/driver/documents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const docs = await db
      .select()
      .from(driverDocuments)
      .where(eq(driverDocuments.driverUid, req.dbUser!.uid))
      .orderBy(desc(driverDocuments.uploadedAt));
    res.setHeader('Cache-Control', 'no-store, private');
    res.json({ documents: docs });
  } catch (error) {
    console.error('Failed to list driver documents:', error);
    res.status(500).json({ error: 'Unable to load driver documents.' });
  }
});

app.post('/api/driver/documents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { docType, docTitle, fileName, mimeType, fileSizeBytes, dataUrl, expiryDate = '', notes = '' } = req.body;
    const allowedTypes = [
      'vehicle_photo',
      'drivers_license',
      'vehicle_registration',
      'commercial_insurance',
      'police_clearance',
      'roadworthy_inspection',
      'dashcam_emergency_kit',
    ];
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    const cleanMime = String(mimeType || '').trim().toLowerCase();

    if (!allowedTypes.includes(String(docType))) {
      return res.status(400).json({ error: 'Invalid document category.' });
    }
    if (!allowedMime.includes(cleanMime)) {
      return res.status(400).json({ error: 'Supported document formats: JPG, PNG, WebP, or PDF.' });
    }
    const rawData = String(dataUrl || '');
    const expectedPrefix = `data:${cleanMime};base64,`;
    if (!rawData.toLowerCase().startsWith(expectedPrefix)) {
      return res.status(400).json({ error: 'File payload does not match declared MIME format.' });
    }
    const base64Body = rawData.slice(expectedPrefix.length);
    if (!base64Body || !/^[A-Za-z0-9+/=\s]+$/.test(base64Body)) {
      return res.status(400).json({ error: 'Malformed base64 document payload.' });
    }
    if (rawData.length > 4_000_000 || Number(fileSizeBytes || 0) > 2_600_000) {
      return res.status(400).json({ error: 'File size exceeds 2.5 MB limit. Please upload a smaller image or PDF.' });
    }

    const safeFileName = String(fileName || 'document')
      .replace(/[^\w.\-() ]+/g, '_')
      .slice(0, 160);

    const driverRows = await db.select().from(drivers).where(eq(drivers.uid, req.dbUser!.uid)).limit(1);
    const driver = driverRows[0];

    const inserted = await db
      .insert(driverDocuments)
      .values({
        driverId: driver?.id ?? null,
        driverUid: req.dbUser!.uid,
        docType: String(docType),
        docTitle: String(docTitle || docType).slice(0, 120),
        fileName: safeFileName,
        mimeType: cleanMime,
        fileSizeBytes: Number(fileSizeBytes || rawData.length),
        dataUrl: rawData,
        expiryDate: String(expiryDate || '').slice(0, 30),
        status: 'submitted',
        notes: String(notes || '').slice(0, 300),
      })
      .returning();

    if ((PUBLIC_VEHICLE_DOC_TYPES as readonly string[]).includes(String(docType))) {
      broadcastEvent('catalog:updated', { reason: 'driver_vehicle_document_uploaded' });
    }
    res.setHeader('Cache-Control', 'no-store, private');
    res.status(201).json({ document: inserted[0] });
  } catch (error) {
    console.error('Upload driver document failed:', error);
    res.status(500).json({ error: 'Unable to upload safety document.' });
  }
});

app.delete('/api/driver/documents/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid document ID.' });
    }
    const [deletedDocument] = await db
      .delete(driverDocuments)
      .where(and(eq(driverDocuments.id, id), eq(driverDocuments.driverUid, req.dbUser!.uid)))
      .returning({ driverUid: driverDocuments.driverUid });
    if (!deletedDocument) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    await forceOfflineIfDriverIneligible(
      req.dbUser!.uid,
      'driver_document_removed'
    );
    broadcastEvent('catalog:updated', { reason: 'driver_vehicle_document_removed' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete driver document failed:', error);
    res.status(500).json({ error: 'Unable to remove document.' });
  }
});

app.post('/api/driver/safety-ack', requireAuth, async (req: AuthRequest, res) => {
  try {
    const safetyChecklistDone = req.body?.safetyChecklistDone ?? true;
    if (typeof safetyChecklistDone !== 'boolean') {
      return res.status(400).json({ error: 'Safety checklist status must be a boolean.' });
    }
    const existing = await db.select().from(drivers).where(eq(drivers.uid, req.dbUser!.uid)).limit(1);
    if (!existing[0]) {
      return res.status(404).json({ error: 'Complete or save your driver profile first to record safety compliance.' });
    }
    const updated = await db
      .update(drivers)
      .set({
        safetyRulesAcceptedAt: new Date(),
        safetyChecklistDone: Boolean(safetyChecklistDone),
        updatedAt: new Date(),
      })
      .where(eq(drivers.id, existing[0].id))
      .returning();
    await forceOfflineIfDriverIneligible(req.dbUser!.uid, 'driver_safety_status_changed');
    res.json({ driver: updated[0] });
  } catch (error) {
    console.error('Safety rules acknowledgement failed:', error);
    res.status(500).json({ error: 'Unable to record safety rules acknowledgement.' });
  }
});

// ------------------------------------------------------------------
// OWNER & ADMINISTRATOR DASHBOARD ROUTES
// ------------------------------------------------------------------

app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [
      allUsers,
      allDrivers,
      allRides,
      allCountries,
      allCities,
      allRules,
      allLedger,
      allExpenses,
      allPayouts,
      allPromos,
      allIncidents,
      allDocuments,
    ] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(drivers).orderBy(desc(drivers.updatedAt)),
      db.select().from(rides).orderBy(desc(rides.createdAt)).limit(100),
      db.select().from(countries).orderBy(countries.region, countries.name),
      db.select().from(cities).orderBy(cities.name),
      db.select().from(commissionRules).orderBy(commissionRules.id),
      db.select().from(financialLedger).orderBy(desc(financialLedger.createdAt)).limit(200),
      db.select().from(operatingExpenses).orderBy(desc(operatingExpenses.recordedAt)),
      db.select().from(payoutRequests).orderBy(desc(payoutRequests.requestedAt)),
      db.select().from(promoCampaigns).orderBy(promoCampaigns.id),
      db.select().from(safetyIncidents).orderBy(desc(safetyIncidents.createdAt)),
      db
        .select({
          id: driverDocuments.id,
          driverId: driverDocuments.driverId,
          driverUid: driverDocuments.driverUid,
          docType: driverDocuments.docType,
          docTitle: driverDocuments.docTitle,
          fileName: driverDocuments.fileName,
          mimeType: driverDocuments.mimeType,
          fileSizeBytes: driverDocuments.fileSizeBytes,
          expiryDate: driverDocuments.expiryDate,
          status: driverDocuments.status,
          notes: driverDocuments.notes,
          uploadedAt: driverDocuments.uploadedAt,
        })
        .from(driverDocuments)
        .orderBy(desc(driverDocuments.uploadedAt)),
    ]);

    // Explicitly separate financial buckets (NEVER conflating gross bookings with net profit)
    let grossBookingsUsd = 0;
    let driverPaymentsUsd = 0;
    let commissionsUsd = 0;
    let bookingFeesUsd = 0;
    let serviceFeesUsd = 0;
    let processingCostsUsd = 0;
    let refundsUsd = 0;
    let promoCostsUsd = 0;

    for (const entry of allLedger) {
      switch (entry.entryType) {
        case 'gross_booking':
          grossBookingsUsd += entry.amountUsd;
          break;
        case 'driver_payout':
          driverPaymentsUsd += entry.amountUsd;
          break;
        case 'commission':
          commissionsUsd += entry.amountUsd;
          break;
        case 'booking_fee':
          bookingFeesUsd += entry.amountUsd;
          break;
        case 'service_fee':
          serviceFeesUsd += entry.amountUsd;
          break;
        case 'processing_cost':
          processingCostsUsd += entry.amountUsd;
          break;
        case 'refund':
          refundsUsd += Math.abs(entry.amountUsd);
          break;
        case 'promo_cost':
          promoCostsUsd += entry.amountUsd;
          break;
      }
    }

    const operatingExpensesUsd = allExpenses.reduce((acc, e) => acc + e.amountUsd, 0);
    const grossCompanyRevenueUsd = commissionsUsd + bookingFeesUsd + serviceFeesUsd;
    const netCompanyProfitUsd =
      grossCompanyRevenueUsd -
      processingCostsUsd -
      refundsUsd -
      promoCostsUsd -
      operatingExpensesUsd;

    res.json({
      financials: {
        grossBookingsUsd: Math.round(grossBookingsUsd * 100) / 100,
        driverPaymentsUsd: Math.round(driverPaymentsUsd * 100) / 100,
        commissionsUsd: Math.round(commissionsUsd * 100) / 100,
        bookingFeesUsd: Math.round(bookingFeesUsd * 100) / 100,
        serviceFeesUsd: Math.round(serviceFeesUsd * 100) / 100,
        grossCompanyRevenueUsd: Math.round(grossCompanyRevenueUsd * 100) / 100,
        processingCostsUsd: Math.round(processingCostsUsd * 100) / 100,
        refundsUsd: Math.round(refundsUsd * 100) / 100,
        promoCostsUsd: Math.round(promoCostsUsd * 100) / 100,
        operatingExpensesUsd: Math.round(operatingExpensesUsd * 100) / 100,
        netCompanyProfitUsd: Math.round(netCompanyProfitUsd * 100) / 100,
      },
      users: allUsers,
      drivers: allDrivers,
      rides: allRides,
      countries: allCountries,
      cities: allCities,
      commissionRules: allRules,
      ledger: allLedger,
      expenses: allExpenses,
      payouts: allPayouts,
      promos: allPromos,
      incidents: allIncidents,
      driverDocuments: allDocuments,
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Unable to load executive analytics.' });
  }
});

app.patch('/api/admin/drivers/:id/verify', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid driver ID.' });
    }
    const { verificationStatus, backgroundCheckStatus } = req.body;
    const allowedVerification = ['pending', 'under_review', 'approved', 'rejected', 'suspended'];
    const allowedBg = ['pending', 'passed', 'failed', 'flagged'];
    if (verificationStatus !== undefined && !allowedVerification.includes(String(verificationStatus))) {
      return res.status(400).json({ error: 'Invalid driver verification status.' });
    }
    if (backgroundCheckStatus !== undefined && !allowedBg.includes(String(backgroundCheckStatus))) {
      return res.status(400).json({ error: 'Invalid background check status.' });
    }
    const [existingDriver] = await db.select().from(drivers).where(eq(drivers.id, id)).limit(1);
    if (!existingDriver) {
      return res.status(404).json({ error: 'Driver not found.' });
    }
    const nextVerificationStatus = String(verificationStatus ?? existingDriver.verificationStatus);
    const nextBackgroundCheckStatus = String(backgroundCheckStatus ?? existingDriver.backgroundCheckStatus);
    const forceOffline =
      nextVerificationStatus !== 'approved' || nextBackgroundCheckStatus !== 'passed';
    const updatedAt = new Date();
    const updated = await db
      .update(drivers)
      .set({
        ...(verificationStatus ? { verificationStatus: String(verificationStatus) } : {}),
        ...(backgroundCheckStatus ? { backgroundCheckStatus: String(backgroundCheckStatus) } : {}),
        ...(forceOffline ? { isOnline: false } : {}),
        ...(existingDriver.isOnline && forceOffline ? { lastAvailabilityAt: updatedAt } : {}),
        updatedAt,
      })
      .where(eq(drivers.id, id))
      .returning();
    if (!updated[0]) {
      return res.status(404).json({ error: 'Driver not found.' });
    }
    if (forceOffline) {
      syncDriverWsAvailability(updated[0].uid, false);
      broadcastEvent(
        'driver:location',
        {
          uid: updated[0].uid,
          isOnline: false,
          lastAvailabilityAt: updated[0].lastAvailabilityAt,
        },
        (c) => c.isAuthenticated
      );
    }
    broadcastEvent('catalog:updated', { reason: 'driver_status_changed' });
    res.json({ driver: updated[0] });
  } catch (error) {
    console.error('Driver verification update failed:', error);
    res.status(500).json({ error: 'Unable to update driver verification.' });
  }
});

app.get('/api/admin/driver-documents/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid document ID.' });
    }
    const rows = await db.select().from(driverDocuments).where(eq(driverDocuments.id, id)).limit(1);
    if (!rows[0]) return res.status(404).json({ error: 'Document not found.' });
    res.setHeader('Cache-Control', 'no-store, private');
    res.json({ document: rows[0] });
  } catch (error) {
    console.error('Fetch driver document failed:', error);
    res.status(500).json({ error: 'Unable to fetch document.' });
  }
});

app.patch('/api/admin/driver-documents/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid document ID.' });
    }
    const { status } = req.body;
    if (!['submitted', 'verified', 'rejected'].includes(String(status))) {
      return res.status(400).json({ error: 'Invalid document status.' });
    }
    const [existingDocument] = await db
      .select({ driverUid: driverDocuments.driverUid })
      .from(driverDocuments)
      .where(eq(driverDocuments.id, id))
      .limit(1);
    if (!existingDocument) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const updated = await db
      .update(driverDocuments)
      .set({ status: String(status) })
      .where(eq(driverDocuments.id, id))
      .returning();
    if (!updated[0]) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    if (existingDocument.driverUid) {
      await forceOfflineIfDriverIneligible(
        existingDocument.driverUid,
        'driver_document_status_changed'
      );
    }
    broadcastEvent('catalog:updated', { reason: 'driver_document_status_changed' });
    res.json({ document: updated[0] });
  } catch (error) {
    console.error('Driver document status update failed:', error);
    res.status(500).json({ error: 'Unable to update document status.' });
  }
});

app.post('/api/admin/commission-rules', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const {
      label,
      countryCode,
      cityId,
      vehicleCategorySlug,
      serviceType = 'ride',
      commissionPct,
      bookingFeeUsd,
      serviceFeePct,
      minFareUsd,
    } = req.body;

    const inserted = await db
      .insert(commissionRules)
      .values({
        label: String(label || 'Kiribati Commission Rule'),
        countryCode: 'KI',
        cityId: cityId ? Number(cityId) : null,
        vehicleCategorySlug: vehicleCategorySlug ? String(vehicleCategorySlug) : null,
        serviceType: String(serviceType),
        commissionPct: Number(commissionPct ?? 10),
        bookingFeeUsd: Number(bookingFeeUsd ?? 0.35),
        serviceFeePct: Number(serviceFeePct ?? 3),
        minFareUsd: Number(minFareUsd ?? 1.95),
        isActive: true,
      })
      .returning();

    res.status(201).json({ rule: inserted[0] });
  } catch (error) {
    console.error('Create commission rule failed:', error);
    res.status(500).json({ error: 'Unable to save commission rule.' });
  }
});

app.patch('/api/admin/countries/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid country ID.' });
    }
    const {
      mapProvider,
      cashAllowed,
      commercialInsuranceRequired,
      isActive,
      exchangeRateToUsd,
    } = req.body;
    if (exchangeRateToUsd != null) {
      const parsedRate = Number(exchangeRateToUsd);
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        return res.status(400).json({ error: 'Exchange rate must be a positive number.' });
      }
    }
    if (isActive === false) {
      return res.status(400).json({
        error: 'Kiribati is the sole active operating region and cannot be paused.',
      });
    }
    const updated = await db
      .update(countries)
      .set({
        ...(mapProvider ? { mapProvider: String(mapProvider) } : {}),
        ...(cashAllowed !== undefined ? { cashAllowed: Boolean(cashAllowed) } : {}),
        ...(commercialInsuranceRequired !== undefined
          ? { commercialInsuranceRequired: Boolean(commercialInsuranceRequired) }
          : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
        ...(exchangeRateToUsd != null ? { exchangeRateToUsd: Number(exchangeRateToUsd) } : {}),
      })
      .where(and(eq(countries.id, id), eq(countries.code, 'KI')))
      .returning();
    if (!updated[0]) {
      return res.status(404).json({ error: 'Kiribati region configuration not found.' });
    }
    broadcastEvent('catalog:updated', { reason: 'country_config_updated' });
    res.json({ country: updated[0] });
  } catch (error) {
    console.error('Update country failed:', error);
    res.status(500).json({ error: 'Unable to update Kiribati configuration.' });
  }
});

app.post('/api/admin/countries', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  return res.status(403).json({
    error: 'Tarawa Ride operates exclusively in Kiribati. Add new Kiribati operating areas or outer-island hubs instead.',
  });
});

app.post('/api/admin/cities', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const {
      name,
      centerLat,
      centerLng,
      radiusKm = 25,
      surgeMultiplier = 1.0,
      timezone = 'Pacific/Tarawa',
    } = req.body;

    const cleanName = String(name || '').trim().slice(0, 80);
    const parsedLat = Number(centerLat);
    const parsedLng = Number(centerLng);
    const parsedRadius = Math.max(2, Math.min(200, Number(radiusKm) || 25));
    const parsedSurge = Math.max(0.5, Math.min(5.0, Math.round((Number(surgeMultiplier) || 1.0) * 100) / 100));

    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Kiribati operating area name is required (at least 2 characters).' });
    }
    if (!Number.isFinite(parsedLat) || parsedLat < -15 || parsedLat > 10 || !Number.isFinite(parsedLng)) {
      return res.status(400).json({ error: 'Enter valid Kiribati latitude and longitude coordinates.' });
    }

    const existingCity = await db
      .select({ id: cities.id })
      .from(cities)
      .where(and(eq(cities.countryCode, 'KI'), ilike(cities.name, cleanName)))
      .limit(1);
    if (existingCity[0]) {
      return res.status(409).json({ error: `Operating area '${cleanName}' already exists in Kiribati.` });
    }

    const [inserted] = await db
      .insert(cities)
      .values({
        countryCode: 'KI',
        name: cleanName,
        centerLat: Math.round(parsedLat * 10000) / 10000,
        centerLng: Math.round(parsedLng * 10000) / 10000,
        radiusKm: parsedRadius,
        timezone: String(timezone || 'Pacific/Tarawa').slice(0, 48),
        surgeMultiplier: parsedSurge,
      })
      .returning();

    broadcastEvent('catalog:updated', { reason: 'kiribati_area_added' });
    res.status(201).json({ city: inserted });
  } catch (error) {
    console.error('Add Kiribati operating area failed:', error);
    res.status(500).json({ error: 'Unable to add Kiribati operating area.' });
  }
});

app.patch('/api/admin/cities/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid Kiribati area ID.' });
    }
    const { surgeMultiplier, radiusKm } = req.body;
    const patch: Partial<typeof cities.$inferInsert> = {};
    if (surgeMultiplier != null) {
      const parsed = Number(surgeMultiplier);
      if (!Number.isFinite(parsed) || parsed < 0.5 || parsed > 5.0) {
        return res.status(400).json({ error: 'Surge multiplier must be between 0.5x and 5.0x.' });
      }
      patch.surgeMultiplier = Math.round(parsed * 100) / 100;
    }
    if (radiusKm != null) {
      const parsed = Number(radiusKm);
      if (!Number.isFinite(parsed) || parsed < 2 || parsed > 200) {
        return res.status(400).json({ error: 'Radius must be between 2 km and 200 km.' });
      }
      patch.radiusKm = Math.round(parsed);
    }
    const [updated] = await db
      .update(cities)
      .set(patch)
      .where(and(eq(cities.id, id), eq(cities.countryCode, 'KI')))
      .returning();
    if (!updated) {
      return res.status(404).json({ error: 'Kiribati operating area not found.' });
    }
    broadcastEvent('catalog:updated', { reason: 'kiribati_area_updated' });
    res.json({ city: updated });
  } catch (error) {
    console.error('Update Kiribati operating area failed:', error);
    res.status(500).json({ error: 'Unable to update Kiribati operating area.' });
  }
});

app.post('/api/admin/rides/:id/refund', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const rideId = Number(req.params.id);
    if (!Number.isInteger(rideId) || rideId <= 0) {
      return res.status(400).json({ error: 'Invalid ride ID.' });
    }
    const found = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
    const ride = found[0];
    if (!ride) return res.status(404).json({ error: 'Ride not found.' });
    if (ride.paymentStatus === 'simulated') {
      return res.status(409).json({ error: 'A simulated payment has no financial transaction to refund.' });
    }
    if (ride.paymentMethod.toLowerCase().includes('cash')) {
      return res.status(409).json({ error: 'Cash payments must be settled or refunded directly between participants.' });
    }
    if (ride.paymentStatus === 'refunded') {
      return res.status(400).json({ error: 'Ride has already been refunded.' });
    }

    const stripeRefRows = await db
      .select({ description: financialLedger.description })
      .from(financialLedger)
      .where(and(eq(financialLedger.rideId, ride.id), eq(financialLedger.entryType, 'stripe_payment_ref')))
      .limit(1);
    const piMatch = stripeRefRows[0]?.description.match(/\b(pi_[A-Za-z0-9_]+)\b/);
    const stripePaymentIntentId = piMatch ? piMatch[1] : null;

    const refundResult = await processRideRefund({
      rideCode: ride.rideCode,
      stripePaymentIntentId,
      amountUsd: Math.round((ride.grossFareUsd + ride.tipUsd) * 100) / 100,
      currencyCode: ride.currencyCode,
      exchangeRateToUsd: ride.exchangeRate,
    });
    if (!refundResult.ok) {
      return res.status(502).json({
        error: refundResult.error || 'Stripe refund failed. Verify Stripe dashboard status.',
      });
    }

    const updated = await db
      .update(rides)
      .set({ paymentStatus: 'refunded' })
      .where(and(eq(rides.id, rideId), ne(rides.paymentStatus, 'refunded')))
      .returning();

    if (!updated[0]) {
      return res.status(409).json({ error: 'Ride has already been refunded.' });
    }

    await db.insert(financialLedger).values({
      rideId: ride.id,
      entryType: 'refund',
      countryCode: ride.countryCode,
      currencyCode: ride.currencyCode,
      amountUsd: ride.grossFareUsd,
      description: `Customer refund (${refundResult.refundRef}) issued for ${ride.rideCode}`,
    });

    res.json({ ride: updated[0], refund: refundResult });
  } catch (error) {
    console.error('Refund failed:', error);
    res.status(500).json({ error: 'Unable to process refund.' });
  }
});

app.patch('/api/admin/payouts/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const nextStatus = String(req.body?.status || '').trim();
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid payout request ID.' });
    }
    if (!['pending', 'processing', 'paid', 'rejected'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid payout status.' });
    }

    const txResult = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(payoutRequests)
        .where(eq(payoutRequests.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) return null;

      const [updated] = await tx
        .update(payoutRequests)
        .set({
          status: nextStatus,
          processedAt: new Date(),
        })
        .where(eq(payoutRequests.id, id))
        .returning();

      // If rejecting a previously non-rejected payout, restore funds back to driver balance
      if (nextStatus === 'rejected' && existing.status !== 'rejected') {
        await tx
          .update(drivers)
          .set({
            availableBalanceUsd: sql`ROUND((${drivers.availableBalanceUsd} + ${existing.amountUsd})::numeric, 2)::double precision`,
            updatedAt: new Date(),
          })
          .where(eq(drivers.uid, existing.driverUid));
      }

      return updated;
    });

    if (!txResult) {
      return res.status(404).json({ error: 'Payout request not found.' });
    }

    res.json({ payout: txResult });
  } catch (error) {
    console.error('Payout update failed:', error);
    res.status(500).json({ error: 'Unable to update payout request.' });
  }
});

app.post('/api/admin/expenses', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { category, amountUsd, description } = req.body;
    const parsedAmount = Number(amountUsd);
    const cleanDesc = String(description || '').trim();
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10_000_000) {
      return res.status(400).json({ error: 'Enter a valid positive expense amount in USD.' });
    }
    if (!cleanDesc) {
      return res.status(400).json({ error: 'Expense description is required.' });
    }
    const inserted = await db
      .insert(operatingExpenses)
      .values({
        category: String(category || 'cloud_infra').slice(0, 60),
        countryCode: 'KI',
        amountUsd: Math.round(parsedAmount * 100) / 100,
        description: cleanDesc.slice(0, 240),
      })
      .returning();
    res.status(201).json({ expense: inserted[0] });
  } catch (error) {
    console.error('Record expense failed:', error);
    res.status(500).json({ error: 'Unable to record operating expense.' });
  }
});

app.post('/api/admin/promos', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { code, title, discountPct, maxDiscountUsd, usageLimit } = req.body;
    const cleanCode = String(code || '').trim().toUpperCase();
    const parsedDiscount = Number(discountPct ?? 10);
    const parsedMax = Number(maxDiscountUsd ?? 15);
    const parsedLimit = Number(usageLimit ?? 500);
    if (!cleanCode || cleanCode.length < 3 || cleanCode.length > 32) {
      return res.status(400).json({ error: 'Promo code must be 3–32 characters.' });
    }
    if (!Number.isFinite(parsedDiscount) || parsedDiscount <= 0 || parsedDiscount > 100) {
      return res.status(400).json({ error: 'Discount percentage must be between 1 and 100.' });
    }
    if (!Number.isFinite(parsedMax) || parsedMax <= 0 || parsedMax > 1000) {
      return res.status(400).json({ error: 'Maximum discount USD must be a positive number.' });
    }
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 1_000_000) {
      return res.status(400).json({ error: 'Usage limit must be a positive whole number.' });
    }
    const existingPromo = await db
      .select({ id: promoCampaigns.id })
      .from(promoCampaigns)
      .where(eq(promoCampaigns.code, cleanCode))
      .limit(1);
    if (existingPromo[0]) {
      return res.status(409).json({ error: `Promo code '${cleanCode}' already exists.` });
    }
    const inserted = await db
      .insert(promoCampaigns)
      .values({
        code: cleanCode,
        title: String(title || 'Kiribati Promo').trim().slice(0, 120),
        countryCode: 'KI',
        discountPct: parsedDiscount,
        maxDiscountUsd: parsedMax,
        usageLimit: parsedLimit,
        isActive: true,
      })
      .returning();
    res.status(201).json({ promo: inserted[0] });
  } catch (error) {
    console.error('Create promo failed:', error);
    res.status(500).json({ error: 'Unable to create promo campaign.' });
  }
});

app.patch('/api/admin/incidents/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid incident ID.' });
    }
    const { status, resolutionNotes } = req.body;
    if (status !== undefined && !['open', 'investigating', 'resolved'].includes(String(status))) {
      return res.status(400).json({ error: 'Invalid incident status.' });
    }
    const updated = await db
      .update(safetyIncidents)
      .set({
        ...(status ? { status: String(status) } : {}),
        ...(resolutionNotes !== undefined ? { resolutionNotes: String(resolutionNotes).slice(0, 500) } : {}),
      })
      .where(eq(safetyIncidents.id, id))
      .returning();
    if (!updated[0]) {
      return res.status(404).json({ error: 'Safety incident not found.' });
    }
    res.json({ incident: updated[0] });
  } catch (error) {
    console.error('Resolve incident failed:', error);
    res.status(500).json({ error: 'Unable to update safety incident.' });
  }
});

app.patch('/api/admin/users/:id/role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { role } = req.body;
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (!['passenger', 'driver', 'admin', 'owner'].includes(String(role))) {
      return res.status(400).json({ error: 'Invalid role.' });
    }
    const targetRows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!targetRows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (!canChangeUserRole(req.dbUser!.role, targetRows[0].role, String(role))) {
      return res.status(403).json({ error: 'Only an owner can change administrator or owner roles.' });
    }
    if (
      targetRows[0].email.toLowerCase() === OWNER_EMAIL.toLowerCase() &&
      String(role) !== 'owner'
    ) {
      return res.status(403).json({ error: 'Primary platform owner role cannot be downgraded.' });
    }
    const updated = await db
      .update(users)
      .set({ role: String(role) })
      .where(eq(users.id, id))
      .returning();
    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Update user role failed:', error);
    res.status(500).json({ error: 'Unable to update user permissions.' });
  }
});

// Stage 3: Live Production Readiness & Monitoring Diagnostics (Owner / Admin Only)
app.get('/api/admin/production-readiness', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const dbStart = Date.now();
    await db.execute(sql`SELECT 1`);
    const dbLatencyMs = Date.now() - dbStart;

    const paymentStatus = getPaymentProviderStatus();
    const mapsServerKey = Boolean((process.env.GOOGLE_MAPS_API_KEY || '').trim());
    const mapsClientKey = Boolean((process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim());
    const sessionSecretOk = isSessionSecretConfigured();
    const capacitorServerUrl = Boolean((process.env.CAPACITOR_SERVER_URL || '').trim());

    const avgLatencyMs =
      serverMetrics.recentLatencyMs.length > 0
        ? Math.round(
            serverMetrics.recentLatencyMs.reduce((a, b) => a + b, 0) /
              serverMetrics.recentLatencyMs.length
          )
        : 0;

    let authenticatedWsCount = 0;
    for (const c of wsClients) {
      if (c.isAuthenticated) authenticatedWsCount += 1;
    }

    res.setHeader('Cache-Control', 'no-store, private');
    res.json({
      checkedAt: new Date().toISOString(),
      stages: {
        stage1Security: {
          sessionSecretConfigured: sessionSecretOk,
          cookieCsrfEnforced: true,
          rateLimitingActive: true,
          wsAuthEnforced: true,
          documentMimeValidationActive: true,
        },
        stage2Payments: {
          mode: paymentStatus.mode,
          stripeConfigured: paymentStatus.stripeConfigured,
          stripeWebhookSecretPresent: paymentStatus.stripeWebhookSecretPresent,
          stripeSecretKeyMode: paymentStatus.stripeSecretKeyMode,
          stripePublishableKeyMode: paymentStatus.stripePublishableKeyMode,
          stripeKeyModeMismatch: paymentStatus.keyModeMismatch,
          cashAudSupported: true,
          anzPacificSupported: true,
        },
        stage3Backend: {
          postgresConnected: true,
          dbLatencyMs,
          firebaseAuthAdminReady: Boolean(adminAuth),
          mapsApiKeyConfigured: mapsServerKey || mapsClientKey,
          separateServerMapsKey: mapsServerKey,
          uptimeSec: Math.floor((Date.now() - SERVER_STARTED_AT) / 1000),
          memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          totalApiRequests: serverMetrics.totalApiRequests,
          totalApiErrors: serverMetrics.totalApiErrors,
          avgApiLatencyMs: avgLatencyMs,
          activeAuthenticatedWsClients: authenticatedWsCount,
          recentErrors: serverMetrics.recentErrors.slice(-10),
        },
        stage4Mobile: {
          capacitorConfigured: true,
          capacitorServerUrlSet: capacitorServerUrl,
          bundleId: 'com.tarawaride.app',
          privacyPolicyRoute: '/privacy',
          termsRoute: '/terms',
          deleteAccountRoute: '/delete-account',
        },
      },
    });
  } catch (error) {
    console.error('Production readiness check failed:', error);
    res.status(500).json({ error: 'Unable to run production readiness diagnostics.' });
  }
});

// Stage 3: Owner-only Sanitized Database Backup Snapshot (Excludes password hashes & secrets)
app.get('/api/admin/backup-export', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [
      allCountries,
      allCities,
      allCategories,
      allRules,
      allUsers,
      allDrivers,
      allRides,
      allLedger,
      allPayouts,
      allPromos,
      allIncidents,
      allExpenses,
    ] = await Promise.all([
      db.select().from(countries),
      db.select().from(cities),
      db.select().from(vehicleCategories),
      db.select().from(commissionRules),
      db.select().from(users),
      db.select().from(drivers),
      db.select().from(rides).orderBy(desc(rides.createdAt)).limit(2000),
      db.select().from(financialLedger).orderBy(desc(financialLedger.createdAt)).limit(5000),
      db.select().from(payoutRequests).orderBy(desc(payoutRequests.requestedAt)).limit(1000),
      db.select().from(promoCampaigns),
      db.select().from(safetyIncidents).orderBy(desc(safetyIncidents.createdAt)).limit(1000),
      db.select().from(operatingExpenses),
    ]);

    const snapshot = {
      exportedAt: new Date().toISOString(),
      service: 'tarawa-ride',
      note: 'Sanitized operational backup snapshot (excludes user_credentials password hashes and raw document blobs).',
      counts: {
        countries: allCountries.length,
        cities: allCities.length,
        vehicleCategories: allCategories.length,
        commissionRules: allRules.length,
        users: allUsers.length,
        drivers: allDrivers.length,
        rides: allRides.length,
        financialLedger: allLedger.length,
        payoutRequests: allPayouts.length,
        promoCampaigns: allPromos.length,
        safetyIncidents: allIncidents.length,
        operatingExpenses: allExpenses.length,
      },
      data: {
        countries: allCountries,
        cities: allCities,
        vehicleCategories: allCategories,
        commissionRules: allRules,
        users: allUsers,
        drivers: allDrivers,
        rides: allRides,
        financialLedger: allLedger,
        payoutRequests: allPayouts,
        promoCampaigns: allPromos,
        safetyIncidents: allIncidents,
        operatingExpenses: allExpenses,
      },
    };

    const dateTag = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tarawa-ride-backup-${dateTag}.json"`);
    res.setHeader('Cache-Control', 'no-store, private');
    res.status(200).send(JSON.stringify(snapshot, null, 2));
  } catch (error) {
    console.error('Database backup export failed:', error);
    res.status(500).json({ error: 'Unable to export backup snapshot.' });
  }
});

// ------------------------------------------------------------------
// SERVER BOOTSTRAP (Vite Middleware in Dev, Static Dist in Production)
// ------------------------------------------------------------------

async function startServer() {
  const server = http.createServer(app);

  // Attach Authenticated WebSocket server on same HTTP server & port 3000
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info: { origin: string; req: http.IncomingMessage; secure: boolean }) => {
      const origin = String(info.origin || '').trim();
      if (!origin) return true; // Native / non-browser WS clients
      const host = String(info.req.headers['x-forwarded-host'] || info.req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      try {
        const originHost = new URL(origin).host.toLowerCase();
        if (originHost === host) return true;
        if (origin.startsWith('capacitor://localhost') || origin.startsWith('https://localhost')) {
          return true;
        }
      } catch {
        return false;
      }
      return false;
    },
  });

  async function applyVerifiedWsIdentity(client: WsClient, token: string) {
    try {
      const verified = await verifyAuthToken(token);
      if (!verified) {
        client.isAuthenticated = false;
        client.uid = undefined;
        client.role = undefined;
        client.isAvailableDriver = false;
        client.lastLocationHeartbeatAt = undefined;
        client.cityId = undefined;
        return false;
      }
      const driverRows = await db
        .select()
        .from(drivers)
        .where(eq(drivers.uid, verified.dbUser.uid))
        .limit(1);
      const driver = driverRows[0] || null;

      client.isAuthenticated = true;
      client.uid = verified.dbUser.uid;
      client.role = verified.dbUser.role;
      client.isAvailableDriver = false;
      client.cityId = driver?.cityId;
      client.lastLocationHeartbeatAt = undefined;
      if (
        driver?.countryCode === (verified.dbUser.countryCode || 'KI') &&
        canUseOperatingCountry(verified.dbUser.uid, driver.countryCode) &&
        driver?.isOnline &&
        driver.verificationStatus === 'approved' &&
        driver.backgroundCheckStatus === 'passed' &&
        isLocationFresh(driver.lastLocationAt)
      ) {
        const [city] = await db
          .select()
          .from(cities)
          .where(
            and(
              eq(cities.id, driver.cityId),
              eq(cities.countryCode, driver.countryCode),
              eq(cities.isActive, true)
            )
          )
          .limit(1);
        const compliance = await evaluateDriverCompliance(driver.uid);
        const [activeRide] = await db
          .select({ id: rides.id })
          .from(rides)
          .where(
            and(
              eq(rides.driverUid, driver.uid),
              inArray(rides.status, ['accepted', 'arriving', 'in_progress'])
            )
          )
          .limit(1);
        client.isAvailableDriver = Boolean(
          !activeRide &&
            city &&
            isInsideOperatingCity(driver.currentLat, driver.currentLng, city) &&
            compliance.compliance.isReadyToDrive
        );
        if (client.isAvailableDriver) {
          client.lastLocationHeartbeatAt = driver.lastLocationAt?.getTime();
        }
      }
      const verifiedCountryCode = verified.dbUser.countryCode || 'KI';
      client.countryCode = canUseOperatingCountry(verified.dbUser.uid, verifiedCountryCode)
        ? verifiedCountryCode
        : 'KI';
      return true;
    } catch {
      client.isAuthenticated = false;
      client.uid = undefined;
      client.role = undefined;
      client.isAvailableDriver = false;
      client.lastLocationHeartbeatAt = undefined;
      client.cityId = undefined;
      return false;
    }
  }

  wss.on('connection', (ws, req) => {
    const client: WsClient = { ws, isAuthenticated: false };
    wsClients.add(client);

    // Attempt immediate HttpOnly session cookie verification on upgrade
    const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
    if (cookieToken) {
      void applyVerifiedWsIdentity(client, cookieToken);
    }

    ws.on('message', async (raw) => {
      try {
        if (raw.toString().length > 16_384) return;
        const msg = JSON.parse(raw.toString());

        if (msg.event === 'auth:identify') {
          const token = typeof msg.payload?.token === 'string' ? msg.payload.token : '';
          if (token) {
            const ok = await applyVerifiedWsIdentity(client, token);
            if (!ok) {
              ws.send(JSON.stringify({ event: 'auth:error', payload: { error: 'Invalid socket token.' } }));
            }
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('error', () => {
      wsClients.delete(client);
    });

    ws.on('close', () => {
      wsClients.delete(client);
    });
  });

  // Always return JSON 404 for unknown API routes instead of SPA index.html
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-store');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Tarawa Ride server listening on port ${port}`);
    const staleDriverTimer = setInterval(() => {
      void expireStaleDrivers().catch((error) => {
        console.error('Failed to expire stale driver availability:', error);
      });
    }, 30_000);
    staleDriverTimer.unref();
    void expireStaleDrivers().catch((error) => {
      console.error('Failed to expire stale driver availability:', error);
    });
    // Proactively wake Cloud SQL and verify regional configuration on startup
    if (canRunRehearsalStartup(process.env)) {
      console.log('Rehearsal isolation active; startup seeding disabled.');
    } else {
      void ensureSeeded()
        .then(() => {
          console.log('PostgreSQL connected and regional configuration verified.');
        })
        .catch((err) => {
          console.warn('Startup database warm-up deferred:', err instanceof Error ? err.message : err);
        });
    }
  });
}

startServer();
