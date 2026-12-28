import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Banknote,
  CalendarClock,
  Car,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  CreditCard,
  Crosshair,
  FileText,
  Gift,
  HeartHandshake,
  KeyRound,
  Landmark,
  LocateFixed,
  MapPin,
  MessageSquare,
  Phone,
  PhoneCall,
  Plus,
  Route,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { OFFLINE_GAZETTEER } from '../data/offlineGazetteer.ts';
import { OFFLINE_SYNTHETIC_PLACES } from '../data/offlineSyntheticCatalog.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useGlobalPlaceSearch } from '../hooks/useAutocompleteSuggestions.ts';
import { t } from '../i18n/translations.ts';
import {
  formatPhoneForCountry,
  getCountryFormatSpec,
  validatePhoneForCountry,
} from '../lib/countryFormats.ts';
import { calculateFareBreakdown, formatMoney, haversineKm } from '../lib/pricing.ts';
import {
  isSimulatedLocationSelected,
  LocationSimulationSettings,
  resolveSimulatedLocation,
} from '../lib/locationSimulation.ts';
import {
  getPaymentMethodRequiredMessage,
  isDevelopmentTestPaymentVisible,
} from '../lib/paymentPolicy.ts';
import { buildMobileSafeAppUrl, copyTextSafely, getPublicAppOrigin } from '../lib/publicUrl.ts';
import {
  CityConfig,
  CommissionRule,
  CountryConfig,
  DriverRecord,
  DriverSubmittedVehicle,
  PassengerComplianceStatus,
  PassengerPaymentMethodRecord,
  PromoCampaign,
  RewardsSummary,
  RideMessage,
  RideRecord,
  VehicleCategory,
} from '../types/domain.ts';
import { MobileAppQrCard } from './MobileAppQrCard.tsx';
import { PassengerVerificationGate } from './PassengerVerificationGate.tsx';
import { UberCardModal } from './UberCardModal.tsx';
import { MapNearbySpot, RouteMetrics, WorldMapCanvas } from './WorldMapCanvas.tsx';

interface PassengerViewProps {
  countries: CountryConfig[];
  cities: CityConfig[];
  categories: VehicleCategory[];
  driverVehicles: DriverSubmittedVehicle[];
  onlineDrivers: DriverRecord[];
  commissionRules: CommissionRule[];
  promos: PromoCampaign[];
  selectedCountry: CountryConfig;
  selectedCity: CityConfig;
  locationSimulationEnabled: boolean;
  locationSimulationSettings: LocationSimulationSettings;
  language: string;
  mapProvider: 'google' | 'osm_offline';
  lowBandwidth: boolean;
  hasGoogleKey: boolean;
  onSelectCountry: (code: string) => void;
  onSelectCity: (cityId: number) => void;
  onSaveOperatingArea: (countryCode: string, cityId: number) => Promise<void>;
  onSelectLanguage: (lang: string) => void;
  onToggleMapProvider: (provider: 'google' | 'osm_offline') => void;
  onToggleLowBandwidth: () => void;
  wsEvents: { event: string; payload: unknown; timestamp: number } | null;
  initialPointsToRedeem?: { points: number; usdValue: number } | null;
  onConsumeInitialPoints?: () => void;
  onNavigateToActivity?: (tab?: 'trips' | 'rewards' | 'driver') => void;
}

const OFFLINE_SYNTHETIC = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';

