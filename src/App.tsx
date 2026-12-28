import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Activity, Car, Download, Home, Moon, Navigation, Smartphone, Sun, User, X } from 'lucide-react';
import { AccountSubView, AccountView } from './components/AccountView.tsx';
import { ActivitySubTab, ActivityView } from './components/ActivityView.tsx';
import { DeveloperTestingSettings } from './components/DeveloperTestingSettings.tsx';
import { DriverView } from './components/DriverView.tsx';
import { LegalDocumentView, LegalPageKind } from './components/LegalPages.tsx';
import { LoginGate } from './components/LoginGate.tsx';
import { MobileAppQrCard } from './components/MobileAppQrCard.tsx';
import { PassengerView } from './components/PassengerView.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeProvider, useTheme } from './context/ThemeContext.tsx';
import { usePWAInstall } from './hooks/usePWAInstall.ts';
import { t } from './i18n/translations.ts';
import {
  OFFLINE_SYNTHETIC_CATEGORIES,
  OFFLINE_SYNTHETIC_CITIES,
  OFFLINE_SYNTHETIC_COUNTRIES,
} from './data/offlineSyntheticCatalog.ts';
import {
  DEFAULT_LOCATION_SIMULATION_SETTINGS,
  LocationSimulationSettings,
} from './lib/locationSimulation.ts';
import { navigateTopLevelMenu } from './lib/topLevelNavigation.ts';
import {
  CityConfig,
  CommissionRule,
  CountryConfig,
  DriverRecord,
  DriverSubmittedVehicle,
  PromoCampaign,
  VehicleCategory,
} from './types/domain.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';
const OFFLINE_SYNTHETIC = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';
const LOCATION_SIMULATION_CLIENT_ENABLED =
  import.meta.env.DEV && import.meta.env.VITE_ENABLE_DRIVER_LOCATION_SIMULATION === 'true';
const GMP_QUOTA_STORAGE_KEY = 'meridian_gmp_quota_exceeded_at';
const GMP_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const LOCATION_SIMULATION_STORAGE_KEY = 'tarawa_ride_development_gps_simulation';

function isStoredGmpQuotaExceeded(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as unknown as { __gmpQuotaExceeded?: boolean }).__gmpQuotaExceeded) {
    return true;
  }
  try {
    const raw = window.sessionStorage.getItem(GMP_QUOTA_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    if (Date.now() - ts < GMP_QUOTA_COOLDOWN_MS) return true;
    window.sessionStorage.removeItem(GMP_QUOTA_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
  return false;
}

type MainMenu = 'home' | 'activity' | 'account';
type HomeRoleMode = 'passenger' | 'driver';

interface CatalogState {
  countries: CountryConfig[];
  cities: CityConfig[];
  vehicleCategories: VehicleCategory[];
  driverVehicles?: DriverSubmittedVehicle[];
  onlineDrivers: DriverRecord[];
  promos: PromoCampaign[];
  commissionRules: CommissionRule[];
  developmentLocationSimulationEnabled?: boolean;
}

function readLocationSimulationSettings(): LocationSimulationSettings {
  try {
    const saved = window.localStorage.getItem(LOCATION_SIMULATION_STORAGE_KEY);
    if (!saved) return DEFAULT_LOCATION_SIMULATION_SETTINGS;
    const value = JSON.parse(saved) as Partial<LocationSimulationSettings>;
    const validPlaces = ['actual', 'bairiki', 'betio', 'bikenibeu', 'custom'];
    return {
      enabled: value.enabled === true,
      place: validPlaces.includes(String(value.place))
        ? (value.place as LocationSimulationSettings['place'])
        : DEFAULT_LOCATION_SIMULATION_SETTINGS.place,
      customLat: typeof value.customLat === 'string' ? value.customLat : '',
      customLng: typeof value.customLng === 'string' ? value.customLng : '',
    };
  } catch {
    return DEFAULT_LOCATION_SIMULATION_SETTINGS;
  }
}

function SharedTripModal({
  shareToken,
  onClose,
}: {
  shareToken: string;
  onClose: () => void;
}) {
  const [trip, setTrip] = useState<{
    rideCode: string;
    status: string;
    pickupAddress: string;
    dropoffAddress: string;
    driverName: string | null;
    durationMin: number;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/public/track/${encodeURIComponent(shareToken)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Trip not found'))))
      .then((d) => setTrip(d))
      .catch((e: Error) => setErr(e.message));
  }, [shareToken]);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Live Shared Trip</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            Close
          </button>
        </div>
        {err ? (
          <p className="text-sm text-red-600">{err}</p>
        ) : !trip ? (
          <p className="text-sm text-slate-500">Loading live trip status...</p>
        ) : (
          <div className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
            <p className="font-mono font-bold text-slate-900 dark:text-white">
              {trip.rideCode} · {trip.status.toUpperCase()}
            </p>
            <p>Driver: {trip.driverName || 'Assigning verified driver'}</p>
            <p>Pickup: {trip.pickupAddress}</p>
            <p>Destination: {trip.dropoffAddress}</p>
            <p className="font-mono">Estimated Trip Duration: {trip.durationMin} min</p>
          </div>
        )}
      </div>
    </div>
  );
}

function parseLegalPath(pathname: string): LegalPageKind | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/privacy' || clean === '/privacy-policy') return 'privacy';
  if (clean === '/terms' || clean === '/terms-of-service') return 'terms';
  if (clean === '/delete-account' || clean === '/account-deletion') return 'delete-account';
  return null;
}

