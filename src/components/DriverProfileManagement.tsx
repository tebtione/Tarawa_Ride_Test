import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, LoaderCircle, MapPin, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { DriverDocumentRecord, DriverRecord, VehicleCategory } from '../types/domain.ts';
import { DriverDocumentsUpload } from './DriverDocumentsUpload.tsx';

interface DriverProfileManagementProps {
  driver: DriverRecord;
  categories: VehicleCategory[];
  documents: DriverDocumentRecord[];
  insuranceRequired: boolean;
  onBack: () => void;
  onSaved: () => Promise<void>;
  onUpload: (payload: {
    docType: string;
    docTitle: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    dataUrl: string;
    expiryDate: string;
    notes: string;
  }) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

interface DriverProfileData {
  user: {
    email: string;
    phone: string;
    preferredLanguage: string;
    avatarUrl: string;
    countryCode: string;
  };
  residential: { countryCode: string; city: { id: number; name: string } | null };
  driver: DriverRecord;
  country: { name: string; code: string } | null;
  city: { id: number; name: string } | null;
  passengerCapacity: number | null;
  compliance: {
    verificationApproved: boolean;
    backgroundCheckPassed: boolean;
    missingDocTypes: string[];
  };
  readiness: {
    profileCompleted: boolean;
    identityVerified: boolean;
    licenseVerified: boolean;
    vehicleApproved: boolean;
    requiredDocumentsApproved: boolean;
    safetyChecklistCompleted: boolean;
    operatingAreaAssigned: boolean;
    gpsPermissionGranted: boolean;
    gpsInsideAssignedArea: boolean;
    eligibleToGoOnline: boolean;
    missingRequirements: string[];
  };
  gps: {
    permissionGranted: boolean;
    coordinates: { lat: number; lng: number } | null;
    lastUpdatedAt: string | null;
    insideAssignedArea: boolean;
  };
  utahTestArea: {
    enabled: boolean;
    cities: Array<{ id: number; name: string }>;
  };
}

type EditableProfile = {
  fullName: string;
  preferredLanguage: string;
  avatarUrl: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleColor: string;
  plateNumber: string;
  licenseNumber: string;
  insurancePolicy: string;
  vehicleCategorySlug: string;
};

const EMPTY_PROFILE: EditableProfile = {
  fullName: '',
  preferredLanguage: 'en',
  avatarUrl: '',
  vehicleMake: '',
  vehicleModel: '',
  vehicleYear: '',
  vehicleColor: '',
  plateNumber: '',
  licenseNumber: '',
  insurancePolicy: '',
  vehicleCategorySlug: '',
};

const EDITABLE_FIELDS: Array<keyof EditableProfile> = [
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
];

export function DriverProfileManagement({
  driver: initialDriver,
  categories,
  documents,
  insuranceRequired,
  onBack,
  onSaved,
  onUpload,
  onDelete,
}: DriverProfileManagementProps) {
  const { authFetch, refreshProfile } = useAuth();
  const [profile, setProfile] = useState<DriverProfileData | null>(null);
  const [form, setForm] = useState<EditableProfile>(EMPTY_PROFILE);
  const [savedForm, setSavedForm] = useState<EditableProfile>(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [areaBusy, setAreaBusy] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedTestCityId, setSelectedTestCityId] = useState('');
  const [gpsCoordinates, setGpsCoordinates] = useState<{ lat: number; lng: number } | null>(null);

  const isDirty = useMemo(
    () => EDITABLE_FIELDS.some((field) => form[field] !== savedForm[field]),
    [form, savedForm]
  );

  const loadProfile = useCallback(async (coords?: { lat: number; lng: number }) => {
    setLoading(true);
    setError(null);
    try {
      const query = coords
        ? `?lat=${encodeURIComponent(coords.lat)}&lng=${encodeURIComponent(coords.lng)}`
        : '';
      const response = await authFetch(`/api/driver/profile${query}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load driver profile.');
      const data = result as DriverProfileData;
      const nextForm: EditableProfile = {
        fullName: data.driver.fullName || '',
        preferredLanguage: data.user.preferredLanguage || 'en',
        avatarUrl: data.user.avatarUrl || data.driver.avatarUrl || '',
        vehicleMake: data.driver.vehicleMake || '',
        vehicleModel: data.driver.vehicleModel || '',
        vehicleYear: String(data.driver.vehicleYear || ''),
        vehicleColor: data.driver.vehicleColor || '',
        plateNumber: data.driver.plateNumber || '',
        licenseNumber: data.driver.licenseNumber || '',
        insurancePolicy: data.driver.insurancePolicy || '',
        vehicleCategorySlug: data.driver.vehicleCategorySlug || '',
      };
      setProfile(data);
      setForm(nextForm);
      setSavedForm(nextForm);
      setSelectedTestCityId(String(
        data.driver.countryCode === 'US'
          ? data.driver.cityId
          : data.utahTestArea.cities[0]?.id || ''
      ));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load driver profile.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const updateField = (field: keyof EditableProfile, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
    setNotice(null);
  };

  const handleBack = () => {
    if (isDirty && !window.confirm('Discard your unsaved driver profile changes?')) return;
    onBack();
  };

  const refreshGps = async () => {
    if (import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true') {
      const coords = { lat: initialDriver.currentLat, lng: initialDriver.currentLng };
      setGpsCoordinates(coords);
      await loadProfile(coords);
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('This browser does not provide device GPS access.');
      return;
    }
    setGpsBusy(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const coords = { lat: position.coords.latitude, lng: position.coords.longitude };
        setGpsCoordinates(coords);
        await loadProfile(coords);
        setGpsBusy(false);
      },
      (geoError) => {
        const reason = geoError.code === geoError.PERMISSION_DENIED
          ? 'GPS permission was denied. Allow location access in your device or browser settings.'
          : geoError.code === geoError.TIMEOUT
            ? 'The device did not return a GPS fix before timing out. Try again outdoors.'
            : 'A current GPS position is unavailable. Check location services and try again.';
        setGpsError(reason);
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
    );
  };

  const saveChanges = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const changes: Partial<EditableProfile> = {};
      for (const field of EDITABLE_FIELDS) {
        if (form[field] !== savedForm[field]) changes[field] = form[field];
      }
      const payload: Record<string, string | number> = { ...changes };
      if (changes.vehicleYear !== undefined) payload.vehicleYear = Number(changes.vehicleYear);
      const response = await authFetch('/api/driver/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to save driver profile changes.');
      await Promise.all([refreshProfile(), onSaved()]);
      await loadProfile(gpsCoordinates || undefined);
      setNotice(result.requiresReverification
        ? 'Changes saved. The affected driver or vehicle credentials were returned for administrator review, so online access remains disabled until re-approved.'
        : 'Driver profile changes saved.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save driver profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const changeTestArea = async () => {
    const cityId = Number(selectedTestCityId);
    if (!Number.isInteger(cityId) || cityId <= 0) {
      setError('Select a Utah test area first.');
      return;
    }
    setAreaBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await authFetch('/api/development/operating-area', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ countryCode: 'US', cityId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to change operating area.');
      await Promise.all([refreshProfile(), onSaved()]);
      await loadProfile(gpsCoordinates || undefined);
      setNotice(`Operating area changed to ${result.city.name}, ${result.country.name}.`);
    } catch (areaError) {
      setError(areaError instanceof Error ? areaError.message : 'Unable to change operating area.');
    } finally {
      setAreaBusy(false);
    }
  };

  const readinessItems = profile
    ? [
        ['Profile completed', profile.readiness.profileCompleted],
        ['Identity verified', profile.readiness.identityVerified],
        ["Driver's license verified", profile.readiness.licenseVerified],
        ['Vehicle approved', profile.readiness.vehicleApproved],
        ['Required documents approved', profile.readiness.requiredDocumentsApproved],
        ['Safety checklist completed', profile.readiness.safetyChecklistCompleted],
        ['Operating area assigned', profile.readiness.operatingAreaAssigned],
        ['GPS permission granted', profile.readiness.gpsPermissionGranted],
        ['GPS inside assigned area', profile.readiness.gpsInsideAssignedArea],
        ['Eligible to go online', profile.readiness.eligibleToGoOnline],
      ] as const
    : [];
  const licenseDocument = documents.find((document) => document.docType === 'drivers_license');

  if (loading && !profile) {
    return <div className="max-w-4xl mx-auto p-8 text-center text-sm text-slate-500">Loading driver profile…</div>;
  }

  if (!profile) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <button type="button" onClick={handleBack} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-teal-700">
          <ArrowLeft className="h-4 w-4" /> Back to Driver Dashboard
        </button>
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error || 'Driver profile could not be loaded.'}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={handleBack} aria-label="Back to Driver Dashboard" className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Driver Profile</h1>
            <p className="text-xs sm:text-sm text-slate-500">Personal information, vehicle details, documents, and readiness.</p>
          </div>
        </div>
        <div className="text-xs text-right text-slate-500">
          <span className="font-semibold text-slate-700">Assigned area</span>
          <div>{profile.city?.name || 'Unassigned'}, {profile.country?.name || profile.driver.countryCode}</div>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      <form id="driver-profile-form" onSubmit={saveChanges} className="driver-profile-edit-form space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
          <h2 className="font-bold text-slate-900">Personal information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-600">Full name
              <input value={form.fullName} onChange={(event) => updateField('fullName', event.target.value)} maxLength={100} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Phone number
              <input readOnly value={profile.user.phone || initialDriver.phone} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500" />
              <span className="mt-1 block font-normal">Phone changes require secure account verification.</span>
            </label>
            <label className="text-xs font-medium text-slate-600">Email address
              <input readOnly value={profile.user.email} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500" />
              <span className="mt-1 block font-normal">Email changes require secure account verification.</span>
            </label>
            <label className="text-xs font-medium text-slate-600">Preferred language
              <select value={form.preferredLanguage} onChange={(event) => updateField('preferredLanguage', event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm">
                <option value="en">English</option>
                <option value="gil">Gilbertese</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600 sm:col-span-2">Profile picture URL
              <input type="text" inputMode="url" value={form.avatarUrl} onChange={(event) => updateField('avatarUrl', event.target.value)} maxLength={2048} placeholder="https://…" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </label>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
          <h2 className="font-bold text-slate-900">Vehicle information</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-medium text-slate-600">Make
              <input value={form.vehicleMake} onChange={(event) => updateField('vehicleMake', event.target.value)} maxLength={80} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Model
              <input value={form.vehicleModel} onChange={(event) => updateField('vehicleModel', event.target.value)} maxLength={80} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Manufacturing year
              <input type="number" min={2015} max={new Date().getFullYear()} value={form.vehicleYear} onChange={(event) => updateField('vehicleYear', event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Color
              <input value={form.vehicleColor} onChange={(event) => updateField('vehicleColor', event.target.value)} maxLength={40} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">License plate
              <input value={form.plateNumber} onChange={(event) => updateField('plateNumber', event.target.value)} maxLength={14} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm uppercase" />
            </label>
            <label className="text-xs font-medium text-slate-600">Vehicle category
              <select value={form.vehicleCategorySlug} onChange={(event) => updateField('vehicleCategorySlug', event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm">
                {categories.map((category) => <option key={category.slug} value={category.slug}>{category.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">Passenger seating capacity
              <input readOnly value={profile.passengerCapacity ?? 'Not available'} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500" />
            </label>
            <label className="text-xs font-medium text-slate-600">Driver license number
              <input value={form.licenseNumber} onChange={(event) => updateField('licenseNumber', event.target.value)} maxLength={22} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm uppercase" />
            </label>
            <label className="text-xs font-medium text-slate-600">Insurance policy number
              <input value={form.insurancePolicy} onChange={(event) => updateField('insurancePolicy', event.target.value)} maxLength={100} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm uppercase" />
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Vehicle registration details are reviewed against your plate and vehicle. Editing vehicle or identity details returns affected credentials for administrator re-verification and disables online access.
          </p>
        </section>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
            <h2 className="font-bold text-slate-900">
              Operating area and {import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true' ? 'synthetic GPS' : 'actual GPS'}
            </h2>
        <div className="grid gap-3 sm:grid-cols-2 text-sm">
          <p><span className="text-slate-500">Assigned country:</span> {profile.country?.name || profile.driver.countryCode}</p>
          <p><span className="text-slate-500">Assigned city:</span> {profile.city?.name || 'Not assigned'}</p>
          <p><span className="text-slate-500">Account country:</span> {profile.residential.countryCode}</p>
          <p><span className="text-slate-500">Preferred city:</span> {profile.residential.city?.name || 'Not recorded'}</p>
          <p><span className="text-slate-500">GPS validation:</span> {profile.gps.permissionGranted ? profile.gps.insideAssignedArea ? 'Inside assigned operating area' : 'Outside assigned operating area' : 'No current GPS permission check'}</p>
          <p><span className="text-slate-500">Last driver GPS update:</span> {profile.gps.lastUpdatedAt ? new Date(profile.gps.lastUpdatedAt).toLocaleString() : 'No update recorded'}</p>
          {profile.gps.coordinates && (
            <p className="sm:col-span-2 font-mono text-xs text-slate-600">
              Current GPS: {profile.gps.coordinates.lat.toFixed(6)}, {profile.gps.coordinates.lng.toFixed(6)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void refreshGps()} disabled={gpsBusy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-60">
            {gpsBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
            {import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true' ? 'Use synthetic test GPS' : 'Check actual device GPS'}
          </button>
          {gpsError && <p role="alert" className="text-xs text-red-700">{gpsError}</p>}
        </div>
        {profile.utahTestArea.enabled && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
            <p className="text-sm font-bold text-amber-950">Authorized development testing area</p>
            <p className="text-xs text-amber-900">Utah is available only to allowlisted development test accounts. The backend checks this authorization and production builds do not enable Utah self-assignment.</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <select aria-label="Utah development operating area" value={selectedTestCityId} onChange={(event) => setSelectedTestCityId(event.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border border-amber-400 bg-white px-3 text-sm">
                {profile.utahTestArea.cities.map((city) => <option key={city.id} value={city.id}>{city.name}, Utah</option>)}
              </select>
              <button type="button" onClick={() => void changeTestArea()} disabled={areaBusy || !selectedTestCityId} className="min-h-10 rounded-lg bg-amber-800 px-4 text-sm font-semibold text-white disabled:opacity-60">
                {areaBusy ? 'Changing…' : 'Change to Utah test area'}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-teal-700" /><h2 className="font-bold text-slate-900">Driver readiness checklist</h2></div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {readinessItems.map(([label, complete]) => (
            <li key={label} className="flex items-center gap-2 text-sm">
              {complete ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
              <span className={complete ? 'text-slate-700' : 'text-slate-600'}>{label}</span>
            </li>
          ))}
        </ul>
        {profile.readiness.missingRequirements.length > 0 && (
          <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-950">
            <p className="mb-1 font-bold">Requirements preventing online access</p>
            <ul className="list-disc space-y-1 pl-5">
              {profile.readiness.missingRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
        <h2 className="font-bold text-slate-900">Driver documents and verification</h2>
        <p className="text-xs text-slate-600">
          Documents are stored through your authenticated driver account. Administrators alone can approve or reject them. License expiry: {licenseDocument?.expiryDate || 'not recorded'}.
        </p>
        <DriverDocumentsUpload
          documents={documents}
          insuranceRequired={insuranceRequired}
          onUpload={onUpload}
          onDelete={onDelete}
        />
      </section>

      <div className="sticky bottom-2 z-10 flex flex-col-reverse sm:flex-row justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <button type="button" onClick={() => { setForm(savedForm); setError(null); }} disabled={!isDirty || saving} className="min-h-11 rounded-lg border border-slate-300 px-5 text-sm font-semibold disabled:opacity-50">Cancel</button>
        <button type="button" onClick={handleBack} className="min-h-11 rounded-lg border border-slate-300 px-5 text-sm font-semibold">Close</button>
        <button type="submit" form="driver-profile-form" disabled={!isDirty || saving} className="min-h-11 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white disabled:opacity-50">
          {saving ? <><LoaderCircle className="mr-2 inline h-4 w-4 animate-spin" />Saving…</> : <><Save className="mr-2 inline h-4 w-4" />Save Driver Information</>}
        </button>
      </div>
    </div>
  );
}