export function PassengerView({
  countries,
  cities,
  categories,
  driverVehicles,
  onlineDrivers,
  commissionRules,
  promos,
  selectedCountry,
  selectedCity,
  locationSimulationEnabled,
  locationSimulationSettings,
  language,
  mapProvider,
  lowBandwidth,
  hasGoogleKey,
  onSelectCity,
  onSaveOperatingArea,
  onToggleMapProvider,
  onToggleLowBandwidth,
  wsEvents,
  initialPointsToRedeem,
  onConsumeInitialPoints,
  onNavigateToActivity,
}: PassengerViewProps) {
  const { firebaseUser, profile, authFetch, signInWithGoogle } = useAuth();
  const developmentSimulation = OFFLINE_SYNTHETIC || (
    selectedCountry.code !== 'US' &&
    locationSimulationEnabled &&
    isSimulatedLocationSelected(locationSimulationSettings)
  );
  const simulatedLocation = OFFLINE_SYNTHETIC
    ? { lat: selectedCity.centerLat, lng: selectedCity.centerLng }
    : developmentSimulation
      ? resolveSimulatedLocation(locationSimulationSettings)
      : null;

  const [panelTab, setPanelTab] = useState<'book' | 'trips' | 'rewards' | 'support'>('book');
  const [serviceType, setServiceType] = useState<'ride' | 'scheduled' | 'corporate' | 'delivery'>('ride');
  const [scheduledAt, setScheduledAt] = useState('');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState('economy');
  const [selectedDriverVehicleId, setSelectedDriverVehicleId] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState(
    selectedCountry.cashAllowed
      ? `Cash (${selectedCountry.currencyCode})`
      : selectedCountry.paymentGateways[0] || 'Visa/Mastercard'
  );
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<PromoCampaign | null>(null);
  const [rewards, setRewards] = useState<RewardsSummary | null>(null);
  const [pointsToRedeem, setPointsToRedeem] = useState<number>(0);

  const [pickupQuery, setPickupQuery] = useState('');
  const [dropoffQuery, setDropoffQuery] = useState('');
  const [activeSearchField, setActiveSearchField] = useState<'pickup' | 'dropoff' | null>(null);

  const [pickup, setPickup] = useState<{ address: string; lat: number; lng: number }>({
    address: `${selectedCity.name} Central`,
    lat: selectedCity.centerLat,
    lng: selectedCity.centerLng,
  });
  const [dropoff, setDropoff] = useState<{ address: string; lat: number; lng: number } | null>(null);
  const [destinationConfirmed, setDestinationConfirmed] = useState(false);
  const [mapPinTarget, setMapPinTarget] = useState<'dropoff' | 'pickup'>('dropoff');
  const [pendingMapSpot, setPendingMapSpot] = useState<{
    target: 'dropoff' | 'pickup';
    lat: number;
    lng: number;
    address: string;
    nearbySpots: MapNearbySpot[];
    loading: boolean;
    source?: string;
  } | null>(null);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const mapPickSeqRef = useRef(0);
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);

  const [myRides, setMyRides] = useState<RideRecord[]>([]);
  const [activeRide, setActiveRide] = useState<RideRecord | null>(null);
  const [receiptRide, setReceiptRide] = useState<RideRecord | null>(null);
  const [messages, setMessages] = useState<RideMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [showChat, setShowChat] = useState(false);
  const [showCallModal, setShowCallModal] = useState(false);
  const [callMuted, setCallMuted] = useState(false);
  const [ratingVal, setRatingVal] = useState(5);
  const [tipUsd, setTipUsd] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [cancellationConfirmation, setCancellationConfirmation] = useState<string | null>(null);
  const [cancellationError, setCancellationError] = useState<string | null>(null);
  const cancellationNoticeRef = useRef<HTMLDivElement | null>(null);
  const [lastPaymentReceipt, setLastPaymentReceipt] = useState<{
    transactionRef: string;
    paymentMethod: string;
    totalPaidUsd: number;
    driverEarningsUsd: number;
    paidAt: string;
    rideCode: string;
  } | null>(null);
  const [offlineWarning, setOfflineWarning] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'active' | 'denied'>('idle');
  const manualPickupSetRef = useRef(false);
  const wasSimulationActiveRef = useRef(false);
  const [passengerPhone, setPassengerPhone] = useState(profile?.phone || '');

  useEffect(() => {
    if (!cancellationConfirmation && !cancellationError) return;
    cancellationNoticeRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, [cancellationConfirmation, cancellationError]);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneSavedMsg, setPhoneSavedMsg] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const [showMapSettings, setShowMapSettings] = useState(false);
  const [settingsCountryCode, setSettingsCountryCode] = useState(selectedCountry.code);
  const [settingsCityId, setSettingsCityId] = useState(selectedCity.id);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);

  const settingsCities = useMemo(
    () => cities.filter((city) => city.countryCode === settingsCountryCode && city.isActive),
    [cities, settingsCountryCode]
  );

  useEffect(() => {
    if (showMapSettings) {
      setSettingsCountryCode(selectedCountry.code);
      setSettingsCityId(selectedCity.id);
      setSettingsError(null);
    }
  }, [showMapSettings, selectedCountry.code, selectedCity.id]);

  // Linked Card / ANZ Pacific + Passenger Profile Readiness Gate
  const [passengerCompliance, setPassengerCompliance] = useState<PassengerComplianceStatus | null>(null);
  const [complianceLoaded, setComplianceLoaded] = useState(false);
  const [savedPaymentMethods, setSavedPaymentMethods] = useState<PassengerPaymentMethodRecord[]>([]);
  const [selectedLinkedPaymentId, setSelectedLinkedPaymentId] = useState<number | null>(null);
  const [selectedPaymentMode, setSelectedPaymentMode] = useState<
    'card' | 'cash' | 'development_test_ledger'
  >(
    selectedCountry.cashAllowed ? 'cash' : 'card'
  );
  const [developmentPaymentAvailable, setDevelopmentPaymentAvailable] = useState(false);
  const [cardPaymentsAvailable, setCardPaymentsAvailable] = useState(false);
  const [bookingTipUsd, setBookingTipUsd] = useState<number>(0);
  const [showLinkPaymentModal, setShowLinkPaymentModal] = useState(false);

  // Minor / Young Passenger Accompaniment Safety Policy & Direct Emergency Help (192)
  const [adultAccompaniedConfirmed, setAdultAccompaniedConfirmed] = useState(false);
  const [minorPolicyError, setMinorPolicyError] = useState<string | null>(null);
  const minorPolicyRef = useRef<HTMLDivElement | null>(null);

  const emergencyDialNumber =
    selectedCountry.code === 'KI' ? '192' : selectedCountry.emergencyNumber || '192';

  const countryFormat = useMemo(
    () => getCountryFormatSpec(selectedCountry.code),
    [selectedCountry.code]
  );

  useEffect(() => {
    if (OFFLINE_SYNTHETIC && profile?.phone) {
      setPassengerPhone(formatPhoneForCountry(profile.phone, selectedCountry.code));
    } else if (profile?.phone && !passengerPhone) {
      setPassengerPhone(formatPhoneForCountry(profile.phone, selectedCountry.code));
    }
  }, [profile?.phone, selectedCountry.code, passengerPhone]);

  useEffect(() => {
    setPhoneError(null);
    if (passengerPhone.trim()) {
      setPassengerPhone((prev) => formatPhoneForCountry(prev, selectedCountry.code));
    }
  }, [selectedCountry.code]);

  // Sync pickup default when city changes (unless user explicitly pinned/selected GPS)
  useEffect(() => {
    if (!manualPickupSetRef.current) {
      setPickup({
        address: `${selectedCity.name} Central`,
        lat: selectedCity.centerLat,
        lng: selectedCity.centerLng,
      });
      setPickupQuery(`${selectedCity.name} Central`);
    }
    setDropoff(null);
    setDropoffQuery('');
    setRouteMetrics(null);
  }, [selectedCity.id, selectedCity.name, selectedCity.centerLat, selectedCity.centerLng]);

  // Keep passenger pickup and nearby-driver reference aligned with the selected test GPS source.
  useEffect(() => {
    if (developmentSimulation) {
      wasSimulationActiveRef.current = true;
      if (!simulatedLocation) {
        setGpsStatus('denied');
        setUserLocation(null);
        manualPickupSetRef.current = false;
        setPickup({
          address: `${selectedCity.name} Central`,
          lat: selectedCity.centerLat,
          lng: selectedCity.centerLng,
        });
        setPickupQuery(`${selectedCity.name} Central`);
        return;
      }
      const { lat, lng } = simulatedLocation;
      const addr = OFFLINE_SYNTHETIC
        ? `${selectedCity.name} Synthetic GPS`
        : `Simulated Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
      manualPickupSetRef.current = true;
      setUserLocation({ lat, lng });
      setGpsStatus('active');
      setPickup({ address: addr, lat, lng });
      setPickupQuery(addr);
      return;
    }
    if (wasSimulationActiveRef.current) {
      wasSimulationActiveRef.current = false;
      manualPickupSetRef.current = false;
    }
    setGpsStatus('idle');
    setUserLocation(null);
  }, [
    developmentSimulation,
    simulatedLocation?.lat,
    simulatedLocation?.lng,
    selectedCity.name,
    selectedCity.centerLat,
    selectedCity.centerLng,
  ]);

  useEffect(() => {
    if (initialPointsToRedeem) {
      setPointsToRedeem(initialPointsToRedeem.points);
      setPanelTab('book');
      setFeedbackMsg(
        `Applied ${initialPointsToRedeem.points} Tarawa Ride Rewards points (−$${initialPointsToRedeem.usdValue.toFixed(
          2
        )} USD) to your next ride.`
      );
      onConsumeInitialPoints?.();
    }
  }, [initialPointsToRedeem, onConsumeInitialPoints]);

  // Keep Cash label synced with currency when switching country without clobbering linked cards or Cash (AUD)
  useEffect(() => {
    if (selectedPaymentMode === 'cash' && selectedCountry.cashAllowed) {
      setPaymentMethod(`Cash (${selectedCountry.currencyCode})`);
    } else if (!selectedCountry.cashAllowed && selectedPaymentMode === 'cash') {
      setSelectedPaymentMode('card');
    }
  }, [selectedCountry.cashAllowed, selectedCountry.currencyCode, selectedPaymentMode]);

  const enableGooglePlaces = mapProvider === 'google' && !lowBandwidth && hasGoogleKey;
  const activeQuery = activeSearchField === 'pickup' ? pickupQuery : activeSearchField === 'dropoff' ? dropoffQuery : '';
  const { suggestions, resolveSuggestion, clearSuggestions } = useGlobalPlaceSearch(
    activeQuery,
    selectedCountry.code,
    enableGooglePlaces
  );

  // Load user's rides when authenticated
  const loadMyRides = useCallback(async () => {
    if (!firebaseUser) {
      setMyRides([]);
      setActiveRide(null);
      return;
    }
    try {
      const res = await authFetch('/api/passenger/rides');
      if (res.ok) {
        const data = await res.json();
        const list: RideRecord[] = data.rides || [];
        setMyRides(list);
        const live = list.find((r) => ['requested', 'accepted', 'arriving', 'in_progress'].includes(r.status));
        setActiveRide(live || null);
      }
    } catch {
      // Retain existing state if intermittent network failure
    }
  }, [firebaseUser, authFetch]);

  const loadSavedPaymentMethods = useCallback(async () => {
    if (!firebaseUser) {
      setSavedPaymentMethods([]);
      setSelectedLinkedPaymentId(null);
      setPassengerCompliance(null);
      setDevelopmentPaymentAvailable(false);
      setCardPaymentsAvailable(false);
      setComplianceLoaded(true);
      return;
    }
    try {
      const [res, paymentConfigResponse] = await Promise.all([
        authFetch('/api/passenger/readiness'),
        authFetch('/api/payments/config'),
      ]);
      let config: {
        developmentLedgerAvailable?: boolean;
        cardPaymentsAvailable?: boolean;
      } = {};
      if (paymentConfigResponse.ok) {
        config = await paymentConfigResponse.json();
      }
      const developmentAvailable = isDevelopmentTestPaymentVisible(
        Boolean(firebaseUser),
        config.developmentLedgerAvailable === true
      );
      const cardsAvailable = config.cardPaymentsAvailable === true;
      setDevelopmentPaymentAvailable(developmentAvailable);
      setCardPaymentsAvailable(cardsAvailable);

      if (res.ok) {
        const data = await res.json();
        const methods: PassengerPaymentMethodRecord[] = data.paymentMethods || [];
        const list = cardsAvailable ? methods : [];
        setPassengerCompliance(data.compliance || null);
        setSavedPaymentMethods(list);
        const def = list.find((m) => m.isDefault) || list[0];
        if (def) {
          setSelectedLinkedPaymentId((prev) =>
            prev && list.some((item) => item.id === prev) ? prev : def.id
          );
          setSelectedPaymentMode((prev) =>
            prev === 'development_test_ledger' && developmentAvailable
              ? 'development_test_ledger'
              : prev === 'cash' && selectedCountry.cashAllowed
                ? 'cash'
                : 'card'
          );
          setPaymentMethod(`${def.cardBrand} •••• ${def.last4}`);
        } else {
          setSelectedLinkedPaymentId(null);
          if (selectedCountry.cashAllowed) {
            setSelectedPaymentMode('cash');
            setPaymentMethod(`Cash (${selectedCountry.currencyCode})`);
          }
        }
      }
    } catch {
      setDevelopmentPaymentAvailable(false);
      setCardPaymentsAvailable(false);
      // Retain cached list
    } finally {
      setComplianceLoaded(true);
    }
  }, [firebaseUser, authFetch, selectedCountry.cashAllowed, selectedCountry.currencyCode]);

  const loadRewards = useCallback(async () => {
    if (!firebaseUser) {
      setRewards(null);
      setPointsToRedeem(0);
      return;
    }
    try {
      const res = await authFetch('/api/passenger/rewards');
      if (res.ok) {
        const data: RewardsSummary = await res.json();
        setRewards(data);
        setPointsToRedeem((prev) => Math.min(prev, data.balance));
      }
    } catch {
      // Retain cached rewards summary
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    loadMyRides();
    loadSavedPaymentMethods();
    loadRewards();
  }, [loadMyRides, loadSavedPaymentMethods, loadRewards]);

  // Listen to WebSocket ride, live driver location, rewards, and chat updates
  useEffect(() => {
    if (!wsEvents) return;
    if (wsEvents.event === 'ws:reconnected') {
      void loadMyRides();
      void loadRewards();
    } else if (wsEvents.event === 'rewards:updated') {
      void loadRewards();
    } else if (wsEvents.event === 'ride:updated') {
      const updated = wsEvents.payload as RideRecord;
      setMyRides((prev) =>
        prev.map((r) =>
          r.id === updated.id ? { ...updated, pickupPin: updated.pickupPin ?? r.pickupPin } : r
        )
      );
      if (activeRide && activeRide.id === updated.id) {
        const merged: RideRecord = {
          ...updated,
          pickupPin: updated.pickupPin ?? activeRide.pickupPin,
        };
        setActiveRide(
          ['completed', 'cancelled'].includes(merged.status) ? null : merged
        );
        if (merged.status === 'completed') {
          setReceiptRide(merged);
          void loadRewards();
        }
      }
    } else if (wsEvents.event === 'driver:location') {
      const loc = wsEvents.payload as {
        uid?: string;
        lat?: number;
        lng?: number;
        currentLat?: number;
        currentLng?: number;
        heading?: number;
      };
      const nextLat = loc.currentLat ?? loc.lat;
      const nextLng = loc.currentLng ?? loc.lng;
      if (activeRide && activeRide.driverUid && loc.uid === activeRide.driverUid && nextLat != null && nextLng != null) {
        setActiveRide((prev) =>
          prev
            ? {
                ...prev,
                driverLat: nextLat,
                driverLng: nextLng,
                driverHeading: loc.heading ?? prev.driverHeading ?? 0,
              }
            : prev
        );
      }
    } else if (wsEvents.event === 'chat:message') {
      const msg = wsEvents.payload as RideMessage;
      if (activeRide && msg.rideId === activeRide.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    }
  }, [wsEvents, activeRide, loadRewards, loadMyRides]);

  // Lightweight fallback sync every 8s while waiting on or riding an active trip (handles 3G WS drops)
  useEffect(() => {
    if (!activeRide || !firebaseUser) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void loadMyRides();
      }
    }, 8000);
    return () => window.clearInterval(interval);
  }, [activeRide?.id, firebaseUser, loadMyRides]);

  useEffect(() => {
    if (!activeRide || !firebaseUser) return;
    authFetch(`/api/rides/${activeRide.id}/messages`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.messages) setMessages(d.messages);
      })
      .catch(() => {});
  }, [activeRide?.id, firebaseUser, authFetch]);

  const handleUseGps = () => {
    if (developmentSimulation) {
      if (!simulatedLocation) {
        setFeedbackMsg('Enter valid simulated latitude and longitude coordinates.');
        return;
      }
      const { lat, lng } = simulatedLocation;
      const addr = OFFLINE_SYNTHETIC
        ? `${selectedCity.name} Synthetic GPS`
        : `Simulated Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
      manualPickupSetRef.current = true;
      setUserLocation({ lat, lng });
      setGpsStatus('active');
      setPickup({ address: addr, lat, lng });
      setPickupQuery(addr);
      setFeedbackMsg('Passenger pickup is using the simulated GPS location.');
      return;
    }
    if (!navigator.geolocation) {
      setFeedbackMsg('GPS is unavailable in this browser; click the map to pin pickup.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lng = Math.round(pos.coords.longitude * 100000) / 100000;
        const addr = `Current GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        manualPickupSetRef.current = true;
        setUserLocation({ lat, lng });
        setGpsStatus('active');
        setPickup({ address: addr, lat, lng });
        setPickupQuery(addr);
        setFeedbackMsg(null);
      },
      () => {
        setGpsStatus('denied');
        setFeedbackMsg('Location permission declined. Tap the map or search an address.');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const refreshSettingsLocation = () => {
    if (OFFLINE_SYNTHETIC) {
      setUserLocation({ lat: selectedCity.centerLat, lng: selectedCity.centerLng });
      setGpsStatus('active');
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus('denied');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
        setGpsStatus('active');
      },
      () => setGpsStatus('denied'),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 8_000 }
    );
  };

  const saveMapSettings = async () => {
    setSettingsSaving(true);
    setSettingsError(null);
    try {
      await onSaveOperatingArea(settingsCountryCode, settingsCityId);
      setShowMapSettings(false);
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : 'Unable to save map settings.');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleSelectSuggestion = async (item: (typeof suggestions)[number]) => {
    const resolved = await resolveSuggestion(item);
    if (!resolved) return;
    if (activeSearchField === 'pickup') {
      manualPickupSetRef.current = true;
      setPickup(resolved);
      setPickupQuery(resolved.address);
    } else {
      setDropoff(resolved);
      setDropoffQuery(resolved.address);
      setDestinationConfirmed(true);
      setPendingMapSpot(null);
    }
    setActiveSearchField(null);
  };

  const getLocalNearbySpots = useCallback(
    (lat: number, lng: number): MapNearbySpot[] =>
      (OFFLINE_SYNTHETIC ? [...OFFLINE_GAZETTEER, ...OFFLINE_SYNTHETIC_PLACES] : OFFLINE_GAZETTEER)
        .filter((place) => place.countryCode === selectedCountry.code).map((place) => ({
        id: place.id,
        name: place.name,
        address: `${place.name}, ${place.city}`,
        lat: place.lat,
        lng: place.lng,
        distanceKm: Math.round(haversineKm(lat, lng, place.lat, place.lng) * 100) / 100,
      }))
        .filter((p) => p.distanceKm <= 8)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, 4),
    [selectedCountry.code]
  );

  const handleMapPick = useCallback(
    async (lat: number, lng: number) => {
      if (activeRide) return;
      const target: 'dropoff' | 'pickup' =
        activeSearchField === 'pickup' || mapPinTarget === 'pickup' ? 'pickup' : 'dropoff';
      const seq = ++mapPickSeqRef.current;
      const localNearby = getLocalNearbySpots(lat, lng);
      const closestLocal = localNearby[0];
      const instantLabel =
        closestLocal && (closestLocal.distanceKm ?? 99) <= 0.35
          ? `${closestLocal.name} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
          : closestLocal && (closestLocal.distanceKm ?? 99) <= 4.0
            ? `Near ${closestLocal.name} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
            : `Pinned Spot (${lat.toFixed(4)}, ${lng.toFixed(4)})`;

      if (target === 'dropoff') {
        setDestinationConfirmed(false);
      }

      setPendingMapSpot({
        target,
        lat,
        lng,
        address: instantLabel,
        nearbySpots: localNearby,
        loading: Boolean(firebaseUser && navigator.onLine),
      });
      clearSuggestions();
      setActiveSearchField(null);

      if (!firebaseUser || !navigator.onLine) return;

      try {
        const res = await authFetch(
          `/api/maps/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&countryCode=${encodeURIComponent(selectedCountry.code)}`
        );
        if (!res.ok || seq !== mapPickSeqRef.current) return;
        const data = await res.json();
        if (data.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setPendingMapSpot((prev) => {
          if (!prev || seq !== mapPickSeqRef.current) return prev;
          return {
            ...prev,
            address: data.exactAddress || prev.address,
            nearbySpots:
              Array.isArray(data.nearbySpots) && data.nearbySpots.length > 0
                ? data.nearbySpots
                : prev.nearbySpots,
            loading: false,
            source: data.source,
          };
        });
      } catch {
        if (seq === mapPickSeqRef.current) {
          setPendingMapSpot((prev) => (prev ? { ...prev, loading: false } : prev));
        }
      }
    },
    [activeRide, activeSearchField, mapPinTarget, getLocalNearbySpots, clearSuggestions, firebaseUser, authFetch, selectedCountry.code]
  );

  const handleSnapPendingToNearby = useCallback(
    (spot: MapNearbySpot) => {
      const target = pendingMapSpot?.target || mapPinTarget;
      if (target === 'dropoff') {
        setDestinationConfirmed(false);
      }
      setPendingMapSpot({
        target,
        lat: spot.lat,
        lng: spot.lng,
        address: spot.address,
        nearbySpots: getLocalNearbySpots(spot.lat, spot.lng),
        loading: false,
        source: 'nearby_landmark',
      });
    },
    [pendingMapSpot?.target, mapPinTarget, getLocalNearbySpots]
  );

  const handleConfirmPendingSpot = useCallback(() => {
    if (!pendingMapSpot) return;
    const cleanAddress =
      pendingMapSpot.address.trim() ||
      `Pinned Spot (${pendingMapSpot.lat.toFixed(4)}, ${pendingMapSpot.lng.toFixed(4)})`;

    if (pendingMapSpot.target === 'pickup') {
      manualPickupSetRef.current = true;
      setPickup({
        address: cleanAddress,
        lat: pendingMapSpot.lat,
        lng: pendingMapSpot.lng,
      });
      setPickupQuery(cleanAddress);
      setMapPinTarget('dropoff');
      setFeedbackMsg(`Pickup spot confirmed: ${cleanAddress}`);
    } else {
      setDropoff({
        address: cleanAddress,
        lat: pendingMapSpot.lat,
        lng: pendingMapSpot.lng,
      });
      setDropoffQuery(cleanAddress);
      setDestinationConfirmed(true);
      setFeedbackMsg(
        `Destination confirmed: ${cleanAddress}. Ready to book — your driver will see both pickup and drop-off points.`
      );
    }
    setPendingMapSpot(null);
  }, [pendingMapSpot]);

  const countryDriverVehicles = useMemo(
    () =>
      driverVehicles.filter(
        (vehicle) =>
          vehicle.countryCode === selectedCountry.code && vehicle.cityId === selectedCity.id
      ),
    [driverVehicles, selectedCountry.code, selectedCity.id]
  );

  useEffect(() => {
    if (countryDriverVehicles.length === 0) return;
    const current = countryDriverVehicles.find((v) => v.driverId === selectedDriverVehicleId);
    if (!current) {
      const first = countryDriverVehicles[0];
      setSelectedDriverVehicleId(first.driverId);
      setSelectedCategorySlug(first.vehicleCategorySlug || 'economy');
    }
  }, [countryDriverVehicles, selectedDriverVehicleId]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.slug === selectedCategorySlug) || categories[0],
    [categories, selectedCategorySlug]
  );

  const effectiveDistanceKm = useMemo(() => {
    if (routeMetrics) return routeMetrics.distanceKm;
    if (dropoff) return haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);
    return 6.4;
  }, [routeMetrics, pickup, dropoff]);

  const effectiveDurationMin = useMemo(() => {
    if (routeMetrics) return routeMetrics.durationMin;
    return Math.max(6, Math.round((effectiveDistanceKm / 34) * 60));
  }, [routeMetrics, effectiveDistanceKm]);

  const effectiveRewardDiscountUsd = useMemo(() => {
    const balance = rewards?.balance ?? 0;
    const clampedPts = Math.max(0, Math.min(pointsToRedeem, balance));
    return Math.round((clampedPts / 100) * 100) / 100;
  }, [pointsToRedeem, rewards?.balance]);

  const estimateForCategory = useCallback(
    (cat: VehicleCategory) => {
      // Score commission rules identically to server resolvePricingRule so displayed & billed fares match
      let matchedRule: CommissionRule | null = null;
      let bestScore = -1;
      for (const r of commissionRules) {
        if (r.countryCode && r.countryCode !== selectedCountry.code) continue;
        if (r.cityId && r.cityId !== selectedCity.id) continue;
        if (r.vehicleCategorySlug && r.vehicleCategorySlug !== cat.slug) continue;
        if (r.serviceType && r.serviceType !== serviceType) continue;
        const score =
          (r.countryCode ? 4 : 0) +
          (r.cityId ? 8 : 0) +
          (r.vehicleCategorySlug ? 2 : 0) +
          (r.serviceType === serviceType ? 1 : 0);
        if (score > bestScore) {
          bestScore = score;
          matchedRule = r;
        }
      }
      return calculateFareBreakdown({
        distanceKm: effectiveDistanceKm,
        durationMin: effectiveDurationMin,
        rule: {
          baseFareUsd: cat.baseFareUsd,
          perKmUsd: cat.perKmUsd,
          perMinUsd: cat.perMinUsd,
          bookingFeeUsd: matchedRule?.bookingFeeUsd ?? cat.bookingFeeUsd,
          serviceFeePct: matchedRule?.serviceFeePct ?? cat.serviceFeePct,
          commissionPct: matchedRule?.commissionPct ?? cat.commissionPct,
          minFareUsd: matchedRule?.minFareUsd ?? 1.95,
          surgeMultiplier: selectedCity.surgeMultiplier,
        },
        promoDiscountPct: appliedPromo?.discountPct || 0,
        promoMaxDiscountUsd: appliedPromo?.maxDiscountUsd || 15,
        rewardDiscountUsd: effectiveRewardDiscountUsd,
        paymentMethod,
      });
    },
    [
      commissionRules,
      selectedCountry.code,
      serviceType,
      effectiveDistanceKm,
      effectiveDurationMin,
      selectedCity.surgeMultiplier,
      appliedPromo,
      effectiveRewardDiscountUsd,
      paymentMethod,
    ]
  );

  const selectedEstimate = selectedCategory ? estimateForCategory(selectedCategory) : null;
  const estimatedPointsToEarn = useMemo(() => {
    if (!selectedEstimate) return 0;
    const mult = rewards?.multiplier ?? 1.0;
    return Math.max(10, Math.round(selectedEstimate.grossFareUsd * 10 * mult));
  }, [selectedEstimate, rewards?.multiplier]);

  const handleApplyPromo = () => {
    const code = promoCodeInput.trim().toUpperCase();
    const match = promos.find(
      (p) => p.code === code && (!p.countryCode || p.countryCode === selectedCountry.code)
    );
    if (!match) {
      setFeedbackMsg('Promo code not valid for this region.');
      setAppliedPromo(null);
      return;
    }
    setAppliedPromo(match);
    setFeedbackMsg(`Applied ${match.code} (${match.discountPct}% off up to $${match.maxDiscountUsd}).`);
  };

  const handlePhoneInputChange = (val: string) => {
    const formatted = formatPhoneForCountry(val, selectedCountry.code);
    setPassengerPhone(formatted);
    setPhoneSavedMsg(null);
    if (phoneError) {
      const check = validatePhoneForCountry(formatted, selectedCountry.code);
      if (check.valid) {
        setPhoneError(null);
      } else {
        setPhoneError(check.error || 'Enter a valid phone number.');
      }
    }
  };

  const handleSavePassengerPhone = async () => {
    const check = validatePhoneForCountry(passengerPhone, selectedCountry.code);
    if (!check.valid) {
      setPhoneError(check.error || `Please enter a valid ${selectedCountry.name} phone number.`);
      phoneInputRef.current?.focus();
      return false;
    }
    setPassengerPhone(check.formatted);
    setPhoneError(null);
    if (firebaseUser) {
      const res = await authFetch('/api/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          countryCode: selectedCountry.code,
          phone: check.formatted,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        setPhoneError(err.error || 'Please enter a valid phone number.');
        return false;
      }
      setPhoneSavedMsg(`Saved ${check.formatted} for ${selectedCountry.name}.`);
    }
    return true;
  };

  const handleBookRide = async () => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const phoneCheck = validatePhoneForCountry(passengerPhone, selectedCountry.code);
    if (!phoneCheck.valid) {
      const msg = phoneCheck.error || `Please enter a valid ${selectedCountry.name} phone number.`;
      setPhoneError(msg);
      setFeedbackMsg(msg);
      phoneInputRef.current?.focus();
      return;
    }
    setPassengerPhone(phoneCheck.formatted);
    setPhoneError(null);

    if (pendingMapSpot && pendingMapSpot.target === 'dropoff') {
      setFeedbackMsg(
        'Please confirm your pinned destination on the map ("Confirm This Destination") before requesting a ride.'
      );
      mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (!dropoff || !destinationConfirmed) {
      setFeedbackMsg('Tap the destination spot on the touchable map and confirm it first.');
      mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (developmentSimulation && !simulatedLocation) {
      setFeedbackMsg('Enter valid simulated latitude and longitude coordinates before booking.');
      return;
    }
    if (!adultAccompaniedConfirmed) {
      const msg =
        'Safety rule: Minor or young passengers are NOT permitted to ride alone and must be accompanied by an adult (18+). Confirm the safety checkbox to continue.';
      setMinorPolicyError(msg);
      setFeedbackMsg(msg);
      minorPolicyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setMinorPolicyError(null);
    if (!navigator.onLine && !OFFLINE_SYNTHETIC) {
      setOfflineWarning(true);
      setFeedbackMsg(
        'You appear to be offline. Reconnect to mobile data or Wi-Fi and tap Request Ride again to dispatch a live driver.'
      );
      return;
    }
    setOfflineWarning(false);

    setBookingBusy(true);
    setFeedbackMsg(null);
    try {
      const developmentOptionVisible = isDevelopmentTestPaymentVisible(
        Boolean(firebaseUser),
        developmentPaymentAvailable
      );
      const useSyntheticPayment = OFFLINE_SYNTHETIC;
      const useCashPayment = selectedPaymentMode === 'cash' && selectedCountry.cashAllowed;
      const useDevelopmentTestPayment =
        selectedPaymentMode === 'development_test_ledger' && developmentOptionVisible;
      const selectedSavedCard = useCashPayment || useDevelopmentTestPayment
        ? null
        : savedPaymentMethods.find((m) => m.id === selectedLinkedPaymentId) ||
          savedPaymentMethods.find((m) => m.isDefault) ||
          savedPaymentMethods[0] ||
          null;

      if (!useSyntheticPayment && !useCashPayment && !useDevelopmentTestPayment && !selectedSavedCard) {
        setFeedbackMsg(
          getPaymentMethodRequiredMessage(
            selectedCountry.currencyCode,
            selectedCountry.cashAllowed,
            developmentOptionVisible,
            cardPaymentsAvailable
          )
        );
        if (cardPaymentsAvailable) setShowLinkPaymentModal(true);
        setBookingBusy(false);
        return;
      }

      const effectivePaymentMethod = useSyntheticPayment
        ? 'Synthetic Test Payment'
        : useCashPayment
        ? `Cash (${selectedCountry.currencyCode})`
        : useDevelopmentTestPayment
          ? 'Development Test Payment'
        : `${selectedSavedCard!.cardBrand} •••• ${selectedSavedCard!.last4}`;

      // Single fast request: validates phone, processes instant fare payment (or confirms Cash AUD), and dispatches ride without delay
      const res = await authFetch('/api/rides', {
        method: 'POST',
        body: JSON.stringify({
          countryCode: selectedCountry.code,
          cityId: selectedCity.id,
          serviceType,
          vehicleCategorySlug: selectedCategorySlug,
          pickupAddress: pickup.address,
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
          dropoffAddress: dropoff.address,
          dropoffLat: dropoff.lat,
          dropoffLng: dropoff.lng,
          distanceKm: effectiveDistanceKm,
          durationMin: effectiveDurationMin,
          paymentMethod: useSyntheticPayment
            ? 'Synthetic Test Payment'
            : useDevelopmentTestPayment
            ? 'development_test_ledger'
            : useCashPayment
              ? 'Cash'
              : effectivePaymentMethod,
          linkedPaymentId: selectedSavedCard ? selectedSavedCard.id : undefined,
          passengerPhone: phoneCheck.formatted,
          tipUsd: bookingTipUsd,
          promoCode: appliedPromo?.code || '',
          pointsToRedeem: Math.min(pointsToRedeem, rewards?.balance ?? 0),
          scheduledFor: serviceType === 'scheduled' && scheduledAt ? scheduledAt : undefined,
          adultAccompaniedConfirmed: true,
          ...(developmentSimulation ? { developmentSimulation: true } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data.compliance) {
          setPassengerCompliance(data.compliance);
        }
        setFeedbackMsg(data.error || 'Could not complete booking.');
      } else {
        setActiveRide(data.ride);
        setMyRides((prev) => [data.ride, ...prev]);
        if (data.paymentReceipt) {
          setLastPaymentReceipt({
            ...data.paymentReceipt,
            rideCode: data.ride.rideCode,
          });
        }
        setBookingTipUsd(0);
        setPointsToRedeem(0);
        setAdultAccompaniedConfirmed(false);
        setMinorPolicyError(null);
        setFeedbackMsg(
          useSyntheticPayment
            ? 'Synthetic ride requested. No real payment was made; any displayed earnings are not payable.'
            : useDevelopmentTestPayment
            ? 'Development Test Payment — No Real Money. Payment and driver earnings are simulated; no money moves and no driver wallet credit is created.'
            : useCashPayment
              ? `Ride booked with Cash (${selectedCountry.currencyCode}). Pay your driver directly upon arrival — platform commission settles automatically.`
              : `Payment confirmed by ${effectivePaymentMethod} (${data.paymentReceipt?.transactionRef || `PAY-${data.ride.rideCode}`}).`
        );
        void loadRewards();
      }
    } catch {
      setFeedbackMsg('Network issue while booking. Please retry.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleSetDefaultPayment = async (id: number) => {
    const res = await authFetch(`/api/passenger/payment-methods/${id}/default`, { method: 'PATCH' });
    if (res.ok) {
      await loadSavedPaymentMethods();
      setSelectedLinkedPaymentId(id);
    }
  };

  const handleRemovePayment = async (id: number) => {
    try {
      const res = await authFetch(`/api/passenger/payment-methods/${id}`, { method: 'DELETE' });
      if (res.ok) {
        if (selectedLinkedPaymentId === id) {
          setSelectedLinkedPaymentId(null);
        }
        await loadSavedPaymentMethods();
      } else {
        const err = await res.json().catch(() => ({}));
        setFeedbackMsg(err.error || 'Could not remove payment method.');
      }
    } catch {
      setFeedbackMsg('Network issue removing payment method. Please retry.');
    }
  };

  const handleCancelRide = async (rideId: number) => {
    setCancellationConfirmation(null);
    setCancellationError(null);
    try {
      const res = await authFetch(`/api/rides/${rideId}/cancel`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ride) {
        setActiveRide(null);
        setMyRides((prev) => prev.map((r) => (r.id === rideId ? data.ride : r)));
        setFeedbackMsg(null);
        setCancellationError(null);
        setCancellationConfirmation(
          `Ride ${data.ride.rideCode} was cancelled and saved to synthetic Activity.`
        );
        void loadRewards();
      } else {
        setFeedbackMsg(null);
        setCancellationConfirmation(null);
        setCancellationError(data.error || 'Unable to cancel this ride right now.');
      }
    } catch {
      setFeedbackMsg(null);
      setCancellationConfirmation(null);
      setCancellationError('Network issue while cancelling ride. Please try again.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRide || !chatInput.trim()) return;
    const body = chatInput.trim();
    setChatInput('');
    try {
      const res = await authFetch(`/api/rides/${activeRide.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, senderRole: 'passenger' }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
      } else {
        const err = await res.json().catch(() => ({}));
        setChatInput(body);
        setFeedbackMsg(err.error || 'Message could not be sent.');
      }
    } catch {
      setChatInput(body);
      setFeedbackMsg('Network issue sending message. Please try again.');
    }
  };

  const handleTriggerSos = async () => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const res = await authFetch('/api/safety/incidents', {
      method: 'POST',
      body: JSON.stringify({
        rideId: activeRide?.id,
        countryCode: selectedCountry.code,
        severity: 'critical',
        category: 'sos',
        description: `Emergency SOS triggered in ${selectedCity.name}, ${selectedCountry.name}. Local emergency: ${emergencyDialNumber}`,
        lat: userLocation?.lat ?? pickup.lat,
        lng: userLocation?.lng ?? pickup.lng,
        reporterRole: 'passenger',
      }),
    });
    if (res.ok) {
      setSosSent(true);
    }
  };

  const handleEmergencyHelpCall = () => {
    setFeedbackMsg(
      `Dialing Police / Emergency Help (${emergencyDialNumber}) now. If something feels wrong, exit safely in a public area.`
    );
    if (firebaseUser) {
      void authFetch('/api/safety/incidents', {
        method: 'POST',
        body: JSON.stringify({
          rideId: activeRide?.id,
          countryCode: selectedCountry.code,
          severity: 'critical',
          category: 'sos',
          description: `Passenger pressed immediate Emergency Help / Police (${emergencyDialNumber}) in ${selectedCity.name}, ${selectedCountry.name}.`,
          lat: userLocation?.lat ?? pickup.lat,
          lng: userLocation?.lng ?? pickup.lng,
          reporterRole: 'passenger',
        }),
      })
        .then((res) => {
          if (res.ok) setSosSent(true);
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (receiptRide) {
      setRatingVal(receiptRide.driverRating ?? 5);
      setTipUsd(0);
      setReviewText(receiptRide.reviewText || '');
      setRatingError(null);
    }
  }, [receiptRide?.id]);

  const handleSubmitRating = async () => {
    if (!receiptRide || ratingBusy) return;
    if (receiptRide.status !== 'completed' || receiptRide.driverRating != null) return;
    setRatingBusy(true);
    setRatingError(null);
    try {
      const res = await authFetch(`/api/rides/${receiptRide.id}/rate`, {
        method: 'POST',
        body: JSON.stringify({ rating: ratingVal, reviewText, tipUsd }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMyRides((prev) => prev.map((r) => (r.id === data.ride.id ? data.ride : r)));
        setReceiptRide(data.ride);
        setFeedbackMsg('Thank you! Your rating and tip have been recorded.');
      } else {
        setRatingError(data.error || 'Could not submit rating right now.');
      }
    } catch {
      setRatingError('Network issue submitting rating. Please retry.');
    } finally {
      setRatingBusy(false);
    }
  };

  const cityCountries = useMemo(
    () => cities.filter((c) => c.countryCode === selectedCountry.code),
    [cities, selectedCountry.code]
  );

  // Proximity-sorted drivers relative to passenger pickup / GPS location
  const nearbyDriversWithDistance = useMemo(() => {
    const refLat = userLocation?.lat ?? pickup.lat;
    const refLng = userLocation?.lng ?? pickup.lng;
    return onlineDrivers
      .map((d) => {
        const distKm = haversineKm(refLat, refLng, d.currentLat, d.currentLng);
        const etaMin = Math.max(2, Math.round((distKm / 32) * 60));
        return { driver: d, distKm, etaMin };
      })
      .filter(
        (item) =>
          item.driver.countryCode === selectedCountry.code &&
          item.driver.cityId === selectedCity.id
      )
      .sort((a, b) => a.distKm - b.distKm);
  }, [onlineDrivers, selectedCountry.code, selectedCity.id, userLocation, pickup.lat, pickup.lng]);

  const visibleDrivers = useMemo(
    () => nearbyDriversWithDistance.map((x) => x.driver),
    [nearbyDriversWithDistance]
  );

  const mapCenter = useMemo(
    () =>
      userLocation && !dropoff && !activeRide
        ? userLocation
        : { lat: selectedCity.centerLat, lng: selectedCity.centerLng },
    [userLocation, dropoff, activeRide, selectedCity.centerLat, selectedCity.centerLng]
  );

  // Active live assigned driver object & remaining route telemetry
  const assignedDriverLoc = useMemo(() => {
    if (!activeRide || !activeRide.driverUid) return null;
    const matchingOnline = onlineDrivers.find((d) => d.uid === activeRide.driverUid);
    const lat = activeRide.driverLat ?? matchingOnline?.currentLat;
    const lng = activeRide.driverLng ?? matchingOnline?.currentLng;
    if (lat == null || lng == null) return null;
    return {
      uid: activeRide.driverUid,
      name: activeRide.driverName || matchingOnline?.fullName || 'Driver',
      lat,
      lng,
      heading: activeRide.driverHeading ?? matchingOnline?.heading ?? 0,
      vehicleLabel:
        activeRide.driverVehicle ||
        (matchingOnline ? `${matchingOnline.vehicleMake} ${matchingOnline.vehicleModel}` : undefined),
    };
  }, [activeRide, onlineDrivers]);

  const liveTrackingMetrics = useMemo(() => {
    if (!activeRide || !assignedDriverLoc) return null;
    const targetLat =
      activeRide.status === 'in_progress' ? activeRide.dropoffLat : activeRide.pickupLat;
    const targetLng =
      activeRide.status === 'in_progress' ? activeRide.dropoffLng : activeRide.pickupLng;
    const remainingKm = haversineKm(assignedDriverLoc.lat, assignedDriverLoc.lng, targetLat, targetLng);
    const etaMin = Math.max(1, Math.round((remainingKm / 34) * 60));
    const totalTripKm = Math.max(0.5, activeRide.distanceKm || haversineKm(activeRide.pickupLat, activeRide.pickupLng, activeRide.dropoffLat, activeRide.dropoffLng));
    const progressPct =
      activeRide.status === 'in_progress'
        ? Math.min(96, Math.max(8, Math.round((1 - remainingKm / totalTripKm) * 100)))
        : activeRide.status === 'arriving'
        ? 100
        : 35;
    return { remainingKm, etaMin, progressPct };
  }, [activeRide, assignedDriverLoc]);

  const mapPickup = activeRide
    ? { address: activeRide.pickupAddress, lat: activeRide.pickupLat, lng: activeRide.pickupLng }
    : pickup;
  const mapDropoff = activeRide
    ? { address: activeRide.dropoffAddress, lat: activeRide.dropoffLat, lng: activeRide.dropoffLng }
    : dropoff;

  if (firebaseUser && !complianceLoaded) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-2">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          Checking Passenger Profile &amp; Payment Card...
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Confirming your contact details and linked card status.
        </p>
      </div>
    );
  }

  if (firebaseUser && passengerCompliance && !passengerCompliance.isReadyToRide && !activeRide) {
    return (
      <PassengerVerificationGate
        selectedCountry={selectedCountry}
        selectedCity={selectedCity}
        paymentMethods={savedPaymentMethods}
        compliance={passengerCompliance}
        onRefresh={loadSavedPaymentMethods}
      />
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-3 pb-5">
      <div
        ref={cancellationNoticeRef}
        className={
          cancellationError
            ? 'mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100'
            : cancellationConfirmation
              ? 'mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100'
              : 'sr-only'
        }
      >
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={cancellationConfirmation ? '' : 'sr-only'}
        >
          {cancellationConfirmation}
        </div>
        <div
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          className={cancellationError ? '' : 'sr-only'}
        >
          {cancellationError}
        </div>
      </div>
      {/* Compact Passenger Region & Emergency Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">Passenger Mode</span>
            <span aria-hidden="true"> · </span>
            <span>{selectedCountry.name}</span>
            <span aria-hidden="true"> · </span>
            <span>{selectedCity.name}</span>
            <span aria-hidden="true"> · </span>
            <span>{selectedCountry.currencyCode}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
              {visibleDrivers.length} drivers online
            </span>
          </p>

          {cityCountries.length > 1 && (
            <select
              aria-label="Select City"
              value={selectedCity.id}
              onChange={(e) => onSelectCity(Number(e.target.value))}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {cityCountries.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMapSettings(true)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            {lowBandwidth ? 'Low-Bandwidth On' : mapProvider === 'osm_offline' ? 'Offline Vector Map' : 'Map & Settings'}
          </button>

          <a
            href={`tel:${emergencyDialNumber}`}
            onClick={handleEmergencyHelpCall}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shadow-sm"
            aria-label={`Help and call police emergency ${emergencyDialNumber}`}
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Emergency {emergencyDialNumber}</span>
          </a>
        </div>
      </div>

      {showMapSettings && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="passenger-map-settings-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <header className="mb-5 flex items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-700">
              <div>
                <h2 id="passenger-map-settings-title" className="text-base font-bold text-slate-950 dark:text-white">Map &amp; Settings</h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{selectedCountry.name} · {selectedCity.name} · {selectedCountry.currencyCode}</p>
              </div>
              <button
                type="button"
                aria-label="Close map settings"
                onClick={() => setShowMapSettings(false)}
                className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="space-y-5">
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Service area</h3>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Country
                  <select
                    value={settingsCountryCode}
                    onChange={(event) => {
                      const nextCountry = event.target.value;
                      setSettingsCountryCode(nextCountry);
                      const firstCity = cities.find((city) => city.countryCode === nextCountry && city.isActive);
                      if (firstCity) setSettingsCityId(firstCity.id);
                    }}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {countries.filter((country) => country.isActive).map((country) => (
                      <option key={country.code} value={country.code}>{country.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Operating area
                  <select
                    value={settingsCityId}
                    onChange={(event) => setSettingsCityId(Number(event.target.value))}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {settingsCities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
                  </select>
                </label>
              </section>

              <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {OFFLINE_SYNTHETIC ? 'Synthetic location' : 'Device location'}
                  </h3>
                  <button type="button" onClick={refreshSettingsLocation} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                    {OFFLINE_SYNTHETIC ? 'Use Synthetic GPS' : 'Check GPS'}
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Permission: <span className="font-semibold">
                    {OFFLINE_SYNTHETIC
                      ? 'Device permission not requested; synthetic GPS only'
                      : gpsStatus === 'active' ? 'Granted' : gpsStatus === 'denied' ? 'Denied or unavailable' : 'Not checked'}
                  </span>
                </p>
                <p className="font-mono text-xs text-slate-600 dark:text-slate-300">
                  {OFFLINE_SYNTHETIC ? 'Synthetic position' : 'Current location'}: {userLocation ? `${userLocation.lat.toFixed(5)}, ${userLocation.lng.toFixed(5)}` : 'No location fix'}
                </p>
              </section>

              <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Map configuration</h3>
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed={mapProvider === 'google'} disabled={!hasGoogleKey} onClick={() => onToggleMapProvider('google')} className={`min-h-9 rounded-lg border px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${mapProvider === 'google' ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'}`}>
                    Google Maps
                  </button>
                  <button type="button" aria-pressed={mapProvider === 'osm_offline'} onClick={() => onToggleMapProvider('osm_offline')} className={`min-h-9 rounded-lg border px-3 text-xs font-semibold ${mapProvider === 'osm_offline' ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'}`}>
                    Offline map
                  </button>
                </div>
                <label className="flex min-h-9 items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={lowBandwidth} onChange={onToggleLowBandwidth} className="accent-teal-700" />
                  Low-bandwidth map mode
                </label>
              </section>

              {settingsError && <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-300">{settingsError}</p>}
              <footer className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-700">
                <button type="button" disabled={settingsSaving || settingsCities.length === 0} onClick={() => void saveMapSettings()} className="min-h-10 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60">
                  {settingsSaving ? 'Saving…' : 'Save settings'}
                </button>
              </footer>
            </div>
          </section>
        </div>
      )}

      {/* Main Two-Column Map-Centered Home Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Booking / Active Trip Panel */}
        <div className="lg:col-span-5 flex flex-col modern-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                {activeRide ? 'Live Active Trip' : 'Book a Ride'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {activeRide
                  ? `Tracking ${activeRide.rideCode}`
                  : `Set pickup & destination on the ${selectedCity.name} map`}
              </p>
            </div>
            {onNavigateToActivity && (
              <div className="flex items-center gap-3 text-xs font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigateToActivity('trips')}
                  className="text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 whitespace-nowrap cursor-pointer"
                >
                  Trips ({myRides.length})
                </button>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateToActivity('rewards')}
                  className="text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap cursor-pointer font-mono tabular-nums"
                >
                  {rewards ? `${rewards.balance} pts` : 'Rewards'}
                </button>
              </div>
            )}
          </div>

          <div className="p-5 flex-1 overflow-y-auto space-y-5">
            {feedbackMsg && (
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-800 flex items-center justify-between gap-2">
                <span>{feedbackMsg}</span>
                <button
                  type="button"
                  onClick={() => setFeedbackMsg(null)}
                  className="text-slate-500 hover:text-slate-900 font-medium"
                >
                  Dismiss
                </button>
              </div>
            )}

            {offlineWarning && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                No internet connection detected. Reconnect to mobile data or Wi-Fi to request a live ride.
              </div>
            )}

            {/* ACTIVE TRIP VIEW */}
            {panelTab === 'book' && activeRide && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500 font-mono">
                      {activeRide.rideCode} · {activeRide.status.replace('_', ' ').toUpperCase()}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      {activeRide.status === 'requested'
                        ? 'Finding nearby verified driver...'
                        : activeRide.status === 'accepted'
                        ? `${activeRide.driverName} is heading to pickup`
                        : activeRide.status === 'arriving'
                        ? `${activeRide.driverName} is arriving now`
                        : 'En route to destination'}
                    </h2>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {formatMoney(
                        activeRide.grossFareUsd,
                        selectedCountry.currencyCode,
                        selectedCountry.currencySymbol,
                        selectedCountry.exchangeRateToUsd
                      )}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {activeRide.distanceKm} km · {activeRide.durationMin} min
                    </p>
                  </div>
                </div>

                {/* Payment Confirmation / Cash on Arrival Strip */}
                {(() => {
                  const isCashTrip = activeRide.paymentMethod.toLowerCase().includes('cash');
                  const isSimulatedTrip = activeRide.paymentStatus === 'simulated';
                  return (
                    <div className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${isSimulatedTrip ? 'bg-amber-50 border-amber-300' : 'bg-emerald-50 border-emerald-200'}`}>
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className={`w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0 ${isSimulatedTrip ? 'bg-amber-600' : 'bg-emerald-600'}`}>
                          {isCashTrip ? <Banknote className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className={`text-xs font-bold ${isSimulatedTrip ? 'text-amber-950' : 'text-emerald-950'}`}>
                              {isCashTrip
                                ? 'Pay Cash on Arrival'
                                : isSimulatedTrip
                                  ? 'Development Test Payment · Simulated'
                                : activeRide.paymentStatus === 'captured'
                                  ? 'Fare Paid Instantly'
                                  : activeRide.paymentStatus === 'refunded'
                                    ? 'Fare Refunded'
                                    : 'Fare Payment Ready'}
                            </p>
                            <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${isSimulatedTrip ? 'text-amber-900 bg-amber-100 border border-amber-300' : 'text-emerald-800 bg-emerald-100 border border-emerald-200'}`}>
                              {lastPaymentReceipt && lastPaymentReceipt.rideCode === activeRide.rideCode
                                ? lastPaymentReceipt.transactionRef
                                : `PAY-${activeRide.rideCode}`}
                            </span>
                          </div>
                          <p className={`text-[11px] leading-snug ${isSimulatedTrip ? 'text-amber-950' : 'text-emerald-900'}`}>
                            {isCashTrip ? (
                              <span>
                                Selected <strong>{activeRide.paymentMethod}</strong> · Pay the shown fare directly to{' '}
                                <strong>{activeRide.driverName || 'your driver'}</strong> upon arrival.
                              </span>
                            ) : isSimulatedTrip ? (
                              <span>
                                No payment was made. Driver earnings shown for this test ride are simulated and are not payable.
                              </span>
                            ) : (
                              <>
                                Paid via <strong>{activeRide.paymentMethod}</strong> ·{' '}
                                {activeRide.driverName ? (
                                  <span>
                                    Settled straight to <strong>{activeRide.driverName}</strong>&apos;s
                                    earnings account (${activeRide.driverEarningsUsd.toFixed(2)} USD).
                                  </span>
                                ) : (
                                  <span>
                                    Ready for instant direct credit to your matched driver&apos;s earnings
                                    account.
                                  </span>
                                )}
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-xs font-extrabold font-mono tabular-nums ${isSimulatedTrip ? 'text-amber-950' : 'text-emerald-900'}`}>
                          {formatMoney(
                            activeRide.grossFareUsd + (activeRide.tipUsd || 0),
                            selectedCountry.currencyCode,
                            selectedCountry.currencySymbol,
                            selectedCountry.exchangeRateToUsd
                          )}
                        </p>
                        <p className={`text-[10px] font-mono ${isSimulatedTrip ? 'text-amber-800' : 'text-emerald-700'}`}>
                          {isCashTrip
                            ? 'CASH'
                            : isSimulatedTrip
                              ? 'SIMULATED · NOT PAID'
                              : activeRide.paymentStatus === 'captured'
                              ? 'PAID'
                              : activeRide.paymentStatus.toUpperCase()}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* 4-Digit Pickup Verification PIN Card */}
                {activeRide.pickupPin && (
                  <div
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                      activeRide.pinVerifiedAt || activeRide.status === 'in_progress'
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-teal-50 border-teal-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900">
                          {activeRide.pinVerifiedAt || activeRide.status === 'in_progress'
                            ? 'Pickup PIN Verified · Ride Unlocked'
                            : 'Your 4-Digit Ride Verification PIN'}
                        </p>
                        <p className="text-[11px] text-slate-600 leading-snug">
                          {activeRide.pinVerifiedAt || activeRide.status === 'in_progress'
                            ? 'Driver matched your passcode. Enjoy your trip to the destination.'
                            : 'Give this PIN to your driver at pickup so they can confirm your ride and start driving to the destination.'}
                        </p>
                      </div>
                    </div>
                    <div className="px-3 py-1.5 rounded-lg bg-slate-950 text-white font-mono text-lg font-extrabold tracking-[0.25em] shrink-0 tabular-nums shadow-sm">
                      {activeRide.pickupPin}
                    </div>
                  </div>
                )}

                {/* Live Route Tracking Card ("From" -> "Driver" -> "To") */}
                <div className="p-4 rounded-xl bg-slate-950 text-white space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-emerald-400 font-semibold">
                      {activeRide.status === 'in_progress'
                        ? 'ON TRIP · LIVE ROUTE TRACKING'
                        : activeRide.status === 'requested'
                        ? 'SEARCHING NEARBY DRIVERS'
                        : 'DRIVER EN ROUTE TO PICKUP'}
                    </span>
                    {liveTrackingMetrics && (
                      <span className="font-mono tabular-nums text-slate-300">
                        {liveTrackingMetrics.remainingKm.toFixed(1)} km · ~{liveTrackingMetrics.etaMin} min
                      </span>
                    )}
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="px-1.5 py-0.5 rounded bg-teal-600 text-[10px] font-bold tracking-wider shrink-0 mt-0.5">
                        FROM
                      </span>
                      <span className="text-slate-100 leading-snug">{activeRide.pickupAddress}</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="px-1.5 py-0.5 rounded bg-slate-700 text-[10px] font-bold tracking-wider shrink-0 mt-0.5">
                        TO
                      </span>
                      <span className="text-white font-semibold leading-snug">{activeRide.dropoffAddress}</span>
                    </div>
                  </div>

                  {liveTrackingMetrics && (
                    <div className="space-y-1.5 pt-1">
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-500"
                          style={{ width: `${liveTrackingMetrics.progressPct}%` }}
                        />
                      </div>
                      {assignedDriverLoc && (
                        <p className="text-[11px] font-mono tabular-nums text-slate-400">
                          Driver GPS: {assignedDriverLoc.lat.toFixed(5)}, {assignedDriverLoc.lng.toFixed(5)}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Assigned Driver Profile */}
                {activeRide.driverName && (
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center gap-3">
                      <img
                        src="/images/avatar_driver_pacific_1796076603685.jpg"
                        alt={activeRide.driverName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover border border-slate-200"
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{activeRide.driverName}</p>
                        <p className="text-xs text-slate-500">
                          4.96 ★ · Verified PSV Driver · {activeRide.vehicleCategorySlug}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowChat((v) => !v)}
                        className="min-h-[40px] min-w-[40px] px-3 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                        aria-label="Message driver"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCallModal(true)}
                        className="min-h-[40px] min-w-[40px] px-3 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                        aria-label="Call driver"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Real-time Messaging Drawer */}
                {showChat && (
                  <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2.5">
                    <div className="max-h-36 overflow-y-auto space-y-2">
                      {messages.length === 0 && (
                        <p className="text-xs text-slate-500">No messages yet. Send a quick note to your driver.</p>
                      )}
                      {messages.map((m) => (
                        <div
                          key={m.id}
                          className={`text-xs p-2 rounded-lg ${
                            m.senderRole === 'passenger'
                              ? 'bg-teal-700 text-white ml-8'
                              : 'bg-white border border-slate-200 text-slate-800 mr-8'
                          }`}
                        >
                          <p className="font-medium opacity-80">{m.senderName}</p>
                          <p>{m.body}</p>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={handleSendChat} className="flex gap-2">
                      <input
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Message driver..."
                        className="flex-1 h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      <button
                        type="submit"
                        className="h-10 px-3 rounded-lg bg-slate-900 text-white text-xs font-medium flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                )}

                {/* Passenger Safety Notice & Immediate Police Help 192 */}
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2">
                  <p className="text-[11px] font-medium text-red-950">
                    <strong>Safety Policy:</strong> Young/minor passengers must be accompanied by an adult (18+). If anything feels unsafe, tap <strong>Help · Call {emergencyDialNumber}</strong> straight away to reach police.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <a
                      href={`tel:${emergencyDialNumber}`}
                      onClick={handleEmergencyHelpCall}
                      className="min-h-[42px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Help · Call {emergencyDialNumber}</span>
                    </a>

                    <button
                      type="button"
                      onClick={handleTriggerSos}
                      className="min-h-[42px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{sosSent ? 'SOS Sent' : t(language, 'sosEmergency')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const url = buildMobileSafeAppUrl(getPublicAppOrigin(), {
                          track: activeRide.shareToken,
                        });
                        void copyTextSafely(url);
                        setCopiedShare(true);
                        setTimeout(() => setCopiedShare(false), 2500);
                      }}
                      className="min-h-[42px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
                    >
                      {copiedShare ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copiedShare ? 'Link Copied' : 'Share Trip'}</span>
                    </button>
                  </div>

                  {activeRide.status === 'requested' && (
                    <button
                      type="button"
                      onClick={() => handleCancelRide(activeRide.id)}
                      className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancel Ride Request
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* RIDE BOOKING FORM */}
            {panelTab === 'book' && !activeRide && (
              <div className="space-y-4">
                {/* Service Mode Selector */}
                <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['ride', 'Ride'],
                      ['scheduled', 'Schedule'],
                      ['corporate', 'Corporate'],
                      ['delivery', 'Delivery'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setServiceType(val)}
                      className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        serviceType === val
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Pickup & Destination Inputs */}
                <div className="relative space-y-2.5">
                  <div className="flex flex-col gap-2 xl:flex-row">
                    <div className="relative min-w-0 xl:flex-1">
                      <MapPin className="w-4 h-4 text-teal-700 absolute left-3 top-3.5" />
                      <input
                        value={pickupQuery}
                        onFocus={() => setActiveSearchField('pickup')}
                        onChange={(e) => {
                          setPickupQuery(e.target.value);
                          setActiveSearchField('pickup');
                        }}
                        aria-label={t(language, 'pickupPlaceholder')}
                        placeholder={t(language, 'pickupPlaceholder')}
                        className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleUseGps}
                      aria-label="Use Synthetic GPS"
                      className="h-11 w-full xl:w-auto px-2 sm:px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap xl:shrink-0"
                    >
                      <Compass className="w-4 h-4 text-teal-700" />
                      <span>{OFFLINE_SYNTHETIC ? 'Use Synthetic GPS' : t(language, 'useGps')}</span>
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3.5" />
                      <input
                        value={dropoffQuery}
                        onFocus={() => setActiveSearchField('dropoff')}
                        onChange={(e) => {
                          setDropoffQuery(e.target.value);
                          setActiveSearchField('dropoff');
                          setDestinationConfirmed(false);
                        }}
                        placeholder={t(language, 'dropoffPlaceholder')}
                        className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMapPinTarget('dropoff');
                        setActiveSearchField(null);
                        clearSuggestions();
                        setFeedbackMsg(
                          'Tap the exact spot (or close to your destination) on the touchable map, then confirm it.'
                        );
                        mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className={`h-11 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        mapPinTarget === 'dropoff' && pendingMapSpot?.target === 'dropoff'
                          ? 'border-amber-500 bg-amber-50 text-amber-900'
                          : 'border-teal-600/40 bg-teal-50/70 text-teal-800 hover:bg-teal-100/70'
                      }`}
                    >
                      <Crosshair className="w-4 h-4 shrink-0" />
                      <span>Pin on Map</span>
                    </button>
                  </div>

                  {/* Destination Confirmation Status Pill */}
                  {pendingMapSpot && pendingMapSpot.target === 'dropoff' ? (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 px-3 py-2 text-xs text-amber-950 dark:text-amber-200 flex items-center justify-between gap-2">
                      <span className="truncate">
                        Pin placed at <strong>{pendingMapSpot.address}</strong> — confirm on map below.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }
                        className="text-[11px] font-bold underline shrink-0 cursor-pointer"
                      >
                        Review
                      </button>
                    </div>
                  ) : dropoff && destinationConfirmed ? (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">
                          <strong>Confirmed Destination:</strong> {dropoff.address}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMapPinTarget('dropoff');
                          setDestinationConfirmed(false);
                          setPendingMapSpot({
                            target: 'dropoff',
                            lat: dropoff.lat,
                            lng: dropoff.lng,
                            address: dropoff.address,
                            nearbySpots: getLocalNearbySpots(dropoff.lat, dropoff.lng),
                            loading: false,
                          });
                          mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }}
                        className="text-[11px] font-semibold text-teal-800 dark:text-teal-300 hover:underline shrink-0 cursor-pointer"
                      >
                        Adjust Pin
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                      <span>
                        Tip: Tap anywhere on the touchable map to pinpoint your exact destination or snap to a nearby spot.
                      </span>
                    </p>
                  )}

                  {/* Autocomplete Dropdown (Google Places New + Offline Pacific/Global Gazetteer) */}
                  {activeSearchField && suggestions.length > 0 && (
                    <ul className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                      {suggestions.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectSuggestion(s)}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-start justify-between gap-2"
                          >
                            <div>
                              <p className="text-sm font-medium text-slate-900">{s.label}</p>
                              <p className="text-xs text-slate-500">{s.sublabel}</p>
                            </div>
                            <span className="text-[11px] text-slate-400 shrink-0">
                              {s.source === 'google' ? 'Places' : 'Offline'}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {serviceType === 'scheduled' && (
                  <div className="flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-slate-500 shrink-0" />
                    <input
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-lg border border-slate-200 text-xs text-slate-800"
                    />
                  </div>
                )}

                {/* Driver-Submitted Vehicles (from Driver Submission & Vehicle Document) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{t(language, 'selectVehicle')}</span>
                    <span className="font-mono tabular-nums">
                      {effectiveDistanceKm.toFixed(1)} km · ~{effectiveDurationMin} min
                    </span>
                  </div>

                  {countryDriverVehicles.length === 0 ? (
                    <div className="p-3.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-600 space-y-1">
                      <p className="font-semibold text-slate-800">
                        No driver-submitted vehicles available yet
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Switch to Driver mode to submit your vehicle details and upload your vehicle
                        document or photo.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {countryDriverVehicles.map((vehicle) => {
                        const matchedCat =
                          categories.find((c) => c.slug === vehicle.vehicleCategorySlug) ||
                          categories[0];
                        if (!matchedCat) return null;
                        const est = estimateForCategory(matchedCat);
                        const isSelected = selectedDriverVehicleId === vehicle.driverId;
                        const driverSharePct = Math.round(100 - est.commissionPct);
                        const docSourceLabel = OFFLINE_SYNTHETIC
                          ? 'Synthetic test vehicle'
                          : vehicle.hasVehicleDocument
                            ? vehicle.documentTitle || 'Vehicle Document Provided'
                            : 'Driver Submitted Vehicle';

                        return (
                          <button
                            key={vehicle.driverId}
                            type="button"
                            onClick={() => {
                              setSelectedDriverVehicleId(vehicle.driverId);
                              setSelectedCategorySlug(matchedCat.slug);
                            }}
                            className={`w-full p-2.5 rounded-xl border text-left transition-colors flex items-center gap-3 cursor-pointer ${
                              isSelected
                                ? 'border-teal-600 bg-teal-50/40'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            {vehicle.imageUrl ? (
                              <img
                                src={vehicle.imageUrl}
                                alt={`${vehicle.vehicleYear} ${vehicle.vehicleMake} ${vehicle.vehicleModel}`}
                                className="w-16 h-12 rounded-lg object-cover bg-slate-100 border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-16 h-12 rounded-lg bg-slate-100 border border-slate-200 flex flex-col items-center justify-center text-slate-600 shrink-0">
                                <Car className="w-5 h-5 text-teal-700" />
                                <span className="text-[9px] font-mono font-semibold text-slate-500 leading-tight mt-0.5">
                                  {vehicle.vehicleYear}
                                </span>
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-slate-900 whitespace-normal break-words">
                                  {vehicle.vehicleYear} {vehicle.vehicleMake} {vehicle.vehicleModel}
                                </p>
                                <p className="max-w-[38%] text-right text-sm font-bold font-mono tabular-nums text-slate-900 shrink-0 break-words">
                                  {formatMoney(
                                    est.grossFareUsd,
                                    selectedCountry.currencyCode,
                                    selectedCountry.currencySymbol,
                                    selectedCountry.exchangeRateToUsd
                                  )}
                                </p>
                              </div>
                              <p className="text-xs text-slate-600 whitespace-normal break-words leading-snug">
                                {vehicle.capacity} seats · {vehicle.plateNumber} · {vehicle.driverName}{' '}
                                ({vehicle.driverRating.toFixed(1)}★)
                              </p>
                              <p className="text-[11px] text-emerald-700 font-medium whitespace-normal break-words leading-snug mt-0.5">
                                Fair fare · Driver gets{' '}
                                {formatMoney(
                                  est.driverEarningsUsd,
                                  selectedCountry.currencyCode,
                                  selectedCountry.currencySymbol,
                                  selectedCountry.exchangeRateToUsd
                                )}{' '}
                                ({driverSharePct}%) · {docSourceLabel}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Payment checkout follows the selected operating area's supported methods. */}
                <div className="space-y-3 pt-1">
                  {OFFLINE_SYNTHETIC ? (
                    <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                      <p className="font-bold">Synthetic Test Payment · No Real Money</p>
                      <p className="mt-1">Ride fares and driver earnings are estimates only. No payment, cash collection, or payout will occur.</p>
                    </div>
                  ) : (
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        <span>{t(language, 'paymentMethod')}</span>
                      </label>
                      {cardPaymentsAvailable && (
                        <button
                          type="button"
                          onClick={() => setShowLinkPaymentModal(true)}
                          className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Card</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {savedPaymentMethods.map((pm) => {
                        const active = selectedPaymentMode === 'card' && selectedLinkedPaymentId === pm.id;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => {
                              setSelectedPaymentMode('card');
                              setSelectedLinkedPaymentId(pm.id);
                              setPaymentMethod(`${pm.cardBrand} •••• ${pm.last4}`);
                            }}
                            className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                              active
                                ? 'border-teal-600 bg-teal-50/80 dark:bg-teal-950/50 text-slate-950 dark:text-white font-semibold'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0 truncate">
                              {pm.providerType === 'anz_pacific' ? (
                                <Landmark className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                              ) : (
                                <CreditCard className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                              )}
                              <span className="truncate">{pm.label}</span>
                            </span>
                            <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400 shrink-0">
                              {active ? 'Instant Pay · Ready' : pm.expiry || 'Linked'}
                            </span>
                          </button>
                        );
                      })}

                      {isDevelopmentTestPaymentVisible(Boolean(firebaseUser), developmentPaymentAvailable) && (
                        <button
                          type="button"
                          aria-pressed={selectedPaymentMode === 'development_test_ledger'}
                          onClick={() => {
                            setSelectedPaymentMode('development_test_ledger');
                            setSelectedLinkedPaymentId(null);
                            setPaymentMethod('Development Test Payment');
                          }}
                          className={`w-full min-h-[48px] px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            selectedPaymentMode === 'development_test_ledger'
                              ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-slate-950 dark:text-white font-semibold'
                              : 'border-amber-300 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-amber-50/60 dark:hover:bg-amber-950/20'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block">Development Test Payment — No Real Money</span>
                            <span className="block mt-1 text-[11px] font-normal text-amber-900 dark:text-amber-200">
                              Payment and driver earnings are simulated. No money moves or driver wallet credit is created.
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-amber-800 dark:text-amber-200 shrink-0">
                            {selectedPaymentMode === 'development_test_ledger' ? 'Selected' : 'Test only'}
                          </span>
                        </button>
                      )}

                      {selectedCountry.cashAllowed && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPaymentMode('cash');
                            setPaymentMethod(`Cash (${selectedCountry.currencyCode})`);
                          }}
                          className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                            selectedPaymentMode === 'cash'
                              ? 'border-teal-600 bg-teal-50/80 dark:bg-teal-950/50 text-slate-950 dark:text-white font-semibold'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0 truncate">
                            <Banknote className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            <span className="truncate">
                              Cash ({selectedCountry.currencyCode}) · Pay Driver on Arrival
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 shrink-0">
                            {selectedPaymentMode === 'cash' ? 'Selected' : 'Kiribati Cash'}
                          </span>
                        </button>
                      )}

                      {savedPaymentMethods.length === 0 && cardPaymentsAvailable && (
                        <button
                          type="button"
                          onClick={() => setShowLinkPaymentModal(true)}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-dashed border-teal-500/70 bg-white dark:bg-slate-950 hover:bg-teal-50/50 dark:hover:bg-teal-950/30 text-teal-800 dark:text-teal-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Link a secure payment card</span>
                        </button>
                      )}
                      {!cardPaymentsAvailable && savedPaymentMethods.length === 0 && (
                        <p className="px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Secure card checkout is unavailable. No card number or CVV is collected.
                        </p>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug flex items-start gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {selectedPaymentMode === 'development_test_ledger' && developmentPaymentAvailable
                          ? 'Development-only simulation. The payment and driver earnings are not real and no driver wallet balance is credited.'
                          : selectedPaymentMode === 'cash' && selectedCountry.cashAllowed
                          ? `Cash (${selectedCountry.currencyCode}): pay the exact shown fare directly to your driver at drop-off.`
                          : cardPaymentsAvailable
                            ? 'The booking is accepted only after the payment provider confirms the payment.'
                            : 'Choose an available payment option for this operating area.'}
                      </span>
                    </p>
                  </div>
                  )}

                  {/* Optional Driver Tip Before Booking */}
                  <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <HeartHandshake className="w-3.5 h-3.5 text-teal-700" />
                        <span>Optional Driver Tip</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        100% goes to driver
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[0, 2, 5, 10].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setBookingTipUsd(amt)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                            bookingTipUsd === amt
                              ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {amt === 0
                            ? 'No Tip'
                            : formatMoney(
                                amt,
                                selectedCountry.currencyCode,
                                selectedCountry.currencySymbol,
                                selectedCountry.exchangeRateToUsd
                              )}
                        </button>
                      ))}
                      <input
                        type="number"
                        min="0"
                        max="200"
                        step="0.5"
                        value={bookingTipUsd || ''}
                        onChange={(e) =>
                          setBookingTipUsd(Math.max(0, Math.min(200, Number(e.target.value || 0))))
                        }
                        placeholder="Custom USD"
                        className="w-24 h-8 px-2 rounded-lg border border-slate-200 text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Tarawa Ride Rewards Points Redemption */}
                  <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-600" />
                        <span>Tarawa Ride Rewards</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setPanelTab('rewards')}
                        className="text-[11px] font-semibold text-teal-700 hover:underline font-mono"
                      >
                        {rewards
                          ? `${rewards.balance.toLocaleString()} pts (${rewards.tier})`
                          : 'Sign in to earn pts'}
                      </button>
                    </div>
                    {rewards ? (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          {[0, 100, 250, 500].map((pts) => {
                            const disabled = pts > 0 && rewards.balance < pts;
                            const active = pointsToRedeem === pts;
                            return (
                              <button
                                key={pts}
                                type="button"
                                disabled={disabled}
                                onClick={() => setPointsToRedeem(pts)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono border transition-colors disabled:opacity-40 ${
                                  active
                                    ? 'bg-amber-600 text-white border-amber-600 font-semibold'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                                }`}
                              >
                                {pts === 0 ? 'Keep Points' : `${pts} pts (-$${(pts / 100).toFixed(2)})`}
                              </button>
                            );
                          })}
                          {rewards.balance >= 100 && (
                            <button
                              type="button"
                              onClick={() => {
                                const roundedMax = Math.floor(rewards.balance / 50) * 50;
                                setPointsToRedeem(Math.max(100, roundedMax));
                              }}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono border transition-colors ${
                                pointsToRedeem > 0 && ![100, 250, 500].includes(pointsToRedeem)
                                  ? 'bg-amber-600 text-white border-amber-600 font-semibold'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                              }`}
                            >
                              Use Max
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 flex items-center justify-between">
                          <span>100 pts = $1.00 USD off fare</span>
                          <span className="font-mono font-semibold text-teal-700">
                            +{estimatedPointsToEarn} pts earned on ride
                          </span>
                        </p>
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-600">
                        Earn 10 pts per $1 USD on every trip (plus 250 welcome points) and redeem for instant fare discounts.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Promo Code (e.g. TARAWA15)
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        value={promoCodeInput}
                        onChange={(e) => setPromoCodeInput(e.target.value)}
                        placeholder="TARAWA15"
                        className="flex-1 min-w-0 h-10 px-2.5 rounded-lg border border-slate-200 text-xs uppercase font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>

                {/* Passenger Contact Phone (Country-Formatted & Validated) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-medium text-slate-700">
                      Passenger Mobile ({selectedCountry.name})
                    </label>
                    <span className="font-mono text-[11px] text-slate-500">
                      Format: {countryFormat.phoneExample}
                    </span>
                  </div>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3.5" />
                    <input
                      ref={phoneInputRef}
                      type="tel"
                      value={passengerPhone}
                      onChange={(e) => handlePhoneInputChange(e.target.value)}
                      onBlur={() => {
                        if (passengerPhone.trim()) {
                          const c = validatePhoneForCountry(passengerPhone, selectedCountry.code);
                          setPhoneError(c.valid ? null : c.error || 'Invalid phone number.');
                        }
                      }}
                      placeholder={countryFormat.phoneExample}
                      className={`w-full h-11 pl-9 pr-3 rounded-xl border text-sm font-mono focus:outline-none focus:ring-2 ${
                        phoneError
                          ? 'border-red-500 bg-red-50/40 text-red-950 focus:ring-red-500'
                          : 'border-slate-200 bg-slate-50 text-slate-900 focus:bg-white focus:ring-teal-600'
                      }`}
                    />
                  </div>
                  {phoneError && (
                    <p className="text-[11px] font-medium text-red-600">{phoneError}</p>
                  )}
                </div>

                {/* Transparent Fare Estimate Breakdown */}
                {selectedEstimate && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                    <div className="flex justify-between text-slate-600">
                      <span>{t(language, 'fareEstimate')} (Base + Distance)</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(
                          selectedEstimate.baseAndDistanceUsd,
                          selectedCountry.currencyCode,
                          selectedCountry.currencySymbol,
                          selectedCountry.exchangeRateToUsd
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Booking &amp; Service Fees</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(
                          selectedEstimate.bookingFeeUsd + selectedEstimate.serviceFeeUsd,
                          selectedCountry.currencyCode,
                          selectedCountry.currencySymbol,
                          selectedCountry.exchangeRateToUsd
                        )}
                      </span>
                    </div>
                    {bookingTipUsd > 0 && (
                      <div className="flex justify-between text-emerald-700 font-medium">
                        <span>Optional Driver Tip</span>
                        <span className="font-mono tabular-nums">
                          +
                          {formatMoney(
                            bookingTipUsd,
                            selectedCountry.currencyCode,
                            selectedCountry.currencySymbol,
                            selectedCountry.exchangeRateToUsd
                          )}
                        </span>
                      </div>
                    )}
                    {selectedEstimate.promoDiscountUsd > 0 && (
                      <div className="flex justify-between text-teal-700 font-medium">
                        <span>Promo Discount ({appliedPromo?.code})</span>
                        <span className="font-mono tabular-nums">
                          −
                          {formatMoney(
                            selectedEstimate.promoDiscountUsd,
                            selectedCountry.currencyCode,
                            selectedCountry.currencySymbol,
                            selectedCountry.exchangeRateToUsd
                          )}
                        </span>
                      </div>
                    )}
                    {selectedEstimate.rewardDiscountUsd > 0 && (
                      <div className="flex justify-between text-amber-700 font-medium">
                        <span>Tarawa Ride Rewards ({pointsToRedeem} pts)</span>
                        <span className="font-mono tabular-nums">
                          −
                          {formatMoney(
                            selectedEstimate.rewardDiscountUsd,
                            selectedCountry.currencyCode,
                            selectedCountry.currencySymbol,
                            selectedCountry.exchangeRateToUsd
                          )}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900 text-sm">
                      <span>Total Estimate ({selectedCountry.currencyCode})</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(
                          selectedEstimate.grossFareUsd + bookingTipUsd,
                          selectedCountry.currencyCode,
                          selectedCountry.currencySymbol,
                          selectedCountry.exchangeRateToUsd
                        )}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          (${(selectedEstimate.grossFareUsd + bookingTipUsd).toFixed(2)} USD)
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-teal-700 pt-0.5">
                      <span className="flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        <span>Tarawa Ride Rewards earned after trip</span>
                      </span>
                      <span className="font-mono font-semibold">+{estimatedPointsToEarn} pts</span>
                    </div>
                  </div>
                )}

                {/* Mandatory Minor / Young Passenger Safety Policy Confirmation */}
                <div
                  ref={minorPolicyRef}
                  className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                    minorPolicyError
                      ? 'bg-red-50 border-red-400 text-red-950'
                      : 'bg-amber-50/70 border-amber-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold text-slate-900">
                          Passenger Safety Rule: No Solo Minor / Young Riders
                        </p>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          Young or minor passengers are <strong>not admitted alone</strong> by pickup drivers and must be accompanied by an adult (18+). For police or emergency help anytime, call{' '}
                          <a
                            href={`tel:${emergencyDialNumber}`}
                            onClick={handleEmergencyHelpCall}
                            className="font-mono font-bold text-red-700 underline"
                          >
                            {emergencyDialNumber}
                          </a>
                          .
                        </p>
                      </div>
                    </div>
                  </div>
                  <label className="flex items-start gap-2 cursor-pointer select-none pt-1 border-t border-amber-200/70">
                    <input
                      type="checkbox"
                      checked={adultAccompaniedConfirmed}
                      onChange={(e) => {
                        setAdultAccompaniedConfirmed(e.target.checked);
                        if (e.target.checked) setMinorPolicyError(null);
                      }}
                      className="mt-0.5 rounded border-slate-400 accent-teal-700"
                    />
                    <span className="text-[11px] font-medium text-slate-900">
                      I confirm the rider is an adult (18+), or any minor/young passenger is accompanied by an adult.
                    </span>
                  </label>
                  {minorPolicyError && (
                    <p className="text-[11px] font-semibold text-red-700">{minorPolicyError}</p>
                  )}
                </div>

                {feedbackMsg && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200 flex items-center justify-between gap-2"
                  >
                    <span>{feedbackMsg}</span>
                    <button
                      type="button"
                      onClick={() => setFeedbackMsg(null)}
                      className="text-amber-800 dark:text-amber-300 font-semibold shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={bookingBusy}
                  onClick={handleBookRide}
                  className="w-full h-12 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {!firebaseUser ? (
                    'Sign in to Book Ride'
                  ) : bookingBusy ? (
                    OFFLINE_SYNTHETIC
                      ? 'Creating Synthetic Ride...'
                      : selectedPaymentMode === 'cash' && selectedCountry.cashAllowed
                      ? 'Booking Ride (Cash)...'
                      : 'Processing Payment & Dispatching...'
                  ) : selectedEstimate ? (
                    <>
                      {!OFFLINE_SYNTHETIC && selectedPaymentMode === 'cash' && selectedCountry.cashAllowed ? (
                        <Banknote className="w-4 h-4" />
                      ) : (
                        <Zap className="w-4 h-4" />
                      )}
                      <span>
                        {serviceType === 'scheduled'
                          ? t(language, 'scheduleRide')
                          : OFFLINE_SYNTHETIC
                            ? 'Request Synthetic Ride'
                            : selectedPaymentMode === 'cash' && selectedCountry.cashAllowed
                            ? `Book Ride (Cash ${selectedCountry.currencyCode})`
                            : 'Pay & Book Ride'}{' '}
                        ·{' '}
                        {formatMoney(
                          selectedEstimate.grossFareUsd + bookingTipUsd,
                          selectedCountry.currencyCode,
                          selectedCountry.currencySymbol,
                          selectedCountry.exchangeRateToUsd
                        )}
                      </span>
                    </>
                  ) : serviceType === 'scheduled' ? (
                    t(language, 'scheduleRide')
                  ) : (
                    t(language, 'bookNow')
                  )}
                </button>
              </div>
            )}

            {/* TRIP HISTORY & RECEIPTS */}
            {panelTab === 'trips' && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">{t(language, 'tripHistory')}</h3>
                {!firebaseUser ? (
                  <div className="p-6 text-center border border-slate-200 rounded-xl space-y-3">
                    <p className="text-sm text-slate-600">Sign in to view your receipts and past rides.</p>
                    <button
                      type="button"
                      onClick={signInWithGoogle}
                      className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium"
                    >
                      {t(language, 'signIn')}
                    </button>
                  </div>
                ) : myRides.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">No rides recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {myRides.map((r) => (
                      <div key={r.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-mono text-slate-500">
                            {r.rideCode} · {r.status} · {r.countryCode}
                          </p>
                          <p className="text-sm font-medium text-slate-900 truncate">{r.dropoffAddress}</p>
                          <p className="text-xs text-slate-500 truncate">{r.pickupAddress}</p>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <div className="flex items-center justify-end gap-1.5">
                            {r.paymentStatus === 'captured' && (
                              <span className="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                PAID
                              </span>
                            )}
                            {r.paymentStatus === 'simulated' && (
                              <span className="text-[10px] font-mono font-semibold text-amber-900 bg-amber-50 border border-amber-300 px-1.5 py-0.5 rounded">
                                SIMULATED · NOT PAID
                              </span>
                            )}
                            <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                              ${r.grossFareUsd.toFixed(2)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setReceiptRide(r)}
                            className="text-xs font-medium text-teal-700 hover:underline flex items-center gap-1 ml-auto"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Receipt</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TARAWA RIDE REWARDS LOYALTY HUB */}
            {panelTab === 'rewards' && (
              <div className="space-y-4">
                {!firebaseUser ? (
                  <div className="p-6 text-center border border-slate-200 rounded-xl space-y-3">
                    <Award className="w-8 h-8 text-amber-500 mx-auto" />
                    <h3 className="text-base font-bold text-slate-900">Join Tarawa Ride Rewards</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Sign in to unlock <strong>250 welcome points</strong> ($2.50 fare credit), earn points on every ride, and redeem them for instant fare discounts.
                    </p>
                    <button
                      type="button"
                      onClick={signInWithGoogle}
                      className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                    >
                      {t(language, 'signIn')}
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Points Balance & Tier Hero Card */}
                    <div className="p-4 rounded-2xl bg-slate-950 text-white space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
                            Tarawa Ride Rewards · {rewards?.tier || 'Island Bronze'}
                          </p>
                          <p className="text-3xl font-extrabold font-mono tabular-nums mt-0.5">
                            {(rewards?.balance ?? 0).toLocaleString()}{' '}
                            <span className="text-sm font-semibold text-slate-300">pts</span>
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-900/70 border border-teal-700 text-[11px] font-mono font-semibold text-teal-200">
                            {rewards?.multiplier.toFixed(2) || '1.00'}x Earn Rate
                          </span>
                          <p className="text-xs text-slate-300 font-mono tabular-nums mt-1">
                            Worth{' '}
                            {formatMoney(
                              (rewards?.balance ?? 0) / 100,
                              selectedCountry.currencyCode,
                              selectedCountry.currencySymbol,
                              selectedCountry.exchangeRateToUsd
                            )}
                          </p>
                        </div>
                      </div>

                      {rewards?.nextTier ? (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-300">
                            <span>Progress to {rewards.nextTier}</span>
                            <span className="font-mono tabular-nums">
                              {rewards.pointsToNextTier.toLocaleString()} pts to go
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-amber-400 rounded-full transition-all"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(
                                    8,
                                    Math.round(
                                      (rewards.lifetimeEarned /
                                        (rewards.lifetimeEarned + rewards.pointsToNextTier)) *
                                        100
                                    )
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-amber-300 font-medium">
                          Top Tier Unlocked — You earn 2.0x points on every Tarawa Ride trip.
                        </p>
                      )}
                    </div>

                    {/* Quick Redeem Fare Discount Vouchers */}
                    <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Gift className="w-4 h-4 text-teal-700" />
                          <span>Redeem for Fare Discounts</span>
                        </p>
                        <span className="text-[11px] font-mono text-slate-500">100 pts = $1.00</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { pts: 100, usd: 1, label: 'Quick Hop' },
                          { pts: 250, usd: 2.5, label: 'Island Saver' },
                          { pts: 500, usd: 5, label: 'Lagoon Pass' },
                          { pts: 1000, usd: 10, label: 'VIP Ride Credit' },
                        ].map((voucher) => {
                          const canAfford = (rewards?.balance ?? 0) >= voucher.pts;
                          return (
                            <button
                              key={voucher.pts}
                              type="button"
                              disabled={!canAfford}
                              onClick={() => {
                                setPointsToRedeem(voucher.pts);
                                setPanelTab('book');
                                setFeedbackMsg(
                                  `Applied ${voucher.pts} Tarawa Ride Rewards points (-$${voucher.usd.toFixed(2)} USD) to your next ride.`
                                );
                              }}
                              className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-600 hover:bg-teal-50/40 disabled:opacity-45 text-left space-y-1 transition-colors"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-900">
                                  −
                                  {formatMoney(
                                    voucher.usd,
                                    selectedCountry.currencyCode,
                                    selectedCountry.currencySymbol,
                                    selectedCountry.exchangeRateToUsd
                                  )}
                                </span>
                                <span className="text-[10px] font-mono font-semibold text-amber-700">
                                  {voucher.pts} pts
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500">{voucher.label}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Points Activity Ledger */}
                    <div className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold text-slate-900">Points Activity</p>
                        <span className="text-[11px] font-mono text-slate-500">
                          Lifetime: {(rewards?.lifetimeEarned ?? 0).toLocaleString()} pts
                        </span>
                      </div>

                      {!rewards || rewards.transactions.length === 0 ? (
                        <p className="text-xs text-slate-500 py-3">
                          Take your first ride to start earning Tarawa Ride Rewards points.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                          {rewards.transactions.map((txn) => (
                            <div key={txn.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <p className="font-medium text-slate-800 leading-snug">{txn.description}</p>
                                <p className="text-[10px] text-slate-500 font-mono">
                                  {new Date(txn.createdAt).toLocaleDateString(undefined, {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </p>
                              </div>
                              <span
                                className={`font-mono font-bold tabular-nums shrink-0 ${
                                  txn.pointsDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {txn.pointsDelta >= 0 ? `+${txn.pointsDelta}` : txn.pointsDelta} pts
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* SAFETY, REFERRAL, PHONE & APP QR */}
            {panelTab === 'support' && (
              <div className="space-y-4">
                {/* Verified Country Phone Number */}
                <div className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-slate-900">
                      Passenger Phone ({selectedCountry.name})
                    </p>
                    <span className="text-[11px] font-mono text-slate-500">
                      {countryFormat.phoneExample}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={passengerPhone}
                      onChange={(e) => handlePhoneInputChange(e.target.value)}
                      placeholder={countryFormat.phoneExample}
                      className={`flex-1 h-10 px-3 rounded-lg border text-xs font-mono ${
                        phoneError ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleSavePassengerPhone}
                      className="h-10 px-3.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0"
                    >
                      Verify &amp; Save
                    </button>
                  </div>
                  {phoneError && <p className="text-[11px] font-medium text-red-600">{phoneError}</p>}
                  {phoneSavedMsg && <p className="text-[11px] font-medium text-emerald-700">{phoneSavedMsg}</p>}
                </div>

                {/* Linked payment methods */}
                <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Linked Payment Methods
                      </p>
                      <p className="text-xs text-slate-500">
                        Payment methods are shown only when a secure provider is configured.
                      </p>
                    </div>
                    {cardPaymentsAvailable && (
                      <button
                        type="button"
                        onClick={() => setShowLinkPaymentModal(true)}
                        className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Link</span>
                      </button>
                    )}
                  </div>

                  {savedPaymentMethods.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      No secure card payment method is available.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {savedPaymentMethods.map((pm) => (
                        <div
                          key={pm.id}
                          className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{pm.label}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {pm.holderName} · {pm.cardBrand}
                              {pm.expiry ? ` · Exp ${pm.expiry}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {pm.isDefault ? (
                              <span className="px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-[10px] font-semibold text-teal-800">
                                Default
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSetDefaultPayment(pm.id)}
                                className="text-[11px] font-medium text-teal-700 hover:underline"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemovePayment(pm.id)}
                              className="p-1 text-slate-400 hover:text-red-600"
                              aria-label="Remove payment method"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2">
                  <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-700" />
                    <span>Child &amp; Youth Passenger Protection Policy</span>
                  </p>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    For safety, young and minor passengers are <strong>strictly prohibited from riding alone</strong>. Any minor or young passenger must be accompanied by an adult (18+) at pickup and throughout the trip. Drivers are instructed to refuse solo minor pickups.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-red-200 bg-red-50/60 space-y-2.5">
                  <p className="text-sm font-bold text-slate-900">
                    Police &amp; Emergency Help ({selectedCountry.name})
                  </p>
                  <p className="text-xs text-slate-700">{selectedCountry.complianceNotes}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-mono text-slate-800">
                      Police / Emergency Call Number: <strong className="text-red-700 text-sm">{emergencyDialNumber}</strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href={`tel:${emergencyDialNumber}`}
                        onClick={handleEmergencyHelpCall}
                        className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Call Police / Help {emergencyDialNumber}</span>
                      </a>
                      <button
                        type="button"
                        onClick={handleTriggerSos}
                        className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        {sosSent ? 'Safety Desk Alerted' : 'Log SOS Alert'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 space-y-2">
                  <p className="text-sm font-bold text-slate-900">Tarawa Ride Referral Program</p>
                  <p className="text-xs text-slate-600">
                    Invite riders or drivers across Kiribati. Both accounts receive ride credit after the first trip.
                  </p>
                  <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {profile?.referralCode || 'TRW-KIRIBATI'}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextSafely(profile?.referralCode || 'TRW-KIRIBATI');
                        if (ok) {
                          setCopiedReferral(true);
                          setTimeout(() => setCopiedReferral(false), 2000);
                        }
                      }}
                      className="text-xs font-medium text-teal-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedReferral ? 'Copied!' : 'Copy Code'}</span>
                    </button>
                  </div>
                </div>

                <MobileAppQrCard compact roleHint="passenger" />
              </div>
            )}
          </div>
        </div>

        {/* Right Interactive Worldwide Map Viewport */}
        <div ref={mapSectionRef} className="lg:col-span-7 flex flex-col gap-3">
          <div className="h-[480px] lg:h-[640px] rounded-2xl overflow-hidden border border-slate-200/90 shadow-[0_8px_28px_-14px_rgba(15,23,42,0.18)] bg-slate-100 relative">
            <WorldMapCanvas
              provider={lowBandwidth ? 'osm_offline' : mapProvider}
              center={mapCenter}
              pickup={mapPickup}
              dropoff={mapDropoff}
              pendingPin={
                !activeRide && pendingMapSpot
                  ? {
                      lat: pendingMapSpot.lat,
                      lng: pendingMapSpot.lng,
                      label: pendingMapSpot.address,
                      target: pendingMapSpot.target,
                    }
                  : null
              }
              nearbySpots={!activeRide && pendingMapSpot ? pendingMapSpot.nearbySpots : []}
              onSelectNearbySpot={handleSnapPendingToNearby}
              pickupLabel="START PICKUP (A)"
              dropoffLabel="DROP-OFF (B)"
              drivers={visibleDrivers}
              assignedDriver={assignedDriverLoc}
              rideStatus={activeRide?.status}
              userLocation={userLocation}
              geofenceRadiusKm={selectedCity.radiusKm}
              onMapPick={handleMapPick}
              onRouteComputed={setRouteMetrics}
              hasGoogleKey={hasGoogleKey}
            />

            {/* Floating Live Route Monitor Overlay on Map when Driver is Running */}
            {activeRide && (
              <div className="absolute top-3 left-3 right-14 sm:right-auto sm:max-w-md modern-glass rounded-xl px-3.5 py-2.5 text-xs space-y-1.5 pointer-events-none">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-950 truncate">
                    {activeRide.driverName
                      ? `${activeRide.driverName} · ${activeRide.status.replace('_', ' ').toUpperCase()}`
                      : 'Dispatching Nearest Driver'}
                  </span>
                  {liveTrackingMetrics && (
                    <span className="font-mono tabular-nums font-semibold text-teal-700 shrink-0">
                      {liveTrackingMetrics.remainingKm.toFixed(1)} km · {liveTrackingMetrics.etaMin} min
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-700 space-y-0.5">
                  <p className="truncate">
                    <span className="font-semibold text-teal-800">From:</span> {activeRide.pickupAddress}
                  </p>
                  <p className="truncate">
                    <span className="font-semibold text-slate-950">To:</span> {activeRide.dropoffAddress}
                  </p>
                </div>
              </div>
            )}

            {/* Floating Interactive Pin Target Switcher (Pickup vs Destination) */}
            {!activeRide && (
              <div className="absolute top-3 left-3 right-14 sm:right-auto flex flex-wrap items-center gap-2">
                <div className="modern-glass rounded-xl px-3 py-1.5 text-xs text-slate-800 flex items-center gap-2 shadow-sm">
                  <LocateFixed className={`w-3.5 h-3.5 shrink-0 ${gpsStatus === 'active' ? 'text-blue-600' : 'text-teal-700'}`} />
                  <span className="font-medium">
                    {mapPinTarget === 'pickup'
                      ? 'Tap map to pin Pickup (A)'
                      : 'Tap map to pin Destination (B)'}
                  </span>
                </div>
                <div className="inline-flex p-0.5 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-sm text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setMapPinTarget('dropoff')}
                    className={`min-h-[32px] px-2.5 rounded-lg transition-colors cursor-pointer ${
                      mapPinTarget === 'dropoff'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Pin Drop-off
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapPinTarget('pickup')}
                    className={`min-h-[32px] px-2.5 rounded-lg transition-colors cursor-pointer ${
                      mapPinTarget === 'pickup'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Pin Pickup
                  </button>
                </div>
              </div>
            )}

            {/* Interactive Destination Confirmation Drawer anchored at bottom of the touchable map */}
            {!activeRide && pendingMapSpot && (
              <div className="absolute bottom-3 left-3 right-3 z-20 rounded-2xl bg-white/98 dark:bg-slate-900/98 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {pendingMapSpot.target === 'pickup'
                          ? 'Confirm Start Pickup Spot (Point A)'
                          : 'Is this the exact destination to drive to?'}
                      </span>
                    </p>
                    <p className="text-sm font-bold text-slate-950 dark:text-white truncate">
                      {pendingMapSpot.loading ? 'Resolving exact place name...' : pendingMapSpot.address}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      GPS {pendingMapSpot.lat.toFixed(5)}, {pendingMapSpot.lng.toFixed(5)} · Tap or drag pin to refine
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Cancel pinned spot"
                    onClick={() => setPendingMapSpot(null)}
                    className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Close-by Destinations near the tapped spot */}
                {pendingMapSpot.nearbySpots.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Close-by places (tap to snap, or keep your exact spot):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {pendingMapSpot.nearbySpots.slice(0, 3).map((spot) => (
                        <button
                          key={spot.id}
                          type="button"
                          onClick={() => handleSnapPendingToNearby(spot)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            Math.abs(spot.lat - pendingMapSpot.lat) < 0.0002 &&
                            Math.abs(spot.lng - pendingMapSpot.lng) < 0.0002
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-600'
                          }`}
                        >
                          {spot.name}
                          {spot.distanceKm != null ? ` · ${spot.distanceKm.toFixed(1)} km` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleConfirmPendingSpot}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {pendingMapSpot.target === 'pickup'
                        ? 'Confirm This Pickup Spot'
                        : 'Yes, Confirm This Destination'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingMapSpot(null)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Choose Another Spot
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Directional Route & Lane Guidance Panel (shown when Pickup -> Dropoff route exists) */}
          {(mapDropoff || activeRide) && routeMetrics && (
            <div className="modern-card rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
                    <Route className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs font-bold text-slate-900 break-words">
                      Directional Lane &amp; Turn-by-Turn Route (A → B)
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate max-w-md">
                      {mapPickup.address} <ArrowRight className="w-3 h-3 inline mx-1" />{' '}
                      {mapDropoff?.address}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-mono font-semibold text-slate-800">
                  {routeMetrics.distanceKm.toFixed(1)} km · ~{routeMetrics.durationMin} min ·{' '}
                  {routeMetrics.source === 'routes_api' ? 'Google Road Lane' : 'Corridor Lane'}
                </span>
              </div>

              {routeMetrics.steps && routeMetrics.steps.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 max-h-36 overflow-y-auto">
                  {routeMetrics.steps.slice(0, 6).map((step, idx) => (
                    <div
                      key={`${idx}-${step.instruction.slice(0, 16)}`}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex items-start gap-2"
                    >
                      <span className="w-5 h-5 rounded-full bg-teal-700 text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 leading-snug">{step.instruction}</p>
                        {step.distanceText && (
                          <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                            {step.distanceText}
                            {step.durationText ? ` · ${step.durationText}` : ''}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Nearby Drivers & Map Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 modern-card rounded-xl">
              <p className="text-xs text-slate-500">Closest Online Driver</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-950 truncate mt-0.5">
                {nearbyDriversWithDistance[0]
                  ? `${nearbyDriversWithDistance[0].distKm.toFixed(1)} km · ${nearbyDriversWithDistance[0].etaMin}m`
                  : `${visibleDrivers.length} online`}
              </p>
            </div>
            <div className="p-3.5 modern-card rounded-xl">
              <p className="text-xs text-slate-500">Local Currency</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-950 mt-0.5">
                {selectedCountry.currencyCode} ({selectedCountry.currencySymbol})
              </p>
            </div>
            <div className="p-3.5 modern-card rounded-xl">
              <p className="text-xs text-slate-500">Surge Factor</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-950 mt-0.5">
                {selectedCity.surgeMultiplier.toFixed(2)}x
              </p>
            </div>
            <div className="p-3.5 modern-card rounded-xl">
              <p className="text-xs text-slate-500">Cash Policy</p>
              <p className="text-base font-bold text-slate-950 mt-0.5">
                {selectedCountry.cashAllowed ? 'Permitted' : 'Cashless'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Receipt & Rating Modal */}
      {receiptRide && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-mono text-slate-500">{receiptRide.rideCode}</p>
                <h3 className="text-lg font-bold text-slate-900">Trip Receipt & Rating</h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptRide(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>

            <div className="text-xs space-y-1.5 text-slate-600">
              {receiptRide.paymentStatus === 'simulated' && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 font-semibold text-amber-950">
                  Development test receipt only. No payment was made and no driver wallet credit was created.
                </p>
              )}
              <p>From: {receiptRide.pickupAddress}</p>
              <p>To: {receiptRide.dropoffAddress}</p>
              <p className="font-mono tabular-nums">
                Distance: {receiptRide.distanceKm} km · Duration: {receiptRide.durationMin} min · {receiptRide.paymentStatus === 'simulated' ? 'Simulated via' : 'Paid via'} {receiptRide.paymentMethod}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span>{receiptRide.paymentStatus === 'simulated' ? 'Simulated Fare (USD)' : 'Total Charged (USD)'}</span>
                <span className="font-mono font-bold tabular-nums">${receiptRide.grossFareUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Booking & Service Fees</span>
                <span className="font-mono tabular-nums">
                  ${(receiptRide.bookingFeeUsd + receiptRide.serviceFeeUsd).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Tip Included</span>
                <span className="font-mono tabular-nums">${receiptRide.tipUsd.toFixed(2)}</span>
              </div>
              {Number(receiptRide.rewardDiscountUsd || 0) > 0 && (
                <div className="flex justify-between text-amber-700 font-medium">
                  <span>Tarawa Ride Rewards Redeemed ({receiptRide.pointsRedeemed} pts)</span>
                  <span className="font-mono tabular-nums">
                    −${Number(receiptRide.rewardDiscountUsd).toFixed(2)}
                  </span>
                </div>
              )}
              {Number(receiptRide.pointsEarned || 0) > 0 && (
                <div className="flex justify-between text-teal-700 font-semibold pt-1 border-t border-slate-200">
                  <span>Tarawa Ride Rewards Earned</span>
                  <span className="font-mono tabular-nums">+{receiptRide.pointsEarned} pts</span>
                </div>
              )}
            </div>

            {receiptRide.status === 'completed' && receiptRide.driverRating == null ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Rate Driver</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRatingVal(n)}
                        className={`p-1 cursor-pointer ${n <= ratingVal ? 'text-amber-500' : 'text-slate-300'}`}
                      >
                        <Star className="w-5 h-5 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-600">Add Tip (USD):</span>
                  {[0, 2, 5, 10].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTipUsd(amt)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono border cursor-pointer ${
                        tipUsd === amt
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>

                <input
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Optional trip review..."
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs"
                />

                {ratingError && (
                  <p className="text-xs font-medium text-red-600">{ratingError}</p>
                )}

                <button
                  type="button"
                  disabled={ratingBusy}
                  onClick={handleSubmitRating}
                  className="w-full h-10 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {ratingBusy ? 'Saving...' : 'Save Rating & Tip'}
                </button>
              </div>
            ) : receiptRide.driverRating != null ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <p className="font-semibold">
                  Rating Submitted: {receiptRide.driverRating}/5 ★
                  {receiptRide.tipUsd > 0 ? ` · Tip $${receiptRide.tipUsd.toFixed(2)} USD` : ''}
                </p>
                {receiptRide.reviewText && (
                  <p className="text-emerald-800/90 italic">&ldquo;{receiptRide.reviewText}&rdquo;</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 pt-1">
                Ratings are available after a trip is completed.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Voice Call Drawer */}
      {showCallModal && activeRide && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white rounded-2xl max-w-xs w-full p-6 text-center space-y-5">
            <img
              src="/images/avatar_driver_pacific_1796076603685.jpg"
              alt={activeRide.driverName || 'Driver'}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-teal-500"
            />
            <div>
              <p className="text-base font-bold">{activeRide.driverName}</p>
              <p className="text-xs text-slate-400">Encrypted VoIP Masked Call · {activeRide.rideCode}</p>
            </div>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setCallMuted((m) => !m)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-medium"
              >
                {callMuted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => setShowCallModal(false)}
                className="px-4 py-2 rounded-lg bg-red-600 text-xs font-semibold"
              >
                End Call
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iPhone & Android App Download QR Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-xl w-full space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="px-3.5 py-1.5 rounded-lg bg-white text-xs font-semibold text-slate-900 shadow"
              >
                Close
              </button>
            </div>
            <MobileAppQrCard roleHint="passenger" />
          </div>
        </div>
      )}

      {/* Uber-like Link Payment Card Modal */}
      <UberCardModal
        open={showLinkPaymentModal}
        onClose={() => setShowLinkPaymentModal(false)}
        defaultHolderName={profile?.fullName || ''}
        countryName={selectedCountry.name}
        onLinked={async (pm, updatedCompliance) => {
          await loadSavedPaymentMethods();
          setSelectedLinkedPaymentId(pm.id);
          setPaymentMethod(`${pm.cardBrand} •••• ${pm.last4}`);
          if (updatedCompliance) {
            setPassengerCompliance(updatedCompliance);
          }
          setFeedbackMsg(`Linked ${pm.label} for automatic ride fares & tips.`);
        }}
      />
    </div>
  );
}
