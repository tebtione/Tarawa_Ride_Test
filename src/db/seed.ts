import { db } from './index.ts';
import {
  cities,
  commissionRules,
  countries,
  drivers,
  promoCampaigns,
  users,
  vehicleCategories,
} from './schema.ts';
import { and, eq, isNull, ne } from 'drizzle-orm';

const KIRIBATI_COUNTRY = {
  code: 'KI',
  name: 'Kiribati',
  region: 'Kiribati',
  currencyCode: 'AUD',
  currencySymbol: 'A$',
  exchangeRateToUsd: 1.54,
  defaultLanguage: 'en',
  mapProvider: 'google',
  cashAllowed: true,
  commercialInsuranceRequired: false,
  paymentGateways: ['Cash (AUD)', 'Visa/Mastercard', 'ANZ Pacific'],
  complianceNotes:
    'Kiribati Ministry of Information, Communication and Transport — Tarawa Ride local transport guidelines.',
  emergencyNumber: '192',
  isActive: true,
};

const KIRIBATI_CITIES = [
  {
    countryCode: 'KI',
    name: 'South Tarawa',
    centerLat: 1.3291,
    centerLng: 172.979,
    radiusKm: 35,
    timezone: 'Pacific/Tarawa',
    surgeMultiplier: 1.0,
  },
  {
    countryCode: 'KI',
    name: 'Betio',
    centerLat: 1.3578,
    centerLng: 172.9211,
    radiusKm: 18,
    timezone: 'Pacific/Tarawa',
    surgeMultiplier: 1.0,
  },
  {
    countryCode: 'KI',
    name: 'Bikenibeu / Bonriki',
    centerLat: 1.3679,
    centerLng: 173.1242,
    radiusKm: 24,
    timezone: 'Pacific/Tarawa',
    surgeMultiplier: 1.0,
  },
];

let seededPromise: Promise<void> | null = null;

/**
 * Guarantees the database stays cleanly Kiribati-only and always has Kiribati,
 * its Tarawa operating hubs, and active Kiribati pricing rules on startup.
 */
async function ensureKiribatiSetup() {
  // 1. Ensure Kiribati exists and stays active
  const existingKi = await db
    .select()
    .from(countries)
    .where(eq(countries.code, 'KI'))
    .limit(1);

  if (existingKi.length === 0) {
    await db.insert(countries).values(KIRIBATI_COUNTRY);
  } else if (!existingKi[0].isActive) {
    await db
      .update(countries)
      .set({ isActive: true })
      .where(eq(countries.code, 'KI'));
  }

  // 2. Ensure core Tarawa operating areas exist
  const existingKiCities = await db
    .select()
    .from(cities)
    .where(eq(cities.countryCode, 'KI'));
  const existingNames = new Set(existingKiCities.map((c) => c.name));
  const missingCities = KIRIBATI_CITIES.filter((c) => !existingNames.has(c.name));
  if (missingCities.length > 0) {
    await db.insert(cities).values(missingCities);
  }

  // 3. Remove any non-Kiribati countries, cities, or commission rules if ever introduced
  const allKiCities = await db
    .select()
    .from(cities)
    .where(eq(cities.countryCode, 'KI'));
  const defaultCityId = allKiCities[0]?.id;

  await db
    .update(users)
    .set({ countryCode: 'KI' })
    .where(ne(users.countryCode, 'KI'));

  if (defaultCityId) {
    await db
      .update(drivers)
      .set({ countryCode: 'KI', cityId: defaultCityId })
      .where(ne(drivers.countryCode, 'KI'));
  }

  await db
    .delete(commissionRules)
    .where(ne(commissionRules.countryCode, 'KI'));
  await db
    .update(commissionRules)
    .set({ countryCode: 'KI' })
    .where(isNull(commissionRules.countryCode));

  await db.delete(cities).where(ne(cities.countryCode, 'KI'));
  await db.delete(countries).where(ne(countries.code, 'KI'));

  // 4. Ensure Kiribati standard ride commission rule exists
  const existingKiRules = await db
    .select()
    .from(commissionRules)
    .where(and(eq(commissionRules.countryCode, 'KI'), eq(commissionRules.serviceType, 'ride')))
    .limit(1);

  if (existingKiRules.length === 0) {
    await db.insert(commissionRules).values({
      label: 'Kiribati Fair-Driver Standard Rate (Driver Keeps 90%)',
      countryCode: 'KI',
      serviceType: 'ride',
      commissionPct: 10,
      bookingFeeUsd: 0.35,
      serviceFeePct: 3,
      minFareUsd: 1.95,
      isActive: true,
    });
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!seededPromise) {
    seededPromise = runSeed().catch((err) => {
      seededPromise = null;
      throw err;
    });
  }
  return seededPromise;
}

