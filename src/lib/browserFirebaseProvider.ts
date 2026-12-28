export interface BrowserFirebaseProductionEnvironment {
  offlineSynthetic: boolean;
  mockProviderSelected: boolean;
  projectId: string;
}

export type BrowserFirebaseMode = 'production' | 'synthetic';

export interface BrowserSyntheticAuth {
  currentUser: null;
}

export interface BrowserSyntheticGoogleProvider {
  setCustomParameters(parameters: Record<string, string>): void;
}

export function resolveBrowserFirebaseMode(env: BrowserFirebaseProductionEnvironment): BrowserFirebaseMode {
  if (env.offlineSynthetic) {
    if (!env.mockProviderSelected) throw new Error('Synthetic browser Firebase requires explicit mock-provider selection.');
    if (env.projectId !== 'tarawa-ride-web-test') throw new Error('Synthetic browser Firebase project is not approved.');
    return 'synthetic';
  }
  if (env.mockProviderSelected) throw new Error('Mock Firebase provider conflicts with production browser configuration.');
  if (!env.projectId) throw new Error('Production Firebase project configuration is missing.');
  return 'production';
}

export function createSyntheticBrowserFirebase(): { auth: BrowserSyntheticAuth; googleAuthProvider: BrowserSyntheticGoogleProvider } {
  return {
    auth: Object.freeze({ currentUser: null }),
    googleAuthProvider: Object.freeze({
      setCustomParameters(parameters: Record<string, string>) {
        if (Object.keys(parameters).length !== 1 || parameters.prompt !== 'select_account') {
          throw new Error('Synthetic Google provider does not permit live sign-in configuration.');
        }
      },
    }),
  };
}
