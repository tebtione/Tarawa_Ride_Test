import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertOctagon,
  BadgeCheck,
  Building2,
  CheckCircle2,
  DollarSign,
  Download,
  Eye,
  FileCheck2,
  Globe2,
  Percent,
  RefreshCw,
  Server,
  Shield,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  CityConfig,
  CommissionRule,
  CountryConfig,
  DriverDocumentRecord,
  DriverRecord,
  PayoutRequest,
  PromoCampaign,
  RideRecord,
  SafetyIncident,
  UserProfile,
} from '../types/domain.ts';
import { WorldMapCanvas } from './WorldMapCanvas.tsx';

interface AdminOverviewData {
  financials: {
    grossBookingsUsd: number;
    driverPaymentsUsd: number;
    commissionsUsd: number;
    bookingFeesUsd: number;
    serviceFeesUsd: number;
    grossCompanyRevenueUsd: number;
    processingCostsUsd: number;
    refundsUsd: number;
    promoCostsUsd: number;
    operatingExpensesUsd: number;
    netCompanyProfitUsd: number;
  };
  users: UserProfile[];
  drivers: DriverRecord[];
  rides: RideRecord[];
  countries: CountryConfig[];
  cities: CityConfig[];
  commissionRules: CommissionRule[];
  payouts: PayoutRequest[];
  promos: PromoCampaign[];
  incidents: SafetyIncident[];
  driverDocuments?: Array<Omit<DriverDocumentRecord, 'dataUrl'>>;
  expenses: Array<{
    id: number;
    category: string;
    countryCode: string;
    amountUsd: number;
    description: string;
    recordedAt: string;
  }>;
}

interface ProductionReadinessData {
  checkedAt: string;
  stages: {
    stage1Security: {
      sessionSecretConfigured: boolean;
      cookieCsrfEnforced: boolean;
      rateLimitingActive: boolean;
      wsAuthEnforced: boolean;
      documentMimeValidationActive: boolean;
    };
    stage2Payments: {
      mode: string;
      stripeConfigured: boolean;
      stripeWebhookSecretPresent: boolean;
      stripeSecretKeyMode?: 'test' | 'live' | 'missing';
      stripePublishableKeyMode?: 'test' | 'live' | 'missing';
      stripeKeyModeMismatch?: boolean;
      cashAudSupported: boolean;
      anzPacificSupported: boolean;
    };
    stage3Backend: {
      postgresConnected: boolean;
      dbLatencyMs: number;
      firebaseAuthAdminReady: boolean;
      mapsApiKeyConfigured: boolean;
      separateServerMapsKey: boolean;
      uptimeSec: number;
      memoryRssMb: number;
      totalApiRequests: number;
      totalApiErrors: number;
      avgApiLatencyMs: number;
      activeAuthenticatedWsClients: number;
      recentErrors: Array<{ time: string; method: string; path: string; status: number }>;
    };
    stage4Mobile: {
      capacitorConfigured: boolean;
      capacitorServerUrlSet: boolean;
      bundleId: string;
      privacyPolicyRoute: string;
      termsRoute: string;
      deleteAccountRoute: string;
    };
  };
}

