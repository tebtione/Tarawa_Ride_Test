import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const GMP_QUOTA_STORAGE_KEY = 'meridian_gmp_quota_exceeded_at';

function triggerGmpQuotaFallback() {
  const win = window as unknown as { __gmpQuotaExceeded?: boolean };
  const alreadyFlagged = Boolean(win.__gmpQuotaExceeded);
  win.__gmpQuotaExceeded = true;
  try {
    window.sessionStorage.setItem(GMP_QUOTA_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore sessionStorage restrictions in private webviews
  }
  if (!alreadyFlagged) {
    console.warn(
      '[Meridian Maps] Google Maps Platform quota reached — automatically switched to interactive Offline Vector Map.'
    );
  }
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

// Tier 1 Google Maps quota/auth global listener
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  triggerGmpQuotaFallback();
};

const origError = console.error;
console.error = (...args: unknown[]) => {
  const msg = args.map((a) => String(a)).join(' ');
  if (
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('BillingNotEnabledMapError')
  ) {
    triggerGmpQuotaFallback();
    return;
  }
  origError.apply(console, args);
};

if (typeof window !== 'undefined') {
  try {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has('__storage_access_granted')) {
      currentUrl.searchParams.delete('__storage_access_granted');
      const cleaned =
        currentUrl.pathname +
        (currentUrl.searchParams.toString() ? `?${currentUrl.searchParams.toString()}` : '') +
        currentUrl.hash;
      window.history.replaceState(null, '', cleaned);
    }
  } catch {
    // Ignore history API restrictions
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore SW registration failure in restricted webviews
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
