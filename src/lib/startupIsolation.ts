export function canRunRehearsalStartup(env: Record<string, string | undefined>): boolean {
  if (env.NODE_ENV !== 'development') return false;
  if (env.ENABLE_REHEARSAL_ISOLATION !== 'true') return false;
  if (env.PORT !== '3001') return false;
  const url = (env.DATABASE_URL || '').trim();
  try {
    const parsed = new URL(url);
    return parsed.hostname === '127.0.0.1' &&
      parsed.port === '5433' &&
      parsed.pathname === '/tarawa_ride_rehearsal_test';
  } catch {
    return false;
  }
}
