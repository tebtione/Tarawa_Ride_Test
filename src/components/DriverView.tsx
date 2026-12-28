import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Compass,
  DollarSign,
  FileCheck2,
  Flag,
  KeyRound,
  LocateFixed,
  Lock,
  MapPin,
  Phone,
  Play,
  QrCode,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Wallet,
  UserRound,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatLicenseForCountry,
  formatPhoneForCountry,
  formatPlateForCountry,
  getCountryFormatSpec,
  validateLicenseForCountry,
  validatePhoneForCountry,
  validatePlateForCountry,
} from '../lib/countryFormats.ts';
import { isStaleAvailabilityUpdate } from '../lib/driverAvailability.ts';
import {
  isSimulatedLocationSelected,
  LocationSimulationSettings,
  resolveSimulatedLocation,
} from '../lib/locationSimulation.ts';
import { formatMoney, haversineKm } from '../lib/pricing.ts';
import { resolveSyntheticHeartbeatLocation } from '../lib/syntheticLocationSimulation.ts';
import {
  CityConfig,
  CountryConfig,
  DriverComplianceStatus,
  DriverDocumentRecord,
  DriverRecord,
  PayoutRequest,
  RideMessage,
  RideRecord,
  VehicleCategory,
} from '../types/domain.ts';
import { DriverDocumentsUpload } from './DriverDocumentsUpload.tsx';
import { DriverProfileManagement } from './DriverProfileManagement.tsx';
import { DriverSafetyRules } from './DriverSafetyRules.tsx';
import { DriverWeeklyEarningsChart } from './DriverWeeklyEarningsChart.tsx';
import { MobileAppQrCard } from './MobileAppQrCard.tsx';
import { WorldMapCanvas } from './WorldMapCanvas.tsx';

interface DriverViewProps {
  countries: CountryConfig[];
  cities: CityConfig[];
  categories: VehicleCategory[];
  hasGoogleKey: boolean;
  mapProvider: 'google' | 'osm_offline';
  wsEvents: { event: string; payload: unknown; timestamp: number } | null;
  locationSimulationEnabled: boolean;
  locationSimulationSettings: LocationSimulationSettings;
  actualGpsRequired: boolean;
  selectedCountryCode: string;
  selectedCityId: number;
  onDriverPresenceChange?: () => void;
}

const OFFLINE_SYNTHETIC = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';

function computeBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

