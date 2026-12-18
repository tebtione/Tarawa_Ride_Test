export interface GazetteerPlace {
  id: string;
  countryCode: string;
  city: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: 'airport' | 'port' | 'hub' | 'landmark' | 'hospital';
}

/**
 * Curated Kiribati & Tarawa offline gazetteer for zero-latency search and
 * graceful offline / low-bandwidth fallback when Google Places is unavailable.
 */
export const OFFLINE_GAZETTEER: GazetteerPlace[] = [
  // Betio (West South Tarawa)
  {
    id: 'ki-betio-port',
    countryCode: 'KI',
    city: 'Betio',
    name: 'Betio Port & Wharf',
    address: 'Betio Main Rd, Betio, South Tarawa, Kiribati',
    lat: 1.3578,
    lng: 172.9211,
    category: 'port',
  },
  {
    id: 'ki-betio-hospital',
    countryCode: 'KI',
    city: 'Betio',
    name: 'Betio Hospital & Civic Square',
    address: 'Takoronga, Betio, South Tarawa, Kiribati',
    lat: 1.3556,
    lng: 172.9278,
    category: 'hospital',
  },
  {
    id: 'ki-betio-market',
    countryCode: 'KI',
    city: 'Betio',
    name: 'Betio Town Market & Bus Stop',
    address: 'Temakin, Betio, South Tarawa, Kiribati',
    lat: 1.3563,
    lng: 172.9314,
    category: 'hub',
  },
  {
    id: 'ki-nippon-causeway',
    countryCode: 'KI',
    city: 'Betio',
    name: 'Dai Nippon Causeway',
    address: 'Betio–Bairiki Causeway, South Tarawa, Kiribati',
    lat: 1.3446,
    lng: 172.9522,
    category: 'landmark',
  },

  // Bairiki & Central South Tarawa
  {
    id: 'ki-bairiki-center',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Bairiki Civic Centre & Square',
    address: 'Bairiki Main Rd, Bairiki, South Tarawa, Kiribati',
    lat: 1.3291,
    lng: 172.979,
    category: 'hub',
  },
  {
    id: 'ki-bairiki-wharf',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Bairiki Wharf & ANZ Bank Kiribati',
    address: 'Bairiki, South Tarawa, Kiribati',
    lat: 1.3315,
    lng: 172.9756,
    category: 'port',
  },
  {
    id: 'ki-bairiki-stadium',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Bairiki National Stadium',
    address: 'Bairiki, South Tarawa, Kiribati',
    lat: 1.3282,
    lng: 172.9772,
    category: 'landmark',
  },
  {
    id: 'ki-nanikai',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Nanikai Village & Lagoon Front',
    address: 'Nanikai, South Tarawa, Kiribati',
    lat: 1.3324,
    lng: 172.9912,
    category: 'hub',
  },
  {
    id: 'ki-teaoraereke-usp',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Teaoraereke USP Kiribati Campus',
    address: 'Teaoraereke, South Tarawa, Kiribati',
    lat: 1.3326,
    lng: 173.0124,
    category: 'landmark',
  },
  {
    id: 'ki-banraeaba',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Banraeaba Village Centre',
    address: 'Banraeaba, South Tarawa, Kiribati',
    lat: 1.3418,
    lng: 173.0285,
    category: 'hub',
  },
  {
    id: 'ki-ambo-parliament',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Ambo Parliament House (Maneaba ni Maungatabu)',
    address: 'Ambo, South Tarawa, Kiribati',
    lat: 1.3522,
    lng: 173.0468,
    category: 'landmark',
  },
  {
    id: 'ki-taborio',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Taborio Village & Schools',
    address: 'Taborio, South Tarawa, Kiribati',
    lat: 1.3568,
    lng: 173.0631,
    category: 'hub',
  },
  {
    id: 'ki-eita',
    countryCode: 'KI',
    city: 'South Tarawa',
    name: 'Eita Village & KGV/EBS',
    address: 'Eita, South Tarawa, Kiribati',
    lat: 1.3612,
    lng: 173.0815,
    category: 'hub',
  },

  // Bikenibeu, Nawerewere, Bonriki & East South Tarawa
  {
    id: 'ki-nawerewere-hospital',
    countryCode: 'KI',
    city: 'Bikenibeu / Bonriki',
    name: 'Tungaru Central Hospital (Nawerewere)',
    address: 'Nawerewere, Bikenibeu, South Tarawa, Kiribati',
    lat: 1.3638,
    lng: 173.1128,
    category: 'hospital',
  },
  {
    id: 'ki-bikenibeu-market',
    countryCode: 'KI',
    city: 'Bikenibeu / Bonriki',
    name: 'Bikenibeu Town & Market',
    address: 'Bikenibeu, South Tarawa, Kiribati',
    lat: 1.3674,
    lng: 173.1235,
    category: 'hub',
  },
  {
    id: 'ki-bonriki-airport',
    countryCode: 'KI',
    city: 'Bikenibeu / Bonriki',
    name: 'Bonriki International Airport (TRW)',
    address: 'Bonriki, South Tarawa, Kiribati',
    lat: 1.3816,
    lng: 173.1471,
    category: 'airport',
  },
  {
    id: 'ki-temaiku',
    countryCode: 'KI',
    city: 'Bikenibeu / Bonriki',
    name: 'Temaiku & Causeway Junction',
    address: 'Temaiku, South Tarawa, Kiribati',
    lat: 1.3665,
    lng: 173.1538,
    category: 'landmark',
  },
  {
    id: 'ki-buota-bridge',
    countryCode: 'KI',
    city: 'Bikenibeu / Bonriki',
    name: 'Buota Bridge (Gateway to North Tarawa)',
    address: 'Buota, Tarawa, Kiribati',
    lat: 1.3915,
    lng: 173.1354,
    category: 'landmark',
  },
];
