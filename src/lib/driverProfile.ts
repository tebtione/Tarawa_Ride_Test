export const DRIVER_PROFILE_EDITABLE_FIELDS = [
  'fullName',
  'preferredLanguage',
  'avatarUrl',
  'vehicleMake',
  'vehicleModel',
  'vehicleYear',
  'vehicleColor',
  'plateNumber',
  'licenseNumber',
  'insurancePolicy',
  'vehicleCategorySlug',
] as const;

const editableFieldSet = new Set<string>(DRIVER_PROFILE_EDITABLE_FIELDS);

export function isDriverProfilePatchAllowed(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.every(([key]) => editableFieldSet.has(key));
}
