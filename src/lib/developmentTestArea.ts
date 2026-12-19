export const UTAH_TEST_COUNTRY_CODE = 'US';

type TestAreaEnvironment = Record<string, string | undefined>;

export function isUtahTestAreaRequested(env: TestAreaEnvironment = process.env): boolean {
  return env.NODE_ENV === 'development' && env.ENABLE_UTAH_TEST_AREA === 'true';
}

export function getDevelopmentTestAccountUids(
  env: TestAreaEnvironment = process.env
): Set<string> {
  return new Set(
    (env.DEVELOPMENT_TEST_ACCOUNT_UIDS || '')
      .split(',')
      .map((uid) => uid.trim())
      .filter(Boolean)
  );
}

export function isUtahTestAreaEnabled(env: TestAreaEnvironment = process.env): boolean {
  return (
    isUtahTestAreaRequested(env) &&
    env.ENABLE_DEVELOPMENT_TEST_PAYMENTS === 'true' &&
    env.STRIPE_MODE?.trim().toLowerCase() === 'test' &&
    getDevelopmentTestAccountUids(env).size > 0
  );
}

export function isAuthorizedDevelopmentTestAccount(
  uid: string | null | undefined,
  env: TestAreaEnvironment = process.env
): boolean {
  return Boolean(uid && getDevelopmentTestAccountUids(env).has(uid));
}

export function canUseOperatingCountry(
  uid: string | null | undefined,
  countryCode: string,
  env: TestAreaEnvironment = process.env
): boolean {
  if (countryCode === 'KI') return true;
  return (
    countryCode === UTAH_TEST_COUNTRY_CODE &&
    isUtahTestAreaEnabled(env) &&
    isAuthorizedDevelopmentTestAccount(uid, env)
  );
}

export function getDedicatedDevelopmentTestDatabaseUrl(
  env: TestAreaEnvironment = process.env
): string {
  const testUrl = (env.DEVELOPMENT_TEST_DATABASE_URL || '').trim();
  if (!testUrl) {
    throw new Error('Utah test area requires DEVELOPMENT_TEST_DATABASE_URL.');
  }

  let parsedTestUrl: URL;
  try {
    parsedTestUrl = new URL(testUrl);
  } catch {
    throw new Error('DEVELOPMENT_TEST_DATABASE_URL must be a valid PostgreSQL URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(parsedTestUrl.protocol)) {
    throw new Error('DEVELOPMENT_TEST_DATABASE_URL must use PostgreSQL.');
  }
  const testDatabaseName = decodeURIComponent(parsedTestUrl.pathname.replace(/^\/+/, ''));
  if (!/(^|[-_])test$/i.test(testDatabaseName)) {
    throw new Error('Utah test database name must end in "_test" or "-test".');
  }

  const primaryUrl = (env.DATABASE_URL || '').trim();
  if (primaryUrl) {
    try {
      const parsedPrimaryUrl = new URL(primaryUrl);
      const primaryDatabaseName = decodeURIComponent(parsedPrimaryUrl.pathname.replace(/^\/+/, ''));
      if (
        parsedPrimaryUrl.hostname === parsedTestUrl.hostname &&
        parsedPrimaryUrl.port === parsedTestUrl.port &&
        primaryDatabaseName === testDatabaseName
      ) {
        throw new Error('Utah test database must be separate from DATABASE_URL.');
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'Utah test database must be separate from DATABASE_URL.') {
        throw error;
      }
    }
  }

  const primaryCloudHost = (env.SQL_HOST || '').trim().toLowerCase();
  const primaryCloudDatabase = (env.SQL_DB_NAME || '').trim();
  if (
    primaryCloudHost &&
    primaryCloudDatabase &&
    primaryCloudHost === parsedTestUrl.hostname.toLowerCase() &&
    (env.SQL_PORT ? Number(env.SQL_PORT) : 5432) ===
      (parsedTestUrl.port ? Number(parsedTestUrl.port) : 5432) &&
    primaryCloudDatabase === testDatabaseName
  ) {
    throw new Error('Utah test database must be separate from the configured SQL database.');
  }

  return testUrl;
}
