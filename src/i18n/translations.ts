export type SupportedLang = 'en' | 'gil';

export const LANGUAGE_LABELS: Record<SupportedLang, string> = {
  en: 'English',
  gil: 'Taetae ni Kiribati',
};

type TranslationKeys = {
  navPassenger: string;
  navDriver: string;
  navAdmin: string;
  navDocs: string;
  signIn: string;
  signOut: string;
  pickupPlaceholder: string;
  dropoffPlaceholder: string;
  useGps: string;
  bookNow: string;
  scheduleRide: string;
  selectVehicle: string;
  paymentMethod: string;
  fareEstimate: string;
  lowBandwidthMode: string;
  goOnline: string;
  goOffline: string;
  acceptRide: string;
  declineRide: string;
  sosEmergency: string;
  tripHistory: string;
  grossBookings: string;
  netProfit: string;
};

const EN: TranslationKeys = {
  navPassenger: 'Passenger',
  navDriver: 'Driver',
  navAdmin: 'Admin',
  navDocs: 'Architecture',
  signIn: 'Sign in with Google',
  signOut: 'Sign out',
  pickupPlaceholder: 'Pickup address or landmark',
  dropoffPlaceholder: 'Where to? Search globally',
  useGps: 'Use GPS',
  bookNow: 'Confirm Ride',
  scheduleRide: 'Schedule Ride',
  selectVehicle: 'Choose Ride Tier',
  paymentMethod: 'Payment Gateway',
  fareEstimate: 'Fare Breakdown',
  lowBandwidthMode: 'Low-Bandwidth Offline Mode',
  goOnline: 'Go Online',
  goOffline: 'Go Offline',
  acceptRide: 'Accept Request',
  declineRide: 'Decline',
  sosEmergency: 'Emergency SOS',
  tripHistory: 'Trip History & Receipts',
  grossBookings: 'Gross Bookings',
  netProfit: 'Net Company Profit',
};

export const TRANSLATIONS: Record<SupportedLang, TranslationKeys> = {
  en: EN,
  gil: {
    ...EN,
    pickupPlaceholder: 'Tabo ni bao',
    dropoffPlaceholder: 'Ko na nako ia?',
    useGps: 'Kabongana GPS',
    bookNow: 'Kamatoa te Mwananga',
    goOnline: 'Moana te Mwakuri',
    sosEmergency: 'Ibuobuoki (SOS)',
  },
};

export function t(lang: string, key: keyof TranslationKeys): string {
  const normalized: SupportedLang = lang === 'gil' ? 'gil' : 'en';
  const dict = TRANSLATIONS[normalized] || EN;
  return dict[key] || EN[key];
}