export function AdminDashboard({
  hasGoogleKey,
  mapProvider = 'google',
  onCatalogRefresh,
}: {
  hasGoogleKey: boolean;
  mapProvider?: 'google' | 'osm_offline';
  onCatalogRefresh: () => void;
}) {
  const { firebaseUser, isOwner, authFetch, signInWithGoogle } = useAuth();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [tab, setTab] = useState<
    'finance' | 'regions' | 'drivers' | 'operations' | 'safety' | 'readiness'
  >('finance');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DriverDocumentRecord | null>(null);
  const [readiness, setReadiness] = useState<ProductionReadinessData | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  // Forms
  const [newRule, setNewRule] = useState({
    label: '',
    countryCode: 'KI',
    vehicleCategorySlug: '',
    serviceType: 'ride',
    commissionPct: '10',
    bookingFeeUsd: '0.35',
    serviceFeePct: '3',
    minFareUsd: '1.95',
  });
  const [newArea, setNewArea] = useState({
    name: '',
    centerLat: '1.3500',
    centerLng: '173.0300',
    radiusKm: '20',
    surgeMultiplier: '1.0',
  });
  const [newExpense, setNewExpense] = useState({
    category: 'cloud_infra',
    countryCode: 'KI',
    amountUsd: '12.50',
    description: '',
  });
  const [newPromo, setNewPromo] = useState({
    code: '',
    title: '',
    discountPct: '15',
    maxDiscountUsd: '12',
  });

  const loadOverview = useCallback(async () => {
    if (!firebaseUser || !isOwner) return;
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to load admin overview.');
      } else {
        setData(json);
      }
    } catch {
      setErrorMsg('Unable to reach server.');
    }
  }, [firebaseUser, isOwner, authFetch]);

  const loadReadiness = useCallback(async () => {
    if (!firebaseUser || !isOwner) return;
    setReadinessLoading(true);
    try {
      const res = await authFetch('/api/admin/production-readiness');
      if (res.ok) {
        const json = await res.json();
        setReadiness(json);
      }
    } catch {
      // Keep last known diagnostics
    } finally {
      setReadinessLoading(false);
    }
  }, [firebaseUser, isOwner, authFetch]);

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await authFetch('/api/admin/backup-export');
      if (!res.ok) {
        setToast('Could not generate backup snapshot.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tarawa-ride-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setToast('Sanitized operational database backup downloaded.');
    } catch {
      setToast('Backup download failed due to a network error.');
    } finally {
      setBackupBusy(false);
    }
  };

  useEffect(() => {
    loadOverview();
    void loadReadiness();
  }, [loadOverview, loadReadiness]);

  if (!firebaseUser) {
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">Owner & Administrator Console</h2>
        <p className="text-sm text-slate-600">
          Sign in with your authorized administrator Google account to manage Kiribati operating areas, commission rates, driver approvals, payouts, and company net profit.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center space-y-3">
        <h2 className="text-xl font-bold text-slate-900">Administrator Access Restricted</h2>
        <p className="text-sm text-slate-600">
          Signed in as {firebaseUser.email}. Only the platform owner or assigned administrators can access financial ledgers and Kiribati operations.
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-[1440px] mx-auto px-6 py-10">
        {errorMsg ? (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{errorMsg}</div>
        ) : (
          <div className="text-sm text-slate-500">Loading executive ledger and Kiribati fleet telemetry...</div>
        )}
      </div>
    );
  }

  const f = data.financials;
  const onlineDrivers = data.drivers.filter((d) => d.isOnline);

  const handleVerifyDriver = async (id: number, verificationStatus: string, backgroundCheckStatus: string) => {
    try {
      const res = await authFetch(`/api/admin/drivers/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus, backgroundCheckStatus }),
      });
      if (res.ok) {
        setToast(`Driver #${id} updated to ${verificationStatus}.`);
        await loadOverview();
        onCatalogRefresh();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to update driver status.');
      }
    } catch {
      setToast('Network error while updating driver status.');
    }
  };

  const handleInspectDocument = async (docId: number) => {
    try {
      const res = await authFetch(`/api/admin/driver-documents/${docId}`);
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.document) {
        setPreviewDoc(json.document);
      } else {
        setToast(json.error || 'Could not load document preview.');
      }
    } catch {
      setToast('Network error while loading document preview.');
    }
  };

  const handleDocumentStatus = async (docId: number, status: 'verified' | 'rejected') => {
    try {
      const res = await authFetch(`/api/admin/driver-documents/${docId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setToast(`Document #${docId} marked ${status}.`);
        if (previewDoc?.id === docId) {
          setPreviewDoc((prev) => (prev ? { ...prev, status } : null));
        }
        await loadOverview();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to update document status.');
      }
    } catch {
      setToast('Network error while updating document status.');
    }
  };

  const handleToggleCountry = async (c: CountryConfig, patch: Partial<CountryConfig>) => {
    try {
      const res = await authFetch(`/api/admin/countries/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        setToast(`${c.name} configuration updated.`);
        await loadOverview();
        onCatalogRefresh();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to update country configuration.');
      }
    } catch {
      setToast('Network error while updating country configuration.');
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/commission-rules', {
        method: 'POST',
        body: JSON.stringify({
          ...newRule,
          countryCode: newRule.countryCode || null,
          vehicleCategorySlug: newRule.vehicleCategorySlug || null,
          commissionPct: Number(newRule.commissionPct),
          bookingFeeUsd: Number(newRule.bookingFeeUsd),
          serviceFeePct: Number(newRule.serviceFeePct),
          minFareUsd: Number(newRule.minFareUsd),
        }),
      });
      if (res.ok) {
        setToast('Commission rule added.');
        setNewRule({ ...newRule, label: '' });
        await loadOverview();
        onCatalogRefresh();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to save commission rule.');
      }
    } catch {
      setToast('Network error while saving commission rule.');
    }
  };

  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/cities', {
        method: 'POST',
        body: JSON.stringify({
          name: newArea.name,
          centerLat: Number(newArea.centerLat),
          centerLng: Number(newArea.centerLng),
          radiusKm: Number(newArea.radiusKm || 20),
          surgeMultiplier: Number(newArea.surgeMultiplier || 1.0),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast(json.error || 'Could not add Kiribati operating area.');
      } else {
        setToast(`${json.city.name} added to Kiribati operating areas.`);
        setNewArea({ name: '', centerLat: '1.3500', centerLng: '173.0300', radiusKm: '20', surgeMultiplier: '1.0' });
        await loadOverview();
        onCatalogRefresh();
      }
    } catch {
      setToast('Network error while adding Kiribati operating area.');
    }
  };

  const handleUpdateCitySurge = async (cityId: number, surgeMultiplier: number) => {
    try {
      const res = await authFetch(`/api/admin/cities/${cityId}`, {
        method: 'PATCH',
        body: JSON.stringify({ surgeMultiplier }),
      });
      if (res.ok) {
        setToast(`Area surge updated to ${surgeMultiplier.toFixed(2)}x.`);
        await loadOverview();
        onCatalogRefresh();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to update area surge.');
      }
    } catch {
      setToast('Network error while updating area surge.');
    }
  };

  const handleRefundRide = async (rideId: number) => {
    try {
      const res = await authFetch(`/api/admin/rides/${rideId}/refund`, { method: 'POST' });
      if (res.ok) {
        setToast('Customer refund recorded in financial ledger.');
        await loadOverview();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to issue refund.');
      }
    } catch {
      setToast('Network error while issuing refund.');
    }
  };

  const handlePayoutAction = async (id: number, status: 'paid' | 'rejected') => {
    try {
      const res = await authFetch(`/api/admin/payouts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setToast(`Payout marked as ${status}.`);
        await loadOverview();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to update payout status.');
      }
    } catch {
      setToast('Network error while updating payout status.');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...newExpense, amountUsd: Number(newExpense.amountUsd) }),
      });
      if (res.ok) {
        setToast('Operating expense recorded.');
        setNewExpense({ ...newExpense, description: '' });
        await loadOverview();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to record operating expense.');
      }
    } catch {
      setToast('Network error while recording operating expense.');
    }
  };

  const handleAddPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/promos', {
        method: 'POST',
        body: JSON.stringify({
          ...newPromo,
          discountPct: Number(newPromo.discountPct),
          maxDiscountUsd: Number(newPromo.maxDiscountUsd),
        }),
      });
      if (res.ok) {
        setToast('Promo campaign launched.');
        setNewPromo({ code: '', title: '', discountPct: '15', maxDiscountUsd: '12' });
        await loadOverview();
        onCatalogRefresh();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to create promo campaign.');
      }
    } catch {
      setToast('Network error while creating promo campaign.');
    }
  };

  const handleResolveIncident = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/incidents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved', resolutionNotes: 'Reviewed and resolved by safety desk.' }),
      });
      if (res.ok) {
        setToast('Incident marked resolved.');
        await loadOverview();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to update safety incident.');
      }
    } catch {
      setToast('Network error while updating safety incident.');
    }
  };

  const handleRoleChange = async (userId: number, role: string) => {
    try {
      const res = await authFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        setToast('User permissions updated.');
        await loadOverview();
      } else {
        const json = await res.json().catch(() => ({}));
        setToast(json.error || 'Unable to update user permissions.');
      }
    } catch {
      setToast('Network error while updating user permissions.');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {toast && (
        <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900 flex justify-between items-center">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="text-teal-700 font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {/* Separated Revenue vs. Net Profit Executive Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <p className="text-xs text-slate-500">Gross Bookings</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            ${f.grossBookingsUsd.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Total rider fare volume</p>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <p className="text-xs text-slate-500">Driver Payments</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            ${f.driverPaymentsUsd.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Disbursed to drivers</p>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <p className="text-xs text-slate-500">Company Commissions</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            ${f.commissionsUsd.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            +${(f.bookingFeesUsd + f.serviceFeesUsd).toFixed(2)} fees
          </p>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <p className="text-xs text-slate-500">Processing & Refunds</p>
          <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            −${(f.processingCostsUsd + f.refundsUsd + f.promoCostsUsd).toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Gateway ${f.processingCostsUsd.toFixed(2)} · Refunds ${f.refundsUsd.toFixed(2)}
          </p>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-xl">
          <p className="text-xs text-slate-500">Operating Expenses</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            −${f.operatingExpensesUsd.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Cloud, Maps, Insurance</p>
        </div>
        <div className="p-4 bg-slate-900 text-white border border-slate-900 rounded-xl">
          <p className="text-xs text-slate-300">Net Company Profit</p>
          <p className="text-xl font-bold font-mono tabular-nums mt-1">
            ${f.netCompanyProfitUsd.toFixed(2)}
          </p>
          <p className="text-[11px] text-teal-300 mt-0.5">Audited after all costs</p>
        </div>
      </div>

      {/* Admin Sub-Navigation */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-slate-100 rounded-xl border border-slate-200 w-fit">
        {(
          [
            ['finance', 'Live Monitor & P&L', DollarSign],
            ['regions', 'Kiribati Areas & Commissions', Globe2],
            ['drivers', 'Driver Approvals & Fleet', BadgeCheck],
            ['operations', 'Rides, Payouts & Promos', Tag],
            ['safety', 'Safety, Compliance & RBAC', Shield],
            ['readiness', 'Readiness & Backups', Server],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: LIVE FLEET MONITOR & P&L */}
      {tab === 'finance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-[440px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
            <WorldMapCanvas
              provider={hasGoogleKey ? mapProvider : 'osm_offline'}
              center={{ lat: 1.3291, lng: 172.979 }}
              pickup={null}
              dropoff={null}
              drivers={onlineDrivers}
              hasGoogleKey={hasGoogleKey}
            />
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Record Operating Expense</h3>
            <form onSubmit={handleAddExpense} className="grid grid-cols-2 gap-2.5 text-xs">
              <select
                value={newExpense.category}
                onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}
                className="h-10 px-2.5 rounded-lg border border-slate-200 bg-white"
              >
                <option value="cloud_infra">Cloud Infrastructure</option>
                <option value="maps_api">Maps & GPS APIs</option>
                <option value="insurance_pool">Insurance Pool</option>
                <option value="support_ops">Support Operations</option>
                <option value="marketing">Marketing</option>
              </select>
              <input
                type="number"
                step="0.01"
                value={newExpense.amountUsd}
                onChange={(e) => setNewExpense({ ...newExpense, amountUsd: e.target.value })}
                placeholder="Amount USD"
                className="h-10 px-2.5 rounded-lg border border-slate-200 font-mono"
              />
              <input
                required
                value={newExpense.description}
                onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                placeholder="Expense description"
                className="col-span-2 h-10 px-3 rounded-lg border border-slate-200"
              />
              <button type="submit" className="col-span-2 h-10 rounded-lg bg-slate-900 text-white font-semibold">
                Add Operating Expense
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 space-y-2 max-h-48 overflow-y-auto text-xs">
              {data.expenses.map((exp) => (
                <div key={exp.id} className="flex justify-between items-center py-1">
                  <div>
                    <p className="font-medium text-slate-800">{exp.description}</p>
                    <p className="text-slate-500">
                      {exp.category} · {exp.countryCode}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    −${exp.amountUsd.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COUNTRIES, CITIES & COMMISSION RULES */}
      {tab === 'regions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Kiribati-Only Operations:</strong> Tarawa Ride operates exclusively in{' '}
                <strong>Kiribati (KI · AUD · +686)</strong>. Configure map mode, cash support, commercial insurance requirements, and Kiribati operating areas below.
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              Kiribati Market Configuration
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Region</th>
                    <th className="py-2 pr-3">Currency</th>
                    <th className="py-2 pr-3">Map Provider</th>
                    <th className="py-2 pr-3">Cash</th>
                    <th className="py-2 pr-3">Commercial Insurance</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.countries.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">
                          {c.name} ({c.code})
                        </p>
                        <p className="text-slate-500">Emergency: {c.emergencyNumber}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {c.currencyCode} ({c.exchangeRateToUsd})
                      </td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleCountry(c, {
                              mapProvider: c.mapProvider === 'google' ? 'osm_offline' : 'google',
                            })
                          }
                          className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer"
                        >
                          {c.mapProvider === 'google' ? 'Google Maps' : 'OSM / Offline'}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => handleToggleCountry(c, { cashAllowed: !c.cashAllowed })}
                          className="px-2 py-1 rounded border border-slate-200 bg-white cursor-pointer"
                        >
                          {c.cashAllowed ? 'Allowed' : 'Cashless'}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleCountry(c, {
                              commercialInsuranceRequired: !c.commercialInsuranceRequired,
                            })
                          }
                          className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                            c.commercialInsuranceRequired
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-teal-200 bg-teal-50 text-teal-800'
                          }`}
                        >
                          {c.commercialInsuranceRequired ? 'Mandatory' : 'Optional (If Any)'}
                        </button>
                      </td>
                      <td className="py-2.5">
                        <span className="font-semibold text-teal-700">Active (Primary)</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Active Kiribati Operating Areas ({data.cities.length})
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Area / Hub</th>
                      <th className="py-2 pr-3">Coordinates</th>
                      <th className="py-2 pr-3">Radius</th>
                      <th className="py-2">Surge</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.cities.map((city) => (
                      <tr key={city.id} className="hover:bg-slate-50">
                        <td className="py-2 pr-3 font-semibold text-slate-900">{city.name}</td>
                        <td className="py-2 pr-3 font-mono text-slate-500">
                          {city.centerLat.toFixed(4)}, {city.centerLng.toFixed(4)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-600">{city.radiusKm} km</td>
                        <td className="py-2">
                          <select
                            value={String(city.surgeMultiplier)}
                            onChange={(e) => handleUpdateCitySurge(city.id, Number(e.target.value))}
                            className="h-7 px-2 rounded border border-slate-200 bg-white font-mono text-[11px]"
                          >
                            <option value="1">1.00x (Normal)</option>
                            <option value="1.15">1.15x (Busy)</option>
                            <option value="1.25">1.25x (Peak)</option>
                            <option value="1.5">1.50x (High Demand)</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Commission Engine */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-900">Kiribati Commission &amp; Fee Rules</h3>
              </div>
              <form onSubmit={handleCreateRule} className="grid grid-cols-2 gap-2 text-xs">
                <input
                  required
                  value={newRule.label}
                  onChange={(e) => setNewRule({ ...newRule, label: e.target.value })}
                  placeholder="Rule Name (e.g. Betio–Bonriki Airport Rate)"
                  className="col-span-2 h-9 px-2.5 rounded-lg border border-slate-200"
                />
                <div className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-700 flex items-center justify-between">
                  <span>KI</span>
                  <span className="text-[10px] text-slate-500">Kiribati</span>
                </div>
                <select
                  value={newRule.serviceType}
                  onChange={(e) => setNewRule({ ...newRule, serviceType: e.target.value })}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="ride">Standard Ride</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="corporate">Corporate</option>
                  <option value="delivery">Delivery</option>
                </select>
                <input
                  type="number"
                  step="0.5"
                  value={newRule.commissionPct}
                  onChange={(e) => setNewRule({ ...newRule, commissionPct: e.target.value })}
                  placeholder="Commission %"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <input
                  type="number"
                  step="0.05"
                  value={newRule.bookingFeeUsd}
                  onChange={(e) => setNewRule({ ...newRule, bookingFeeUsd: e.target.value })}
                  placeholder="Booking Fee USD"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <button type="submit" className="col-span-2 h-9 rounded-lg bg-teal-700 text-white font-semibold">
                  Save Commission Rule
                </button>
              </form>

              <div className="divide-y divide-slate-100 text-xs max-h-40 overflow-y-auto pt-2">
                {data.commissionRules.map((r) => (
                  <div key={r.id} className="py-2 flex justify-between">
                    <span>
                      {r.label} · {r.countryCode || 'KI'} · {r.serviceType}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{r.commissionPct}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Add Kiribati Operating Area / Outer Island */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">Add Kiribati Operating Area / Village Hub</h3>
              </div>
              <form onSubmit={handleAddArea} className="grid grid-cols-2 gap-2 text-xs">
                <input
                  required
                  value={newArea.name}
                  onChange={(e) => setNewArea({ ...newArea, name: e.target.value })}
                  placeholder="Area Name (e.g. North Tarawa / Kiritimati)"
                  className="col-span-2 h-9 px-2.5 rounded-lg border border-slate-200"
                />
                <input
                  required
                  type="number"
                  step="0.0001"
                  value={newArea.centerLat}
                  onChange={(e) => setNewArea({ ...newArea, centerLat: e.target.value })}
                  placeholder="Latitude (e.g. 1.4167)"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <input
                  required
                  type="number"
                  step="0.0001"
                  value={newArea.centerLng}
                  onChange={(e) => setNewArea({ ...newArea, centerLng: e.target.value })}
                  placeholder="Longitude (e.g. 173.0333)"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <input
                  type="number"
                  min="2"
                  max="200"
                  value={newArea.radiusKm}
                  onChange={(e) => setNewArea({ ...newArea, radiusKm: e.target.value })}
                  placeholder="Radius (km)"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <input
                  type="number"
                  step="0.05"
                  min="0.5"
                  max="5"
                  value={newArea.surgeMultiplier}
                  onChange={(e) => setNewArea({ ...newArea, surgeMultiplier: e.target.value })}
                  placeholder="Surge (e.g. 1.0)"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <button type="submit" className="col-span-2 h-9 rounded-lg bg-slate-900 text-white font-semibold">
                  Add Kiribati Area
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DRIVER APPROVALS & FLEET */}
      {tab === 'drivers' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Driver Verification, Licensing & Background Checks</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Driver</th>
                    <th className="py-2 pr-3">Vehicle & Plate</th>
                    <th className="py-2 pr-3">License & Insurance</th>
                    <th className="py-2 pr-3">Safety Docs</th>
                    <th className="py-2 pr-3">Background</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.drivers.map((d) => {
                    const docsCount = (data.driverDocuments || []).filter((doc) => doc.driverUid === d.uid).length;
                    return (
                      <tr key={d.id}>
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-slate-900">{d.fullName}</p>
                          <p className="text-slate-500">
                            {d.countryCode} · {d.phone || 'No phone'} · {d.rating} ★
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <p>
                            {d.vehicleYear} {d.vehicleMake} {d.vehicleModel}
                          </p>
                          <p className="font-mono text-slate-500">{d.plateNumber}</p>
                        </td>
                        <td className="py-3 pr-3 font-mono text-slate-600">
                          <p>{d.licenseNumber}</p>
                          <p className={d.insurancePolicy ? '' : 'text-slate-400 italic font-sans'}>
                            {d.insurancePolicy || 'None (Optional)'}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <p className="font-mono text-slate-800">{docsCount} uploaded</p>
                          <p className="text-[11px] text-slate-500">
                            {d.safetyRulesAcceptedAt ? 'Safety Rules Signed' : 'Rules Pending'}
                          </p>
                        </td>
                        <td className="py-3 pr-3">{d.backgroundCheckStatus}</td>
                        <td className="py-3 pr-3 font-semibold">{d.verificationStatus}</td>
                        <td className="py-3 space-x-2">
                          <button
                            type="button"
                            onClick={() => handleVerifyDriver(d.id, 'approved', 'passed')}
                            className="px-2.5 py-1 rounded bg-teal-700 text-white font-medium"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyDriver(d.id, 'rejected', 'flagged')}
                            className="px-2.5 py-1 rounded border border-slate-200 text-slate-700"
                          >
                            Reject
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Uploaded Safety & Compliance Documents Review */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Uploaded Driver Safety &amp; Legal Documents ({(data.driverDocuments || []).length})
                </h3>
              </div>
            </div>
            {(!data.driverDocuments || data.driverDocuments.length === 0) ? (
              <p className="text-xs text-slate-500">No driver safety documents uploaded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Document</th>
                      <th className="py-2 pr-3">Driver</th>
                      <th className="py-2 pr-3">File &amp; Expiry</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.driverDocuments.map((doc) => {
                      const ownerDriver = data.drivers.find((d) => d.uid === doc.driverUid);
                      return (
                        <tr key={doc.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-slate-900">{doc.docTitle}</p>
                            {doc.notes && <p className="text-slate-500 truncate max-w-xs">{doc.notes}</p>}
                          </td>
                          <td className="py-2.5 pr-3">
                            {ownerDriver?.fullName || doc.driverUid}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-slate-600">
                            {doc.fileName} {doc.expiryDate ? `· Exp ${doc.expiryDate}` : ''}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold uppercase">{doc.status}</td>
                          <td className="py-2.5 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleInspectDocument(doc.id)}
                              className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDocumentStatus(doc.id, 'verified')}
                              className="px-2 py-1 rounded bg-teal-700 text-white font-medium"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDocumentStatus(doc.id, 'rejected')}
                              className="px-2 py-1 rounded border border-slate-200 text-slate-700"
                            >
                              Reject
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: RIDES, REFUNDS, PAYOUTS & PROMOS */}
      {tab === 'operations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Recent Rides & Refund Control</h3>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Ride</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Gross</th>
                    <th className="py-2 pr-3">Net Profit</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rides.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-mono font-semibold">{r.rideCode}</p>
                        <p className="text-slate-500">
                          {r.countryCode} · {r.paymentMethod} ({r.paymentStatus})
                        </p>
                      </td>
                      <td className="py-2.5 pr-3">{r.status}</td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">${r.grossFareUsd.toFixed(2)}</td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-teal-700">
                        ${r.netCompanyProfitUsd.toFixed(2)}
                      </td>
                      <td className="py-2.5">
                        {r.paymentStatus !== 'refunded' ? (
                          <button
                            type="button"
                            onClick={() => handleRefundRide(r.id)}
                            className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50"
                          >
                            Issue Refund
                          </button>
                        ) : (
                          <span className="text-slate-400">Refunded</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Driver Payout Requests</h3>
              <div className="divide-y divide-slate-100 text-xs">
                {data.payouts.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{p.driverName}</p>
                      <p className="text-slate-500">
                        {p.payoutMethod} · {p.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold tabular-nums">${p.amountUsd.toFixed(2)}</span>
                      {p.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePayoutAction(p.id, 'paid')}
                            className="px-2.5 py-1 rounded bg-teal-700 text-white font-medium cursor-pointer"
                          >
                            Pay
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePayoutAction(p.id, 'rejected')}
                            className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Promotional Campaigns</h3>
              <form onSubmit={handleAddPromo} className="grid grid-cols-2 gap-2 text-xs">
                <input
                  required
                  value={newPromo.code}
                  onChange={(e) => setNewPromo({ ...newPromo, code: e.target.value })}
                  placeholder="Code (e.g. TARAWA20)"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 uppercase font-mono"
                />
                <input
                  required
                  value={newPromo.title}
                  onChange={(e) => setNewPromo({ ...newPromo, title: e.target.value })}
                  placeholder="Campaign Title"
                  className="h-9 px-2.5 rounded-lg border border-slate-200"
                />
                <input
                  type="number"
                  value={newPromo.discountPct}
                  onChange={(e) => setNewPromo({ ...newPromo, discountPct: e.target.value })}
                  placeholder="Discount %"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <input
                  type="number"
                  value={newPromo.maxDiscountUsd}
                  onChange={(e) => setNewPromo({ ...newPromo, maxDiscountUsd: e.target.value })}
                  placeholder="Max USD"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                />
                <button type="submit" className="col-span-2 h-9 rounded-lg bg-slate-900 text-white font-semibold">
                  Create Promo Campaign
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SAFETY, COMPLIANCE & ADMIN RBAC */}
      {tab === 'safety' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-red-600" />
              <h3 className="text-sm font-bold text-slate-900">SOS Alerts & Safety Incidents</h3>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {data.incidents.map((inc) => (
                <div key={inc.id} className="py-3 flex justify-between items-start gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {inc.category.toUpperCase()} · {inc.severity} · {inc.countryCode}
                    </p>
                    <p className="text-slate-600 mt-0.5">{inc.description}</p>
                    <p className="text-slate-400 mt-0.5">
                      Reporter: {inc.reporterName} · Status: {inc.status}
                    </p>
                  </div>
                  {inc.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => handleResolveIncident(inc.id)}
                      className="px-2.5 py-1 rounded bg-slate-900 text-white shrink-0"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-bold text-slate-900">Users & Administrator Permissions</h3>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {data.users.map((u) => (
                <div key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{u.fullName}</p>
                    <p className="text-slate-500">{u.email}</p>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) => handleRoleChange(u.id, e.target.value)}
                    className="h-8 px-2 rounded border border-slate-200 bg-white"
                  >
                    <option value="passenger">Passenger</option>
                    <option value="driver">Driver</option>
                    <option value="admin">Admin</option>
                    <option value="owner">Owner</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PRODUCTION READINESS, MONITORING & BACKUPS */}
      {tab === 'readiness' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-700" />
                <span>Production Readiness &amp; Operational Backups (Stages 1–4)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Live security, Stripe/Cash payment rail, PostgreSQL health, and Capacitor mobile
                checks.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadReadiness()}
                disabled={readinessLoading}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${readinessLoading ? 'animate-spin' : ''}`} />
                <span>{readinessLoading ? 'Checking...' : 'Refresh Diagnostics'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadBackup()}
                disabled={backupBusy}
                className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{backupBusy ? 'Exporting...' : 'Download Backup Snapshot (.json)'}</span>
              </button>
            </div>
          </div>

          {!readiness ? (
            <div className="p-6 bg-white border border-slate-200 rounded-2xl text-xs text-slate-500">
              Loading live production diagnostics...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Stage 1: Security */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Stage 1 · Security Controls</h4>
                <ul className="space-y-2 text-xs">
                  {(
                    [
                      [
                        'Persistent Session Secret (AUTH_SESSION_SECRET)',
                        readiness.stages.stage1Security.sessionSecretConfigured,
                        'Set a 32+ char AUTH_SESSION_SECRET in Secrets',
                      ],
                      [
                        'Cookie CSRF & Origin Protection',
                        readiness.stages.stage1Security.cookieCsrfEnforced,
                        '',
                      ],
                      [
                        'Auth & Payout Rate Limiting',
                        readiness.stages.stage1Security.rateLimitingActive,
                        '',
                      ],
                      [
                        'Authenticated WebSockets & Participant Scoping',
                        readiness.stages.stage1Security.wsAuthEnforced,
                        '',
                      ],
                      [
                        'Driver Document MIME Validation & Private Caching',
                        readiness.stages.stage1Security.documentMimeValidationActive,
                        '',
                      ],
                    ] as const
                  ).map(([label, ok, hint]) => (
                    <li key={label} className="flex items-start justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
                      <div>
                        <p className="font-medium text-slate-800">{label}</p>
                        {!ok && hint && <p className="text-[11px] text-amber-700 mt-0.5">{hint}</p>}
                      </div>
                      {ok ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-semibold shrink-0">
                          <AlertCircle className="w-3.5 h-3.5" /> Action Needed
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Stage 2: Payments */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Stage 2 · Kiribati Payments (AUD)</h4>
                <ul className="space-y-2 text-xs">
                  <li className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-700">Active Payment Mode</span>
                    <span className="font-mono font-bold text-slate-900 uppercase">
                      {readiness.stages.stage2Payments.mode}
                    </span>
                  </li>
                  <li className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-700">Cash (AUD) Rail</span>
                    <span className="text-emerald-700 font-semibold">Enabled</span>
                  </li>
                  <li className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-700">Stripe Secret Key (STRIPE_SECRET_KEY)</span>
                    <span
                      className={
                        readiness.stages.stage2Payments.stripeConfigured
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {readiness.stages.stage2Payments.stripeSecretKeyMode === 'test'
                        ? 'Test Mode (sk_test)'
                        : readiness.stages.stage2Payments.stripeSecretKeyMode === 'live'
                          ? 'Live Mode (sk_live)'
                          : 'Set in Secrets'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-700">Stripe Publishable Key</span>
                    <span
                      className={
                        readiness.stages.stage2Payments.stripeKeyModeMismatch
                          ? 'text-amber-700 font-semibold'
                          : readiness.stages.stage2Payments.stripePublishableKeyMode === 'test'
                            ? 'text-emerald-700 font-semibold'
                            : readiness.stages.stage2Payments.stripePublishableKeyMode === 'live'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-slate-500 font-medium'
                      }
                    >
                      {readiness.stages.stage2Payments.stripePublishableKeyMode === 'test'
                        ? 'Test Mode (pk_test)'
                        : readiness.stages.stage2Payments.stripePublishableKeyMode === 'live'
                          ? readiness.stages.stage2Payments.stripeKeyModeMismatch
                            ? 'Live Key Blocked (Switch to pk_test)'
                            : 'Live Mode (pk_live)'
                          : 'Not Set'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between py-1">
                    <span className="text-slate-700">Stripe Webhook Signing Secret</span>
                    <span
                      className={
                        readiness.stages.stage2Payments.stripeWebhookSecretPresent
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {readiness.stages.stage2Payments.stripeWebhookSecretPresent
                        ? 'Configured'
                        : 'Optional until Stripe live'}
                    </span>
                  </li>
                </ul>
                {readiness.stages.stage2Payments.stripeKeyModeMismatch && (
                  <p className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium leading-relaxed">
                    <strong>Safe Test-Mode Protection Active:</strong> Your server key is already in{' '}
                    <strong>Test Mode</strong> (<code>sk_test_...</code>), so the mismatched live publishable
                    key (<code>pk_live_...</code>) is automatically withheld from browsers. To finish
                    matching both keys, open <strong>Settings → Secrets</strong> and update{' '}
                    <code>STRIPE_PUBLISHABLE_KEY</code> to your <code>pk_test_...</code> key from
                    Stripe Dashboard (Test mode → Developers → API keys).
                  </p>
                )}
              </div>

              {/* Stage 3: Backend & Monitoring */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Stage 3 · Production Backend &amp; Health</h4>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <p className="text-slate-500">PostgreSQL Ping</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5">
                      {readiness.stages.stage3Backend.dbLatencyMs} ms
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <p className="text-slate-500">Avg API Latency</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5">
                      {readiness.stages.stage3Backend.avgApiLatencyMs} ms
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <p className="text-slate-500">Memory RSS</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5">
                      {readiness.stages.stage3Backend.memoryRssMb} MB
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <p className="text-slate-500">Authenticated WS</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5">
                      {readiness.stages.stage3Backend.activeAuthenticatedWsClients} live
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 font-mono">
                  Requests: {readiness.stages.stage3Backend.totalApiRequests} · Errors:{' '}
                  {readiness.stages.stage3Backend.totalApiErrors} · Uptime:{' '}
                  {Math.floor(readiness.stages.stage3Backend.uptimeSec / 60)}m · Maps Key:{' '}
                  {readiness.stages.stage3Backend.mapsApiKeyConfigured ? 'Present' : 'Offline Fallback'}
                </p>
              </div>

              {/* Stage 4: Capacitor Mobile & Store Compliance */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">
                  Stage 4 &amp; 6 · Android / iOS &amp; Store URLs
                </h4>
                <ul className="space-y-2 text-xs">
                  <li className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-700">Capacitor App ID</span>
                    <span className="font-mono font-bold text-slate-900">
                      {readiness.stages.stage4Mobile.bundleId}
                    </span>
                  </li>
                  <li className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-700">CAPACITOR_SERVER_URL</span>
                    <span
                      className={
                        readiness.stages.stage4Mobile.capacitorServerUrlSet
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {readiness.stages.stage4Mobile.capacitorServerUrlSet
                        ? 'Configured'
                        : 'Set before cap sync'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between py-1">
                    <span className="text-slate-700">Store Compliance Pages</span>
                    <span className="font-mono text-emerald-700 font-semibold">
                      /privacy · /terms · /delete-account
                    </span>
                  </li>
                </ul>
                <p className="text-[11px] text-slate-500">
                  See <span className="font-mono font-semibold">LAUNCH_GUIDE.md</span> and{' '}
                  <span className="font-mono font-semibold">/mobile/</span> for Android Studio,
                  Xcode, South Tarawa pilot, and App Store submission steps.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-950">{previewDoc.docTitle}</h3>
                <p className="text-xs text-slate-500 font-mono">
                  {previewDoc.fileName} · {previewDoc.status.toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-auto rounded-xl bg-slate-50 border border-slate-200 p-2 flex items-center justify-center">
              {previewDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewDoc.dataUrl}
                  alt={previewDoc.docTitle}
                  className="max-h-[55vh] w-auto object-contain rounded-lg"
                />
              ) : (
                <iframe
                  src={previewDoc.dataUrl}
                  title={previewDoc.docTitle}
                  className="w-full h-[55vh] rounded-lg"
                />
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleDocumentStatus(previewDoc.id, 'rejected')}
                className="h-9 px-3.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => handleDocumentStatus(previewDoc.id, 'verified')}
                className="h-9 px-3.5 rounded-lg bg-teal-700 text-white text-xs font-semibold"
              >
                Verify Document
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
