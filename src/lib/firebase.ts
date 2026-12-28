import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  createSyntheticBrowserFirebase,
  resolveBrowserFirebaseMode,
} from './browserFirebaseProvider.ts';

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
if (!viteEnv) throw new Error('Browser Firebase environment is not configured.');
const offlineSynthetic = viteEnv.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';
if (viteEnv.MODE === 'test' && !offlineSynthetic) throw new Error('Test browser Firebase provider requires explicit synthetic mode.');
const mode = resolveBrowserFirebaseMode({
  offlineSynthetic,
  mockProviderSelected: offlineSynthetic,
  projectId: offlineSynthetic ? 'tarawa-ride-web-test' : firebaseConfig.projectId,
});

export let auth: any;
export let googleAuthProvider: any;

if (mode === 'synthetic') {
  const synthetic = createSyntheticBrowserFirebase();
  auth = synthetic.auth;
  googleAuthProvider = synthetic.googleAuthProvider;
} else {
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  try {
    auth = initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    auth = getAuth(app);
  }
  googleAuthProvider = new GoogleAuthProvider();
  googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
}
