/**
 * Capacitor native wrapper configuration for Google Play Store (Android)
 * and Apple App Store (iOS) packaging of Tarawa Ride.
 *
 * Local store build steps:
 *   1. npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
 *   2. Set CAPACITOR_SERVER_URL="https://your-production-domain" (or build static bundle with npm run build)
 *   3. npx cap add android && npx cap add ios
 *   4. npx cap sync
 *   5. npx cap open android   (build signed .aab in Android Studio for Google Play)
 *      npx cap open ios       (archive & upload in Xcode for App Store Connect)
 */

interface CapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  backgroundColor?: string;
  server?: {
    url?: string;
    androidScheme?: 'https' | 'http';
    iosScheme?: string;
    cleartext?: boolean;
    allowNavigation?: string[];
  };
  ios?: {
    contentInset?: 'automatic' | 'scrollableAxes' | 'never' | 'always';
    preferredContentMode?: 'recommended' | 'mobile' | 'desktop';
    backgroundColor?: string;
    allowsLinkPreview?: boolean;
  };
  android?: {
    allowMixedContent?: boolean;
    backgroundColor?: string;
    captureInput?: boolean;
    webContentsDebuggingEnabled?: boolean;
  };
  plugins?: {
    SplashScreen?: {
      launchShowDuration?: number;
      launchAutoHide?: boolean;
      backgroundColor?: string;
      androidScaleType?: string;
      showSpinner?: boolean;
    };
    StatusBar?: {
      style?: 'DARK' | 'LIGHT' | 'DEFAULT';
      backgroundColor?: string;
      overlaysWebView?: boolean;
    };
  };
}

const configuredAppId = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.CAPACITOR_APP_ID?.trim();

const configuredAppName = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.CAPACITOR_APP_NAME?.trim();

const configuredServerUrl = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: configuredAppId || 'com.tarawaride.app',
  appName: configuredAppName || 'Tarawa Ride',
  webDir: 'dist',
  backgroundColor: '#1D3D84',
  server: {
    ...(configuredServerUrl ? { url: configuredServerUrl } : {}),
    androidScheme: 'https',
    iosScheme: 'https',
    cleartext: false,
    allowNavigation: [
      'accounts.google.com',
      '*.firebaseapp.com',
      '*.googleapis.com',
      '*.run.app',
    ],
  },
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    backgroundColor: '#1D3D84',
    allowsLinkPreview: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#1D3D84',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#1D3D84',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#1D3D84',
      overlaysWebView: false,
    },
  },
};

export default config;
