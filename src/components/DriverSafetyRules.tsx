import React, { useEffect, useState } from 'react';
import { Briefcase, CheckCircle2, Lock, Phone, Scale, ShieldAlert } from 'lucide-react';

interface DriverSafetyRulesProps {
  countryName: string;
  emergencyNumber: string;
  acceptedAt?: string | null;
  checklistDone?: boolean;
  onAcknowledge?: (checklistDone: boolean) => Promise<void>;
}

const PRE_TRIP_ITEMS = [
  'Strict Minor Safety Policy: Never admit an unaccompanied young/minor passenger — an adult (18+) must be present',
  'Brakes, tires, headlights, indicators, and seatbelts inspected before going Online',
  'Dashcam / cabin recording notice visible and emergency kit + first-aid ready',
  'Active commercial PSV/TNC insurance & valid driver license physically in vehicle',
  'Live GPS tracking enabled and doors locked until passenger identity & ride code verified',
];

export function DriverSafetyRules({
  countryName,
  emergencyNumber,
  acceptedAt,
  checklistDone = false,
  onAcknowledge,
}: DriverSafetyRulesProps) {
  const [checks, setChecks] = useState<boolean[]>(
    PRE_TRIP_ITEMS.map(() => Boolean(checklistDone))
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (checklistDone) {
      setChecks(PRE_TRIP_ITEMS.map(() => true));
    }
  }, [checklistDone]);

  const allChecked = checks.every(Boolean);

  const handleConfirm = async () => {
    if (!onAcknowledge) return;
    setSaving(true);
    try {
      await onAcknowledge(allChecked);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 modern-card rounded-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-teal-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-950">
              Driver Safety, Crime Prevention & Legal Compliance Rules
            </h3>
            <p className="text-[11px] text-slate-500">
              Operating standards for {countryName} · Local Police / Emergency:{' '}
              <a
                href={`tel:${emergencyNumber}`}
                className="font-mono font-bold text-red-700 underline hover:text-red-800"
              >
                {emergencyNumber}
              </a>
            </p>
          </div>
        </div>
        {acceptedAt && (
          <span className="text-[11px] font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
            COMPLIANCE ACTIVE
          </span>
        )}
      </div>

      {/* Mandatory Child & Youth Safety Policy Banner for Drivers */}
      <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="font-bold text-red-900 uppercase tracking-wide text-[11px]">
            Strict Mandatory Safety Policy — No Unaccompanied Young / Minor Passengers
          </p>
          <p className="text-red-900 leading-relaxed">
            Drivers must <strong>NOT</strong> admit a young or minor passenger alone into the vehicle. Any minor or young rider must be accompanied by an adult (18+) before unlocking doors or starting a trip. Strictly enforce this rule at every pickup for safety and legal protection.
          </p>
        </div>
        <a
          href={`tel:${emergencyNumber}`}
          className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap shadow-sm"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Emergency {emergencyNumber}</span>
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {/* 1. Protection from Crime */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-950">
            <Lock className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <span>Protection from Crime</span>
          </div>
          <ul className="space-y-1.5 text-slate-600 list-disc pl-4 leading-relaxed">
            <li>
              <strong>Verify before unlocking:</strong> Keep doors locked until you confirm the rider&apos;s name and Tarawa Ride code.
            </li>
            <li>
              <strong>Never share private contact:</strong> Always use masked in-app chat/call instead of personal phone numbers.
            </li>
            <li>
              <strong>High-risk pickup caution:</strong> Park in well-lit public areas with clear exit paths; cancel safely if threatened.
            </li>
            <li>
              <strong>Cash safety:</strong> Keep minimal change out of sight and prefer M-PAiSA / digital wallet / card trips at night.
            </li>
            <li>
              <strong>No solo minor pickups:</strong> Never admit an unaccompanied minor or young passenger; require a responsible adult onboard before starting.
            </li>
            <li>
              <strong>Immediate SOS:</strong> Use the in-app SOS alert or call{' '}
              <a href={`tel:${emergencyNumber}`} className="font-mono font-bold text-red-700 underline">
                {emergencyNumber}
              </a>{' '}
              immediately for threats, assault, or theft.
            </li>
          </ul>
        </div>

        {/* 2. Protection from the Law */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-950">
            <Scale className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>Protection from the Law</span>
          </div>
          <ul className="space-y-1.5 text-slate-600 list-disc pl-4 leading-relaxed">
            <li>
              <strong>Strict minor protection compliance:</strong> Refusing unaccompanied minors protects both young riders and you from child-safety liability.
            </li>
            <li>
              <strong>Licensed operation only:</strong> Carry valid government driver&apos;s license, PSV/TNC permit, and commercial liability insurance.
            </li>
            <li>
              <strong>Zero off-app illegal hails:</strong> Only accept verified dispatch rides through the app where street-hailing is restricted.
            </li>
            <li>
              <strong>Airport &amp; port geofences:</strong> Follow designated ride-hail staging bays and local traffic regulations at all times.
            </li>
            <li>
              <strong>Zero tolerance policy:</strong> Zero alcohol/impairment, hands-free navigation only, and strict adherence to speed limits.
            </li>
            <li>
              <strong>Audit-ready tax records:</strong> Retain digital trip receipts and commission statements for lawful business tax reporting.
            </li>
          </ul>
        </div>

        {/* 3. Running a Safe Driver Business */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-950">
            <Briefcase className="w-3.5 h-3.5 text-slate-800 shrink-0" />
            <span>Safe Business Operations</span>
          </div>
          <ul className="space-y-1.5 text-slate-600 list-disc pl-4 leading-relaxed">
            <li>
              <strong>Dashcam &amp; evidence protection:</strong> Dual-facing dashcam (with cabin notice) protects against false claims or disputes.
            </li>
            <li>
              <strong>Fatigue management:</strong> Take a 15-minute rest break every 3–4 hours and do not drive past legal shift limits.
            </li>
            <li>
              <strong>Seatbelt &amp; capacity rule:</strong> Never exceed vehicle seat capacity; require seatbelts before starting navigation.
            </li>
            <li>
              <strong>Immediate incident logging:</strong> Report accidents, vehicle damage, or unruly passengers immediately via Safety Incidents.
            </li>
          </ul>
        </div>
      </div>

      {/* Pre-Trip Safety Checklist & Acknowledgement */}
      <div className="p-3.5 rounded-xl bg-slate-950 text-white space-y-3">
        <p className="text-xs font-semibold text-emerald-400">
          Pre-Drive Safety &amp; Legal Readiness Checklist
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PRE_TRIP_ITEMS.map((item, idx) => (
            <label
              key={item}
              className="flex items-start gap-2 text-[11px] text-slate-200 cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={checks[idx]}
                onChange={(e) =>
                  setChecks((prev) => prev.map((v, i) => (i === idx ? e.target.checked : v)))
                }
                className="mt-0.5 rounded border-slate-600 accent-emerald-500"
              />
              <span>{item}</span>
            </label>
          ))}
        </div>

        {onAcknowledge && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
            <span className="text-[11px] text-slate-400">
              {acceptedAt
                ? `Acknowledged on ${new Date(acceptedAt).toLocaleDateString()}`
                : 'Check all items and confirm to protect your driver account.'}
            </span>
            <button
              type="button"
              disabled={!allChecked || saving}
              onClick={handleConfirm}
              className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saving ? 'Recording...' : 'Confirm Safety & Legal Rules'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
