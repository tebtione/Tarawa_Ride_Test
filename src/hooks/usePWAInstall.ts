import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PWAInstallInfo {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  iosMajorVersion: number | null;
  isLegacyIOS: boolean;
  isSafariOnIOS: boolean;
  install: () => Promise<boolean>;
}

export function usePWAInstall(): PWAInstallInfo {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [iosMajorVersion, setIosMajorVersion] = useState<number | null>(null);
  const [isSafariOnIOS, setIsSafariOnIOS] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isStandalone =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent || '';
    const isIOSDevice =
      /iPhone|iPad|iPod/i.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(isIOSDevice);

    if (isIOSDevice) {
      const match = ua.match(/OS (\d+)[._](\d+)/i);
      const major = match ? Number(match[1]) : null;
      setIosMajorVersion(major);
      const isNonSafari = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
      setIsSafariOnIOS(!isNonSafari);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    iosMajorVersion,
    // iPhone 7 tops out at iOS 15.8; detect iOS <= 15 for legacy Safari layout tips
    isLegacyIOS: iosMajorVersion != null && iosMajorVersion <= 15,
    isSafariOnIOS,
    install,
  };
}