export function DriverView({
  countries,
  cities,
  categories,
  hasGoogleKey,
  mapProvider,
  wsEvents,
  locationSimulationEnabled,
  locationSimulationSettings,
  actualGpsRequired,
  selectedCountryCode,
  selectedCityId,
  onDriverPresenceChange,
}: DriverViewProps) {
  const { firebaseUser, profile, authFetch, signInWithGoogle, refreshProfile } = useAuth();
  const developmentSimulation = OFFLINE_SYNTHETIC || (
    !actualGpsRequired &&
    locationSimulationEnabled &&
    isSimulatedLocationSelected(locationSimulationSettings)
  );
  const selectedSyntheticCity = cities.find((city) => city.id === selectedCityId);
  const simulatedLocation = OFFLINE_SYNTHETIC && selectedSyntheticCity
    ? { lat: selectedSyntheticCity.centerLat + 0.0015, lng: selectedSyntheticCity.centerLng + 0.0015 }
    : developmentSimulation
      ? resolveSimulatedLocation(locationSimulationSettings)
      : null;

  const [driver, setDriver] = useState<DriverRecord | null>(null);
  const [driverCompliance, setDriverCompliance] = useState<DriverComplianceStatus | null>(null);
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);
  const [driverRefusalBlocked, setDriverRefusalBlocked] = useState(false);
  const [openRequests, setOpenRequests] = useState<RideRecord[]>([]);
  const [myTrips, setMyTrips] = useState<RideRecord[]>([]);
  const [myPayouts, setMyPayouts] = useState<PayoutRequest[]>([]);
  const [documents, setDocuments] = useState<DriverDocumentRecord[]>([]);
  const [messages, setMessages] = useState<RideMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('50');
  const [payoutMethod, setPayoutMethod] = useState('M-PAiSA / Mobile Wallet');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [availabilityConfirmed, setAvailabilityConfirmed] = useState(true);
  const [gpsPermissionStatus, setGpsPermissionStatus] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [lastGpsCoordinates, setLastGpsCoordinates] = useState<{ lat: number; lng: number } | null>(null);
  const availabilityBusyRef = useRef(false);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [acceptingRideId, setAcceptingRideId] = useState<number | null>(null);
  const [driverLiveCoords, setDriverLiveCoords] = useState<{ lat: number; lng: number; heading: number } | null>(null);
  const driverLiveCoordsRef = useRef<{ lat: number; lng: number; heading: number } | null>(null);
  const lastLocationPersistAtRef = useRef(0);
  const [simulatingDrive, setSimulatingDrive] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showDriverProfile, setShowDriverProfile] = useState(false);
  const [pickupPinInput, setPickupPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [previewRequestId, setPreviewRequestId] = useState<number | null>(null);
  const driverMapRef = useRef<HTMLDivElement | null>(null);
  const [recentCreditAlert, setRecentCreditAlert] = useState<{
    deltaUsd: number;
    newBalanceUsd: number;
    rideCode: string;
    passengerName: string;
    paymentMethod: string;
    kind: 'ride_fare' | 'tip' | 'refund';
    settledAt: string;
  } | null>(null);
  const MIN_VEHICLE_YEAR = 2015;
  const MAX_VEHICLE_YEAR = new Date().getFullYear();
  const ALLOWED_VEHICLE_YEARS = Array.from(
    { length: Math.max(1, MAX_VEHICLE_YEAR - MIN_VEHICLE_YEAR + 1) },
    (_, idx) => MAX_VEHICLE_YEAR - idx
  );

  const validateVehicleYearAndModel = (yearValue: string | number, modelValue: string) => {
    const parsedYear = Number(yearValue);
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < MIN_VEHICLE_YEAR ||
      parsedYear > MAX_VEHICLE_YEAR
    ) {
      return {
        valid: false as const,
        field: 'vehicleYear' as const,
        error: `Only vehicles made from ${MIN_VEHICLE_YEAR} to ${MAX_VEHICLE_YEAR} are allowed.`,
      };
    }
    const embeddedYears = String(modelValue || '').match(/\b(19\d{2}|20\d{2})\b/g) || [];
    for (const token of embeddedYears) {
      const y = Number(token);
      if (y < MIN_VEHICLE_YEAR || y > MAX_VEHICLE_YEAR) {
        return {
          valid: false as const,
          field: 'vehicleModel' as const,
          error: `Vehicle model year ${y} is not eligible. Only ${MIN_VEHICLE_YEAR}–${MAX_VEHICLE_YEAR} vehicles are allowed.`,
        };
      }
    }
    return { valid: true as const, year: parsedYear };
  };

  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    phone?: string;
    licenseNumber?: string;
    plateNumber?: string;
    vehicleMake?: string;
    vehicleYear?: string;
    vehicleModel?: string;
    insurancePolicy?: string;
  }>({});
  const onboardingRef = useRef<HTMLDivElement | null>(null);
  const fullNameInputRef = useRef<HTMLInputElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const licenseInputRef = useRef<HTMLInputElement | null>(null);
  const plateInputRef = useRef<HTMLInputElement | null>(null);
  const vehicleMakeRef = useRef<HTMLInputElement | null>(null);
  const vehicleYearRef = useRef<HTMLSelectElement | null>(null);
  const vehicleModelRef = useRef<HTMLInputElement | null>(null);
  const insuranceInputRef = useRef<HTMLInputElement | null>(null);

  // Onboarding form state
  const [formState, setFormState] = useState({
    fullName: profile?.fullName || '',
    phone: profile?.phone || '',
    countryCode: selectedCountryCode,
    cityId: selectedCityId || cities.find((city) => city.countryCode === selectedCountryCode)?.id || 0,
    vehicleCategorySlug: 'economy',
    vehicleMake: 'Toyota',
    vehicleModel: 'Corolla Hybrid',
    vehicleYear: String(MAX_VEHICLE_YEAR),
    plateNumber: '',
    licenseNumber: '',
    insurancePolicy: '',
  });

  useEffect(() => {
    const activeCities = cities.filter((c) => c.countryCode === selectedCountryCode);
    if (activeCities.length > 0 && !activeCities.some((c) => c.id === formState.cityId)) {
      setFormState((prev) => ({
        ...prev,
        countryCode: selectedCountryCode,
        cityId: activeCities.find((city) => city.id === selectedCityId)?.id || activeCities[0].id,
      }));
    }
  }, [cities, formState.cityId, selectedCountryCode, selectedCityId]);

  useEffect(() => {
    if (profile?.fullName && !formState.fullName) {
      setFormState((prev) => ({
        ...prev,
        fullName: profile.fullName,
        phone: profile.phone ? formatPhoneForCountry(profile.phone, prev.countryCode) : prev.phone,
      }));
    }
  }, [profile, formState.fullName]);

  useEffect(() => {
    driverLiveCoordsRef.current = driverLiveCoords;
  }, [driverLiveCoords]);

  const loadWorkspace = useCallback(
    async (coords?: { lat: number; lng: number }) => {
      if (!firebaseUser) return false;
      try {
        const query = new URLSearchParams();
        if (coords) {
          query.set('lat', String(coords.lat));
          query.set('lng', String(coords.lng));
        }
        if (OFFLINE_SYNTHETIC) {
          query.set('countryCode', selectedCountryCode);
          query.set('cityId', String(selectedCityId));
        }
        const queryString = query.toString();
        const qs = queryString ? `?${queryString}` : '';
        const res = await authFetch(`/api/driver/workspace${qs}`);
        if (res.ok) {
          const data = await res.json();
          const currentDriver = driverRef.current;
          const staleAvailability = Boolean(
            data.driver &&
              currentDriver &&
              isStaleAvailabilityUpdate(
                data.driver.lastAvailabilityAt,
                currentDriver.lastAvailabilityAt
              )
          );
          const workspaceDriver =
            staleAvailability && currentDriver
              ? {
                  ...data.driver,
                  isOnline: currentDriver.isOnline,
                  lastAvailabilityAt: currentDriver.lastAvailabilityAt,
                }
              : data.driver;
          setAvailabilityConfirmed(true);
          driverRef.current = workspaceDriver;
          setDriver(workspaceDriver);
          if (workspaceDriver) {
            setFormState((prev) => ({
              ...prev,
              fullName: prev.fullName || workspaceDriver.fullName || '',
              phone:
                prev.phone ||
                (workspaceDriver.phone ? formatPhoneForCountry(workspaceDriver.phone, workspaceDriver.countryCode) : ''),
              countryCode: workspaceDriver.countryCode || prev.countryCode,
              cityId: workspaceDriver.cityId || prev.cityId,
              vehicleCategorySlug: workspaceDriver.vehicleCategorySlug || prev.vehicleCategorySlug,
              vehicleMake: workspaceDriver.vehicleMake || prev.vehicleMake,
              vehicleModel: workspaceDriver.vehicleModel || prev.vehicleModel,
              vehicleYear: String(workspaceDriver.vehicleYear || prev.vehicleYear),
              plateNumber: prev.plateNumber || workspaceDriver.plateNumber || '',
              licenseNumber: prev.licenseNumber || workspaceDriver.licenseNumber || '',
              insurancePolicy: prev.insurancePolicy || workspaceDriver.insurancePolicy || '',
            }));
          }
          if (workspaceDriver && !driverLiveCoordsRef.current) {
            const initial = {
              lat: workspaceDriver.currentLat,
              lng: workspaceDriver.currentLng,
              heading: workspaceDriver.heading ?? 0,
            };
            driverLiveCoordsRef.current = initial;
            setDriverLiveCoords(initial);
          }
          if (!staleAvailability) {
            setOpenRequests(data.openRequests || []);
          } else if (!currentDriver?.isOnline) {
            setOpenRequests([]);
          }
          setMyTrips(data.myTrips || []);
          setMyPayouts(data.myPayouts || []);
          setDocuments(data.documents || []);
          setDriverCompliance(data.compliance || null);
          return true;
        }
      } catch {
        // Keep cached workspace
      } finally {
        setWorkspaceLoaded(true);
      }
      return false;
    },
    [firebaseUser, authFetch, selectedCountryCode, selectedCityId]
  );

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (firebaseUser) void loadWorkspace();
  }, [firebaseUser, selectedCountryCode, selectedCityId, loadWorkspace]);

  // Listen to WebSocket dispatch & chat events
  useEffect(() => {
    if (!wsEvents) return;
    if (wsEvents.event === 'ws:reconnected') {
      void loadWorkspace();
    } else if (wsEvents.event === 'driver:location') {
      const update = wsEvents.payload as Partial<DriverRecord> & { uid?: string; lat?: number; lng?: number };
      if (update.uid && update.uid === (driver?.uid || profile?.uid) && typeof update.isOnline === 'boolean') {
        const currentDriver = driverRef.current;
        if (
          !isStaleAvailabilityUpdate(
            update.lastAvailabilityAt,
            currentDriver?.lastAvailabilityAt
          )
        ) {
          setAvailabilityConfirmed(true);
          if (currentDriver) {
            const nextDriver = {
              ...currentDriver,
              isOnline: update.isOnline,
              ...(update.lastAvailabilityAt !== undefined
                ? { lastAvailabilityAt: update.lastAvailabilityAt }
                : {}),
            };
            driverRef.current = nextDriver;
            setDriver(nextDriver);
          }
          if (!update.isOnline) setOpenRequests([]);
        }
      }
    } else if (wsEvents.event === 'ride:created') {
      const created = wsEvents.payload as RideRecord;
      setOpenRequests((prev) => {
        if (prev.some((r) => r.id === created.id)) return prev;
        const refLat = driverLiveCoords?.lat ?? driver?.currentLat;
        const refLng = driverLiveCoords?.lng ?? driver?.currentLng;
        const dist =
          refLat != null && refLng != null
            ? haversineKm(refLat, refLng, created.pickupLat, created.pickupLng)
            : null;
        return [{ ...created, distanceFromDriverKm: dist }, ...prev];
      });
    } else if (wsEvents.event === 'ride:updated') {
      const updated = wsEvents.payload as RideRecord;
      setOpenRequests((prev) => prev.filter((r) => r.id !== updated.id));
      const myUid = driver?.uid || profile?.uid;
      setMyTrips((prev) => {
        const exists = prev.some((r) => r.id === updated.id);
        if (exists) return prev.map((r) => (r.id === updated.id ? updated : r));
        if (myUid && updated.driverUid === myUid) return [updated, ...prev];
        return prev;
      });
    } else if (wsEvents.event === 'driver:earnings') {
      const evt = wsEvents.payload as {
        driverUid?: string;
        rideId?: number;
        rideCode?: string;
        passengerName?: string;
        paymentMethod?: string;
        deltaUsd?: number;
        availableBalanceUsd?: number;
        settledAt?: string;
        kind?: 'ride_fare' | 'tip' | 'refund';
      };
      const myUid = driver?.uid || profile?.uid;
      if (myUid && evt.driverUid === myUid && typeof evt.availableBalanceUsd === 'number') {
        const nextBal = evt.availableBalanceUsd;
        setDriver((prev) => (prev ? { ...prev, availableBalanceUsd: nextBal } : prev));
        if (typeof evt.deltaUsd === 'number' && evt.deltaUsd !== 0) {
          setRecentCreditAlert({
            deltaUsd: evt.deltaUsd,
            newBalanceUsd: nextBal,
            rideCode: evt.rideCode || '',
            passengerName: evt.passengerName || 'Passenger',
            paymentMethod: evt.paymentMethod || 'Linked Card',
            kind: evt.kind || 'ride_fare',
            settledAt: evt.settledAt || new Date().toISOString(),
          });
        }
      }
    } else if (wsEvents.event === 'chat:message') {
      const msg = wsEvents.payload as RideMessage;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    }
  }, [wsEvents, driverLiveCoords, driver, profile?.uid, loadWorkspace]);

  const activeTrip = myTrips.find((r) => ['accepted', 'arriving', 'in_progress'].includes(r.status)) || null;
  const activeTripRef = useRef<RideRecord | null>(null);
  const driverRef = useRef<DriverRecord | null>(null);
  useEffect(() => {
    activeTripRef.current = activeTrip;
    driverRef.current = driver;
  }, [activeTrip, driver]);

  // Refresh workspace during availability or an active trip, including after server-side offline transitions.
  useEffect(() => {
    if (!firebaseUser || (!driver?.isOnline && !activeTrip)) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void loadWorkspace();
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [firebaseUser, driver?.isOnline, activeTrip?.id, loadWorkspace]);

  useEffect(() => {
    if (!activeTrip || !firebaseUser) return;
    authFetch(`/api/rides/${activeTrip.id}/messages`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.messages) setMessages(d.messages);
      })
      .catch(() => {});
  }, [activeTrip?.id, firebaseUser, authFetch]);

  // Broadcast live location helper (WebSocket + state)
  const pushDriverLocation = useCallback(
    (lat: number, lng: number, heading = 0, persistHttp = false, simulated = false) => {
      const nextCoords = { lat, lng, heading };
      driverLiveCoordsRef.current = nextCoords;
      setDriverLiveCoords(nextCoords);
      setDriver((prev) => (prev ? { ...prev, currentLat: lat, currentLng: lng, heading } : prev));
      if (persistHttp && firebaseUser) {
        lastLocationPersistAtRef.current = Date.now();
        authFetch('/api/driver/location', {
          method: 'POST',
          body: JSON.stringify({
            lat,
            lng,
            heading,
            ...(simulated ? { developmentSimulation: true } : {}),
          }),
        })
          .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              setStatusMsg(data.error || 'Location update was rejected by the server.');
              await loadWorkspace();
            } else if (data.warning) {
              setStatusMsg(data.warning);
              await loadWorkspace();
              onDriverPresenceChange?.();
            }
          })
          .catch(() => {
            setStatusMsg('Network error updating driver location. Reconnecting will retry.');
          });
      }
    },
    [firebaseUser, authFetch, loadWorkspace, onDriverPresenceChange]
  );

  // Keep location updates alive for availability and active-trip tracking only.
  useEffect(() => {
    if ((!driver?.isOnline && !activeTrip) || simulatingDrive) return;
    if (developmentSimulation) {
      if (!simulatedLocation) {
        setStatusMsg('Enter valid simulated latitude and longitude coordinates.');
        return;
      }
      const updateSimulatedLocation = () => {
        const location = resolveSyntheticHeartbeatLocation(
          Boolean(activeTrip),
          driverLiveCoordsRef.current,
          simulatedLocation
        );
        pushDriverLocation(location.lat, location.lng, location.heading, true, true);
      };
      updateSimulatedLocation();
      const heartbeat = window.setInterval(updateSimulatedLocation, 30_000);
      return () => window.clearInterval(heartbeat);
    }
    if (!navigator.geolocation) {
      setStatusMsg('Location access is unavailable; your availability will expire until GPS is restored.');
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lng = Math.round(pos.coords.longitude * 100000) / 100000;
        const heading =
          pos.coords.heading != null && Number.isFinite(pos.coords.heading)
            ? Math.min(359.99, Math.max(0, pos.coords.heading))
            : 0;
        const shouldPersist = Date.now() - lastLocationPersistAtRef.current >= 30_000;
        pushDriverLocation(lat, lng, heading, shouldPersist);
      },
      () => {
        setStatusMsg('Location permission is unavailable. You may finish an active trip, but availability will expire unless GPS is restored.');
      },
      { enableHighAccuracy: false, maximumAge: 15000, timeout: 12000 }
    );
    const heartbeat = window.setInterval(() => {
      const coords = driverLiveCoordsRef.current;
      if (coords && document.visibilityState !== 'hidden') {
        pushDriverLocation(coords.lat, coords.lng, coords.heading, true);
      }
    }, 30_000);
    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(heartbeat);
    };
  }, [
    driver?.isOnline,
    activeTrip?.id,
    simulatingDrive,
    developmentSimulation,
    simulatedLocation?.lat,
    simulatedLocation?.lng,
    pushDriverLocation,
  ]);

  // Live Drive Route Runner (moves driver smoothly along active trip route so live tracking works on any device)
  useEffect(() => {
    if (!simulatingDrive || !activeTrip || !driver) return;

    const timer = setInterval(() => {
      const currentDriver = driverRef.current;
      const currentTrip = activeTripRef.current;
      if (!currentDriver || !currentTrip) return;
      const currentCoords = driverLiveCoordsRef.current;
      const startLat = currentCoords?.lat ?? currentDriver.currentLat;
      const startLng = currentCoords?.lng ?? currentDriver.currentLng;
      const targetLat =
        currentTrip.status === 'in_progress' ? currentTrip.dropoffLat : currentTrip.pickupLat;
      const targetLng =
        currentTrip.status === 'in_progress' ? currentTrip.dropoffLng : currentTrip.pickupLng;
      const remaining = haversineKm(startLat, startLng, targetLat, targetLng);
      if (remaining <= 0.08) {
        const heading = currentCoords?.heading ?? 0;
        pushDriverLocation(targetLat, targetLng, heading, true, developmentSimulation);
        setSimulatingDrive(false);
        setStatusMsg(
          currentTrip.status === 'in_progress'
            ? 'Reached passenger destination! Click "Complete Trip & Settle Fare".'
            : 'Arrived at passenger pickup! Mark Arrived or Start Trip Navigation.'
        );
        return;
      }

      const stepRatio = Math.min(0.22, Math.max(0.08, 0.18 / Math.max(0.4, remaining)));
      const nextLat = Math.round((startLat + (targetLat - startLat) * stepRatio) * 100000) / 100000;
      const nextLng = Math.round((startLng + (targetLng - startLng) * stepRatio) * 100000) / 100000;
      const heading = computeBearingDeg(startLat, startLng, nextLat, nextLng);
      const shouldPersist = Date.now() - lastLocationPersistAtRef.current >= 5_000;
      pushDriverLocation(nextLat, nextLng, heading, shouldPersist, developmentSimulation);
    }, 1500);

    return () => clearInterval(timer);
  }, [simulatingDrive, activeTrip?.id, driver?.uid, developmentSimulation, pushDriverLocation]);

  const handleSubmitOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    const phoneCheck = validatePhoneForCountry(formState.phone, formState.countryCode);
    const licenseCheck = validateLicenseForCountry(formState.licenseNumber, formState.countryCode);
    const plateCheck = validatePlateForCountry(formState.plateNumber, formState.countryCode);
    const vehicleYearCheck = validateVehicleYearAndModel(
      formState.vehicleYear,
      formState.vehicleModel
    );

    const nextErrors: {
      fullName?: string;
      phone?: string;
      licenseNumber?: string;
      plateNumber?: string;
      vehicleMake?: string;
      vehicleYear?: string;
      vehicleModel?: string;
      insurancePolicy?: string;
    } = {};
    if (formState.fullName.trim().length < 2) {
      nextErrors.fullName = 'Please enter your legal full name.';
    }
    if (!phoneCheck.valid) nextErrors.phone = phoneCheck.error;
    if (!plateCheck.valid) nextErrors.plateNumber = plateCheck.error;
    if (formState.vehicleMake.trim().length < 2) {
      nextErrors.vehicleMake = 'Please enter your vehicle make (e.g. Toyota).';
    }
    if (!licenseCheck.valid) nextErrors.licenseNumber = licenseCheck.error;
    if (!vehicleYearCheck.valid) {
      nextErrors[vehicleYearCheck.field] = vehicleYearCheck.error;
    }
    const selectedMarketConfig = countries.find((c) => c.code === formState.countryCode);
    const insuranceRequiredNow = Boolean(
      selectedMarketConfig?.commercialInsuranceRequired ?? driverCompliance?.commercialInsuranceRequired
    );
    const cleanInsurance = formState.insurancePolicy.trim();
    if (insuranceRequiredNow && cleanInsurance.length < 3) {
      nextErrors.insurancePolicy = 'Please enter your commercial insurance policy number.';
    } else if (!insuranceRequiredNow && cleanInsurance.length > 0 && cleanInsurance.length < 3) {
      nextErrors.insurancePolicy =
        'Enter at least 3 characters for your policy #, or leave blank if you do not have one.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormState((prev) => ({
        ...prev,
        phone: phoneCheck.formatted || prev.phone,
        licenseNumber: licenseCheck.formatted || prev.licenseNumber,
        plateNumber: plateCheck.formatted || prev.plateNumber,
      }));
      const firstErr =
        nextErrors.fullName ||
        nextErrors.phone ||
        nextErrors.plateNumber ||
        nextErrors.vehicleMake ||
        nextErrors.vehicleModel ||
        nextErrors.vehicleYear ||
        nextErrors.licenseNumber ||
        nextErrors.insurancePolicy ||
        'Check highlighted fields.';
      setStatusMsg(firstErr);
      if (nextErrors.fullName) fullNameInputRef.current?.focus();
      else if (nextErrors.phone) phoneInputRef.current?.focus();
      else if (nextErrors.plateNumber) plateInputRef.current?.focus();
      else if (nextErrors.vehicleMake) vehicleMakeRef.current?.focus();
      else if (nextErrors.vehicleModel) vehicleModelRef.current?.focus();
      else if (nextErrors.vehicleYear) vehicleYearRef.current?.focus();
      else if (nextErrors.licenseNumber) licenseInputRef.current?.focus();
      else if (nextErrors.insurancePolicy) insuranceInputRef.current?.focus();
      return;
    }

    setFieldErrors({});
    const formattedPayload = {
      ...formState,
      phone: phoneCheck.formatted,
      licenseNumber: licenseCheck.formatted,
      plateNumber: plateCheck.formatted,
      cityId: Number(formState.cityId),
      vehicleYear: vehicleYearCheck.year,
      ...(driverLiveCoords ? { lat: driverLiveCoords.lat, lng: driverLiveCoords.lng } : {}),
    };
    setFormState((prev) => ({
      ...prev,
      phone: phoneCheck.formatted,
      licenseNumber: licenseCheck.formatted,
      plateNumber: plateCheck.formatted,
    }));

    if (onboardingBusy) return;
    setOnboardingBusy(true);
    try {
      const res = await authFetch('/api/driver/register', {
        method: 'POST',
        body: JSON.stringify(formattedPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (
          data.field &&
          ['phone', 'licenseNumber', 'plateNumber', 'vehicleYear', 'vehicleModel', 'insurancePolicy'].includes(
            data.field
          )
        ) {
          setFieldErrors({ [data.field]: data.error });
          if (data.field === 'phone') phoneInputRef.current?.focus();
          if (data.field === 'plateNumber') plateInputRef.current?.focus();
          if (data.field === 'vehicleModel') vehicleModelRef.current?.focus();
          if (data.field === 'vehicleYear') vehicleYearRef.current?.focus();
          if (data.field === 'licenseNumber') licenseInputRef.current?.focus();
          if (data.field === 'insurancePolicy') insuranceInputRef.current?.focus();
        }
        setStatusMsg(data.error || 'Could not submit driver verification.');
      } else {
        setDriver(data.driver);
        setDriverLiveCoords({
          lat: data.driver.currentLat,
          lng: data.driver.currentLng,
          heading: data.driver.heading ?? 0,
        });
        setStatusMsg(
          'Driver & vehicle details saved! Complete any remaining documents and safety checklist below to unlock Driver Dispatch.'
        );
        setDriverRefusalBlocked(false);
        await refreshProfile();
        await loadWorkspace();
        onDriverPresenceChange?.();
      }
    } catch {
      setStatusMsg('Network error saving driver details. Please retry.');
    } finally {
      setOnboardingBusy(false);
    }
  };

  const handleUploadDocument = async (payload: {
    docType: string;
    docTitle: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    dataUrl: string;
    expiryDate: string;
    notes: string;
  }) => {
    const res = await authFetch('/api/driver/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Unable to upload safety document.');
    }
    setDocuments((prev) => [data.document, ...prev]);
    setDriverRefusalBlocked(false);
    setStatusMsg(`${payload.docTitle} uploaded to your safety compliance vault.`);
    await loadWorkspace();
    onDriverPresenceChange?.();
  };

  const handleDeleteDocument = async (id: number) => {
    const res = await authFetch(`/api/driver/documents/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      setStatusMsg('Document removed.');
      await loadWorkspace();
      onDriverPresenceChange?.();
    }
  };

  const handleSafetyAcknowledge = async (checklistDone: boolean) => {
    const res = await authFetch('/api/driver/safety-ack', {
      method: 'POST',
      body: JSON.stringify({ safetyChecklistDone: checklistDone }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || 'Please submit your driver onboarding profile first.');
      onboardingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      setDriver(data.driver);
      setDriverRefusalBlocked(false);
      setStatusMsg('Safety, crime-prevention & legal compliance rules acknowledged.');
      await loadWorkspace();
    }
  };

  const applyAvailability = async (targetOnline: boolean) => {
    if (availabilityBusyRef.current) return;
    availabilityBusyRef.current = true;
    setAvailabilityBusy(true);
    setStatusMsg(null);
    try {
      let location: { lat: number; lng: number; heading: number } | null = null;
      if (targetOnline) {
        if (developmentSimulation) {
          if (!simulatedLocation) {
            setStatusMsg('Enter valid simulated latitude and longitude coordinates.');
            return;
          }
          location = { ...simulatedLocation, heading: 0 };
        } else {
          if (!navigator.geolocation) {
            setGpsPermissionStatus('denied');
            setStatusMsg('Location access is required to go online. Use a device with GPS support.');
            return;
          }
          location = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(
              (pos) =>
                {
                  setGpsPermissionStatus('granted');
                  resolve({
                    lat: Math.round(pos.coords.latitude * 100000) / 100000,
                    lng: Math.round(pos.coords.longitude * 100000) / 100000,
                    heading:
                      pos.coords.heading != null && Number.isFinite(pos.coords.heading)
                        ? Math.min(359.99, Math.max(0, pos.coords.heading))
                        : 0,
                  });
                },
              (error) =>
                {
                  setGpsPermissionStatus('denied');
                  reject(new Error(
                    error.code === error.PERMISSION_DENIED
                      ? 'Location permission is required before you can go online.'
                      : 'Unable to determine your current location. Check GPS and try again.'
                  ));
                },
              { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 }
            );
          });
        }
      } else {
        setSimulatingDrive(false);
      }

      if (location) setLastGpsCoordinates({ lat: location.lat, lng: location.lng });
      const res = await authFetch('/api/driver/availability', {
        method: 'PATCH',
        body: JSON.stringify({
          isOnline: targetOnline,
          ...(location ? { lat: location.lat, lng: location.lng, heading: location.heading } : {}),
          ...(targetOnline && developmentSimulation ? { developmentSimulation: true } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const refreshed = await loadWorkspace();
        if (!refreshed) setAvailabilityConfirmed(false);
        setStatusMsg(
          `${data.error || 'Unable to change online status.'}${
            refreshed ? '' : ' Current availability could not be confirmed. Refresh the page before trying again.'
          }`
        );
      } else {
        setAvailabilityConfirmed(true);
        driverRef.current = data.driver;
        setDriver(data.driver);
        if (!targetOnline) setOpenRequests([]);
        const nextCoords = {
          lat: data.driver.currentLat,
          lng: data.driver.currentLng,
          heading: data.driver.heading ?? 0,
        };
        driverLiveCoordsRef.current = nextCoords;
        setDriverLiveCoords(nextCoords);
        driverLiveCoordsRef.current = nextCoords;
        await refreshProfile();
        if (targetOnline) await loadWorkspace();
        setStatusMsg(
          targetOnline
            ? 'You are now ONLINE and eligible to receive requests from passengers in your operating area.'
            : 'You are now OFFLINE and will not receive new ride requests.'
        );
        onDriverPresenceChange?.();
        lastLocationPersistAtRef.current = Date.now();
      }
    } catch (error) {
      const refreshed = await loadWorkspace();
      if (!refreshed) setAvailabilityConfirmed(false);
      setStatusMsg(
        `${error instanceof Error ? error.message : 'Network error updating availability.'}${
          refreshed ? '' : ' The server may have received the change, but current availability could not be confirmed. Refresh the page before trying again.'
        }`
      );
    } finally {
      availabilityBusyRef.current = false;
      setAvailabilityBusy(false);
    }
  };

  const handleSetOnlineOffline = (targetOnline: boolean) => {
    if (availabilityBusyRef.current) return;
    void applyAvailability(targetOnline);
  };

  const handleSnapMyGps = () => {
    if (developmentSimulation) {
      if (!simulatedLocation) {
        setStatusMsg('Enter valid simulated latitude and longitude coordinates.');
        return;
      }
      pushDriverLocation(
        simulatedLocation.lat,
        simulatedLocation.lng,
        0,
        Boolean(driver?.isOnline || activeTrip),
        true
      );
      loadWorkspace(simulatedLocation);
      setStatusMsg(
        `Simulated driver location set to ${simulatedLocation.lat.toFixed(5)}, ${simulatedLocation.lng.toFixed(5)}.`
      );
      return;
    }
    if (!navigator.geolocation) {
      setStatusMsg('GPS is unavailable in this browser. Tap the map to set your driver position.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lng = Math.round(pos.coords.longitude * 100000) / 100000;
        const heading =
          pos.coords.heading != null && Number.isFinite(pos.coords.heading)
            ? Math.min(359.99, Math.max(0, pos.coords.heading))
            : 0;
        pushDriverLocation(lat, lng, heading, Boolean(driver?.isOnline || activeTrip));
        loadWorkspace({ lat, lng });
        setStatusMsg(
          driver?.isOnline || activeTrip
            ? `Driver GPS updated to ${lat.toFixed(4)}, ${lng.toFixed(4)}.`
            : 'Current location preview updated. Go online to share your availability with passengers.'
        );
      },
      () => {
        setStatusMsg('Location permission declined. Tap anywhere on the map to place your vehicle.');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleAcceptRide = async (rideId: number) => {
    if (acceptingRideId != null) return;
    setAcceptingRideId(rideId);
    try {
      const res = await authFetch(`/api/driver/rides/${rideId}/accept`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Could not accept ride.');
      } else {
        setOpenRequests((prev) => prev.filter((r) => r.id !== rideId));
        setMyTrips((prev) => {
          const exists = prev.some((r) => r.id === data.ride.id);
          return exists
            ? prev.map((r) => (r.id === data.ride.id ? data.ride : r))
            : [data.ride, ...prev];
        });
        if (data.driver) {
          setDriver(data.driver);
        }
        if (data.settlement && data.settlement.creditedUsd > 0) {
          setRecentCreditAlert({
            deltaUsd: data.settlement.creditedUsd,
            newBalanceUsd: data.settlement.newBalanceUsd,
            rideCode: data.settlement.rideCode || data.ride.rideCode,
            passengerName: data.settlement.passengerName || data.ride.passengerName,
            paymentMethod: data.settlement.paymentMethod || data.ride.paymentMethod,
            kind: 'ride_fare',
            settledAt: data.settlement.settledAt || new Date().toISOString(),
          });
          setStatusMsg(
            `Ride accepted! +$${Number(data.settlement.creditedUsd).toFixed(2)} USD credited straight into your earnings account (New Balance: $${Number(data.settlement.newBalanceUsd).toFixed(2)} USD).`
          );
        } else {
          setStatusMsg('Ride accepted! Live route tracking is now active for you and the passenger.');
        }
      }
    } catch {
      setStatusMsg('Network error accepting ride. Please try again.');
    } finally {
      setAcceptingRideId(null);
    }
  };

  const handleDeclineRide = async (rideId: number) => {
    try {
      const res = await authFetch(`/api/driver/rides/${rideId}/decline`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Could not decline ride.');
        return;
      }
      setOpenRequests((prev) => prev.filter((ride) => ride.id !== rideId));
      if (data.ride) setMyTrips((prev) => [data.ride, ...prev.filter((ride) => ride.id !== rideId)]);
      setStatusMsg('Synthetic ride request declined.');
    } catch {
      setStatusMsg('Unable to decline the synthetic ride request.');
    }
  };

  const handleAdvanceStatus = async (
    rideId: number,
    status: 'arriving' | 'in_progress' | 'completed',
    pickupPin?: string
  ) => {
    if (status === 'in_progress') {
      const cleanPin = String(pickupPin || '').trim();
      if (!/^\d{4}$/.test(cleanPin)) {
        setPinError('Enter the 4-digit PIN from the passenger before starting the trip.');
        return;
      }
      setPinBusy(true);
      setPinError(null);
    }
    try {
      const res = await authFetch(`/api/driver/rides/${rideId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          ...(pickupPin !== undefined ? { pickupPin: String(pickupPin).trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (status === 'in_progress') {
          setPinError(data.error || 'Incorrect 4-digit Passenger PIN.');
        } else {
          setStatusMsg(data.error || 'Unable to update trip status.');
        }
        return;
      }
      setMyTrips((prev) => prev.map((r) => (r.id === rideId ? data.ride : r)));
      if (data.driver) {
        setDriver(data.driver);
      }
      if (status === 'in_progress') {
        setPickupPinInput('');
        setPinError(null);
        setStatusMsg('Passenger PIN verified! You can now drive to the destination.');
      } else if (status === 'completed') {
        setSimulatingDrive(false);
        void loadWorkspace();
        setStatusMsg(
          OFFLINE_SYNTHETIC
            ? 'Synthetic trip completed. Earnings are recorded for testing only and are not payable.'
            : data.alreadySettled
            ? 'Trip completed! Fare was already credited instantly to your earnings account.'
            : 'Trip completed! Earnings and commission statement updated immediately.'
        );
      }
    } finally {
      if (status === 'in_progress') setPinBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip || !chatText.trim()) return;
    const body = chatText.trim();
    setChatText('');
    try {
      const res = await authFetch(`/api/rides/${activeTrip.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, senderRole: 'driver' }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
      } else {
        const err = await res.json().catch(() => ({}));
        setChatText(body);
        setStatusMsg(err.error || 'Unable to send message.');
      }
    } catch {
      setChatText(body);
      setStatusMsg('Network error sending message.');
    }
  };

  const handlePayoutRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/driver/payouts', {
        method: 'POST',
        body: JSON.stringify({
          amountUsd: Number(payoutAmount),
          payoutMethod,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Unable to request payout.');
      } else {
        setStatusMsg('Payout request submitted for settlement.');
        await loadWorkspace();
      }
    } catch {
      setStatusMsg('Network error submitting payout request. Please retry.');
    }
  };

  const driverLat = driverLiveCoords?.lat ?? driver?.currentLat;
  const driverLng = driverLiveCoords?.lng ?? driver?.currentLng;

  const sortedOpenRequests = useMemo(() => {
    return openRequests
      .map((req) => {
        const dist =
          driverLat != null && driverLng != null
            ? haversineKm(driverLat, driverLng, req.pickupLat, req.pickupLng)
            : req.distanceFromDriverKm ?? null;
        return { ...req, distanceFromDriverKm: dist };
      })
      .sort((a, b) => {
        if (a.distanceFromDriverKm != null && b.distanceFromDriverKm != null) {
          return a.distanceFromDriverKm - b.distanceFromDriverKm;
        }
        return 0;
      });
  }, [openRequests, driverLat, driverLng]);

  const selectedOpenRequest = useMemo(() => {
    if (sortedOpenRequests.length === 0) return null;
    if (previewRequestId != null) {
      const match = sortedOpenRequests.find((r) => r.id === previewRequestId);
      if (match) return match;
    }
    return sortedOpenRequests[0];
  }, [sortedOpenRequests, previewRequestId]);

  const mapTrip = activeTrip || selectedOpenRequest || null;

  if (!firebaseUser) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16 text-center space-y-4">
        <h2 className="text-2xl font-bold text-slate-950">Driver Partner Portal</h2>
        <p className="text-sm text-slate-600">
          Sign in with your Google account to register your vehicle, complete license &amp; verification steps, go online, and manage earnings across Kiribati.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const driverCountry = countries.find((c) => c.code === (driver?.countryCode || formState.countryCode)) || countries[0];
  const driverCity = cities.find((c) => c.id === (driver?.cityId || formState.cityId)) || cities[0];
  const formCountrySpec = getCountryFormatSpec(formState.countryCode);
  const completedTrips = myTrips.filter((t) => t.status === 'completed');
  const settledTrips = myTrips.filter(
    (t) => t.status === 'completed' || (t.status !== 'cancelled' && t.paymentStatus === 'captured')
  );
  const totalNetEarnedUsd = settledTrips.reduce((sum, t) => sum + t.driverEarningsUsd, 0);
  const totalCommissionPaidUsd = settledTrips.reduce((sum, t) => sum + t.commissionAmountUsd, 0);
  const isOnline = Boolean(driver?.isOnline);
  const displayOnline = availabilityConfirmed && isOnline;

  const currentDriverPos = {
    lat: driverLat ?? driverCity?.centerLat ?? 1.3291,
    lng: driverLng ?? driverCity?.centerLng ?? 172.979,
    heading: driverLiveCoords?.heading ?? driver?.heading ?? 0,
  };

  const isInsuranceRequired = Boolean(
    driverCountry?.commercialInsuranceRequired ?? driverCompliance?.commercialInsuranceRequired
  );
  const optionalDocTypes = isInsuranceRequired
    ? new Set(['vehicle_photo'])
    : new Set(['vehicle_photo', 'commercial_insurance']);
  const driverUploadedCount =
    driverCompliance?.uploadedDocCount ??
    new Set(
      documents
        .filter((d) => {
          if (d.status !== 'verified' || optionalDocTypes.has(d.docType)) return false;
          if (!d.expiryDate) return true;
          return /^\d{4}-\d{2}-\d{2}$/.test(d.expiryDate) &&
            d.expiryDate >= new Date().toISOString().slice(0, 10);
        })
        .map((d) => d.docType)
    ).size;
  const driverRequiredCount = driverCompliance?.requiredDocCount ?? (isInsuranceRequired ? 6 : 5);
  const driverProfileDone = driverCompliance ? driverCompliance.hasProfile : Boolean(driver);
  const driverDocsDone = driverUploadedCount >= driverRequiredCount;
  const driverSafetyDone = driverCompliance
    ? driverCompliance.safetyChecklistDone
    : Boolean(driver?.safetyChecklistDone);
  const driverApprovalDone = Boolean(driverCompliance?.verificationApproved);
  const driverBackgroundCheckDone = Boolean(driverCompliance?.backgroundCheckPassed);
  const isReadyToDrive = Boolean(driverCompliance?.isReadyToDrive);
  const driverStepsDone = [
    driverProfileDone,
    driverDocsDone,
    driverSafetyDone,
    driverApprovalDone,
    driverBackgroundCheckDone,
  ].filter(Boolean).length;
  const driverStepCount = 5;
  const driverMissingList = driverCompliance?.missingRequirements ?? [
    'Driver compliance status could not be confirmed. Refresh the page and try again.',
  ];

  if (!workspaceLoaded) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-2">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          Checking Driver Credentials &amp; Compliance Documents...
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Verifying vehicle registration, license documents, and safety checklist status.
        </p>
      </div>
    );
  }

  if (showDriverProfile && driver) {
    return (
      <DriverProfileManagement
        driver={driver}
        categories={categories}
        documents={documents}
        insuranceRequired={isInsuranceRequired}
        onBack={() => setShowDriverProfile(false)}
        onSaved={async () => {
          await loadWorkspace();
          await refreshProfile();
        }}
        onUpload={handleUploadDocument}
        onDelete={handleDeleteDocument}
      />
    );
  }

  // STRICT BLOCKING GATE: Driver cannot go online, see requests, or drive until 100% verified
  if (!isReadyToDrive) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {driver && (
          <button
            type="button"
            onClick={() => setShowDriverProfile(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <UserRound className="h-4 w-4" />
            Edit Driver Profile
          </button>
        )}
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between gap-3">
            <span>{statusMsg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              className="font-semibold hover:underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Strict Driver Lock Header */}
        <div className="p-5 sm:p-6 rounded-2xl bg-slate-950 text-white border border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Driver Verification · {driverStepsDone}/{driverStepCount} Requirements Complete</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight font-display">
                Complete Your Driver Verification to Unlock Driver Mode
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Driver mode unlocks after your profile is complete, all {driverRequiredCount} required documents are
                verified, the safety checklist is signed, and an administrator approves your driver account and
                background check. Uploading a document submits it for review; it does not verify it automatically.
              </p>
            </div>
            <div className="shrink-0 text-left sm:text-right">
              <p className="text-3xl font-extrabold font-mono tabular-nums text-teal-400">
                {Math.round((driverStepsDone / driverStepCount) * 100)}%
              </p>
              <p className="text-[11px] text-slate-400">Driver Compliance</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1 text-xs">
            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 ${
                driverProfileDone
                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  driverProfileDone ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span>1. Driver &amp; Vehicle Profile</span>
            </div>
            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 ${
                driverDocsDone
                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  driverDocsDone ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span>
                2. Legal &amp; Safety Docs · Verified ({driverUploadedCount}/{driverRequiredCount})
              </span>
            </div>
            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 ${
                driverSafetyDone
                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  driverSafetyDone ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span>3. Driver Safety Checklist</span>
            </div>
            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 ${
                driverApprovalDone
                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  driverApprovalDone ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span>4. Driver Account Approval</span>
            </div>
            <div
              className={`p-3 rounded-xl border flex items-center gap-2.5 ${
                driverBackgroundCheckDone
                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  driverBackgroundCheckDone ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span>5. Background Check</span>
            </div>
          </div>
        </div>

        {/* Refusal / Skip Block Warning */}
        {driverRefusalBlocked && (
          <div
            role="alert"
            className="p-4 sm:p-5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 space-y-2"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="text-sm font-bold text-red-900 dark:text-red-200">
                  Driver Mode Is Still Locked
                </h2>
                <p className="text-xs text-red-800 dark:text-red-300 leading-relaxed">
                  Uploaded documents remain pending until an administrator verifies them. Your account also needs
                  driver approval and a passed background check. Current outstanding requirements:
                </p>
                <ul className="list-disc pl-5 text-xs text-red-800 dark:text-red-300 space-y-0.5">
                  {driverMissingList.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Step 1: Driver & Vehicle Onboarding Form */}
        <div
          ref={onboardingRef}
          className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                Step 1 · Driver &amp; Vehicle Registration ({formCountrySpec.name})
              </h2>
            </div>
            <span
              className={`text-xs font-semibold ${
                driverProfileDone
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {driverProfileDone ? 'Saved' : 'Required'}
            </span>
          </div>

          <form
            onSubmit={handleSubmitOnboarding}
            noValidate
            className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Legal Full Name
              </label>
              <input
                ref={fullNameInputRef}
                required
                value={formState.fullName}
                onChange={(e) => {
                  setFormState({ ...formState, fullName: e.target.value });
                  if (fieldErrors.fullName) setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                }}
                placeholder="Legal Full Name"
                className={`w-full min-h-[42px] px-3 rounded-xl border bg-white dark:bg-slate-950 text-slate-950 dark:text-white ${
                  fieldErrors.fullName
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              {fieldErrors.fullName && (
                <p className="text-[11px] text-red-600 mt-1">{fieldErrors.fullName}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mobile Phone ({formCountrySpec.name})
              </label>
              <input
                ref={phoneInputRef}
                required
                value={formState.phone}
                onChange={(e) => {
                  const formatted = formatPhoneForCountry(e.target.value, formState.countryCode);
                  setFormState({ ...formState, phone: formatted });
                  if (fieldErrors.phone) {
                    const check = validatePhoneForCountry(formatted, formState.countryCode);
                    setFieldErrors((prev) => ({
                      ...prev,
                      phone: check.valid ? undefined : check.error,
                    }));
                  }
                }}
                placeholder={formCountrySpec.phoneExample}
                className={`w-full min-h-[42px] px-3 rounded-xl border font-mono bg-white dark:bg-slate-950 text-slate-950 dark:text-white ${
                  fieldErrors.phone
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              {fieldErrors.phone ? (
                <p className="text-[11px] text-red-600 mt-1 flex items-start gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{fieldErrors.phone}</span>
                </p>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {formCountrySpec.phonePatternHint}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Country / Region
              </label>
              <div className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 text-slate-950 dark:text-white flex items-center justify-between text-xs font-semibold">
                <span>{driverCountry.name} ({driverCountry.currencyCode})</span>
                <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">{driverCountry.code} · {formCountrySpec.dialCode}</span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Operating Area
              </label>
              <select
                value={formState.cityId}
                onChange={(e) => setFormState({ ...formState, cityId: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white"
              >
                {cities
                  .filter((c) => c.countryCode === formState.countryCode)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Vehicle Category
              </label>
              <select
                value={formState.vehicleCategorySlug}
                onChange={(e) =>
                  setFormState({ ...formState, vehicleCategorySlug: e.target.value })
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white"
              >
                {categories.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                License Plate ({formCountrySpec.name})
              </label>
              <input
                ref={plateInputRef}
                required
                value={formState.plateNumber}
                onChange={(e) => {
                  const formatted = formatPlateForCountry(e.target.value);
                  setFormState({ ...formState, plateNumber: formatted });
                }}
                placeholder={formCountrySpec.plateExample}
                className={`w-full min-h-[42px] px-3 rounded-xl border uppercase font-mono bg-white dark:bg-slate-950 text-slate-950 dark:text-white ${
                  fieldErrors.plateNumber
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              {fieldErrors.plateNumber ? (
                <p className="text-[11px] text-red-600 mt-1">{fieldErrors.plateNumber}</p>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {formCountrySpec.plateHint}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Vehicle Make
              </label>
              <input
                ref={vehicleMakeRef}
                required
                value={formState.vehicleMake}
                onChange={(e) => {
                  setFormState({ ...formState, vehicleMake: e.target.value });
                  if (fieldErrors.vehicleMake) setFieldErrors((prev) => ({ ...prev, vehicleMake: undefined }));
                }}
                placeholder="Toyota"
                className={`w-full min-h-[42px] px-3 rounded-xl border bg-white dark:bg-slate-950 text-slate-950 dark:text-white ${
                  fieldErrors.vehicleMake
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              {fieldErrors.vehicleMake && (
                <p className="text-[11px] text-red-600 mt-1">{fieldErrors.vehicleMake}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Vehicle Model
              </label>
              <input
                ref={vehicleModelRef}
                required
                value={formState.vehicleModel}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormState({ ...formState, vehicleModel: val });
                  if (fieldErrors.vehicleModel) {
                    const check = validateVehicleYearAndModel(formState.vehicleYear, val);
                    setFieldErrors((prev) => ({
                      ...prev,
                      vehicleModel:
                        !check.valid && check.field === 'vehicleModel' ? check.error : undefined,
                    }));
                  }
                }}
                placeholder="Corolla Hybrid"
                className={`w-full min-h-[42px] px-3 rounded-xl border bg-white dark:bg-slate-950 text-slate-950 dark:text-white ${
                  fieldErrors.vehicleModel
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              {fieldErrors.vehicleModel && (
                <p className="text-[11px] text-red-600 mt-1">{fieldErrors.vehicleModel}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Vehicle Year ({MIN_VEHICLE_YEAR}–{MAX_VEHICLE_YEAR} Only)
              </label>
              <select
                ref={vehicleYearRef}
                required
                value={
                  ALLOWED_VEHICLE_YEARS.includes(Number(formState.vehicleYear))
                    ? formState.vehicleYear
                    : ''
                }
                onChange={(e) => {
                  setFormState({ ...formState, vehicleYear: e.target.value });
                  if (fieldErrors.vehicleYear) {
                    setFieldErrors((prev) => ({ ...prev, vehicleYear: undefined }));
                  }
                }}
                className={`w-full min-h-[42px] px-3 rounded-xl border bg-white dark:bg-slate-950 text-slate-950 dark:text-white font-mono ${
                  fieldErrors.vehicleYear
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <option value="" disabled>
                  Select model year ({MIN_VEHICLE_YEAR}–{MAX_VEHICLE_YEAR})
                </option>
                {ALLOWED_VEHICLE_YEARS.map((year) => (
                  <option key={year} value={String(year)}>
                    {year}
                  </option>
                ))}
              </select>
              {fieldErrors.vehicleYear ? (
                <p className="text-[11px] text-red-600 mt-1">{fieldErrors.vehicleYear}</p>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Strictly vehicles manufactured from {MIN_VEHICLE_YEAR} to {MAX_VEHICLE_YEAR} are eligible to drive.
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Driver&apos;s License ID ({formCountrySpec.name})
              </label>
              <input
                ref={licenseInputRef}
                required
                value={formState.licenseNumber}
                onChange={(e) => {
                  const formatted = formatLicenseForCountry(e.target.value);
                  setFormState({ ...formState, licenseNumber: formatted });
                }}
                placeholder={formCountrySpec.licenseExample}
                className={`w-full min-h-[42px] px-3 rounded-xl border uppercase font-mono bg-white dark:bg-slate-950 text-slate-950 dark:text-white ${
                  fieldErrors.licenseNumber
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              {fieldErrors.licenseNumber ? (
                <p className="text-[11px] text-red-600 mt-1">{fieldErrors.licenseNumber}</p>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {formCountrySpec.licenseHint}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Commercial Insurance Policy #{' '}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  {isInsuranceRequired ? '(Required)' : '(Optional — if any)'}
                </span>
              </label>
              <input
                ref={insuranceInputRef}
                required={isInsuranceRequired}
                value={formState.insurancePolicy}
                onChange={(e) => {
                  setFormState({ ...formState, insurancePolicy: e.target.value.toUpperCase() });
                  if (fieldErrors.insurancePolicy) {
                    setFieldErrors((prev) => ({ ...prev, insurancePolicy: undefined }));
                  }
                }}
                placeholder={isInsuranceRequired ? 'POL-KI-2026-001' : 'Optional — enter policy # if any'}
                className={`w-full min-h-[42px] px-3 rounded-xl border bg-white dark:bg-slate-950 text-slate-950 dark:text-white uppercase font-mono ${
                  fieldErrors.insurancePolicy
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              {fieldErrors.insurancePolicy ? (
                <p className="text-[11px] text-red-600 mt-1">{fieldErrors.insurancePolicy}</p>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {isInsuranceRequired
                    ? 'Required for drivers in this market.'
                    : 'Optional if not required for your vehicle — include it if you have one.'}
                </p>
              )}
            </div>

            {statusMsg && (
              <div className="sm:col-span-2 p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200">
                {statusMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={onboardingBusy}
              className="sm:col-span-2 min-h-[46px] rounded-xl bg-slate-950 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {onboardingBusy
                ? 'Saving Credentials...'
                : driverProfileDone
                ? 'Update Driver & Vehicle Credentials'
                : 'Save Driver & Vehicle Credentials'}
            </button>
          </form>
        </div>

        {/* Step 2: Required Driver Legal & Safety Documents */}
        <DriverDocumentsUpload
          documents={documents}
          insuranceRequired={isInsuranceRequired}
          onUpload={handleUploadDocument}
          onDelete={handleDeleteDocument}
        />

        {/* Step 3: Mandatory Driver Safety Checklist */}
        <DriverSafetyRules
          countryName={driverCountry.name}
          emergencyNumber={
            driverCountry.code === 'KI' ? '192' : driverCountry.emergencyNumber || '192'
          }
          acceptedAt={driver?.safetyRulesAcceptedAt}
          checklistDone={driver?.safetyChecklistDone}
          onAcknowledge={handleSafetyAcknowledge}
        />

        {/* Strict Refusal / Gate Footer */}
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDriverRefusalBlocked(true)}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-red-50 dark:hover:bg-red-950/30 hover:border-red-300 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 transition-colors cursor-pointer"
          >
            Decline / Go Online Without Documents
          </button>

          <button
            type="button"
            disabled={!isReadyToDrive}
            onClick={() => loadWorkspace()}
            className="min-h-[46px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <Lock className="w-4 h-4" />
            <span>Complete Verification to Unlock Driver Mode ({driverStepsDone}/{driverStepCount})</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {OFFLINE_SYNTHETIC && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          Offline synthetic driver mode. GPS and rides are simulated; earnings are not payable.
        </div>
      )}
      {statusMsg && (
        <div role="status" aria-live="polite" className="p-3.5 rounded-xl modern-card text-sm text-slate-800 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-xs font-semibold text-slate-600 hover:text-slate-950 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Instant Fare Credited to Driver Earnings Banner */}
      {recentCreditAlert && (
        <div
          className={`p-4 rounded-2xl border flex items-start justify-between gap-3 shadow-sm ${
            recentCreditAlert.deltaUsd >= 0
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                recentCreditAlert.deltaUsd >= 0
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-500 text-slate-950'
              }`}
            >
              <Zap className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-extrabold uppercase tracking-wide">
                {recentCreditAlert.kind === 'refund'
                  ? `Fare Reversed (${recentCreditAlert.rideCode})`
                  : recentCreditAlert.kind === 'tip'
                  ? `Instant Passenger Tip Credited (${recentCreditAlert.rideCode})`
                  : `Instant Fare Credited to Your Earnings Account (${recentCreditAlert.rideCode})`}
              </p>
              <p className="text-xs leading-snug">
                <strong className="font-mono">
                  {recentCreditAlert.deltaUsd >= 0 ? '+' : '-'}$
                  {Math.abs(recentCreditAlert.deltaUsd).toFixed(2)} USD
                </strong>{' '}
                {recentCreditAlert.deltaUsd >= 0 ? 'received straight from' : 'reversed for'}{' '}
                <strong>{recentCreditAlert.passengerName}</strong> ({recentCreditAlert.paymentMethod}) ·{' '}
                Available Balance:{' '}
                <strong className="font-mono">${recentCreditAlert.newBalanceUsd.toFixed(2)} USD</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRecentCreditAlert(null)}
            className="text-xs font-semibold opacity-75 hover:opacity-100 shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Driver Top Status Strip with Explicit Online / Offline Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 modern-card rounded-2xl">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => driver && setShowDriverProfile(true)}
            aria-label="Open driver profile"
            disabled={!driver}
            className="rounded-full disabled:cursor-default"
          >
            <img
              src={driver?.avatarUrl || '/images/avatar_driver_pacific_1796076603685.jpg'}
              alt={driver?.fullName || profile?.fullName || 'Driver'}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-slate-200"
            />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-950">
                {driver?.fullName || profile?.fullName}
              </h2>
              <span
                className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md ${
                  isOnline
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {isOnline ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {driver
                ? `${driver.vehicleYear} ${driver.vehicleMake} ${driver.vehicleModel} · ${driver.plateNumber} · Verification: ${driver.verificationStatus}`
                : 'Complete vehicle details below or click Online if authorized'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {driver && (
            <button
              type="button"
              onClick={() => setShowDriverProfile(true)}
              className="h-11 px-3.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-xs font-semibold text-teal-800 flex items-center gap-1.5"
            >
              <UserRound className="w-4 h-4" />
              <span>Edit Profile</span>
            </button>
          )}
          {driver && (
            <div className="text-left sm:text-right pr-3 border-r border-slate-200">
              <div className="flex items-center gap-1.5 sm:justify-end">
                <p className="text-xs text-slate-500">Earnings Balance</p>
                {recentCreditAlert && recentCreditAlert.deltaUsd > 0 && (
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                    +${recentCreditAlert.deltaUsd.toFixed(2)}
                  </span>
                )}
              </div>
              <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                ${(driver.availableBalanceUsd ?? 0).toFixed(2)} USD
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="h-11 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
          >
            <QrCode className="w-4 h-4 text-teal-700" />
            <span>App QR</span>
          </button>

          <button
            type="button"
            onClick={handleSnapMyGps}
            className="h-11 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
          >
            <Compass className="w-4 h-4 text-teal-700" />
            <span>{OFFLINE_SYNTHETIC ? 'Set Synthetic GPS' : 'Update GPS'}</span>
          </button>

          <div className="w-full sm:w-auto flex flex-col gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  !availabilityConfirmed
                    ? 'bg-slate-400'
                    : displayOnline
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-slate-400'
                }`}
              />
              <span className={`font-semibold ${
                availabilityConfirmed
                  ? displayOnline
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-500'
                  : 'text-slate-500'
              }`}>
                {!availabilityConfirmed ? 'Status unavailable' : displayOnline ? 'Online' : 'Offline'}
              </span>
              <span>
                {!availabilityConfirmed
                  ? 'Refresh the page to confirm whether you can receive ride requests.'
                  : displayOnline && !activeTrip
                  ? 'You can receive ride requests in your operating area.'
                  : activeTrip
                    ? 'New assignments are paused while you finish your active trip.'
                    : 'You will not receive new ride requests.'}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                Availability updated:{' '}
                {driver?.lastAvailabilityAt
                  ? new Date(driver.lastAvailabilityAt).toLocaleString()
                  : 'Not recorded'}
              </span>
              <span>
                Last active:{' '}
                {driver?.lastLocationAt
                  ? new Date(driver.lastLocationAt).toLocaleString()
                  : 'Not recorded'}
              </span>
            </div>
            {actualGpsRequired && (
              <div className="rounded-lg border border-teal-200 bg-teal-50 p-2 text-[11px] text-teal-950 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-100">
                <p>Active operating area: {driver?.countryCode || selectedCountryCode} / {cities.find((city) => city.id === (driver?.cityId || selectedCityId))?.name || 'Not assigned'}</p>
                <p>Assigned driver area: {driver ? `${driver.countryCode} / ${cities.find((city) => city.id === driver.cityId)?.name || driver.cityId}` : 'No driver profile'}</p>
                <p>GPS permission: {gpsPermissionStatus}</p>
                <p>Current GPS: {(lastGpsCoordinates?.lat ?? driver?.currentLat)?.toFixed(5) ?? '—'}, {(lastGpsCoordinates?.lng ?? driver?.currentLng)?.toFixed(5) ?? '—'}</p>
                <p>Operating-area validation: {driver?.isOnline ? 'Inside area; online' : statusMsg?.includes('GPS validation failed') ? 'Outside assigned area' : 'Not yet validated'}</p>
                {driverCompliance?.missingRequirements.length ? (
                  <p>Missing verification or safety requirements: {driverCompliance.missingRequirements.join(', ')}</p>
                ) : null}
              </div>
            )}
            <div className="flex flex-col sm:items-end gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={displayOnline}
                aria-label={
                  availabilityConfirmed
                    ? `${displayOnline ? 'Currently online' : 'Currently offline'}. Select to ${
                        displayOnline ? 'go offline' : 'go online'
                      }.`
                    : 'Availability status unavailable'
                }
                disabled={availabilityBusy || !availabilityConfirmed}
                onClick={() => handleSetOnlineOffline(!isOnline)}
                className={`min-h-[52px] w-full sm:w-auto px-5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                  displayOnline
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-slate-600 hover:bg-slate-700 text-white dark:bg-slate-700 dark:hover:bg-slate-600'
                }`}
              >
                <span
                  className={`relative w-10 h-6 rounded-full transition-colors ${
                    displayOnline ? 'bg-emerald-800' : 'bg-slate-500'
                  }`}
                >
                  <span
                    className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                      displayOnline ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </span>
                <span className="text-left leading-tight">
                  <span className="block text-[10px] uppercase tracking-wide text-white/75">
                    {!availabilityConfirmed
                      ? 'Status unconfirmed'
                      : displayOnline
                        ? 'Currently Online'
                        : 'Currently Offline'}
                  </span>
                  <span className="block">
                    {!availabilityConfirmed
                      ? 'Status unavailable'
                      : availabilityBusy
                        ? 'Updating availability…'
                        : displayOnline
                          ? 'Go Offline'
                          : 'Go Online'}
                  </span>
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Active Trip, Live Requests Feed, Onboarding */}
        <div className="lg:col-span-5 space-y-6">
          {/* Active Trip Execution */}
          {activeTrip && (
            <div className="p-5 modern-card border-teal-600/60 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-mono text-teal-700 font-semibold">
                    ACTIVE TRIP · {activeTrip.rideCode} · {activeTrip.status.replace('_', ' ').toUpperCase()}
                  </p>
                  <h3 className="text-base font-bold text-slate-950 mt-0.5">
                    Passenger: {activeTrip.passengerName}
                  </h3>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-bold font-mono tabular-nums ${activeTrip.paymentStatus === 'simulated' ? 'text-amber-700' : 'text-emerald-700'}`}>
                    +${activeTrip.driverEarningsUsd.toFixed(2)} USD
                  </p>
                  <p className={`text-[10px] font-mono font-semibold ${activeTrip.paymentStatus === 'simulated' ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {activeTrip.paymentStatus === 'simulated'
                      ? 'SIMULATED · NOT PAYABLE'
                      : activeTrip.paymentStatus === 'captured'
                        ? 'CREDITED TO EARNINGS'
                        : 'PENDING SETTLEMENT'}
                  </p>
                </div>
              </div>

              {activeTrip.paymentStatus === 'simulated' && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-[11px] font-semibold text-amber-950">
                  Development test ride only. No driver wallet balance or payout is created.
                </div>
              )}

              {activeTrip.paymentStatus === 'captured' && (
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-[11px] text-emerald-950">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      Paid via {activeTrip.paymentMethod} · Credited straight to Available Balance
                    </span>
                  </span>
                  <span className="font-mono font-bold text-emerald-800 shrink-0">INSTANT</span>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-slate-950 text-white text-xs space-y-2.5">
                <div className="flex items-start gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-teal-600 text-[10px] font-bold shrink-0 mt-0.5">
                    START PICKUP (A)
                  </span>
                  <div className="min-w-0">
                    <p className="text-slate-100 font-medium">{activeTrip.pickupAddress}</p>
                    <p className="text-[10px] font-mono text-teal-300">
                      GPS {activeTrip.pickupLat.toFixed(5)}, {activeTrip.pickupLng.toFixed(5)}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold shrink-0 mt-0.5">
                    DROP-OFF (B)
                  </span>
                  <div className="min-w-0">
                    <p className="text-white font-semibold">{activeTrip.dropoffAddress}</p>
                    <p className="text-[10px] font-mono text-amber-300">
                      GPS {activeTrip.dropoffLat.toFixed(5)}, {activeTrip.dropoffLng.toFixed(5)}
                    </p>
                  </div>
                </div>
                <div className="pt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-emerald-400">
                  <span>
                    {activeTrip.status === 'in_progress'
                      ? `Remaining to dropoff: ${haversineKm(
                          currentDriverPos.lat,
                          currentDriverPos.lng,
                          activeTrip.dropoffLat,
                          activeTrip.dropoffLng
                        ).toFixed(2)} km`
                      : `Distance to pickup: ${haversineKm(
                          currentDriverPos.lat,
                          currentDriverPos.lng,
                          activeTrip.pickupLat,
                          activeTrip.pickupLng
                        ).toFixed(2)} km`}
                  </span>
                  <span>
                    {currentDriverPos.lat.toFixed(4)}, {currentDriverPos.lng.toFixed(4)}
                  </span>
                </div>
              </div>

              {/* Driver Strict Minor Policy & Immediate Police Call 192 */}
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-[11px] text-amber-950">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Strict Safety Rule:</strong> Never admit an unaccompanied minor/young passenger — an adult must travel with them.
                  </span>
                </div>
                <a
                  href={`tel:${driverCountry.code === 'KI' ? '192' : driverCountry.emergencyNumber || '192'}`}
                  className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <Phone className="w-3 h-3" />
                  <span>Help {driverCountry.code === 'KI' ? '192' : driverCountry.emergencyNumber || '192'}</span>
                </a>
              </div>

              {/* Passenger 4-Digit Pickup PIN Verification (required before moving to destination) */}
              {activeTrip.status === 'arriving' && (
                <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <KeyRound className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-slate-950">
                        Enter Passenger 4-Digit Pickup PIN to Start Ride
                      </p>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        Ask the passenger for their 4-digit Ride Verification PIN to confirm you have the right rider before driving to the destination.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={pickupPinInput}
                      onChange={(e) => {
                        setPickupPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                        if (pinError) setPinError(null);
                      }}
                      placeholder="4-digit PIN"
                      aria-label="Passenger 4-digit pickup verification PIN"
                      className={`sm:w-36 h-10 px-3 rounded-lg border font-mono text-center text-sm font-bold tracking-[0.25em] bg-white ${
                        pinError ? 'border-red-500 bg-red-50/40' : 'border-slate-300'
                      }`}
                    />
                    <button
                      type="button"
                      disabled={pinBusy || pickupPinInput.length !== 4}
                      onClick={() => handleAdvanceStatus(activeTrip.id, 'in_progress', pickupPinInput)}
                      className="flex-1 h-10 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-55 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{pinBusy ? 'Verifying PIN...' : 'Verify PIN & Start Ride to Destination'}</span>
                    </button>
                  </div>
                  {pinError && (
                    <p className="text-[11px] font-semibold text-red-700">{pinError}</p>
                  )}
                </div>
              )}

              {/* Simulate Live Drive along the Route + Trip Lifecycle Controls */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSimulatingDrive((v) => !v)}
                  className={`flex-1 min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                    simulatingDrive
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {simulatingDrive ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-emerald-700" />}
                  <span>
                    {simulatingDrive
                      ? 'Pause Live Route Run'
                      : activeTrip.status === 'in_progress'
                      ? 'Simulate Drive to Destination'
                      : 'Simulate Drive to Pickup'}
                  </span>
                </button>

                {activeTrip.status === 'accepted' && (
                  <button
                    type="button"
                    onClick={() => handleAdvanceStatus(activeTrip.id, 'arriving')}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    Mark Arrived at Pickup
                  </button>
                )}
                {activeTrip.status === 'in_progress' && (
                  <button
                    type="button"
                    onClick={() => handleAdvanceStatus(activeTrip.id, 'completed')}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Complete Trip</span>
                  </button>
                )}
              </div>

              {/* Passenger Chat */}
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="max-h-28 overflow-y-auto space-y-1.5">
                  {messages.map((m) => (
                    <div key={m.id} className="text-xs bg-slate-50 p-2 rounded-lg">
                      <span className="font-semibold">{m.senderName}: </span>
                      <span>{m.body}</span>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendChat} className="flex gap-2">
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Message passenger..."
                    className="flex-1 h-10 px-3 rounded-lg border border-slate-200 text-xs"
                  />
                  <button type="submit" className="h-10 px-3 rounded-lg bg-slate-900 text-white text-xs">
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Open Ride Requests Feed (Sorted by Driver Location Proximity) */}
          <div className="p-5 modern-card rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-950">Nearby Ride Requests</h3>
                <p className="text-[11px] text-slate-500">Sorted closest to your current location</p>
              </div>
              <span className="text-xs font-mono text-slate-500">{sortedOpenRequests.length} pending</span>
            </div>

            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>
                <strong>Strict Pickup Policy:</strong> Do <strong>not</strong> admit young or minor passengers alone. Minors must be accompanied by an adult (18+). Emergency Help:{' '}
                <a
                  href={`tel:${driverCountry.code === 'KI' ? '192' : driverCountry.emergencyNumber || '192'}`}
                  className="font-mono font-bold underline text-red-800"
                >
                  {driverCountry.code === 'KI' ? '192' : driverCountry.emergencyNumber || '192'}
                </a>
              </span>
            </div>

            {!isOnline && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                You are currently <strong>Offline</strong>. Click <strong>Online</strong> above when ready to start riding.
              </div>
            )}

            {sortedOpenRequests.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No pending passenger requests right now. Book a ride in the Passenger tab to see instant location-matched dispatch here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {sortedOpenRequests.map((req) => {
                  const isPreviewing = !activeTrip && selectedOpenRequest?.id === req.id;
                  return (
                    <div
                      key={req.id}
                      className={`py-3 space-y-2.5 rounded-xl transition-colors ${
                        isPreviewing ? 'bg-teal-50/50 px-2.5 -mx-2.5 border border-teal-200/80' : ''
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0 space-y-1.5 flex-1">
                          <p className="text-xs font-mono text-slate-500">
                            {req.rideCode} · {req.countryCode} · {req.vehicleCategorySlug}
                            {req.distanceFromDriverKm != null && (
                              <span className="text-teal-700 font-semibold">
                                {' '}
                                · {req.distanceFromDriverKm.toFixed(1)} km away
                              </span>
                            )}
                          </p>
                          <div className="space-y-1 text-xs">
                            <div className="flex items-start gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-950 leading-snug">
                                  <span className="text-[10px] font-bold uppercase tracking-wide text-teal-800 mr-1">
                                    Start Pickup (A):
                                  </span>
                                  {req.pickupAddress}
                                </p>
                                <p className="text-[10px] font-mono text-slate-500">
                                  {req.pickupLat.toFixed(5)}, {req.pickupLng.toFixed(5)}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-start gap-1.5">
                              <Flag className="w-3.5 h-3.5 text-slate-900 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 leading-snug">
                                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-600 mr-1">
                                    Drop-off (B):
                                  </span>
                                  {req.dropoffAddress}
                                </p>
                                <p className="text-[10px] font-mono text-slate-500">
                                  {req.dropoffLat.toFixed(5)}, {req.dropoffLng.toFixed(5)}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <p className={`text-sm font-bold font-mono tabular-nums ${req.paymentStatus === 'simulated' ? 'text-amber-700' : 'text-emerald-700'}`}>
                            +${req.driverEarningsUsd.toFixed(2)}
                          </p>
                          {req.paymentStatus === 'simulated' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-mono font-bold text-amber-900">
                              SIMULATED · NOT PAYABLE
                            </span>
                          )}
                          {req.paymentStatus === 'captured' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-200 text-[10px] font-mono font-bold text-emerald-800">
                              <Zap className="w-2.5 h-2.5" />
                              PAID · INSTANT
                            </span>
                          )}
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            {req.distanceKm} km trip
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={acceptingRideId === req.id}
                          onClick={() => handleAcceptRide(req.id)}
                          className="flex-1 min-h-[40px] px-3 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                        >
                          {acceptingRideId === req.id ? 'Accepting...' : 'Accept Ride'}
                        </button>
                        {!activeTrip && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewRequestId(req.id);
                              driverMapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }}
                            className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                              isPreviewing
                                ? 'border-teal-600 bg-teal-700/10 text-teal-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {isPreviewing ? 'Shown on Map' : 'View Route'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeclineRide(req.id)}
                          className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Driver Onboarding & Country-Formatted Verification */}
          <div ref={onboardingRef} className="p-5 modern-card rounded-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-950">
                  {driver ? 'Update Vehicle & Compliance Details' : 'Driver Onboarding & Verification'}
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500">{formCountrySpec.name} Format</span>
            </div>

            <form onSubmit={handleSubmitOnboarding} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Legal Full Name</label>
                <input
                  ref={fullNameInputRef}
                  required
                  value={formState.fullName}
                  onChange={(e) => {
                    setFormState({ ...formState, fullName: e.target.value });
                    if (fieldErrors.fullName) setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                  }}
                  placeholder="Legal Full Name"
                  className={`w-full h-10 px-3 rounded-lg border ${
                    fieldErrors.fullName ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.fullName && (
                  <p className="text-[11px] text-red-700 mt-1">{fieldErrors.fullName}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Mobile Phone ({formCountrySpec.name})
                </label>
                <input
                  ref={phoneInputRef}
                  required
                  value={formState.phone}
                  onChange={(e) => {
                    const formatted = formatPhoneForCountry(e.target.value, formState.countryCode);
                    setFormState({ ...formState, phone: formatted });
                    if (fieldErrors.phone) {
                      const check = validatePhoneForCountry(formatted, formState.countryCode);
                      setFieldErrors((prev) => ({
                        ...prev,
                        phone: check.valid ? undefined : check.error,
                      }));
                    }
                  }}
                  placeholder={formCountrySpec.phoneExample}
                  className={`w-full h-10 px-3 rounded-lg border font-mono ${
                    fieldErrors.phone ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.phone ? (
                  <p className="text-[11px] text-red-700 mt-1 flex items-start gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.phone}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1">{formCountrySpec.phonePatternHint}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Country / Region</label>
                <div className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 flex items-center justify-between text-xs font-semibold">
                  <span>{driverCountry.name} ({driverCountry.currencyCode})</span>
                  <span className="font-mono text-[11px] text-teal-700">{driverCountry.code} · {formCountrySpec.dialCode}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Operating City</label>
                <select
                  value={formState.cityId}
                  onChange={(e) => setFormState({ ...formState, cityId: Number(e.target.value) })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white"
                >
                  {cities
                    .filter((c) => c.countryCode === formState.countryCode)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Vehicle Category</label>
                <select
                  value={formState.vehicleCategorySlug}
                  onChange={(e) => setFormState({ ...formState, vehicleCategorySlug: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white"
                >
                  {categories.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  License Plate ({formCountrySpec.name})
                </label>
                <input
                  ref={plateInputRef}
                  required
                  value={formState.plateNumber}
                  onChange={(e) => {
                    const formatted = formatPlateForCountry(e.target.value);
                    setFormState({ ...formState, plateNumber: formatted });
                    if (fieldErrors.plateNumber) {
                      const check = validatePlateForCountry(formatted, formState.countryCode);
                      setFieldErrors((prev) => ({
                        ...prev,
                        plateNumber: check.valid ? undefined : check.error,
                      }));
                    }
                  }}
                  placeholder={formCountrySpec.plateExample}
                  className={`w-full h-10 px-3 rounded-lg border uppercase font-mono ${
                    fieldErrors.plateNumber ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.plateNumber ? (
                  <p className="text-[11px] text-red-700 mt-1 flex items-start gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.plateNumber}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1">{formCountrySpec.plateHint}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Vehicle Make
                </label>
                <input
                  ref={vehicleMakeRef}
                  required
                  value={formState.vehicleMake}
                  onChange={(e) => {
                    setFormState({ ...formState, vehicleMake: e.target.value });
                    if (fieldErrors.vehicleMake) setFieldErrors((prev) => ({ ...prev, vehicleMake: undefined }));
                  }}
                  placeholder="Vehicle Make"
                  className={`w-full h-10 px-3 rounded-lg border ${
                    fieldErrors.vehicleMake ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.vehicleMake && (
                  <p className="text-[11px] text-red-700 mt-1">{fieldErrors.vehicleMake}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Vehicle Model
                </label>
                <input
                  ref={vehicleModelRef}
                  required
                  value={formState.vehicleModel}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormState({ ...formState, vehicleModel: val });
                    if (fieldErrors.vehicleModel) {
                      const check = validateVehicleYearAndModel(formState.vehicleYear, val);
                      setFieldErrors((prev) => ({
                        ...prev,
                        vehicleModel:
                          !check.valid && check.field === 'vehicleModel' ? check.error : undefined,
                      }));
                    }
                  }}
                  placeholder="Vehicle Model"
                  className={`w-full h-10 px-3 rounded-lg border ${
                    fieldErrors.vehicleModel ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.vehicleModel && (
                  <p className="text-[11px] text-red-700 mt-1 flex items-start gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.vehicleModel}</span>
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Vehicle Year ({MIN_VEHICLE_YEAR}–{MAX_VEHICLE_YEAR} Only)
                </label>
                <select
                  ref={vehicleYearRef}
                  required
                  value={
                    ALLOWED_VEHICLE_YEARS.includes(Number(formState.vehicleYear))
                      ? formState.vehicleYear
                      : ''
                  }
                  onChange={(e) => {
                    setFormState({ ...formState, vehicleYear: e.target.value });
                    if (fieldErrors.vehicleYear) {
                      setFieldErrors((prev) => ({ ...prev, vehicleYear: undefined }));
                    }
                  }}
                  className={`w-full h-10 px-3 rounded-lg border bg-white font-mono ${
                    fieldErrors.vehicleYear ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                >
                  <option value="" disabled>
                    Select model year ({MIN_VEHICLE_YEAR}–{MAX_VEHICLE_YEAR})
                  </option>
                  {ALLOWED_VEHICLE_YEARS.map((year) => (
                    <option key={year} value={String(year)}>
                      {year}
                    </option>
                  ))}
                </select>
                {fieldErrors.vehicleYear ? (
                  <p className="text-[11px] text-red-700 mt-1 flex items-start gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.vehicleYear}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Strictly vehicles made from {MIN_VEHICLE_YEAR} to {MAX_VEHICLE_YEAR} are permitted.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Driver&apos;s License ID ({formCountrySpec.name})
                </label>
                <input
                  ref={licenseInputRef}
                  required
                  value={formState.licenseNumber}
                  onChange={(e) => {
                    const formatted = formatLicenseForCountry(e.target.value);
                    setFormState({ ...formState, licenseNumber: formatted });
                    if (fieldErrors.licenseNumber) {
                      const check = validateLicenseForCountry(formatted, formState.countryCode);
                      setFieldErrors((prev) => ({
                        ...prev,
                        licenseNumber: check.valid ? undefined : check.error,
                      }));
                    }
                  }}
                  placeholder={formCountrySpec.licenseExample}
                  className={`w-full h-10 px-3 rounded-lg border uppercase font-mono ${
                    fieldErrors.licenseNumber ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.licenseNumber ? (
                  <p className="text-[11px] text-red-700 mt-1 flex items-start gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.licenseNumber}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1">{formCountrySpec.licenseHint}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Commercial Insurance Policy #{' '}
                  <span className="font-normal text-slate-500">
                    {isInsuranceRequired ? '(Required)' : '(Optional — if any)'}
                  </span>
                </label>
                <input
                  ref={insuranceInputRef}
                  required={isInsuranceRequired}
                  value={formState.insurancePolicy}
                  onChange={(e) => {
                    setFormState({ ...formState, insurancePolicy: e.target.value.toUpperCase() });
                    if (fieldErrors.insurancePolicy) {
                      setFieldErrors((prev) => ({ ...prev, insurancePolicy: undefined }));
                    }
                  }}
                  placeholder={isInsuranceRequired ? 'Commercial Insurance Policy #' : 'Optional — enter policy # if any'}
                  className={`w-full h-10 px-3 rounded-lg border uppercase font-mono ${
                    fieldErrors.insurancePolicy ? 'border-red-500 bg-red-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.insurancePolicy ? (
                  <p className="text-[11px] text-red-700 mt-1">{fieldErrors.insurancePolicy}</p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isInsuranceRequired
                      ? 'Required for drivers in this market.'
                      : 'Optional if not required — include if any.'}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={onboardingBusy}
                className="sm:col-span-2 h-11 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {onboardingBusy ? 'Saving Credentials...' : 'Submit Validated Driver & Vehicle Credentials'}
              </button>
            </form>
          </div>

          {/* Safety & Legal Document Upload Center */}
          <DriverDocumentsUpload
            documents={documents}
            insuranceRequired={isInsuranceRequired}
            onUpload={handleUploadDocument}
            onDelete={handleDeleteDocument}
          />
        </div>

        {/* Right: Driver Live Route Map + Earnings & Commission Statements + Payouts */}
        <div ref={driverMapRef} className="lg:col-span-7 space-y-6">
          <div className="h-[430px] rounded-2xl overflow-hidden border border-slate-200/90 shadow-[0_8px_28px_-14px_rgba(15,23,42,0.18)] bg-slate-100 relative">
            <WorldMapCanvas
              provider={mapProvider}
              center={{
                lat: currentDriverPos.lat,
                lng: currentDriverPos.lng,
              }}
              pickup={
                mapTrip
                  ? { address: mapTrip.pickupAddress, lat: mapTrip.pickupLat, lng: mapTrip.pickupLng }
                  : null
              }
              dropoff={
                mapTrip
                  ? { address: mapTrip.dropoffAddress, lat: mapTrip.dropoffLat, lng: mapTrip.dropoffLng }
                  : null
              }
              pickupLabel="START PICKUP (A)"
              dropoffLabel="DROP-OFF (B)"
              drivers={driver ? [{ ...driver, currentLat: currentDriverPos.lat, currentLng: currentDriverPos.lng }] : []}
              assignedDriver={
                driver
                  ? {
                      uid: driver.uid,
                      name: driver.fullName,
                      lat: currentDriverPos.lat,
                      lng: currentDriverPos.lng,
                      heading: currentDriverPos.heading,
                    }
                  : null
              }
              rideStatus={activeTrip?.status || selectedOpenRequest?.status}
              onMapPick={(lat, lng) => {
                if (driver) {
                  pushDriverLocation(
                    lat,
                    lng,
                    currentDriverPos.heading,
                    true,
                    developmentSimulation
                  );
                  loadWorkspace({ lat, lng });
                }
              }}
              hasGoogleKey={hasGoogleKey}
            />

            {/* Floating Driver Coordinates & Pickup -> Destination Points Overlay */}
            <div className="absolute top-3 left-3 right-14 sm:right-auto sm:max-w-md modern-glass rounded-xl px-3.5 py-2.5 text-xs space-y-1 pointer-events-none">
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-950">
                <span className="flex items-center gap-1.5">
                  <LocateFixed className={`w-3.5 h-3.5 ${isOnline ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span className="font-mono tabular-nums">
                    {currentDriverPos.lat.toFixed(4)}, {currentDriverPos.lng.toFixed(4)}
                  </span>
                </span>
                {mapTrip && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                      activeTrip
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {activeTrip ? 'Active Trip' : `Request ${mapTrip.rideCode}`}
                  </span>
                )}
              </div>
              {mapTrip ? (
                <div className="text-[11px] text-slate-700 space-y-0.5 pt-0.5">
                  <p className="truncate">
                    <span className="font-bold text-teal-800">Start Pickup (A):</span>{' '}
                    {mapTrip.pickupAddress}
                  </p>
                  <p className="truncate">
                    <span className="font-bold text-slate-950">Drop-off (B):</span>{' '}
                    {mapTrip.dropoffAddress}
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Tap map to move vehicle · Incoming pickup &amp; drop-off routes appear here automatically
                </p>
              )}
            </div>
          </div>

          {/* Earnings & Commission Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 modern-card rounded-xl">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <DollarSign className="w-3.5 h-3.5 text-teal-700" />
                <span>Net Driver Earnings</span>
              </div>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-950 mt-1">
                ${totalNetEarnedUsd.toFixed(2)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {formatMoney(
                  totalNetEarnedUsd,
                  driverCountry.currencyCode,
                  driverCountry.currencySymbol,
                  driverCountry.exchangeRateToUsd
                )}
              </p>
            </div>
            <div className="p-4 modern-card rounded-xl">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-700" />
                <span>Platform Commission Paid</span>
              </div>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-950 mt-1">
                ${totalCommissionPaidUsd.toFixed(2)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Transparent per-trip deduction</p>
            </div>
            <div className="p-4 modern-card rounded-xl">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Wallet className="w-3.5 h-3.5 text-teal-700" />
                <span>Completed Trips</span>
              </div>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-950 mt-1">
                {completedTrips.length}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Rating: {(driver?.rating ?? 4.95).toFixed(2)} ★</p>
            </div>
          </div>

          {/* D3 Weekly Earnings, Daily Revenue Trends & Bonus Accumulation Chart */}
          <DriverWeeklyEarningsChart completedTrips={completedTrips} country={driverCountry} />

          {/* Payout Request & Statements */}
          {driver && !OFFLINE_SYNTHETIC && (
            <div className="p-5 modern-card rounded-2xl space-y-4">
              <h3 className="text-sm font-bold text-slate-950">Request Payout & Commission Statements</h3>
              <form onSubmit={handlePayoutRequest} className="flex flex-wrap gap-2.5">
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  className="w-32 h-10 px-3 rounded-lg border border-slate-200 text-xs font-mono tabular-nums"
                  placeholder="USD Amount"
                />
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value)}
                  className="flex-1 min-w-[180px] h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                >
                  <option value="M-PAiSA / Mobile Wallet">M-PAiSA / Local Mobile Wallet</option>
                  <option value="Local Bank ACH / EFT">Local Bank ACH / EFT</option>
                  <option value="Stripe Express Payout">Stripe Express Payout</option>
                </select>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
                >
                  Withdraw Funds
                </button>
              </form>

              {myPayouts.length > 0 && (
                <div className="divide-y divide-slate-100 text-xs pt-2">
                  {myPayouts.map((p) => (
                    <div key={p.id} className="py-2 flex justify-between items-center">
                      <span>
                        {p.payoutMethod} · {p.currencyCode}
                      </span>
                      <span className="font-mono tabular-nums">
                        ${p.amountUsd.toFixed(2)} · {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {driver && OFFLINE_SYNTHETIC && (
            <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              Synthetic earnings are visible in trip summaries for testing only. Withdrawals and real payouts are disabled.
            </p>
          )}

          {/* Safety Rules for Crime Prevention, Legal Compliance & Business Protection */}
          <DriverSafetyRules
            countryName={driverCountry.name}
            emergencyNumber={driverCountry.code === 'KI' ? '192' : driverCountry.emergencyNumber || '192'}
            acceptedAt={driver?.safetyRulesAcceptedAt}
            checklistDone={driver?.safetyChecklistDone}
            onAcknowledge={handleSafetyAcknowledge}
          />

          {/* Download Driver App QR (iPhone & Android) */}
          <MobileAppQrCard roleHint="driver" />
        </div>
      </div>

      {/* App Download QR Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-4 sm:p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-950">Install Tarawa Ride Driver App</span>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close QR modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <MobileAppQrCard compact roleHint="driver" />
          </div>
        </div>
      )}
    </div>
  );
}
