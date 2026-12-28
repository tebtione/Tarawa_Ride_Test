import firebaseConfig from '../../firebase-applet-config.json';
import { createFirebaseAdminAuth } from './firebaseAdminProvider.ts';

export const adminAuth = await createFirebaseAdminAuth(process.env, async () => {
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');
  if (!getApps().length) {
    initializeApp({
      projectId: (process.env.FIREBASE_PROJECT_ID || '').trim() || firebaseConfig.projectId,
    });
  }
  return getAuth();
});
