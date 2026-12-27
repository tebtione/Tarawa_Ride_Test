import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq, or } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyTrustedGoogleToken } from '../lib/firebaseTokenVerification.ts';
import { db, getAccountDeletionLockPool, isTransientDbError, withDbRetry } from '../db/index.ts';
import { accountDeletionJobs, authSessionRevocations, googleIdentityLinks, users } from '../db/schema.ts';
import { accountDeletionAccessAllowed, canonicalUidFingerprint } from '../lib/accountDeletionAccess.ts';
import { acquireAccountDeletionLock } from '../lib/accountDeletionLock.ts';

export class DbUnavailableError extends Error {
  constructor(message = 'Database is starting up. Please try again in a moment.', cause?: unknown) {
    super(message, cause ? { cause } : undefined);
    this.name = 'DbUnavailableError';
  }
}

export const OWNER_EMAIL = 'tebakaro.tione@gmail.com';

export const SESSION_COOKIE_NAME = 'tr_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// High-entropy in-memory fallback secret when AUTH_SESSION_SECRET is not configured yet.
// Never uses predictable values; in production, set AUTH_SESSION_SECRET (32+ chars) in env.
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
let warnedMissingSecret = false;

export function isSessionSecretConfigured(): boolean {
  const envSecret = (process.env.AUTH_SESSION_SECRET || process.env.SESSION_SECRET || '').trim();
  return envSecret.length >= 32;
}

function getSessionSecret(): string {
  const envSecret = (process.env.AUTH_SESSION_SECRET || process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 32) {
    return envSecret;
  }
  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn(
      '[security] AUTH_SESSION_SECRET is not set (or <32 chars). Using ephemeral in-memory signing key; configure AUTH_SESSION_SECRET in environment secrets for persistent multi-instance production sessions.'
    );
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
  return proto.includes('https');
}

