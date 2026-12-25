import type { DecodedIdToken } from 'firebase-admin/auth';

export async function verifyTrustedGoogleToken(
  token: string,
  projectId: string | undefined,
  verify: (token: string, checkRevoked: boolean) => Promise<DecodedIdToken>
): Promise<DecodedIdToken | null> {
  if (!projectId) return null;
  try {
    const decoded = await verify(token, true);
    if (
      decoded.aud !== projectId ||
      decoded.iss !== `https://securetoken.google.com/${projectId}` ||
      decoded.firebase?.sign_in_provider !== 'google.com' ||
      decoded.email_verified !== true ||
      !decoded.email ||
      !decoded.uid
    ) return null;
    return decoded;
  } catch {
    return null;
  }
}