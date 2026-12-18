import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation2 } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { DriverRecord, RouteDirectionStep } from '../types/domain.ts';
import { haversineKm } from '../lib/pricing.ts';

export interface RouteMetrics {
  distanceKm: number;
  durationMin: number;
  source: 'routes_api' | 'geodesic_offline';
  steps?: RouteDirectionStep[];
}

export interface AssignedDriverLocation {
  uid: string;
  name: string;
  lat: number;
  lng: number;
  heading?: number;
  vehicleLabel?: string;
}

export interface MapNearbySpot {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distanceKm?: number;
}

interface WorldMapCanvasProps {
  provider: 'google' | 'osm_offline';
  center: { lat: number; lng: number };
  pickup: { address: string; lat: number; lng: number } | null;
  dropoff: { address: string; lat: number; lng: number } | null;
  pendingPin?: { lat: number; lng: number; label?: string; target?: 'dropoff' | 'pickup' } | null;
  nearbySpots?: MapNearbySpot[];
  onSelectNearbySpot?: (spot: MapNearbySpot) => void;
  pickupLabel?: string;
  dropoffLabel?: string;
  drivers: DriverRecord[];
  assignedDriver?: AssignedDriverLocation | null;
  rideStatus?: string | null;
  userLocation?: { lat: number; lng: number } | null;
  geofenceRadiusKm?: number;
  onMapPick?: (lat: number, lng: number) => void;
  onRouteComputed?: (metrics: RouteMetrics) => void;
  hasGoogleKey: boolean;
}

// South Tarawa (Kiribati) coastal causeway waypoints so fallback/offline lanes follow the island corridor instead of crossing open lagoon
const TARAWA_CAUSEWAY_SPINE: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Betio Harbour Rd', lat: 1.3578, lng: 172.9211 },
  { name: 'Nippon Causeway East', lat: 1.3452, lng: 172.9502 },
  { name: 'Bairiki Main Rd', lat: 1.3291, lng: 172.979 },
  { name: 'Nanikai Bridge', lat: 1.3315, lng: 172.9965 },
  { name: 'Teaoraereke Causeway', lat: 1.3338, lng: 173.0124 },
  { name: 'Ambo Lagoon Rd', lat: 1.3514, lng: 173.0471 },
  { name: 'Bikenibeu Causeway', lat: 1.3662, lng: 173.1128 },
  { name: 'Bonriki Airport Rd', lat: 1.3816, lng: 173.1471 },
];

function computeCardinalDirection(lat1: number, lng1: number, lat2: number, lng2: number): string {
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const angle = (Math.atan2(dLng, dLat) * 180) / Math.PI;
  const norm = (angle + 360) % 360;
  const dirs = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
  return dirs[Math.round(norm / 45) % 8];
}

function isInTarawaCorridor(lat: number, lng: number): boolean {
  return lat >= 1.25 && lat <= 1.48 && lng >= 172.85 && lng <= 173.25;
}

function buildCorridorPath(
  pickup: { lat: number; lng: number },
  dropoff: { lat: number; lng: number }
): { path: Array<{ lat: number; lng: number }>; steps: RouteDirectionStep[] } {
  if (isInTarawaCorridor(pickup.lat, pickup.lng) && isInTarawaCorridor(dropoff.lat, dropoff.lng)) {
    const minLng = Math.min(pickup.lng, dropoff.lng);
    const maxLng = Math.max(pickup.lng, dropoff.lng);
    const goingEast = dropoff.lng >= pickup.lng;
    const intermediate = TARAWA_CAUSEWAY_SPINE.filter(
      (wp) => wp.lng > minLng + 0.008 && wp.lng < maxLng - 0.008
    ).sort((a, b) => (goingEast ? a.lng - b.lng : b.lng - a.lng));

    const path = [
      { lat: pickup.lat, lng: pickup.lng },
      ...intermediate.map((wp) => ({ lat: wp.lat, lng: wp.lng })),
      { lat: dropoff.lat, lng: dropoff.lng },
    ];

    const totalKm = path.reduce(
      (acc, pt, i) => (i === 0 ? 0 : acc + haversineKm(path[i - 1].lat, path[i - 1].lng, pt.lat, pt.lng)),
      0
    );

    const steps: RouteDirectionStep[] = [
      {
        instruction: `Depart pickup heading ${computeCardinalDirection(
          pickup.lat,
          pickup.lng,
          path[1].lat,
          path[1].lng
        )} onto South Tarawa Main Rd`,
        distanceText: `${Math.max(0.2, Math.round(totalKm * 0.25 * 10) / 10)} km`,
        maneuver: 'DEPART',
      },
      ...intermediate.slice(0, 3).map((wp) => ({
        instruction: `Follow lane via ${wp.name} (${goingEast ? 'Eastbound' : 'Westbound'})`,
        distanceText: 'Causeway lane',
        maneuver: 'STRAIGHT',
      })),
      {
        instruction: 'Continue along coastal lane to destination drop-off (Point B)',
        distanceText: `${Math.max(0.2, Math.round(totalKm * 0.25 * 10) / 10)} km`,
        maneuver: 'ARRIVE',
      },
    ];
    return { path, steps };
  }

  // Smooth multi-point road corridor arc for non-Tarawa fallback coordinates
  const midLat = (pickup.lat + dropoff.lat) / 2;
  const midLng = (pickup.lng + dropoff.lng) / 2;
  const dLat = dropoff.lat - pickup.lat;
  const dLng = dropoff.lng - pickup.lng;
  const perpLat = midLat - dLng * 0.12;
  const perpLng = midLng + dLat * 0.12;
  const path = [
    { lat: pickup.lat, lng: pickup.lng },
    { lat: (pickup.lat + perpLat) / 2, lng: (pickup.lng + perpLng) / 2 },
    { lat: perpLat, lng: perpLng },
    { lat: (perpLat + dropoff.lat) / 2, lng: (perpLng + dropoff.lng) / 2 },
    { lat: dropoff.lat, lng: dropoff.lng },
  ];
  const dist = haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);
  const headingDir = computeCardinalDirection(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);
  return {
    path,
    steps: [
      {
        instruction: `Head ${headingDir} from pickup location (Point A)`,
        distanceText: `${Math.max(0.2, Math.round(dist * 0.5 * 10) / 10)} km`,
        maneuver: 'DEPART',
      },
      {
        instruction: 'Continue along main corridor lane to destination (Point B)',
        distanceText: `${Math.max(0.2, Math.round(dist * 0.5 * 10) / 10)} km`,
        maneuver: 'ARRIVE',
      },
    ],
  };
}

