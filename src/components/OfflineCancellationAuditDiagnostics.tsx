import React, { useState } from 'react';
import {
  readOfflineCancellationAuditEvidence,
  type OfflineCancellationAuditEvidenceSnapshot,
} from '../lib/offlineSyntheticApi.ts';

function displayCount(value: number | null): string {
  return value === null ? 'Unavailable' : String(value);
}

export function OfflineCancellationAuditDiagnostics() {
  const [snapshot, setSnapshot] = useState<OfflineCancellationAuditEvidenceSnapshot | null>(null);

  return (
    <details className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
      <summary className="cursor-pointer font-semibold">
        Offline synthetic cancellation audit diagnostics
      </summary>
      <div className="mt-3 space-y-3">
        <p>
          Read-only inspection of persisted synthetic browser storage. This diagnostic does not
          create records, change storage, or make network requests.
        </p>
        <button
          type="button"
          onClick={() => setSnapshot(readOfflineCancellationAuditEvidence())}
          className="min-h-[42px] rounded-lg border border-amber-400 px-3 py-2 font-semibold hover:bg-amber-100 dark:border-amber-700 dark:hover:bg-amber-900/50"
        >
          Read persisted audit records
        </button>
        {snapshot && (
          <div aria-live="polite" className="space-y-3">
            <dl className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <div>
                <dt className="font-semibold">Storage status</dt>
                <dd>{snapshot.storageStatus}</dd>
              </div>
              <div>
                <dt className="font-semibold">Persisted cancellation events</dt>
                <dd>{displayCount(snapshot.persistedEventCount)}</dd>
              </div>
              <div>
                <dt className="font-semibold">Invalid event records</dt>
                <dd>{displayCount(snapshot.invalidEventCount)}</dd>
              </div>
              <div>
                <dt className="font-semibold">Duplicate event records</dt>
                <dd>{displayCount(snapshot.duplicateEventCount)}</dd>
              </div>
              <div>
                <dt className="font-semibold">Cancelled rides</dt>
                <dd>{snapshot.cancelledRideCount}</dd>
              </div>
              <div>
                <dt className="font-semibold">Invalid cancelled rides</dt>
                <dd>{snapshot.invalidCancelledRideCount}</dd>
              </div>
            </dl>
            {snapshot.rides.length === 0 ? (
              <p>No cancelled rides were found in the readable persisted state.</p>
            ) : (
              <ul className="space-y-3">
                {snapshot.rides.map((ride, index) => (
                  <li
                    key={`${ride.rideId ?? 'invalid'}-${index}`}
                    className="rounded-lg border border-amber-300 p-3 dark:border-amber-800"
                  >
                    <h3 className="font-semibold">
                      {ride.rideCode ?? 'Invalid synthetic ride code'} · Ride ID{' '}
                      {ride.rideId ?? 'invalid'}
                    </h3>
                    <p>Ride status: {ride.status}</p>
                    <p>Persisted cancellation timestamp: {ride.cancelledAt ?? 'Missing or invalid'}</p>
                    <p>
                      Associated records: {ride.recordCount} total, {ride.validRecordCount} valid,{' '}
                      {ride.invalidRecordCount} invalid, {ride.duplicateRecordCount} duplicate
                    </p>
                    <p>Verification: {ride.verification}</p>
                    {ride.records.length > 0 && (
                      <ul className="mt-2 space-y-2">
                        {ride.records.map((record, recordIndex) => (
                          <li
                            key={`${record.eventId}-${recordIndex}`}
                            className="border-l-2 border-amber-400 pl-3 dark:border-amber-700"
                          >
                            <p>Event ID: {record.eventId}</p>
                            <p>Event type: {record.eventType}</p>
                            <p>Ride: {record.rideCode} (ID {record.rideId})</p>
                            <p>Event status: {record.status}</p>
                            <p>Occurred at: {record.occurredAt}</p>
                            <p>Actor role: {record.actorRole}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
