import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  RefreshCw,
  Share,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import {
  buildMobileSafeAppUrl,
  clearCustomAppOrigin,
  copyTextSafely,
  fetchVerifiedAppOrigin,
  getCustomAppOrigin,
  getPublicAppOrigin,
  setCustomAppOrigin,
} from '../lib/publicUrl.ts';

interface MobileAppQrCardProps {
  compact?: boolean;
  roleHint?: 'passenger' | 'driver';
}

export function MobileAppQrCard({ compact = false, roleHint = 'passenger' }: MobileAppQrCardProps) {
  const [copiedTarget, setCopiedTarget] = useState<'ios' | 'android' | null>(null);
  const [iosGuideTab, setIosGuideTab] = useState<'legacy' | 'modern'>('modern');
  const [detectedOrigin, setDetectedOrigin] = useState<string>(() => getPublicAppOrigin());
  const [customOrigin, setCustomOrigin] = useState<string | null>(() => getCustomAppOrigin());
  const [customInput, setCustomInput] = useState<string>(() => getCustomAppOrigin() || '');
  const [customError, setCustomError] = useState<string | null>(null);
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [checkingLink, setCheckingLink] = useState(false);
  const [isDevPreview, setIsDevPreview] = useState<boolean>(() =>
    /^https?:\/\/ais-dev-/i.test(getPublicAppOrigin())
  );

  const { isInstallable, isInstalled, isIOS, isLegacyIOS, iosMajorVersion, install } =
    usePWAInstall();

  const verifyOrigin = useCallback(async (forceRefresh = false) => {
    setCheckingLink(true);
    try {
      const info = await fetchVerifiedAppOrigin(forceRefresh);
      setDetectedOrigin(info.origin);
      setIsDevPreview(info.isDevPreview);
    } finally {
      setCheckingLink(false);
    }
  }, []);

  useEffect(() => {
    void verifyOrigin(false);
  }, [verifyOrigin]);

  const effectiveOrigin = customOrigin || detectedOrigin;
  const effectiveIsPreview = !customOrigin && isDevPreview;

  // Uses clean URLs on published hosts, and adds the Safari server-cookie bypass param
  // on ais-dev preview hosts so older iOS / Safari never stalls on the cookie-check wall.
  const qrParams = roleHint === 'driver' ? { m: 'd' } : undefined;
  const iosUrl = buildMobileSafeAppUrl(effectiveOrigin, qrParams);
  const androidUrl = buildMobileSafeAppUrl(effectiveOrigin, qrParams);
  const iosProfileUrl = customOrigin
    ? `/api/public/ios-profile?mode=${roleHint}&url=${encodeURIComponent(customOrigin)}`
    : `/api/public/ios-profile?mode=${roleHint}`;

  useEffect(() => {
    if (isIOS && isLegacyIOS) {
      setIosGuideTab('legacy');
    }
  }, [isIOS, isLegacyIOS]);

  const activeIosTab = iosGuideTab;

  const handleCopy = async (target: 'ios' | 'android', url: string) => {
    await copyTextSafely(url);
    setCopiedTarget(target);
    setTimeout(() => setCopiedTarget(null), 2200);
  };

  const handleSaveCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    const saved = setCustomAppOrigin(customInput);
    if (!saved) {
      setCustomError('Enter a valid public https:// URL (for example your shared or deployed app link).');
      return;
    }
    setCustomOrigin(saved);
    setCustomInput(saved);
    setShowUrlEditor(false);
  };

  const handleResetCustomUrl = () => {
    clearCustomAppOrigin();
    setCustomOrigin(null);
    setCustomInput('');
    setCustomError(null);
    void verifyOrigin(true);
  };

  const handleDownloadSvg = (svgId: string, fileName: string) => {
    const el = document.getElementById(svgId);
    if (!el) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(el);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-5 modern-card rounded-2xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/Car_Ride_App_Icon_794b37ff.png"
            alt="Tarawa Ride App Icon"
            className="w-10 h-10 rounded-xl object-cover shadow-sm shrink-0 border border-slate-200 dark:border-slate-700"
          />
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white">
              Download Mobile App (iPhone &amp; Android)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Works on <strong>iPhone 7 (iOS 15.8)</strong> through the <strong>newest iOS</strong>{' '}
              &amp; Android devices
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isInstalled && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Installed</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void verifyOrigin(true)}
            disabled={checkingLink}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            title="Re-check whether the public shared URL is live"
          >
            <RefreshCw className={`w-3 h-3 ${checkingLink ? 'animate-spin' : ''}`} />
            <span>Re-check Link</span>
          </button>
        </div>
      </div>

      {/* Clear iPhone QR Reachability Banner */}
      {effectiveIsPreview ? (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 p-3.5 space-y-2.5 text-left">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5 text-xs text-amber-950 dark:text-amber-100 leading-relaxed">
              <p className="font-bold">
                Private Preview Link — Seeing &ldquo;403 You do not have access&rdquo; on iPhone?
              </p>
              <p className="text-amber-900 dark:text-amber-200/90">
                Private preview links (<code className="font-mono text-[11px]">ais-dev-…</code>) are
                restricted to the app owner&apos;s Google account. Choose one option:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
                <li>
                  <strong>Best (works on any phone):</strong> Share your published public app link,
                  then tap <strong>Re-check Link</strong> above or paste the published{' '}
                  <code className="font-mono">https://</code> URL below.
                </li>
                <li>
                  <strong>Quick test on your own iPhone:</strong> Open <strong>Safari</strong> on
                  your iPhone, sign in at <strong>accounts.google.com</strong> using the app
                  owner&apos;s Google account, then scan the QR code again.
                </li>
              </ol>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              onClick={() => setShowUrlEditor((prev) => !prev)}
              className="min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-900 hover:bg-amber-950 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{showUrlEditor ? 'Hide Published URL Input' : 'Paste Published URL'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              <strong>Public iPhone-ready link:</strong>{' '}
              <span className="font-mono text-[11px]">{effectiveOrigin}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowUrlEditor((prev) => !prev)}
            className="text-[11px] font-semibold underline underline-offset-2 text-emerald-800 dark:text-emerald-300 cursor-pointer shrink-0"
          >
            {customOrigin ? 'Change / Reset URL' : 'Custom URL'}
          </button>
        </div>
      )}

      {/* Optional Published / Custom URL Override Form */}
      {showUrlEditor && (
        <form
          onSubmit={handleSaveCustomUrl}
          className="rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5"
        >
          <label
            htmlFor="published-qr-origin"
            className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Published Public App URL (HTTPS)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="published-qr-origin"
              type="url"
              value={customInput}
              onChange={(e) => {
                setCustomError(null);
                setCustomInput(e.target.value);
              }}
              placeholder="https://your-published-app.run.app"
              className="flex-1 min-h-[40px] px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Update QR
            </button>
            {customOrigin && (
              <button
                type="button"
                onClick={handleResetCustomUrl}
                className="min-h-[40px] px-3 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer shrink-0"
              >
                Reset
              </button>
            )}
          </div>
          {customError && (
            <p className="text-[11px] text-red-700 dark:text-red-300">{customError}</p>
          )}
        </form>
      )}

      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : 'md:grid-cols-2'} gap-4`}>
        {/* iPhone / iOS Card — iPhone 7 (iOS 15.8) to Latest iOS */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex flex-col items-center text-center space-y-3">
          <div className="space-y-0.5">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-950 dark:text-white">
              <Smartphone className="w-3.5 h-3.5 text-slate-800 dark:text-slate-200" />
              <span>iPhone (iPhone 7 / iOS 15.8 → Latest iOS)</span>
            </div>
            {isIOS && iosMajorVersion && (
              <p className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                Detected iOS {iosMajorVersion}{' '}
                {isLegacyIOS ? '(iPhone 7 / Legacy Ready)' : '(Modern iOS Ready)'}
              </p>
            )}
          </div>

          <div className="p-3 bg-white qr-white-surface rounded-xl border border-slate-200 shadow-sm">
            <QRCodeSVG
              id="meridian-qr-ios"
              value={iosUrl}
              size={184}
              bgColor="#FFFFFF"
              fgColor="#000000"
              level="M"
              includeMargin={true}
            />
          </div>

          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-all max-w-full px-1">
            {iosUrl}
          </p>

          {/* Direct One-Tap iOS Home Screen App Profile (no download attr so iOS Safari opens native Profile Installer) */}
          <a
            href={iosProfileUrl}
            className="w-full min-h-[44px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download iPhone App Profile</span>
          </a>

          {/* Tailored Steps for Old (iPhone 7 / iOS 15) vs New iOS (iOS 16–18+) */}
          <div className="w-full rounded-lg bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 p-2.5 text-left space-y-2">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setIosGuideTab('legacy')}
                className={`py-1 px-1.5 rounded transition-colors cursor-pointer ${
                  activeIosTab === 'legacy'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                iPhone 7 / iOS 15
              </button>
              <button
                type="button"
                onClick={() => setIosGuideTab('modern')}
                className={`py-1 px-1.5 rounded transition-colors cursor-pointer ${
                  activeIosTab === 'modern'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Newer iOS 16–18+
              </button>
            </div>

            {activeIosTab === 'legacy' ? (
              <ol className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 list-decimal list-inside leading-snug">
                <li>
                  Scan with iPhone Camera and open in <strong>Safari</strong> (or tap{' '}
                  <em>Download iPhone App Profile</em> → <strong>Allow</strong> →{' '}
                  <strong>Settings → Profile Downloaded → Install</strong>).
                </li>
                <li>
                  In Safari, tap the{' '}
                  <Share className="w-3 h-3 inline text-teal-700 dark:text-teal-400 -mt-0.5" />{' '}
                  <strong>Share</strong> icon at the bottom bar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
                </li>
              </ol>
            ) : (
              <ol className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 list-decimal list-inside leading-snug">
                <li>
                  Point iPhone Camera at the QR code and tap the yellow link banner to open in{' '}
                  <strong>Safari</strong>.
                </li>
                <li>
                  Tap the{' '}
                  <Share className="w-3 h-3 inline text-teal-700 dark:text-teal-400 -mt-0.5" />{' '}
                  <strong>Share</strong> button, then choose <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> — opens fullscreen with the Tarawa Ride icon.
                </li>
              </ol>
            )}
          </div>

          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => handleCopy('ios', iosUrl)}
              className="flex-1 min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedTarget === 'ios' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedTarget === 'ios' ? 'Copied' : 'Copy iPhone Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadSvg('meridian-qr-ios', 'tarawa-ride-iphone-qr.svg')}
              className="min-h-[40px] px-3 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center justify-center gap-1 cursor-pointer"
              title="Download QR SVG"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Android Card */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex flex-col items-center text-center space-y-3">
          <div className="space-y-0.5">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-950 dark:text-white">
              <Smartphone className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Android (Chrome / Edge / Samsung)</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Android 8.0 through latest Android
            </p>
          </div>

          <div className="p-3 bg-white qr-white-surface rounded-xl border border-slate-200 shadow-sm">
            <QRCodeSVG
              id="meridian-qr-android"
              value={androidUrl}
              size={184}
              bgColor="#FFFFFF"
              fgColor="#0F766E"
              level="M"
              includeMargin={true}
            />
          </div>

          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-all max-w-full px-1">
            {androidUrl}
          </p>

          {isInstallable ? (
            <button
              type="button"
              onClick={() => {
                void install();
              }}
              className="w-full min-h-[44px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install Android App Now</span>
            </button>
          ) : (
            <a
              href={androidUrl}
              className="w-full min-h-[44px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Android Install Link</span>
            </a>
          )}

          <div className="w-full rounded-lg bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 p-2.5 text-left space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-400">
              Android Install Steps
            </p>
            <ol className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 list-decimal list-inside leading-snug">
              <li>Scan the QR code with your Android Camera or Google Lens.</li>
              <li>
                Open in <strong>Chrome</strong> and tap <strong>Install App</strong> when prompted.
              </li>
              <li>
                Or open Chrome menu (<strong>⋮</strong>) → <strong>Add to Home screen</strong>.
              </li>
            </ol>
          </div>

          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => handleCopy('android', androidUrl)}
              className="flex-1 min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedTarget === 'android' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedTarget === 'android' ? 'Copied' : 'Copy Android Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadSvg('meridian-qr-android', 'tarawa-ride-android-qr.svg')}
              className="min-h-[40px] px-3 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 flex items-center justify-center gap-1 cursor-pointer"
              title="Download QR SVG"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
