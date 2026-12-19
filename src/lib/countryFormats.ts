/**
 * Country-specific contact and vehicle identifier formatting for supported test markets.
 */

export interface CountryFormatSpec {
  code: string;
  name: string;
  dialCode: string;
  dialDigits: string;
  minNationalDigits: number;
  maxNationalDigits: number;
  phoneExample: string;
  phonePatternHint: string;
  licenseExample: string;
  licenseHint: string;
  licenseRegex: RegExp;
  plateExample: string;
  plateHint: string;
  plateRegex: RegExp;
  /** Group sizes used to visually space national digits after the dial code */
  phoneGroups: number[];
}

const KIRIBATI_FORMAT: CountryFormatSpec = {
  code: 'KI',
  name: 'Kiribati',
  dialCode: '+686',
  dialDigits: '686',
  minNationalDigits: 5,
  maxNationalDigits: 8,
  phoneExample: '+686 7301 2345',
  phonePatternHint: 'Kiribati +686 followed by 5–8 digits (e.g. +686 7301 2345 or +686 21840)',
  licenseExample: 'KI-DL-24091',
  licenseHint: 'Kiribati Driver License ID (5–15 chars, e.g. KI-DL-24091)',
  licenseRegex: /^[A-Z0-9][A-Z0-9\-\/ ]{3,16}[A-Z0-9]$/,
  plateExample: 'TRW 204',
  plateHint: 'Kiribati Plate (e.g. TRW 204 or KI 1042)',
  plateRegex: /^[A-Z0-9]{1,4}[-\s]?[A-Z0-9]{2,5}$/,
  phoneGroups: [4, 4],
};

const UNITED_STATES_FORMAT: CountryFormatSpec = {
  code: 'US',
  name: 'United States',
  dialCode: '+1',
  dialDigits: '1',
  minNationalDigits: 10,
  maxNationalDigits: 10,
  phoneExample: '+1 801 555 0123',
  phonePatternHint: 'United States +1 followed by 10 digits (e.g. +1 801 555 0123)',
  licenseExample: 'UT-DL-1234567',
  licenseHint: 'United States driver license ID (state-issued format, e.g. UT-DL-1234567)',
  licenseRegex: /^[A-Z0-9][A-Z0-9\-\/ ]{3,18}[A-Z0-9]$/,
  plateExample: 'UT 123ABC',
  plateHint: 'United States vehicle plate (e.g. UT 123ABC)',
  plateRegex: /^[A-Z0-9]{1,8}[-\s]?[A-Z0-9]{0,4}$/,
  phoneGroups: [3, 3, 4],
};

export const COUNTRY_FORMATS: Record<string, CountryFormatSpec> = {
  KI: KIRIBATI_FORMAT,
  US: UNITED_STATES_FORMAT,
};

export function getCountryFormatSpec(countryCode?: string): CountryFormatSpec {
  if (countryCode) {
    const key = countryCode.toUpperCase();
    if (COUNTRY_FORMATS[key]) return COUNTRY_FORMATS[key];
  }
  return KIRIBATI_FORMAT;
}

function groupDigits(digits: string, groups: number[]): string {
  if (!digits) return '';
  const parts: string[] = [];
  let cursor = 0;
  for (const size of groups) {
    if (cursor >= digits.length) break;
    parts.push(digits.slice(cursor, cursor + size));
    cursor += size;
  }
  if (cursor < digits.length) {
    parts.push(digits.slice(cursor));
  }
  return parts.join(' ');
}

/**
 * Formats an input phone string using the selected country's dial code and grouping.
 */
export function formatPhoneForCountry(raw: string, countryCode = 'KI'): string {
  const spec = getCountryFormatSpec(countryCode);
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  let national = digits;
  if (trimmed.startsWith('+') && digits.startsWith(spec.dialDigits)) {
    national = digits.slice(spec.dialDigits.length);
  } else if (trimmed.startsWith('00' + spec.dialDigits)) {
    national = digits.slice(2 + spec.dialDigits.length);
  } else if (
    digits.startsWith(spec.dialDigits) &&
    digits.length === spec.maxNationalDigits + spec.dialDigits.length
  ) {
    national = digits.slice(spec.dialDigits.length);
  }

  national = national.slice(0, spec.maxNationalDigits);
  const grouped = groupDigits(national, spec.phoneGroups);
  return grouped ? `${spec.dialCode} ${grouped}` : spec.dialCode;
}