function MeridianShell({
  onOpenLegal,
  autoOpenDeleteAccount,
  onConsumeAutoOpenDeleteAccount,
}: {
  onOpenLegal: (kind: LegalPageKind) => void;
  autoOpenDeleteAccount: boolean;
  onConsumeAutoOpenDeleteAccount: () => void;
}) {
  const { firebaseUser, profile, isOwner, authFetch, refreshProfile, getAccessToken, signInWithGoogle, signOut, authError } =
    useAuth();
  const { theme, setTheme } = useTheme();
  const { isInstallable, isInstalled, isIOS, isLegacyIOS, install } = usePWAInstall();

  const canAccessAdminAndDocs = Boolean(
    firebaseUser && (isOwner || profile?.role === 'owner' || profile?.role === 'admin')
  );

  // Strictly three top-level menus: Home, Activity, Account
  const [activeMenu, setActiveMenu] = useState<MainMenu>('home');
  const [homeMode, setHomeMode] = useState<HomeRoleMode>('passenger');
  const [activityTab, setActivityTab] = useState<ActivitySubTab>('trips');
  const [accountSubView, setAccountSubView] = useState<AccountSubView>('overview');

  const handleNavigateMenu = (menu: MainMenu) => {
    navigateTopLevelMenu(activeMenu, menu, setActiveMenu, () => window.scrollTo(0, 0));
    if (menu === 'account') {
      setAccountSubView('overview');
    }
  };

  useEffect(() => {
    if (autoOpenDeleteAccount) {
      handleNavigateMenu('account');
    }
  }, [autoOpenDeleteAccount]);
  const [pendingRedeemPoints, setPendingRedeemPoints] = useState<{
    points: number;
    usdValue: number;
  } | null>(null);

  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [utahTestAreaAvailable, setUtahTestAreaAvailable] = useState(false);
  const [testAreaError, setTestAreaError] = useState<string | null>(null);
  const [locationSimulationSettings, setLocationSimulationSettings] =
    useState<LocationSimulationSettings>(readLocationSimulationSettings);
  const [selectedCountryCode, setSelectedCountryCode] = useState('KI');
  const [selectedCityId, setSelectedCityId] = useState<number>(1);
  const [language, setLanguage] = useState<'en' | 'gil'>(() => {
    try {
      const saved = window.localStorage.getItem('tarawa_ride_language');
      return saved === 'gil' ? 'gil' : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    if (profile?.preferredLanguage) {
      const next: 'en' | 'gil' = profile.preferredLanguage === 'gil' ? 'gil' : 'en';
      setLanguage(next);
      try {
        window.localStorage.setItem('tarawa_ride_language', next);
      } catch {
        // Ignore storage restrictions
      }
    }
  }, [profile?.preferredLanguage]);

  useEffect(() => {
    if (
      profile?.preferredCityId &&
      catalog?.cities.some(
        (city) =>
          city.id === profile.preferredCityId &&
          city.countryCode === profile.countryCode &&
          city.isActive
      )
    ) {
      setSelectedCountryCode(profile.countryCode);
      setSelectedCityId(profile.preferredCityId);
    }
  }, [profile?.countryCode, profile?.preferredCityId, catalog?.cities]);

  const handleSelectLanguage = useCallback(
    (nextLang: string) => {
      const normalized: 'en' | 'gil' = nextLang === 'gil' ? 'gil' : 'en';
      setLanguage(normalized);
      try {
        window.localStorage.setItem('tarawa_ride_language', normalized);
      } catch {
        // Ignore storage restrictions
      }
      if (firebaseUser) {
        authFetch('/api/me/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLanguage: normalized }),
        }).catch(() => {});
      }
    },
    [firebaseUser, authFetch]
  );
  const [mapProvider, setMapProvider] = useState<'google' | 'osm_offline'>(() =>
    isStoredGmpQuotaExceeded() ? 'osm_offline' : 'google'
  );
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(() => isStoredGmpQuotaExceeded());
  const [mountGoogleSdk, setMountGoogleSdk] = useState<boolean>(
    () => Boolean(MAPS_API_KEY) && !isStoredGmpQuotaExceeded()
  );
  const [wsEvent, setWsEvent] = useState<{ event: string; payload: unknown; timestamp: number } | null>(null);
  const [showMobileInstallModal, setShowMobileInstallModal] = useState(false);

  const installPromptInfo = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const plat = params.get('platform');
    const installParam = params.get('install');
    const mode = params.get('mode');
    const shortMode = params.get('m');
    return {
      track: params.get('track'),
      mobilePlatform: (plat === 'ios' || plat === 'android') && installParam === '1' ? plat : null,
      mode:
        mode === 'driver' || shortMode === 'd'
          ? 'driver'
          : mode === 'passenger' || shortMode === 'p'
            ? 'passenger'
            : null,
    };
  }, []);

  const trackToken = installPromptInfo.track;
  const [showSharedModal, setShowSharedModal] = useState(Boolean(trackToken));
  const [showInstallBanner, setShowInstallBanner] = useState(Boolean(installPromptInfo.mobilePlatform));

  useEffect(() => {
    if (installPromptInfo.mode === 'driver') {
      handleNavigateMenu('home');
      setHomeMode('driver');
    }
  }, [installPromptInfo.mode]);

  // Immediately exit Admin / Architecture sub-views if user is not an owner or administrator
  useEffect(() => {
    if (!canAccessAdminAndDocs && accountSubView !== 'overview') {
      setAccountSubView('overview');
    }
  }, [canAccessAdminAndDocs, accountSubView]);

  // Listen for Google Maps Demo Key quota errors and switch to Offline Vector Map
  useEffect(() => {
    const onQuota = () => {
      setQuotaExceeded(true);
      setMapProvider('osm_offline');
    };
    if (isStoredGmpQuotaExceeded()) {
      onQuota();
    }
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const handleRetryGoogleMaps = useCallback(() => {
    (window as unknown as { __gmpQuotaExceeded?: boolean }).__gmpQuotaExceeded = false;
    try {
      window.sessionStorage.removeItem(GMP_QUOTA_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setQuotaExceeded(false);
    setMountGoogleSdk(Boolean(MAPS_API_KEY));
    setMapProvider('google');
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      setCatalogError(null);
      if (OFFLINE_SYNTHETIC) {
        const data: CatalogState = {
          countries: OFFLINE_SYNTHETIC_COUNTRIES,
          cities: OFFLINE_SYNTHETIC_CITIES,
          vehicleCategories: OFFLINE_SYNTHETIC_CATEGORIES,
          driverVehicles: [],
          onlineDrivers: [],
          promos: [],
          commissionRules: [],
          developmentLocationSimulationEnabled: false,
        };
        const countryExists = data.countries.some((country) => country.code === selectedCountryCode);
        const selectedMarket = countryExists ? selectedCountryCode : 'KI';
        const matchingCity = data.cities.find(
          (city) => city.id === selectedCityId && city.countryCode === selectedMarket
        ) || data.cities.find((city) => city.countryCode === selectedMarket);
        if (selectedMarket !== selectedCountryCode) setSelectedCountryCode(selectedMarket);
        if (matchingCity && matchingCity.id !== selectedCityId) setSelectedCityId(matchingCity.id);
        const availability = await authFetch('/api/passenger/available-drivers');
        if (availability.ok) {
          const available = await availability.json();
          data.onlineDrivers = available.onlineDrivers || [];
          data.driverVehicles = available.driverVehicles || [];
        }
        setCatalog(data);
        setMapProvider('osm_offline');
        setUtahTestAreaAvailable(false);
        return;
      }
      const res = await fetch('/api/public/catalog');
      if (!res.ok) throw new Error('Unable to load regional configuration');
      const data: CatalogState = await res.json();
      if (firebaseUser) {
        const areaRes = await authFetch('/api/development/operating-area');
        let area: {
          enabled?: boolean;
          country?: CountryConfig;
          cities?: CityConfig[];
          commissionRules?: CommissionRule[];
          selectedCountryCode?: string;
          selectedCityId?: number | null;
        } = {};
        if (areaRes.ok) area = await areaRes.json();
        if (import.meta.env.DEV) {
          console.info('[passenger-area] development catalog lookup', {
            authenticated: true,
            responseStatus: areaRes.status,
            enabled: area.enabled === true,
            countryCodes: area.country ? [area.country.code] : [],
            cityIds: area.cities?.map((city) => city.id) || [],
            selectedCountryCode: area.selectedCountryCode || null,
            selectedCityId: area.selectedCityId || null,
          });
        }
        if (areaRes.ok) {
          if (area.enabled === true) {
            if (!area.country || !area.cities) {
              setUtahTestAreaAvailable(false);
              setCatalogError('Development operating-area response is incomplete.');
            } else {
              data.countries = [...data.countries.filter((country) => country.code !== 'US'), area.country];
              data.cities = [
                ...data.cities.filter((city) => city.countryCode !== 'US'),
                ...area.cities,
              ];
              data.commissionRules = [
                ...data.commissionRules.filter((rule) => rule.countryCode !== 'US'),
                ...(area.commissionRules || []),
              ];
              setUtahTestAreaAvailable(true);
              if (area.selectedCountryCode === 'US') {
                setSelectedCountryCode('US');
                if (
                  typeof area.selectedCityId === 'number' &&
                  area.cities.some((city: CityConfig) => city.id === area.selectedCityId)
                ) {
                  setSelectedCityId(area.selectedCityId);
                } else if (area.cities[0]) {
                  setSelectedCityId(area.cities[0].id);
                }
              }
            }
          } else {
            setUtahTestAreaAvailable(false);
          }
        } else {
          setUtahTestAreaAvailable(false);
        }
      } else {
        setUtahTestAreaAvailable(false);
      }
      if (firebaseUser) {
        const availabilityRes = await authFetch('/api/passenger/available-drivers');
        if (availabilityRes.ok) {
          const availability = await availabilityRes.json();
          data.onlineDrivers = availability.onlineDrivers || [];
          data.driverVehicles = availability.driverVehicles || [];
        } else {
          data.onlineDrivers = [];
          data.driverVehicles = [];
          setCatalogError('Live driver availability is temporarily unavailable.');
        }
      } else {
        data.onlineDrivers = [];
        data.driverVehicles = [];
      }
      setCatalog(data);
      const ki = data.countries.find((c) => c.code === 'KI') || data.countries[0];
      const activeCode =
        ki && !data.countries.some((c) => c.code === selectedCountryCode)
          ? ki.code
          : selectedCountryCode;
      if (activeCode !== selectedCountryCode) {
        setSelectedCountryCode(activeCode);
      }
      const activeCountryObj = data.countries.find((c) => c.code === activeCode) || ki;
      if (activeCountryObj) {
        const forceOffline = isStoredGmpQuotaExceeded();
        setMapProvider(
          forceOffline || activeCountryObj.mapProvider === 'osm_offline' ? 'osm_offline' : 'google'
        );
      }
      const matchingCity = data.cities.find((c) => c.countryCode === activeCode) || data.cities[0];
      if (matchingCity && !data.cities.some((c) => c.id === selectedCityId && c.countryCode === activeCode)) {
        setSelectedCityId(matchingCity.id);
      }
    } catch (err: unknown) {
      setCatalog((current) =>
        current ? { ...current, onlineDrivers: [], driverVehicles: [] } : current
      );
      setCatalogError(err instanceof Error ? err.message : 'Catalog load failed');
    }
  }, [selectedCountryCode, selectedCityId, firebaseUser, authFetch]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        LOCATION_SIMULATION_STORAGE_KEY,
        JSON.stringify(locationSimulationSettings)
      );
    } catch {
      // Settings remain active for this app session if storage is unavailable.
    }
  }, [locationSimulationSettings]);

  useEffect(() => {
    if (wsEvent?.event === 'catalog:updated') {
      void loadCatalog();
    }
  }, [wsEvent, loadCatalog]);

  // Real-time WebSocket connection for dispatch, GPS pings, chat, earnings, and SOS
  const wsRef = useRef<WebSocket | null>(null);
  const wsCountryRef = useRef<string>(selectedCountryCode);

  const identifyWebSocket = useCallback(
    async (socket: WebSocket | null) => {
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      try {
        const token = await getAccessToken();
        if (socket.readyState !== WebSocket.OPEN) return;
        socket.send(
          JSON.stringify({
            event: 'auth:identify',
            payload: {
              ...(token ? { token } : {}),
              countryCode: wsCountryRef.current,
            },
          })
        );
      } catch {
        // Fallback: cookie-authenticated WS session stays active over HTTPS
      }
    },
    [getAccessToken]
  );

  useEffect(() => {
    wsCountryRef.current = selectedCountryCode;
    if (profile?.uid) {
      void identifyWebSocket(wsRef.current);
    }
  }, [profile?.uid, selectedCountryCode, identifyWebSocket]);

  useEffect(() => {
    if (OFFLINE_SYNTHETIC) return;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let hasConnectedOnce = false;

    const connect = () => {
      if (closed) return;
      let socket: WebSocket;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        socket = new WebSocket(`${proto}//${window.location.host}/ws`);
      } catch {
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        void identifyWebSocket(socket);
        if (hasConnectedOnce) {
          setWsEvent({ event: 'ws:reconnected', payload: { reason: 'socket_reopen' }, timestamp: Date.now() });
          void loadCatalog();
        }
        hasConnectedOnce = true;
      };

      socket.onmessage = (e) => {
        try {
          const parsed = JSON.parse(e.data);
          setWsEvent(parsed);
          if (parsed.event === 'driver:location' && parsed.payload?.uid) {
            const loc = parsed.payload as Partial<DriverRecord> & { lat?: number; lng?: number; uid: string };
            const lat = loc.currentLat ?? loc.lat;
            const lng = loc.currentLng ?? loc.lng;
            setCatalog((prev) => {
              if (!prev) return prev;
              const exists = prev.onlineDrivers.some((d) => d.uid === loc.uid);
              if (loc.isOnline === false) {
                return {
                  ...prev,
                  onlineDrivers: prev.onlineDrivers.filter((d) => d.uid !== loc.uid),
                };
              }
              if (exists) {
                return {
                  ...prev,
                  onlineDrivers: prev.onlineDrivers.map((d) =>
                    d.uid === loc.uid
                      ? {
                          ...d,
                          currentLat: lat ?? d.currentLat,
                          currentLng: lng ?? d.currentLng,
                          heading: loc.heading ?? d.heading,
                          isOnline: loc.isOnline ?? d.isOnline,
                        }
                      : d
                  ),
                };
              }
              if (loc.isOnline === true && lat != null && lng != null && loc.fullName) {
                return {
                  ...prev,
                  onlineDrivers: [
                    ...prev.onlineDrivers,
                    {
                      ...(loc as DriverRecord),
                      currentLat: lat,
                      currentLng: lng,
                      heading: loc.heading ?? 0,
                      isOnline: true,
                    },
                  ],
                };
              }
              return prev;
            });
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      socket.onclose = () => {
        if (!closed) {
          retryTimer = setTimeout(connect, 3000);
        }
      };
    };

    const handleVisibilityOrOnline = () => {
      if (closed || document.visibilityState === 'hidden') return;
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        if (retryTimer) clearTimeout(retryTimer);
        connect();
      } else if (wsRef.current.readyState === WebSocket.OPEN) {
        void identifyWebSocket(wsRef.current);
      }
      setWsEvent({ event: 'ws:reconnected', payload: { reason: 'app_resumed' }, timestamp: Date.now() });
      void loadCatalog();
    };

    connect();
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
      if (retryTimer) clearTimeout(retryTimer);
      wsRef.current?.close();
    };
  }, [identifyWebSocket, loadCatalog]);

  const selectedCountry = useMemo(() => {
    if (!catalog) return null;
    return catalog.countries.find((c) => c.code === selectedCountryCode) || catalog.countries[0];
  }, [catalog, selectedCountryCode]);

  const selectedCity = useMemo(() => {
    if (!catalog || !selectedCountry) return null;
    return (
      catalog.cities.find((c) => c.id === selectedCityId && c.countryCode === selectedCountry.code) ||
      catalog.cities.find((c) => c.countryCode === selectedCountry.code) ||
      catalog.cities[0]
    );
  }, [catalog, selectedCountry, selectedCityId]);

  const handleSaveOperatingArea = useCallback(async (countryCode: string, cityId: number) => {
    setTestAreaError(null);
    const response = await authFetch('/api/passenger/operating-area', {
      method: 'POST',
      body: JSON.stringify({ countryCode, cityId }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'Unable to save the passenger operating area.');
    }

    setSelectedCountryCode(result.country.code);
    setSelectedCityId(result.city.id);
    setMapProvider(
      quotaExceeded || result.country.mapProvider === 'osm_offline' ? 'osm_offline' : 'google'
    );
    setCatalog((current) => current
      ? {
          ...current,
          countries: current.countries.some((country) => country.code === result.country.code)
            ? current.countries.map((country) => country.code === result.country.code ? result.country : country)
            : [...current.countries, result.country],
          cities: current.cities.some((city) => city.id === result.city.id)
            ? current.cities.map((city) => city.id === result.city.id ? result.city : city)
            : [...current.cities, result.city],
        }
      : current);
    await refreshProfile();

    const availabilityResponse = await authFetch('/api/passenger/available-drivers');
    if (availabilityResponse.ok) {
      const availability = await availabilityResponse.json();
      setCatalog((current) => current
        ? {
            ...current,
            onlineDrivers: availability.onlineDrivers || [],
            driverVehicles: availability.driverVehicles || [],
          }
        : current);
    } else {
      setCatalog((current) => current
        ? { ...current, onlineDrivers: [], driverVehicles: [] }
        : current);
    }
  }, [authFetch, quotaExceeded, refreshProfile]);

  const handleSelectTestArea = useCallback(async (cityId: number, countryCode = 'US') => {
    setTestAreaError(null);
    try {
      const response = await authFetch('/api/development/operating-area', {
        method: 'POST',
        body: JSON.stringify({ cityId, countryCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to select development operating area.');
      setSelectedCountryCode(countryCode);
      setSelectedCityId(result.city.id);
      setCatalog((current) => current
        ? {
            ...current,
            countries: current.countries.map((country) => country.code === countryCode ? result.country : country),
          }
        : current);
      await loadCatalog();
    } catch (error) {
      setTestAreaError(error instanceof Error ? error.message : 'Unable to select development operating area.');
    }
  }, [authFetch, loadCatalog]);

  const handleSelectCountry = (code: string) => {
    const city = catalog?.cities.find((item) => item.countryCode === code && item.isActive);
    if (city) void handleSaveOperatingArea(code, city.id).catch((error: unknown) => {
      setTestAreaError(error instanceof Error ? error.message : 'Unable to save the operating area.');
    });
  };

  const handleSelectCity = (cityId: number) => {
    void handleSaveOperatingArea(selectedCountryCode, cityId).catch((error: unknown) => {
      setTestAreaError(error instanceof Error ? error.message : 'Unable to save the operating area.');
    });
  };

  const handleToggleMapProvider = (next: 'google' | 'osm_offline') => {
    if (next === 'google' && quotaExceeded) {
      handleRetryGoogleMaps();
      return;
    }
    setMapProvider(next);
  };

  const handleTriggerInstall = async () => {
    if (isInstallable && !isIOS) {
      const accepted = await install();
      if (!accepted) setShowMobileInstallModal(true);
    } else {
      setShowMobileInstallModal(true);
    }
  };

  const hasGoogleKey = Boolean(MAPS_API_KEY) && !quotaExceeded;
  const effectiveMapProvider: 'google' | 'osm_offline' = quotaExceeded ? 'osm_offline' : mapProvider;

  const MENU_ITEMS = [
    { key: 'home' as const, label: 'Home', Icon: Home },
    { key: 'activity' as const, label: 'Activity', Icon: Activity },
    { key: 'account' as const, label: 'Account', Icon: User },
  ];

  useEffect(() => {
    const main = document.querySelector('main');
    if (!main) return;
    let frame = 0;
    const keepFocusedControlVisible = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement) || !main.contains(target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!target.isConnected) return;
        const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom || 0;
        const visualViewportBottom = window.visualViewport?.height ?? window.innerHeight;
        const bounds = target.getBoundingClientRect();
        if (bounds.top < headerBottom + 8 || bounds.bottom > visualViewportBottom - 8) {
          target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
      });
    };
    const handleFocusIn = (event: FocusEvent) => keepFocusedControlVisible(event.target);
    const handleViewportResize = () => keepFocusedControlVisible(document.activeElement);
    const visualViewport = window.visualViewport;
    document.addEventListener('focusin', handleFocusIn);
    visualViewport?.addEventListener('resize', handleViewportResize);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('focusin', handleFocusIn);
      visualViewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  const mainContent = (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-0 transition-colors">
      {/* Tier 2 Google Maps Demo Key Quota Banner */}
      {quotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2 text-xs sticky top-0 z-50">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
            <span>
              Using the interactive Offline Vector Map so booking and tracking continue uninterrupted.
            </span>
            <button
              type="button"
              onClick={handleRetryGoogleMaps}
              className="px-2.5 py-1 rounded-md bg-amber-900 text-amber-50 hover:bg-amber-800 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
            >
              Retry Google Maps
            </button>
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Bar: [Tarawa Ride] — [Home | Activity | Account] — [Sign Out] */}
      <header className={`sticky z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 ${OFFLINE_SYNTHETIC ? 'safe-area-sticky' : 'safe-area-top top-0'}`}>
        <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-6 min-h-14 py-2 flex items-center justify-between gap-1 sm:gap-5">
          {/* Zone 1: Brand icon & wordmark */}
          <button
            type="button"
            onClick={() => handleNavigateMenu('home')}
            aria-label="Tarawa Ride home"
            className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 font-display cursor-pointer"
          >
            <img
              src="/assets/aistudio/Car_Ride_App_Icon_794b37ff.png"
              alt="Tarawa Ride"
              className="w-8 h-8 rounded-lg object-cover shadow-sm shrink-0"
            />
            <span className="max-[400px]:hidden">Tarawa Ride</span>
          </button>

          {/* Zone 2: Three Core Menus — Home, Activity, Account */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            {MENU_ITEMS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => handleNavigateMenu(key)}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                  activeMenu === key
                    ? 'text-slate-950 dark:text-white border-teal-700 dark:border-teal-400 font-semibold'
                    : 'border-transparent hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Daytime / Nighttime switcher & Account action */}
          <div className="flex items-center gap-1 sm:gap-3 shrink-0">
            <div
              role="group"
              aria-label="Daytime and Nighttime mode"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
            >
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
                title="Daytime Mode"
                className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  theme === 'light'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sun className={`w-3.5 h-3.5 shrink-0 ${theme === 'light' ? 'text-amber-500' : ''}`} />
                <span className="hidden lg:inline">Daytime</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
                title="Nighttime Mode"
                className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-slate-950 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Moon className={`w-3.5 h-3.5 shrink-0 ${theme === 'dark' ? 'text-teal-400' : ''}`} />
                <span className="hidden lg:inline">Nighttime</span>
              </button>
            </div>

            {firebaseUser ? (
              <button
                type="button"
                onClick={signOut}
                className="min-h-[38px] px-2 sm:px-4 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="hidden lg:inline">
                  {profile?.fullName || firebaseUser.displayName || 'Account'} ·{' '}
                </span>
                {t(language, 'signOut')}
              </button>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t(language, 'signIn')}
              </button>
            )}
          </div>
        </div>
      </header>

      {showInstallBanner && installPromptInfo.mobilePlatform && !isInstalled && (
        <div className="bg-slate-950 text-white border-b border-slate-800 px-4 py-3 text-xs">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {installPromptInfo.mobilePlatform === 'ios' ? (
                  <>
                    <strong>Install Tarawa Ride on iPhone:</strong> Open in <strong>Safari</strong>,
                    tap <strong>Share</strong> → <strong>Add to Home Screen</strong>, or install our
                    iOS Profile.
                    {isLegacyIOS && ' (iPhone 7 / iOS 15 mode active)'}
                  </>
                ) : (
                  <>
                    <strong>Install Tarawa Ride on Android:</strong> In <strong>Chrome</strong>, tap{' '}
                    <strong>Install App</strong> or open the menu →{' '}
                    <strong>Add to Home screen</strong>.
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {installPromptInfo.mobilePlatform === 'ios' ? (
                <a
                  href={`/api/public/ios-profile?mode=${installPromptInfo.mode || 'passenger'}`}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install iPhone Profile</span>
                </a>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={() => {
                    void install();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install Now</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setShowInstallBanner(false)}
                className="p-1 rounded hover:bg-slate-800 text-slate-300 shrink-0 cursor-pointer"
                aria-label="Dismiss install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {authError && (
        <div className="max-w-[1440px] mx-auto px-6 pt-3">
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-100">
            Sign-in notice: {authError}
          </div>
        </div>
      )}

      {/* Active Menu Viewport */}
      <main className="flex-1">
        {catalogError ? (
          <div className="max-w-lg mx-auto my-12 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{catalogError}</p>
            <button
              type="button"
              onClick={loadCatalog}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-700 text-white text-xs font-medium cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : !catalog || !selectedCountry || !selectedCity ? (
          <div className="max-w-[1440px] mx-auto px-6 py-12 text-sm text-slate-500 dark:text-slate-400">
            Loading Tarawa Ride workspace...
          </div>
        ) : activeMenu === 'home' ? (
          <div>
            {/* Orderly Home Header: Passenger & Driver Switcher */}
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-5 pb-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-0.5">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white font-display">
                    Home
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {homeMode === 'passenger'
                      ? OFFLINE_SYNTHETIC
                        ? `Explore a synthetic ride workflow in ${selectedCity.name}.`
                        : `Book rides, schedule pickups, and track drivers live across ${selectedCity.name}.`
                      : OFFLINE_SYNTHETIC
                        ? 'Toggle test availability, accept sample requests, and complete a simulated trip.'
                        : 'Go online, accept nearby rides, verify passenger PINs, and monitor weekly earnings.'}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Home workspace mode"
                  className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 gap-1 self-start sm:self-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={homeMode === 'passenger'}
                    onClick={() => setHomeMode('passenger')}
                    className={`min-h-[44px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      homeMode === 'passenger'
                        ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <Navigation className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    <span>Passenger</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={homeMode === 'driver'}
                    onClick={() => setHomeMode('driver')}
                    className={`min-h-[44px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      homeMode === 'driver'
                        ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <Car className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    <span>Driver</span>
                  </button>
                </div>
              </div>
              <DeveloperTestingSettings
                title={homeMode === 'passenger' ? 'Passenger Developer Testing Settings' : 'Developer Testing Settings'}
                available={
                  LOCATION_SIMULATION_CLIENT_ENABLED &&
                  catalog.developmentLocationSimulationEnabled === true
                }
                utahAreaAvailable={utahTestAreaAvailable}
                actualGpsRequired={utahTestAreaAvailable && selectedCountryCode === 'US'}
                activeCountryCode={selectedCountryCode}
                cities={catalog.cities.filter((city) => city.countryCode === 'US')}
                selectedCityId={selectedCountryCode === 'US' ? selectedCityId : 0}
                areaError={testAreaError}
                onSelectTestArea={handleSelectTestArea}
                settings={locationSimulationSettings}
                onChange={setLocationSimulationSettings}
              />
            </div>

            {homeMode === 'passenger' ? (
              <PassengerView
                countries={catalog.countries}
                cities={catalog.cities}
                categories={catalog.vehicleCategories}
                driverVehicles={catalog.driverVehicles || []}
                onlineDrivers={catalog.onlineDrivers}
                commissionRules={catalog.commissionRules}
                promos={catalog.promos}
                selectedCountry={selectedCountry}
                selectedCity={selectedCity}
                locationSimulationEnabled={
                  LOCATION_SIMULATION_CLIENT_ENABLED &&
                  catalog.developmentLocationSimulationEnabled === true
                }
                locationSimulationSettings={locationSimulationSettings}
                language={language}
                mapProvider={effectiveMapProvider}
                lowBandwidth={lowBandwidth}
                hasGoogleKey={hasGoogleKey}
                onSelectCountry={handleSelectCountry}
                onSelectCity={handleSelectCity}
                onSaveOperatingArea={handleSaveOperatingArea}
                onSelectLanguage={handleSelectLanguage}
                onToggleMapProvider={handleToggleMapProvider}
                onToggleLowBandwidth={() => setLowBandwidth((v) => !v)}
                wsEvents={wsEvent}
                initialPointsToRedeem={pendingRedeemPoints}
                onConsumeInitialPoints={() => setPendingRedeemPoints(null)}
                onNavigateToActivity={(tab) => {
                  if (tab === 'trips' || tab === 'rewards') {
                    setActivityTab(tab);
                    handleNavigateMenu('activity');
                  } else if (tab === 'driver') {
                    setHomeMode('driver');
                  } else {
                    handleNavigateMenu('activity');
                  }
                }}
              />
            ) : (
              <DriverView
                countries={catalog.countries}
                cities={catalog.cities}
                selectedCountryCode={selectedCountryCode}
                selectedCityId={selectedCityId}
                actualGpsRequired={utahTestAreaAvailable && selectedCountryCode === 'US'}
                locationSimulationEnabled={
                  LOCATION_SIMULATION_CLIENT_ENABLED &&
                  catalog.developmentLocationSimulationEnabled === true
                }
                locationSimulationSettings={locationSimulationSettings}
                categories={catalog.vehicleCategories}
                hasGoogleKey={hasGoogleKey}
                mapProvider={lowBandwidth ? 'osm_offline' : effectiveMapProvider}
                wsEvents={wsEvent}
                onDriverPresenceChange={loadCatalog}
              />
            )}
          </div>
        ) : activeMenu === 'activity' ? (
          <ActivityView
            activeTab={activityTab}
            onChangeTab={setActivityTab}
            countries={catalog.countries}
            selectedCountry={selectedCountry}
            wsEvents={wsEvent}
            onGoHome={(mode) => {
              if (mode) setHomeMode(mode);
              handleNavigateMenu('home');
            }}
            onApplyRewardToHome={(points, usdValue) => {
              setPendingRedeemPoints({ points, usdValue });
              setHomeMode('passenger');
              handleNavigateMenu('home');
            }}
          />
        ) : (
          <AccountView
            subView={accountSubView}
            onChangeSubView={setAccountSubView}
            canAccessAdminAndDocs={canAccessAdminAndDocs}
            countries={catalog.countries}
            cities={catalog.cities}
            selectedCountry={selectedCountry}
            selectedCity={selectedCity}
            language={language}
            mapProvider={effectiveMapProvider}
            lowBandwidth={lowBandwidth}
            hasGoogleKey={hasGoogleKey}
            isInstalled={isInstalled}
            isInstallable={isInstallable}
            isIOS={isIOS}
            onSelectCountry={handleSelectCountry}
            onSelectCity={handleSelectCity}
            onSelectLanguage={handleSelectLanguage}
            onToggleMapProvider={handleToggleMapProvider}
            onToggleLowBandwidth={() => setLowBandwidth((v) => !v)}
            onTriggerInstall={() => {
              void handleTriggerInstall();
            }}
            onCatalogRefresh={loadCatalog}
            onOpenLegal={onOpenLegal}
            autoOpenDeleteModal={autoOpenDeleteAccount}
            onConsumeAutoOpenDeleteModal={onConsumeAutoOpenDeleteAccount}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar: Home, Activity, Account */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-16 pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 items-center"
      >
        {MENU_ITEMS.map(({ key, label, Icon }) => {
          const isActive = activeMenu === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleNavigateMenu(key)}
              className={`h-full min-h-[48px] flex flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
                isActive
                  ? 'text-teal-700 dark:text-teal-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </nav>

      {showSharedModal && trackToken && (
        <SharedTripModal shareToken={trackToken} onClose={() => setShowSharedModal(false)} />
      )}

      {showMobileInstallModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-2xl w-full space-y-3 my-auto">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowMobileInstallModal(false)}
                className="px-3.5 py-1.5 rounded-lg bg-white text-xs font-semibold text-slate-900 shadow flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
            <MobileAppQrCard
              roleHint={activeMenu === 'home' && homeMode === 'driver' ? 'driver' : 'passenger'}
            />
          </div>
        </div>
      )}
    </div>
  );

  if (mountGoogleSdk && MAPS_API_KEY) {
    return (
      <APIProvider
        apiKey={MAPS_API_KEY}
        libraries={['places', 'routes', 'marker']}
        language={language}
        region={selectedCountry?.code.split('-')[0] || 'KI'}
      >
        {mainContent}
      </APIProvider>
    );
  }

  return mainContent;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Tarawa Ride app recovery boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-900">
          <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <img
              src="/assets/aistudio/Car_Ride_App_Icon_794b37ff.png"
              alt="Tarawa Ride"
              className="w-12 h-12 rounded-xl mx-auto object-cover"
            />
            <h1 className="text-base font-bold">Tarawa Ride</h1>
            <p className="text-xs text-slate-600">
              Something interrupted the mobile view. Tap below to reload cleanly.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AuthenticatedAppGate() {
  const {
    firebaseUser,
    loading,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    signInWithPhone,
    registerWithPhone,
    findAccount,
  } = useAuth();

  const [legalPage, setLegalPage] = useState<LegalPageKind | null>(() =>
    typeof window !== 'undefined' ? parseLegalPath(window.location.pathname) : null
  );
  const [pendingDeleteModal, setPendingDeleteModal] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      setLegalPage(parseLegalPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openLegalPage = useCallback((kind: LegalPageKind) => {
    const targetPath = `/${kind}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setLegalPage(kind);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeLegalPage = useCallback(() => {
    if (parseLegalPath(window.location.pathname) !== null) {
      window.history.pushState({}, '', '/');
    }
    setLegalPage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const [publicTrackToken, setPublicTrackToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const token = new URLSearchParams(window.location.search).get('track');
    return token && token.trim().length >= 8 ? token.trim() : null;
  });

  const dismissPublicTrack = useCallback(() => {
    setPublicTrackToken(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('track');
      window.history.replaceState({}, '', url.pathname + url.search);
    } catch {
      // Ignore URL update errors
    }
  }, []);

  if (legalPage) {
    return (
      <LegalDocumentView
        kind={legalPage}
        isSignedIn={Boolean(firebaseUser)}
        onBack={closeLegalPage}
        onNavigate={openLegalPage}
        onOpenAccountDelete={
          firebaseUser
            ? () => {
                setPendingDeleteModal(true);
                closeLegalPage();
              }
            : undefined
        }
      />
    );
  }

  if (loading || !firebaseUser) {
    return (
      <>
        <LoginGate
          loading={loading}
          authError={authError}
          onClearError={clearAuthError}
          onSignInWithGoogle={signInWithGoogle}
          onSignInWithEmail={signInWithEmail}
          onRegisterWithEmail={registerWithEmail}
          onSignInWithPhone={signInWithPhone}
          onRegisterWithPhone={registerWithPhone}
          onFindAccount={findAccount}
          onOpenLegal={openLegalPage}
        />
        {publicTrackToken && (
          <SharedTripModal shareToken={publicTrackToken} onClose={dismissPublicTrack} />
        )}
      </>
    );
  }

  return (
    <MeridianShell
      onOpenLegal={openLegalPage}
      autoOpenDeleteAccount={pendingDeleteModal}
      onConsumeAutoOpenDeleteAccount={() => setPendingDeleteModal(false)}
    />
  );
}

export default function App() {
  const offlineSynthetic = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';
  return (
    <>
      {offlineSynthetic && (
        <div
          role="status"
          className="safe-area-top w-full px-3 py-2 text-center text-[10px] font-bold leading-tight text-amber-100 bg-amber-950 border-b border-amber-700"
        >
          DEVELOPMENT TEST — NO REAL TRANSACTIONS
        </div>
      )}
      <AppErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AuthenticatedAppGate />
        </AuthProvider>
      </ThemeProvider>
      </AppErrorBoundary>
    </>
  );
}