function toLatLngLiteral(pt: { lat: number | (() => number); lng: number | (() => number) }): google.maps.LatLngLiteral {
  return {
    lat: typeof pt.lat === 'function' ? pt.lat() : pt.lat,
    lng: typeof pt.lng === 'function' ? pt.lng() : pt.lng,
  };
}

// Sub-component inside <GoogleMap> using modern Route.computeRoutes (never legacy DirectionsService)
function GoogleRouteOverlay({
  pickup,
  dropoff,
  assignedDriver,
  rideStatus,
  geofenceCenter,
  geofenceRadiusKm,
  onRouteComputed,
}: {
  pickup: { address: string; lat: number; lng: number } | null;
  dropoff: { address: string; lat: number; lng: number } | null;
  assignedDriver?: AssignedDriverLocation | null;
  rideStatus?: string | null;
  geofenceCenter: { lat: number; lng: number };
  geofenceRadiusKm: number;
  onRouteComputed?: (metrics: RouteMetrics) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const tripPolylinesRef = useRef<google.maps.Polyline[]>([]);
  const driverPolylinesRef = useRef<google.maps.Polyline[]>([]);
  const circleRef = useRef<google.maps.Circle | null>(null);
  const lastDriverRoutePosRef = useRef<{ lat: number; lng: number; status: string } | null>(null);
  const lastFittedKeyRef = useRef<string>('');

  const geofenceLat = geofenceCenter.lat;
  const geofenceLng = geofenceCenter.lng;
  const hasActiveRoute = Boolean(pickup && dropoff);

  // Sync map center only when city coordinates actually change without active route
  useEffect(() => {
    if (!map || hasActiveRoute) return;
    map.panTo({ lat: geofenceLat, lng: geofenceLng });
  }, [map, geofenceLat, geofenceLng, hasActiveRoute]);

  // Draw city service-area geofence boundary
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;
    if (circleRef.current) {
      circleRef.current.setMap(null);
    }
    circleRef.current = new google.maps.Circle({
      map,
      center: { lat: geofenceLat, lng: geofenceLng },
      radius: geofenceRadiusKm * 1000,
      strokeColor: '#0D9488',
      strokeOpacity: 0.3,
      strokeWeight: 1.5,
      fillColor: '#0D9488',
      fillOpacity: 0.035,
      clickable: false,
    });
    return () => {
      circleRef.current?.setMap(null);
    };
  }, [map, geofenceLat, geofenceLng, geofenceRadiusKm]);

  // 1. Primary Trip Route: Pickup ("From" Point A) -> Dropoff ("To" Point B) rendered as a directional road lane
  useEffect(() => {
    if (!map) return;

    tripPolylinesRef.current.forEach((p) => p.setMap(null));
    tripPolylinesRef.current = [];

    if (!pickup || !dropoff) return;

    const isDriverApproaching =
      Boolean(assignedDriver) && (rideStatus === 'accepted' || rideStatus === 'arriving');

    const casingColor = isDriverApproaching ? '#475569' : '#0F766E';
    const laneColor = isDriverApproaching ? '#94A3B8' : '#14B8A6';
    const laneOpacity = isDriverApproaching ? 0.65 : 0.96;
    const laneWeight = isDriverApproaching ? 4.5 : 6;
    const casingWeight = isDriverApproaching ? 7.5 : 10;

    const directionalIcons: google.maps.IconSequence[] =
      typeof google !== 'undefined' && google.maps?.SymbolPath
        ? [
            {
              icon: {
                path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                scale: isDriverApproaching ? 2.6 : 3.2,
                strokeColor: '#FFFFFF',
                strokeWeight: 1.5,
                fillColor: '#FFFFFF',
                fillOpacity: 1,
              },
              offset: '18px',
              repeat: '46px',
            },
          ]
        : [];

    const fitKey = `${pickup.lat},${pickup.lng}-${dropoff.lat},${dropoff.lng}-${rideStatus || 'preview'}`;
    const shouldFit = lastFittedKeyRef.current !== fitKey;

    const drawDirectionalLane = (pathPoints: google.maps.LatLngLiteral[]) => {
      if (typeof google === 'undefined' || !google.maps?.Polyline || pathPoints.length < 2) return;
      const casing = new google.maps.Polyline({
        path: pathPoints,
        geodesic: false,
        strokeColor: casingColor,
        strokeOpacity: isDriverApproaching ? 0.45 : 0.9,
        strokeWeight: casingWeight,
        zIndex: 10,
        map,
      });
      const lane = new google.maps.Polyline({
        path: pathPoints,
        geodesic: false,
        strokeColor: laneColor,
        strokeOpacity: laneOpacity,
        strokeWeight: laneWeight,
        zIndex: 11,
        icons: directionalIcons,
        map,
      });
      tripPolylinesRef.current = [casing, lane];
    };

    const fallbackCorridorLane = () => {
      const corridor = buildCorridorPath(pickup, dropoff);
      const pathKm = corridor.path.reduce(
        (acc, pt, idx) =>
          idx === 0 ? 0 : acc + haversineKm(corridor.path[idx - 1].lat, corridor.path[idx - 1].lng, pt.lat, pt.lng),
        0
      );
      const km = Math.max(0.5, Math.round(pathKm * 100) / 100);
      const mins = Math.max(4, Math.round((km / 34) * 60));
      drawDirectionalLane(corridor.path);
      if (shouldFit && typeof google !== 'undefined' && google.maps?.LatLngBounds) {
        const bounds = new google.maps.LatLngBounds();
        corridor.path.forEach((pt) => bounds.extend(pt));
        if (assignedDriver) bounds.extend({ lat: assignedDriver.lat, lng: assignedDriver.lng });
        map.fitBounds(bounds, 72);
        lastFittedKeyRef.current = fitKey;
      }
      onRouteComputed?.({
        distanceKm: km,
        durationMin: mins,
        source: 'geodesic_offline',
        steps: corridor.steps,
      });
    };

    if (!routesLib || !navigator.onLine) {
      fallbackCorridorLane();
      return;
    }

    let cancelled = false;
    const request = {
      origin: { lat: pickup.lat, lng: pickup.lng },
      destination: { lat: dropoff.lat, lng: dropoff.lng },
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    const routeApi = routesLib.Route as unknown as {
      computeRoutes: (req: unknown) => Promise<{
        routes?: Array<{
          distanceMeters?: number;
          durationMillis?: number;
          viewport?: google.maps.LatLngBounds;
          path?: Array<{ lat: number | (() => number); lng: number | (() => number) }>;
          legs?: Array<{
            steps?: Array<{
              instructions?: string;
              maneuver?: string;
              distanceMeters?: number;
              localizedValues?: {
                distance?: string;
                staticDuration?: string;
              };
            }>;
          }>;
          createPolylines?: () => google.maps.Polyline[];
        }>;
      }>;
    };

    routeApi
      .computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary) {
          fallbackCorridorLane();
          return;
        }

        const pathPoints = (primary.path || []).map(toLatLngLiteral);
        if (pathPoints.length >= 2) {
          drawDirectionalLane(pathPoints);
        } else if (primary.createPolylines) {
          const lines = primary.createPolylines();
          lines.forEach((polyline) => {
            polyline.setOptions({
              strokeColor: laneColor,
              strokeWeight: laneWeight,
              strokeOpacity: laneOpacity,
              zIndex: 11,
              icons: directionalIcons,
            });
            polyline.setMap(map);
          });
          tripPolylinesRef.current = lines;
        } else {
          fallbackCorridorLane();
          return;
        }

        if (shouldFit) {
          if (assignedDriver && typeof google !== 'undefined' && google.maps?.LatLngBounds) {
            const bounds = new google.maps.LatLngBounds();
            bounds.extend(pickup);
            bounds.extend(dropoff);
            bounds.extend({ lat: assignedDriver.lat, lng: assignedDriver.lng });
            map.fitBounds(bounds, 72);
          } else if (primary.viewport) {
            map.fitBounds(primary.viewport, 72);
          }
          lastFittedKeyRef.current = fitKey;
        }

        const extractedSteps: RouteDirectionStep[] = [];
        for (const leg of primary.legs || []) {
          for (const st of leg.steps || []) {
            const instr = st.instructions?.trim();
            if (!instr) continue;
            const distText =
              st.localizedValues?.distance ||
              (st.distanceMeters != null
                ? st.distanceMeters >= 1000
                  ? `${(st.distanceMeters / 1000).toFixed(1)} km`
                  : `${Math.round(st.distanceMeters)} m`
                : '');
            extractedSteps.push({
              instruction: instr,
              distanceText: distText,
              durationText: st.localizedValues?.staticDuration,
              maneuver: st.maneuver,
            });
          }
        }

        const fallbackSteps = buildCorridorPath(pickup, dropoff).steps;
        const distanceKm = Math.max(
          0.5,
          Math.round(((primary.distanceMeters ?? 2500) / 1000) * 100) / 100
        );
        const durationMin = Math.max(
          3,
          Math.round((primary.durationMillis ?? 420000) / 60000)
        );
        onRouteComputed?.({
          distanceKm,
          durationMin,
          source: 'routes_api',
          steps: extractedSteps.length > 0 ? extractedSteps : fallbackSteps,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('OverQuotaMapError') ||
          msg.includes('QuotaExceededError')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        fallbackCorridorLane();
      });

    return () => {
      cancelled = true;
      tripPolylinesRef.current.forEach((p) => p.setMap(null));
      tripPolylinesRef.current = [];
    };
  }, [
    map,
    routesLib,
    pickup?.lat,
    pickup?.lng,
    dropoff?.lat,
    dropoff?.lng,
    rideStatus,
    assignedDriver?.uid,
    onRouteComputed,
  ]);

  // 2. Live Driver Tracking Leg: Driver -> Pickup (when accepted/arriving) OR Driver -> Dropoff (when in_progress)
  useEffect(() => {
    if (!map) return;

    const isLiveLeg =
      assignedDriver &&
      pickup &&
      dropoff &&
      (rideStatus === 'accepted' || rideStatus === 'arriving' || rideStatus === 'in_progress');

    if (!isLiveLeg || !assignedDriver || !pickup || !dropoff) {
      driverPolylinesRef.current.forEach((p) => p.setMap(null));
      driverPolylinesRef.current = [];
      lastDriverRoutePosRef.current = null;
      return;
    }

    const target = rideStatus === 'in_progress' ? dropoff : pickup;
    const strokeColor = rideStatus === 'in_progress' ? '#059669' : '#0284C7';
    const driverArrows: google.maps.IconSequence[] =
      typeof google !== 'undefined' && google.maps?.SymbolPath
        ? [
            {
              icon: {
                path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                scale: 2.8,
                strokeColor: '#FFFFFF',
                strokeWeight: 1.2,
                fillColor: '#FFFFFF',
                fillOpacity: 1,
              },
              offset: '14px',
              repeat: '38px',
            },
          ]
        : [];

    const drawImmediateLine = () => {
      driverPolylinesRef.current.forEach((p) => p.setMap(null));
      if (typeof google !== 'undefined' && google.maps?.Polyline) {
        const corridor = buildCorridorPath(
          { lat: assignedDriver.lat, lng: assignedDriver.lng },
          { lat: target.lat, lng: target.lng }
        );
        const line = new google.maps.Polyline({
          path: corridor.path,
          geodesic: false,
          strokeColor,
          strokeOpacity: 0.94,
          strokeWeight: 5,
          zIndex: 15,
          icons: driverArrows,
          map,
        });
        driverPolylinesRef.current = [line];
      }
    };

    const prev = lastDriverRoutePosRef.current;
    const movedKm = prev
      ? haversineKm(prev.lat, prev.lng, assignedDriver.lat, assignedDriver.lng)
      : 999;
    const statusChanged = !prev || prev.status !== rideStatus;

    if (!routesLib || !navigator.onLine) {
      drawImmediateLine();
      return;
    }

    if (!statusChanged && movedKm < 0.3 && driverPolylinesRef.current.length > 0) {
      return;
    }

    let cancelled = false;
    lastDriverRoutePosRef.current = {
      lat: assignedDriver.lat,
      lng: assignedDriver.lng,
      status: rideStatus || '',
    };

    const routeApi = routesLib.Route as unknown as {
      computeRoutes: (req: unknown) => Promise<{
        routes?: Array<{
          createPolylines?: () => google.maps.Polyline[];
        }>;
      }>;
    };

    routeApi
      .computeRoutes({
        origin: { lat: assignedDriver.lat, lng: assignedDriver.lng },
        destination: { lat: target.lat, lng: target.lng },
        travelMode: 'DRIVING',
        fields: ['path'],
      })
      .then(({ routes }) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary?.createPolylines) {
          drawImmediateLine();
          return;
        }
        driverPolylinesRef.current.forEach((p) => p.setMap(null));
        const lines = primary.createPolylines();
        lines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor,
            strokeWeight: 5.5,
            strokeOpacity: 0.95,
            zIndex: 15,
            icons: driverArrows,
          });
          polyline.setMap(map);
        });
        driverPolylinesRef.current = lines;
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('OverQuotaMapError') ||
          msg.includes('QuotaExceededError')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        drawImmediateLine();
      });

    return () => {
      cancelled = true;
    };
  }, [
    map,
    routesLib,
    assignedDriver?.uid,
    assignedDriver?.lat,
    assignedDriver?.lng,
    pickup?.lat,
    pickup?.lng,
    dropoff?.lat,
    dropoff?.lng,
    rideStatus,
  ]);

  useEffect(() => {
    return () => {
      driverPolylinesRef.current.forEach((p) => p.setMap(null));
      driverPolylinesRef.current = [];
    };
  }, []);

  return null;
}