export async function runSeed() {
  const existingCountries = await db.select().from(countries).limit(1);
  if (existingCountries.length > 0) {
    await ensureKiribatiSetup();
    return;
  }

  console.log('Seeding Tarawa Ride Kiribati database...');

  // 1. Kiribati country configuration
  await db.insert(countries).values(KIRIBATI_COUNTRY);

  // 2. Kiribati operating areas
  const insertedCities = await db
    .insert(cities)
    .values(KIRIBATI_CITIES)
    .returning();
  const southTarawa = insertedCities[0];

  // 3. Vehicle categories
  await db.insert(vehicleCategories).values([
    {
      slug: 'economy',
      name: 'Tarawa X (Economy)',
      description: 'Everyday reliable sedan or hatchback across South Tarawa.',
      capacity: 4,
      baseFareUsd: 1.45,
      perKmUsd: 0.72,
      perMinUsd: 0.14,
      bookingFeeUsd: 0.35,
      serviceFeePct: 3,
      commissionPct: 10,
      imageUrl: '/images/car_economy_sedan_1796076550298.jpg',
    },
    {
      slug: 'comfort',
      name: 'Tarawa Comfort',
      description: 'Newer air-conditioned vehicles with top-rated Kiribati drivers.',
      capacity: 4,
      baseFareUsd: 2.15,
      perKmUsd: 0.98,
      perMinUsd: 0.18,
      bookingFeeUsd: 0.45,
      serviceFeePct: 3,
      commissionPct: 10,
      imageUrl: '/images/car_executive_black_1796076574353.jpg',
    },
    {
      slug: 'xl',
      name: 'Tarawa XL (6-Seater)',
      description: 'Spacious SUV or van for families, airport luggage, and village trips.',
      capacity: 6,
      baseFareUsd: 2.85,
      perKmUsd: 1.22,
      perMinUsd: 0.22,
      bookingFeeUsd: 0.55,
      serviceFeePct: 3,
      commissionPct: 10,
      imageUrl: '/images/car_suv_xl_1796076561116.jpg',
    },
    {
      slug: 'delivery',
      name: 'Tarawa Connect (Parcel)',
      description: 'Same-day island parcel & document delivery from Betio to Bonriki.',
      capacity: 1,
      baseFareUsd: 1.65,
      perKmUsd: 0.68,
      perMinUsd: 0.12,
      bookingFeeUsd: 0.35,
      serviceFeePct: 3,
      commissionPct: 10,
      imageUrl: '/images/car_delivery_van_1796076591367.jpg',
    },
  ]);

  // 4. Kiribati commission rules
  await db.insert(commissionRules).values([
    {
      label: 'Kiribati Fair-Driver Standard Rate (Driver Keeps 90%)',
      countryCode: 'KI',
      serviceType: 'ride',
      commissionPct: 10,
      bookingFeeUsd: 0.35,
      serviceFeePct: 3,
      minFareUsd: 1.95,
      isActive: true,
    },
    {
      label: 'Bonriki Airport & Executive Transfer',
      countryCode: 'KI',
      serviceType: 'corporate',
      commissionPct: 15,
      bookingFeeUsd: 0.65,
      serviceFeePct: 4,
      minFareUsd: 4.5,
      isActive: true,
    },
    {
      label: 'Tarawa Parcel & Island Courier Delivery',
      countryCode: 'KI',
      serviceType: 'delivery',
      commissionPct: 12,
      bookingFeeUsd: 0.35,
      serviceFeePct: 3,
      minFareUsd: 2.2,
      isActive: true,
    },
  ]);

  // 5. Kiribati promos
  await db.insert(promoCampaigns).values([
    {
      code: 'TARAWA15',
      title: 'Kiribati Launch 15% Off',
      countryCode: 'KI',
      discountPct: 15,
      maxDiscountUsd: 10,
      usageLimit: 1000,
      usedCount: 0,
      isActive: true,
    },
    {
      code: 'AIRPORT10',
      title: 'Bonriki Airport Transfer 10% Off',
      countryCode: 'KI',
      discountPct: 10,
      maxDiscountUsd: 12,
      usageLimit: 500,
      usedCount: 0,
      isActive: true,
    },
  ]);

  // 6. Seed initial Tarawa driver account
  const [driverUser] = await db
    .insert(users)
    .values({
      uid: 'seed_driver_ki_1',
      email: 'taakei.ribwebwe@meridian.example',
      fullName: 'Taakei Ribwebwe',
      phone: '+686 7301 2345',
      role: 'driver',
      countryCode: 'KI',
      preferredLanguage: 'en',
      preferredCurrency: 'AUD',
      avatarUrl: '/images/avatar_driver_pacific_1796076603685.jpg',
    })
    .returning();

  await db.insert(drivers).values({
    userId: driverUser.id,
    uid: driverUser.uid,
    fullName: driverUser.fullName,
    email: driverUser.email,
    phone: driverUser.phone,
    countryCode: 'KI',
    cityId: southTarawa.id,
    vehicleCategorySlug: 'economy',
    vehicleMake: 'Toyota',
    vehicleModel: 'Corolla Fielder',
    vehicleYear: 2021,
    plateNumber: 'TRW 204',
    licenseNumber: 'KI-DL-24091',
    insurancePolicy: '',
    verificationStatus: 'approved',
    backgroundCheckStatus: 'passed',
    isOnline: false,
    currentLat: 1.3312,
    currentLng: 172.9815,
    heading: 90,
    rating: 4.95,
    totalTrips: 0,
    avatarUrl: '/images/avatar_driver_pacific_1796076603685.jpg',
  });

  console.log('Tarawa Ride Kiribati seed completed.');
}
