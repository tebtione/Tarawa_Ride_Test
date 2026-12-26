import { TARAWA_OPERATING_CITIES } from './tarawaOperatingAreas.ts';
import { UTAH_TEST_COUNTRY, UTAH_TEST_OPERATING_AREAS } from './utahTestOperatingAreas.ts';
import { GazetteerPlace } from './offlineGazetteer.ts';
import { haversineKm } from '../lib/pricing.ts';
import { CityConfig, CountryConfig, VehicleCategory } from '../types/domain.ts';

export const OFFLINE_SYNTHETIC_COUNTRIES: CountryConfig[] = [
  {
    id: 1,
    code: 'KI',
    name: 'Kiribati',
    region: 'Kiribati',
    currencyCode: 'AUD',
    currencySymbol: 'A$',
    exchangeRateToUsd: 1.54,
    defaultLanguage: 'en',
    mapProvider: 'osm_offline',
    cashAllowed: true,
    paymentGateways: ['Synthetic Test Payment'],
    complianceNotes: 'Synthetic offline test data only.',
    emergencyNumber: '192',
    isActive: true,
  },
  {
    id: 2,
    code: UTAH_TEST_COUNTRY.code,
    name: UTAH_TEST_COUNTRY.name,
    region: UTAH_TEST_COUNTRY.region,
    currencyCode: UTAH_TEST_COUNTRY.currencyCode,
    currencySymbol: '$',
    exchangeRateToUsd: 1,
    defaultLanguage: 'en',
    mapProvider: 'osm_offline',
    cashAllowed: false,
    commercialInsuranceRequired: false,
    paymentGateways: ['Synthetic Test Payment'],
    complianceNotes: 'Synthetic Utah County test data only; no live service.',
    emergencyNumber: UTAH_TEST_COUNTRY.emergencyNumber,
    isActive: true,
  },
];

export const OFFLINE_SYNTHETIC_CITIES: CityConfig[] = [
  ...TARAWA_OPERATING_CITIES.map((city, index) => ({
    ...city,
    id: index + 1,
    isActive: true,
  })),
  ...UTAH_TEST_OPERATING_AREAS.map((city, index) => ({
    countryCode: city.countryCode,
    name: city.name,
    centerLat: city.centerLat,
    centerLng: city.centerLng,
    radiusKm: city.radiusKm,
    timezone: city.timezone,
    surgeMultiplier: city.surgeMultiplier,
    id: index + 101,
    isActive: true,
  })),
];

export const OFFLINE_SYNTHETIC_CATEGORIES: VehicleCategory[] = [
  {
    id: 1,
    slug: 'economy',
    name: 'Tarawa X (Economy)',
    description: 'Everyday reliable sedan or hatchback.',
    capacity: 4,
    baseFareUsd: 1.45,
    perKmUsd: 0.72,
    perMinUsd: 0.14,
    bookingFeeUsd: 0.35,
    serviceFeePct: 3,
    commissionPct: 10,
    imageUrl: '/images/car_economy_sedan_1796076550298.jpg',
    isActive: true,
  },
  {
    id: 2,
    slug: 'comfort',
    name: 'Tarawa Comfort',
    description: 'A newer, comfortable vehicle.',
    capacity: 4,
    baseFareUsd: 2.15,
    perKmUsd: 0.98,
    perMinUsd: 0.18,
    bookingFeeUsd: 0.45,
    serviceFeePct: 3,
    commissionPct: 10,
    imageUrl: '/images/car_executive_black_1796076574353.jpg',
    isActive: true,
  },
  {
    id: 3,
    slug: 'xl',
    name: 'Tarawa XL (6-Seater)',
    description: 'A spacious vehicle for groups and luggage.',
    capacity: 6,
    baseFareUsd: 2.85,
    perKmUsd: 1.22,
    perMinUsd: 0.22,
    bookingFeeUsd: 0.55,
    serviceFeePct: 3,
    commissionPct: 10,
    imageUrl: '/images/car_suv_xl_1796076561116.jpg',
    isActive: true,
  },
];

export const OFFLINE_SYNTHETIC_PLACES: GazetteerPlace[] = [
  {
    id: 'us-provo-center',
    countryCode: 'US',
    city: 'Utah County',
    name: 'Provo City Center',
    address: 'Provo City Center, Provo, Utah County, Utah',
    lat: 40.2338,
    lng: -111.6585,
    category: 'hub',
  },
  {
    id: 'us-utah-valley-hospital',
    countryCode: 'US',
    city: 'Utah County',
    name: 'Utah Valley Hospital',
    address: '1034 North 500 West, Provo, Utah County, Utah',
    lat: 40.2555,
    lng: -111.6583,
    category: 'hospital',
  },
  {
    id: 'us-university-place',
    countryCode: 'US',
    city: 'Utah County',
    name: 'University Place',
    address: '575 East University Parkway, Orem, Utah County, Utah',
    lat: 40.2995,
    lng: -111.7023,
    category: 'hub',
  },
  {
    id: 'us-timpanogos-hospital',
    countryCode: 'US',
    city: 'Utah County',
    name: 'Timpanogos Regional Hospital',
    address: '750 West 800 North, Orem, Utah County, Utah',
    lat: 40.3105,
    lng: -111.7116,
    category: 'hospital',
  },
];

export function findSyntheticCity(countryCode: string, cityId: number): CityConfig | undefined {
  return OFFLINE_SYNTHETIC_CITIES.find(
    (city) => city.countryCode === countryCode && city.id === cityId && city.isActive
  );
}

export function resolveSyntheticGps(
  city: Pick<CityConfig, 'centerLat' | 'centerLng'>,
  role: 'passenger' | 'driver'
): { lat: number; lng: number } {
  const offset = role === 'driver' ? 0.0015 : 0;
  return {
    lat: Number((city.centerLat + offset).toFixed(5)),
    lng: Number((city.centerLng + offset).toFixed(5)),
  };
}

export function isSyntheticLocationInArea(
  countryCode: string,
  cityId: number,
  lat: number,
  lng: number
): boolean {
  const city = findSyntheticCity(countryCode, cityId);
  if (!city || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;

  if (countryCode === 'US' && city.name === 'Utah County') {
    const polygon = UTAH_TEST_OPERATING_AREAS.find((area) => area.name === 'Utah County')?.geofencePolygon;
    if (!polygon?.length) return false;
    let inside = false;
    for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
      const currentPoint = polygon[index];
      const previousPoint = polygon[previous];
      const intersects =
        (currentPoint.lng > lng) !== (previousPoint.lng > lng) &&
        lat <
          ((previousPoint.lat - currentPoint.lat) * (lng - currentPoint.lng)) /
            (previousPoint.lng - currentPoint.lng) +
            currentPoint.lat;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  return haversineKm(city.centerLat, city.centerLng, lat, lng) <= city.radiusKm;
}