// Low-Bandwidth / OpenStreetMap Offline Vector Canvas (strictly isolated from Google Maps data)
function OfflineVectorMap({
  center,
  pickup,
  dropoff,
  pendingPin,
  nearbySpots = [],
  onSelectNearbySpot,
  pickupLabel = 'START PICKUP (A)',
  dropoffLabel = 'DROP-OFF (B)',
  drivers,
  assignedDriver,
  rideStatus,
  userLocation,
  geofenceRadiusKm,
  onMapPick,
  onRouteComputed,
  isDark,
}: {
  center: { lat: number; lng: number };
  pickup: { address: string; lat: number; lng: number } | null;
  dropoff: { address: string; lat: number; lng: number } | null;
  pendingPin?: { lat: number; lng: number; label?: string; target?: 'dropoff' | 'pickup' } | null;
  nearbySpots?: MapNearbySpot[];
  onSelectNearbySpot?: (spot: MapNearbySpot) => void;
  pickupLabel?: string;
  dropoffLabel?: string;
  drivers: DriverRecord[];
  assignedDriver?: AssignedDriverLocation | null;
  rideStatus?: string | null;
  userLocation?: { lat: number; lng: number } | null;
  geofenceRadiusKm: number;
  onMapPick?: (lat: number, lng: number) => void;
  onRouteComputed?: (metrics: RouteMetrics) => void;
  isDark: boolean;
}) {
  const [zoom, setZoom] = useState(12);

  const corridor = pickup && dropoff ? buildCorridorPath(pickup, dropoff) : null;

  const pickupLat = pickup?.lat;
  const pickupLng = pickup?.lng;
  const dropoffLat = dropoff?.lat;
  const dropoffLng = dropoff?.lng;

  useEffect(() => {
    if (pickupLat != null && pickupLng != null && dropoffLat != null && dropoffLng != null) {
      const localCorridor = buildCorridorPath(
        { lat: pickupLat, lng: pickupLng },
        { lat: dropoffLat, lng: dropoffLng }
      );
      const pathKm = localCorridor.path.reduce(
        (acc, pt, idx) =>
          idx === 0
            ? 0
            : acc +
              haversineKm(
                localCorridor.path[idx - 1].lat,
                localCorridor.path[idx - 1].lng,
                pt.lat,
                pt.lng
              ),
        0
      );
      const km = Math.max(0.5, Math.round(pathKm * 100) / 100);
      const mins = Math.max(4, Math.round((km / 32) * 60));
      onRouteComputed?.({
        distanceKm: km,
        durationMin: mins,
        source: 'geodesic_offline',
        steps: localCorridor.steps,
      });
    }
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng, onRouteComputed]);

  const activePoints = [
    ...(corridor ? corridor.path : []),
    pickup ? { lat: pickup.lat, lng: pickup.lng } : null,
    dropoff ? { lat: dropoff.lat, lng: dropoff.lng } : null,
    assignedDriver ? { lat: assignedDriver.lat, lng: assignedDriver.lng } : null,
  ].filter((p): p is { lat: number; lng: number } => Boolean(p));

  const effectiveCenter =
    activePoints.length >= 2
      ? {
          lat: activePoints.reduce((s, p) => s + p.lat, 0) / activePoints.length,
          lng: activePoints.reduce((s, p) => s + p.lng, 0) / activePoints.length,
        }
      : center;

  const maxSpread =
    activePoints.length >= 2
      ? Math.max(
          0.03,
          ...activePoints.map((p) =>
            Math.max(Math.abs(p.lat - effectiveCenter.lat), Math.abs(p.lng - effectiveCenter.lng))
          )
        ) * 2.5
      : 0.14;

  const spanDeg = maxSpread * Math.pow(2, 12 - zoom);
  const project = (lat: number, lng: number) => {
    const xPct = 50 + ((lng - effectiveCenter.lng) / spanDeg) * 45;
    const yPct = 50 - ((lat - effectiveCenter.lat) / spanDeg) * 45;
    return {
      x: Math.max(6, Math.min(94, xPct)),
      y: Math.max(8, Math.min(92, yPct)),
    };
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onMapPick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const lng = effectiveCenter.lng + ((xPct - 50) / 45) * spanDeg;
    const lat = effectiveCenter.lat - ((yPct - 50) / 45) * spanDeg;
    onMapPick(Math.round(lat * 100000) / 100000, Math.round(lng * 100000) / 100000);
  };

  const pickupPt = pickup ? project(pickup.lat, pickup.lng) : null;
  const dropoffPt = dropoff ? project(dropoff.lat, dropoff.lng) : null;
  const pendingPt = pendingPin ? project(pendingPin.lat, pendingPin.lng) : null;
  const assignedPt = assignedDriver ? project(assignedDriver.lat, assignedDriver.lng) : null;
  const userPt = userLocation ? project(userLocation.lat, userLocation.lng) : null;

  const projectedCorridor = corridor ? corridor.path.map((pt) => project(pt.lat, pt.lng)) : [];
  const lanePathD =
    projectedCorridor.length >= 2
      ? projectedCorridor.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')
      : '';

  const isApproaching = rideStatus === 'accepted' || rideStatus === 'arriving';
  const isInProgress = rideStatus === 'in_progress';

  return (
    <div className={`relative w-full h-full overflow-hidden select-none ${isDark ? 'bg-slate-950' : 'bg-slate-100'}`}>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        onClick={handleSvgClick}
        className="w-full h-full cursor-crosshair"
        aria-label="Low-bandwidth offline vector map"
      >
        <defs>
          <pattern id="meridian-grid" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke={isDark ? '#1E293B' : '#CBD5E1'} strokeWidth="0.2" />
          </pattern>
          <marker
            id="lane-arrow"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="3.2"
            markerHeight="3.2"
            orient="auto"
          >
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#FFFFFF" />
          </marker>
          <marker
            id="driver-arrow"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="2.8"
            markerHeight="2.8"
            orient="auto"
          >
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#FFFFFF" />
          </marker>
        </defs>
        <rect width="100" height="100" fill={isDark ? '#0B1120' : '#F1F5F9'} />
        <rect width="100" height="100" fill="url(#meridian-grid)" />

        {/* Service Geofence Ring */}
        <circle
          cx="50"
          cy="50"
          r={Math.min(42, Math.max(18, geofenceRadiusKm))}
          fill="#0D9488"
          fillOpacity={isDark ? '0.12' : '0.06'}
          stroke="#0D9488"
          strokeWidth="0.35"
          strokeDasharray="1.5 1.2"
        />

        {/* Arterial schematic corridors */}
        <path
          d="M 8 62 Q 38 48 52 50 T 92 34"
          fill="none"
          stroke={isDark ? '#334155' : '#CBD5E1'}
          strokeWidth="1.2"
        />
        <path
          d="M 28 10 Q 48 45 50 55 T 64 90"
          fill="none"
          stroke={isDark ? '#1E293B' : '#E2E8F0'}
          strokeWidth="0.9"
        />

        {/* Directional Road Lane from Point A (Pickup) -> Point B (Dropoff) */}
        {lanePathD && (
          <g>
            {/* Outer lane casing */}
            <path
              d={lanePathD}
              fill="none"
              stroke={isApproaching ? '#475569' : '#0F766E'}
              strokeOpacity={isApproaching ? 0.5 : 0.92}
              strokeWidth={isApproaching ? 1.8 : 2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Inner bright directional lane with directional arrows */}
            <path
              d={lanePathD}
              fill="none"
              stroke={isApproaching ? '#94A3B8' : '#14B8A6'}
              strokeOpacity={0.96}
              strokeWidth={isApproaching ? 1.05 : 1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              markerMid="url(#lane-arrow)"
              markerEnd="url(#lane-arrow)"
            />
            {/* Center lane dashed line */}
            <path
              d={lanePathD}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.82"
              strokeWidth="0.32"
              strokeDasharray="1.2 1.2"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Driver Live Tracking Leg */}
        {assignedPt && isApproaching && pickupPt && (
          <line
            x1={assignedPt.x}
            y1={assignedPt.y}
            x2={pickupPt.x}
            y2={pickupPt.y}
            stroke="#0284C7"
            strokeWidth="1.2"
            strokeDasharray="1.8 1.2"
            strokeLinecap="round"
            markerEnd="url(#driver-arrow)"
          />
        )}
        {assignedPt && isInProgress && dropoffPt && (
          <line
            x1={assignedPt.x}
            y1={assignedPt.y}
            x2={dropoffPt.x}
            y2={dropoffPt.y}
            stroke="#059669"
            strokeWidth="1.3"
            strokeLinecap="round"
            markerEnd="url(#driver-arrow)"
          />
        )}

        {/* User Current GPS Location Dot */}
        {userPt && (
          <g transform={`translate(${userPt.x}, ${userPt.y})`}>
            <circle r="2.8" fill="#2563EB" fillOpacity="0.18" />
            <circle r="1.4" fill="#2563EB" stroke="#FFFFFF" strokeWidth="0.45" />
          </g>
        )}

        {/* Nearby Online Drivers */}
        {drivers
          .filter((d) => !assignedDriver || d.uid !== assignedDriver.uid)
          .map((d) => {
            const pt = project(d.currentLat, d.currentLng);
            return (
              <g key={d.uid} transform={`translate(${pt.x}, ${pt.y})`}>
                <circle r="1.7" fill="#0F172A" stroke="#FFFFFF" strokeWidth="0.45" />
              </g>
            );
          })}

        {/* Nearby Tap-to-Select Destination Spots */}
        {nearbySpots.map((spot) => {
          const pt = project(spot.lat, spot.lng);
          return (
            <g
              key={spot.id}
              transform={`translate(${pt.x}, ${pt.y})`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectNearbySpot?.(spot);
              }}
              className="cursor-pointer"
            >
              <circle r="2.1" fill="#F59E0B" fillOpacity="0.22" />
              <circle r="1.1" fill="#D97706" stroke="#FFFFFF" strokeWidth="0.4" />
            </g>
          );
        })}

        {/* Pickup Pin ("Start Pickup A") */}
        {pickupPt && (
          <g transform={`translate(${pickupPt.x}, ${pickupPt.y})`}>
            <circle r="2.4" fill="#0D9488" stroke="#FFFFFF" strokeWidth="0.6" />
            <text
              x="0"
              y="-3.6"
              textAnchor="middle"
              fontSize="2.3"
              fontWeight="700"
              fill={isDark ? '#5EEAD4' : '#0F766E'}
            >
              {pickupLabel}
            </text>
          </g>
        )}

        {/* Dropoff Pin ("Drop-off B") */}
        {dropoffPt && (
          <g transform={`translate(${dropoffPt.x}, ${dropoffPt.y})`}>
            <rect
              x="-2.0"
              y="-2.0"
              width="4.0"
              height="4.0"
              rx="0.8"
              fill="#0F172A"
              stroke="#FFFFFF"
              strokeWidth="0.55"
            />
            <text
              x="0"
              y="-3.6"
              textAnchor="middle"
              fontSize="2.3"
              fontWeight="700"
              fill={isDark ? '#F8FAFC' : '#0F172A'}
            >
              {dropoffLabel}
            </text>
          </g>
        )}

        {/* Pending Unconfirmed Tap Pin */}
        {pendingPt && (
          <g transform={`translate(${pendingPt.x}, ${pendingPt.y})`}>
            <circle r="4.2" fill="#F59E0B" fillOpacity="0.24" />
            <circle r="2.3" fill="#D97706" stroke="#FFFFFF" strokeWidth="0.65" />
            <text
              x="0"
              y="-4.6"
              textAnchor="middle"
              fontSize="2.4"
              fontWeight="800"
              fill={isDark ? '#FCD34D' : '#B45309'}
            >
              CONFIRM SPOT?
            </text>
          </g>
        )}

        {/* Assigned Running Driver Marker */}
        {assignedPt && (
          <g transform={`translate(${assignedPt.x}, ${assignedPt.y})`}>
            <circle r="3.4" fill="#059669" fillOpacity="0.22" />
            <circle r="2.2" fill="#059669" stroke="#FFFFFF" strokeWidth="0.6" />
          </g>
        )}
      </svg>

      {/* Map Attribution & Zoom Controls */}
      <div className="absolute top-3 right-3 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(15, z + 1))}
          className={`w-9 h-9 border rounded-lg font-semibold text-sm shadow-sm ${
            isDark
              ? 'bg-slate-900/95 border-slate-700 text-slate-100 hover:bg-slate-800'
              : 'bg-white/95 border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(9, z - 1))}
          className={`w-9 h-9 border rounded-lg font-semibold text-sm shadow-sm ${
            isDark
              ? 'bg-slate-900/95 border-slate-700 text-slate-100 hover:bg-slate-800'
              : 'bg-white/95 border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
          aria-label="Zoom out"
        >
          −
        </button>
      </div>

      <div
        className={`absolute bottom-3 left-3 border rounded-lg px-3 py-1.5 text-xs shadow-sm font-mono tabular-nums ${
          isDark
            ? 'bg-slate-900/95 border-slate-700 text-slate-300'
            : 'bg-white/95 border-slate-200 text-slate-600'
        }`}
      >
        OSM / Offline Vector Lane · {effectiveCenter.lat.toFixed(4)}, {effectiveCenter.lng.toFixed(4)}
      </div>
    </div>
  );
}

export function WorldMapCanvas({
  provider,
  center,
  pickup,
  dropoff,
  pendingPin,
  nearbySpots = [],
  onSelectNearbySpot,
  pickupLabel = 'START PICKUP (A)',
  dropoffLabel = 'DROP-OFF (B)',
  drivers,
  assignedDriver,
  rideStatus,
  userLocation,
  geofenceRadiusKm = 25,
  onMapPick,
  onRouteComputed,
  hasGoogleKey,
}: WorldMapCanvasProps) {
  const { isDark } = useTheme();
  const [quotaFallback, setQuotaFallback] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? Boolean((window as unknown as { __gmpQuotaExceeded?: boolean }).__gmpQuotaExceeded)
      : false
  );

  useEffect(() => {
    const onQuota = () => setQuotaFallback(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    if (
      hasGoogleKey &&
      provider === 'google' &&
      !(window as unknown as { __gmpQuotaExceeded?: boolean }).__gmpQuotaExceeded
    ) {
      setQuotaFallback(false);
    }
  }, [hasGoogleKey, provider]);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const useGoogle = provider === 'google' && hasGoogleKey && !quotaFallback && isOnline;

  if (!useGoogle) {
    return (
      <OfflineVectorMap
        center={center}
        pickup={pickup}
        dropoff={dropoff}
        pendingPin={pendingPin}
        nearbySpots={nearbySpots}
        onSelectNearbySpot={onSelectNearbySpot}
        pickupLabel={pickupLabel}
        dropoffLabel={dropoffLabel}
        drivers={drivers}
        assignedDriver={assignedDriver}
        rideStatus={rideStatus}
        userLocation={userLocation}
        geofenceRadiusKm={geofenceRadiusKm}
        onMapPick={onMapPick}
        onRouteComputed={onRouteComputed}
        isDark={isDark}
      />
    );
  }

  return (
    <div className="relative w-full h-full">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        colorScheme={isDark ? 'DARK' : 'LIGHT'}
        defaultCenter={center}
        defaultZoom={12}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={(e) => {
          if (e.detail.latLng && onMapPick) {
            onMapPick(
              Math.round(e.detail.latLng.lat * 100000) / 100000,
              Math.round(e.detail.latLng.lng * 100000) / 100000
            );
          }
        }}
      >
        <GoogleRouteOverlay
          pickup={pickup}
          dropoff={dropoff}
          assignedDriver={assignedDriver}
          rideStatus={rideStatus}
          geofenceCenter={center}
          geofenceRadiusKm={geofenceRadiusKm}
          onRouteComputed={onRouteComputed}
        />

        {/* Passenger Live GPS Location Marker */}
        {userLocation && (
          <AdvancedMarker
            position={{ lat: userLocation.lat, lng: userLocation.lng }}
            title="Your Current Location"
          >
            <div className="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
          </AdvancedMarker>
        )}

        {/* Pickup ("Start Pickup A") Marker */}
        {pickup && (
          <AdvancedMarker
            position={{ lat: pickup.lat, lng: pickup.lng }}
            title={`Start Pickup: ${pickup.address || 'Pickup'}`}
            zIndex={35}
          >
            <div className="flex flex-col items-center">
              <div className="px-2 py-0.5 mb-1 rounded-md bg-teal-700 text-white text-[10px] font-bold tracking-wide shadow-md whitespace-nowrap">
                {pickupLabel}
              </div>
              <Pin background="#0D9488" borderColor="#0F766E" glyphColor="#FFFFFF" />
            </div>
          </AdvancedMarker>
        )}

        {/* Dropoff ("Drop-off B") Marker */}
        {dropoff && (
          <AdvancedMarker
            position={{ lat: dropoff.lat, lng: dropoff.lng }}
            title={`Drop-off: ${dropoff.address || 'Destination'}`}
            zIndex={36}
          >
            <div className="flex flex-col items-center">
              <div className="px-2 py-0.5 mb-1 rounded-md bg-slate-950 text-white text-[10px] font-bold tracking-wide shadow-md whitespace-nowrap">
                {dropoffLabel}
              </div>
              <Pin background="#0F172A" borderColor="#020617" glyphColor="#FFFFFF" />
            </div>
          </AdvancedMarker>
        )}

        {/* Pending Unconfirmed Destination Pin (draggable or re-tappable on the touchable map) */}
        {pendingPin && (
          <AdvancedMarker
            position={{ lat: pendingPin.lat, lng: pendingPin.lng }}
            title={pendingPin.label || 'Confirm pinned spot'}
            draggable={Boolean(onMapPick)}
            onDragEnd={(e) => {
              if (e.latLng && onMapPick) {
                onMapPick(
                  Math.round(e.latLng.lat() * 100000) / 100000,
                  Math.round(e.latLng.lng() * 100000) / 100000
                );
              }
            }}
            zIndex={60}
          >
            <div className="flex flex-col items-center">
              <div className="px-2.5 py-0.5 mb-1 rounded-md bg-amber-600 text-white text-[10px] font-extrabold tracking-wide shadow-lg border border-white whitespace-nowrap animate-bounce">
                {pendingPin.target === 'pickup' ? 'CONFIRM PICKUP?' : 'CONFIRM DESTINATION?'}
              </div>
              <Pin background="#D97706" borderColor="#92400E" glyphColor="#FFFFFF" />
            </div>
          </AdvancedMarker>
        )}

        {/* Clickable Nearby Destination Spots near the tapped pin */}
        {nearbySpots.map((spot) => (
          <AdvancedMarker
            key={spot.id}
            position={{ lat: spot.lat, lng: spot.lng }}
            title={`${spot.name}${spot.distanceKm != null ? ` (${spot.distanceKm.toFixed(1)} km)` : ''}`}
            onClick={() => onSelectNearbySpot?.(spot)}
            zIndex={42}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectNearbySpot?.(spot);
              }}
              className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-400 text-[10px] font-semibold shadow-md whitespace-nowrap cursor-pointer"
            >
              {spot.name}
            </button>
          </AdvancedMarker>
        ))}

        {/* Live Assigned Running Driver Marker */}
        {assignedDriver && (
          <AdvancedMarker
            position={{ lat: assignedDriver.lat, lng: assignedDriver.lng }}
            title={`Driver: ${assignedDriver.name}`}
            zIndex={50}
          >
            <div className="flex flex-col items-center">
              <div className="px-2.5 py-1 mb-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold shadow-lg border border-white whitespace-nowrap flex items-center gap-1.5">
                <span>{assignedDriver.name}</span>
                <span className="text-emerald-200 font-mono text-[10px]">LIVE</span>
              </div>
              <div
                className="w-9 h-9 rounded-full bg-emerald-600 border-2 border-white shadow-lg flex items-center justify-center text-white"
                style={{ transform: `rotate(${assignedDriver.heading ?? 0}deg)` }}
              >
                <Navigation2 className="w-4 h-4 fill-current" />
              </div>
            </div>
          </AdvancedMarker>
        )}

        {/* Other Nearby Online Drivers */}
        {drivers
          .filter((d) => !assignedDriver || d.uid !== assignedDriver.uid)
          .map((driver) => (
            <AdvancedMarker
              key={driver.uid}
              position={{ lat: driver.currentLat, lng: driver.currentLng }}
              title={`${driver.fullName} · ${driver.vehicleMake} ${driver.vehicleModel}`}
            >
              <div className="px-2 py-1 rounded-md bg-slate-900/95 text-white text-[11px] font-medium shadow-md border border-white/80 whitespace-nowrap">
                {driver.vehicleMake}
              </div>
            </AdvancedMarker>
          ))}
      </GoogleMap>
    </div>
  );
}