export interface ValidationResult {
  valid: boolean;
  formatted: string;
  error?: string;
  example: string;
}

/**
 * Validates that a phone number complies with the selected country's length and dial-code rules.
 */
export function validatePhoneForCountry(
  raw: string,
  countryCode = 'KI'
): ValidationResult {
  const spec = getCountryFormatSpec(countryCode);
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      formatted: '',
      error: `Enter a valid ${spec.name} phone number (e.g. ${spec.phoneExample}).`,
      example: spec.phoneExample,
    };
  }

  const digits = trimmed.replace(/\D/g, '');
  let national = digits;

  if (trimmed.startsWith('+')) {
    if (!digits.startsWith(spec.dialDigits)) {
      return {
        valid: false,
        formatted: trimmed,
        error: `${spec.name} phone numbers must start with ${spec.dialCode} (e.g. ${spec.phoneExample}).`,
        example: spec.phoneExample,
      };
    }
    national = digits.slice(spec.dialDigits.length);
  } else if (
    digits.startsWith(spec.dialDigits) &&
    digits.length === spec.maxNationalDigits + spec.dialDigits.length
  ) {
    national = digits.slice(spec.dialDigits.length);
  }

  if (national.length < spec.minNationalDigits || national.length > spec.maxNationalDigits) {
    const expectedLen =
      spec.minNationalDigits === spec.maxNationalDigits
        ? `${spec.minNationalDigits}`
        : `${spec.minNationalDigits}–${spec.maxNationalDigits}`;
    return {
      valid: false,
      formatted: formatPhoneForCountry(trimmed, countryCode),
      error: `${spec.name} (${spec.dialCode}) numbers require ${expectedLen} local digits (e.g. ${spec.phoneExample}).`,
      example: spec.phoneExample,
    };
  }

  if (/^(\d)\1+$/.test(national)) {
    return {
      valid: false,
      formatted: formatPhoneForCountry(trimmed, countryCode),
      error: 'Enter a real phone number rather than repeated identical digits.',
      example: spec.phoneExample,
    };
  }

  return {
    valid: true,
    formatted: formatPhoneForCountry(trimmed, countryCode),
    example: spec.phoneExample,
  };
}

export function formatLicenseForCountry(raw: string, _countryCode = 'KI'): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9\-\/ ]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 22);
}

export function validateLicenseForCountry(
  raw: string,
  countryCode = 'KI'
): ValidationResult {
  const spec = getCountryFormatSpec(countryCode);
  const formatted = formatLicenseForCountry(raw, countryCode).trim();
  const compact = formatted.replace(/[\s\-\/]/g, '');

  if (compact.length < 4 || !spec.licenseRegex.test(formatted) || !/\d/.test(compact)) {
    return {
      valid: false,
      formatted,
      error: `Invalid ${spec.name} driver license format. Expected: ${spec.licenseHint}.`,
      example: spec.licenseExample,
    };
  }
  return { valid: true, formatted, example: spec.licenseExample };
}

export function formatPlateForCountry(raw: string, _countryCode = 'KI'): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9\- ]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 14);
}

export function validatePlateForCountry(
  raw: string,
  countryCode = 'KI'
): ValidationResult {
  const spec = getCountryFormatSpec(countryCode);
  const formatted = formatPlateForCountry(raw, countryCode).trim();
  const compact = formatted.replace(/[\s\-]/g, '');

  if (compact.length < 3 || !spec.plateRegex.test(formatted) || !/[A-Z0-9]/.test(compact)) {
    return {
      valid: false,
      formatted,
      error: `Invalid ${spec.name} registration plate format. Expected: ${spec.plateHint}.`,
      example: spec.plateExample,
    };
  }
  return { valid: true, formatted, example: spec.plateExample };
}
