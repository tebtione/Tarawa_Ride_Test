export interface SessionSecurityPayload {
  uid: string;
  exp: number;
  sessionVersion?: number;
  authMethod: 'google' | 'email' | 'phone';
}

export function isSessionPayloadActive(
  payload: SessionSecurityPayload,
  canonicalSecurityVersion: number,
  revokedSessionIds: ReadonlySet<string>,
  sessionId: string,
  now = Date.now()
): boolean {
  if (!payload.uid || !payload.exp || payload.exp <= now) return false;
  if (revokedSessionIds.has(sessionId)) return false;
  if (payload.sessionVersion === undefined) return payload.authMethod !== 'google';
  return payload.sessionVersion === canonicalSecurityVersion;
}

export function canRevalidateWebSocket(payload: SessionSecurityPayload, canonicalExists: boolean, canonicalSecurityVersion: number, revokedSessionIds: ReadonlySet<string>, sessionId: string, now = Date.now()): boolean {
  return canonicalExists && isSessionPayloadActive(payload, canonicalSecurityVersion, revokedSessionIds, sessionId, now);
}
