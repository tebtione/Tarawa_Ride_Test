import type { Auth } from 'firebase-admin/auth';

const syntheticProject = 'tarawa-ride-web-test';
const forbiddenSyntheticKeys = [
  'GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_CONFIG', 'FIREBASE_AUTH_EMULATOR_HOST',
  'GOOGLE_CLOUD_PROJECT', 'GCLOUD_PROJECT', 'GCE_METADATA_HOST', 'CLOUDSDK_AUTH_ACCESS_TOKEN',
] as const;

export function isSyntheticFirebaseContext(env: Record<string, string | undefined>): boolean {
  return Boolean(env.TARAWA_DATABASE_MODE || env.TARAWA_DATABASE_RUN_ID || env.TARAWA_TEST_USE_MOCK_FIREBASE || env.TARAWA_OFFLINE_TEST_MODE || env.NODE_TEST_CONTEXT ||
    env.RUN_ISOLATED_AUTH_TESTS === '1' || env.RUN_REHEARSAL_AUTH_TESTS === '1' || env.RUN_ACCOUNT_DELETION_DB_TESTS === '1' || env.NODE_ENV === 'test');
}

export function assertSyntheticFirebaseConfiguration(env: Record<string, string | undefined>): void {
  const isolated = env.TARAWA_DATABASE_MODE === 'synthetic-isolated-v1';
  const offline = env.TARAWA_OFFLINE_TEST_MODE === '1' && !env.TARAWA_DATABASE_MODE &&
    env.RUN_ISOLATED_AUTH_TESTS !== '1' && env.RUN_REHEARSAL_AUTH_TESTS !== '1' && env.RUN_ACCOUNT_DELETION_DB_TESTS !== '1';
  if ((!isolated && !offline) || env.TARAWA_TEST_USE_MOCK_FIREBASE !== '1') {
    throw new Error('Synthetic Firebase requires explicit isolated mode and mock selection.');
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(env.TARAWA_DATABASE_RUN_ID || '')) {
    throw new Error('Synthetic Firebase requires a valid run identifier.');
  }
  if (env.FIREBASE_PROJECT_ID !== syntheticProject) throw new Error('Synthetic Firebase project is not approved.');
  for (const key of forbiddenSyntheticKeys) {
    if ((env[key] || '').trim()) throw new Error(`Synthetic Firebase rejects ${key}.`);
  }
}

export async function createFirebaseAdminAuth(
  env: Record<string, string | undefined>,
  loadProduction: () => Promise<Auth>,
  createMock: () => Auth = () => Object.freeze({
    app: Object.freeze({ options: Object.freeze({ projectId: syntheticProject }) }),
    async verifyIdToken(token: string) {
      assertSyntheticFirebaseConfiguration(env);
      try {
        const claims = JSON.parse(token);
        if (!claims || typeof claims !== 'object' || Array.isArray(claims)) throw new Error();
        return claims;
      } catch {
        throw new Error('Synthetic Firebase mock token is invalid.');
      }
    },
  }) as unknown as Auth,
): Promise<Auth> {
  if (!isSyntheticFirebaseContext(env)) return loadProduction();
  assertSyntheticFirebaseConfiguration(env);
  return createMock();
}