export function setSessionCookie(res: Response, token: string, req: Request): void {
  const secure = isSecureRequest(req);
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req: Request): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface SessionTokenPayload {
  uid: string;
  email: string;
  phone?: string;
  name: string;
  authMethod: 'email' | 'phone';
  sessionId: string;
  sessionVersion: number;
  issuedAt?: number;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionTokenPayload, 'exp' | 'issuedAt'> & { issuedAt?: number }): string {
  const fullPayload: SessionTokenPayload = {
    ...payload,
    issuedAt: payload.issuedAt ?? Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `tr.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token.startsWith('tr.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedIdentity {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
  auth_time?: number;
  issuedAt?: number;
  sessionId?: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken | AuthenticatedIdentity;
  dbUser?: typeof users.$inferSelect;
  authMethod?: 'google' | 'email' | 'phone';
}

export async function isCanonicalAccountAccessible(canonicalUid: string): Promise<boolean> {
  return accountDeletionAccessAllowed(canonicalUid, (uid) => withDbRetry(() =>
    db.select({ status: accountDeletionJobs.status })
      .from(accountDeletionJobs)
      .where(or(
        eq(accountDeletionJobs.canonicalUid, uid),
        eq(accountDeletionJobs.canonicalUidFingerprint, canonicalUidFingerprint(uid))
      ))
      .limit(1)
  ));
}

export async function revokeCanonicalAccountSessions(canonicalUid: string, revokedByUid: string, reason: string): Promise<void> {
  await withDbRetry(async () => {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ sessionVersion: users.sessionVersion })
        .from(users)
        .where(eq(users.uid, canonicalUid))
        .limit(1);
      if (!current) return;
      await tx
        .update(users)
        .set({ sessionVersion: (current.sessionVersion ?? 1) + 1 })
        .where(eq(users.uid, canonicalUid));
    });
  });
}

export async function getOrCreateUser(
  uid: string,
  projectId: string
) {
  try {
    return await withDbRetry(async () => {
      const [linked] = await db
        .select({ user: users })
        .from(googleIdentityLinks)
        .innerJoin(users, eq(users.uid, googleIdentityLinks.canonicalUid))
        .where(and(
          eq(googleIdentityLinks.firebaseProjectId, projectId),
          eq(googleIdentityLinks.firebaseUid, uid)
        ))
        .limit(1);
      return linked?.user ?? null;
    });
  } catch (error) {
    console.error('Database user upsert failed:', error);
    if (isTransientDbError(error)) {
      throw new DbUnavailableError('Database is waking up. Please try again in a few seconds.', error);
    }
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

/**
 * Cryptographically verifies either a Tarawa Ride server-signed session token (`tr.*`)
 * or a Firebase Google ID token, returning the authoritative DB user record.
 * Used by both REST `requireAuth` and WebSocket `auth:identify` / upgrade verification.
 */
export async function verifyAuthToken(token: string): Promise<{
  authMethod: 'google' | 'email' | 'phone';
  user: DecodedIdToken | AuthenticatedIdentity;
  dbUser: typeof users.$inferSelect;
} | null> {
  const clean = token.trim();
  if (!clean) return null;

  // 1. Custom server-signed session tokens (Email or Kiribati Phone sign-in)
  if (clean.startsWith('tr.')) {
    const payload = verifySessionToken(clean);
    if (!payload || !payload.sessionId || payload.sessionVersion === undefined) return null;
    try {
      const existing = await withDbRetry(() =>
        db.select().from(users).where(eq(users.uid, payload.uid)).limit(1)
      );
      if (!existing[0]) return null;
      if (!await isCanonicalAccountAccessible(existing[0].uid)) return null;
      if ((payload.sessionVersion ?? 1) !== (existing[0].sessionVersion ?? 1)) return null;
      const revoked = await withDbRetry(() =>
        db.select({ sessionId: authSessionRevocations.sessionId })
          .from(authSessionRevocations)
          .where(eq(authSessionRevocations.sessionId, payload.sessionId))
          .limit(1)
      );
      if (revoked[0]) return null;
      return {
        authMethod: payload.authMethod,
        dbUser: existing[0],
        user: {
          uid: existing[0].uid,
          email: existing[0].email,
          name: existing[0].fullName,
          issuedAt: payload.issuedAt,
          sessionId: payload.sessionId,
        },
      };
    } catch (err) {
      if (isTransientDbError(err)) {
        throw new DbUnavailableError('Database is waking up. Please try again in a few seconds.', err);
      }
      return null;
    }
  }

  // 2. Firebase Google ID Token
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) return null;
  const projectId = adminAuth.app.options.projectId;
  const decoded = await verifyTrustedGoogleToken(clean, projectId, (value, checkRevoked) =>
    adminAuth.verifyIdToken(value, checkRevoked)
  );
  if (!decoded || !projectId) return null;

  const dbUser = await getOrCreateUser(
    decoded.uid,
    projectId
  );
  if (!dbUser) return null;
  if (!await isCanonicalAccountAccessible(dbUser.uid)) return null;
  return {
    authMethod: 'google',
    user: decoded,
    dbUser,
  };
}

/**
 * Verifies same-origin for cookie-authenticated mutating requests (CSRF defense).
 * Bearer-token authenticated requests and Stripe webhooks bypass cookie CSRF checks.
 */
export function isRequestSameOrigin(req: Request): boolean {
  const originHeader = String(req.headers.origin || req.headers.referer || '').trim();
  if (!originHeader) {
    // Allow requests carrying an explicit custom AJAX header when Origin is stripped by proxies
    return Boolean(req.headers['x-requested-with']);
  }
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;

  let originHost = '';
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return false;
  }

  if (originHost === expectedHost) return true;

  // Also allow configured extra origins (e.g. Capacitor native WebView origin)
  const extraAllowed = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().toLowerCase())
    .filter(Boolean);
  for (const allowed of extraAllowed) {
    try {
      if (new URL(allowed).host.toLowerCase() === originHost) return true;
    } catch {
      if (allowed === originHost) return true;
    }
  }

  // Capacitor native app WebView origins
  if (
    originHeader.startsWith('capacitor://localhost') ||
    originHeader.startsWith('https://localhost')
  ) {
    return true;
  }

  return false;
}

export const enforceCookieCsrf = (req: Request, res: Response, next: NextFunction) => {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  // Webhooks verify their own cryptographic signatures
  if (req.path.startsWith('/api/webhooks/')) {
    return next();
  }
  // Authorization: Bearer header is immune to ambient cookie CSRF
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    return next();
  }
  // Only enforce when a session cookie is actually present
  const hasSessionCookie = Boolean(parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME));
  if (!hasSessionCookie) {
    return next();
  }
  if (!isRequestSameOrigin(req)) {
    return res.status(403).json({
      error: 'Cross-site request blocked for account security.',
    });
  }
  return next();
};

// Lightweight in-memory sliding-window rate limiter for auth, lookup & sensitive mutations
const rateLimitBuckets = new Map<string, number[]>();

export function createRateLimiter(options: {
  keyPrefix: string;
  windowMs: number;
  max: number;
  message?: string;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const forwardedFor = String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim();
    const clientIp = forwardedFor || req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${clientIp}`;
    const now = Date.now();
    const windowStart = now - options.windowMs;

    const timestamps = (rateLimitBuckets.get(key) || []).filter((ts) => ts > windowStart);
    if (timestamps.length >= options.max) {
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      return res.status(429).json({
        error: options.message || 'Too many requests. Please wait a moment and try again.',
      });
    }
    timestamps.push(now);
    rateLimitBuckets.set(key, timestamps);

    // Opportunistic cleanup so memory remains bounded
    if (rateLimitBuckets.size > 5000) {
      for (const [k, list] of rateLimitBuckets.entries()) {
        if (list.length === 0 || list[list.length - 1] <= windowStart) {
          rateLimitBuckets.delete(k);
        }
      }
    }
    return next();
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  let token =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.split('Bearer ')[1] : null;

  if (!token) {
    token = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  let verified: Awaited<ReturnType<typeof verifyAuthToken>>;
  try {
    verified = await verifyAuthToken(token);
  } catch (err) {
    if (err instanceof DbUnavailableError || isTransientDbError(err)) {
      return res.status(503).json({
        error: 'Database is waking up. Please wait a moment and try again.',
      });
    }
    console.error('Authentication sync error:', err);
    return res.status(500).json({
      error: 'Unable to verify your account right now. Please try again.',
    });
  }

  if (!verified) {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }

  req.authMethod = verified.authMethod;
  req.user = verified.user;
  req.dbUser = verified.dbUser;

  const deletionRoute = req.method.toUpperCase() === 'DELETE' && req.path.replace(/\/+$/, '') === '/api/me';
  if (!deletionRoute) {
    let releaseLease: (() => Promise<void>) | undefined;
    try {
      releaseLease = await acquireAccountDeletionLock(getAccountDeletionLockPool(), verified.dbUser.uid, 'shared');
      if (!await isCanonicalAccountAccessible(verified.dbUser.uid)) {
        await releaseLease().catch(() => {});
        return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      }
    } catch {
      if (releaseLease) await releaseLease().catch(() => {});
      return res.status(503).json({ error: 'Account security state is temporarily unavailable.' });
    }

    let released = false;
    const releaseOnce = async () => {
      if (released) return;
      released = true;
      await releaseLease?.().catch(() => {});
    };
    res.once('finish', () => { void releaseOnce(); });
    res.once('close', () => { void releaseOnce(); });
  }
  return next();
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const role = req.dbUser.role;
  if (role !== 'owner' && role !== 'admin') {
    return res.status(403).json({ error: 'Administrator permissions required.' });
  }
  next();
};
