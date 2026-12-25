export interface ShortLivedAccessTokenProvider {
  (): Promise<{ accessToken: string; expiresAtMs: number }>;
}

export class ShortLivedImpersonatedCredential {
  private cachedAccessToken = '';
  private expiresAtMs = 0;

  constructor(
    private readonly provider: ShortLivedAccessTokenProvider,
    private readonly skewMs = 30_000
  ) {}

  async getAccessToken(): Promise<{ access_token: string; expires_in: number }> {
    const now = Date.now();
    if (this.cachedAccessToken && now + this.skewMs < this.expiresAtMs) {
      return {
        access_token: this.cachedAccessToken,
        expires_in: Math.max(0, Math.floor((this.expiresAtMs - now) / 1000)),
      };
    }

    const result = await this.provider();
    if (!result.accessToken || result.expiresAtMs <= now) {
      throw new Error('Impersonated Firebase credential is unavailable or expired.');
    }

    this.cachedAccessToken = result.accessToken;
    this.expiresAtMs = result.expiresAtMs;
    return {
      access_token: result.accessToken,
      expires_in: Math.max(0, Math.floor((this.expiresAtMs - now) / 1000)),
    };
  }
}
