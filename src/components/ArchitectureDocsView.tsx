import React from 'react';
import { Database, Globe2, Layers, Lock, Map, Radio, ShieldCheck, Wallet } from 'lucide-react';

export function ArchitectureDocsView() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
          System Architecture &amp; Deployment Blueprint
        </p>
        <h1 className="text-2xl font-bold text-slate-900 mt-1">Tarawa Ride Mobility Platform</h1>
        <p className="text-sm text-slate-600 mt-1.5">
          Production architecture connecting the Passenger App, Driver App, and Owner/Administrator Console on a unified Express + WebSocket + PostgreSQL (Cloud SQL) backend built specifically for Kiribati and Tarawa mobility.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="p-5 bg-white border border-slate-200 rounded-2xl space-y-2.5">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Layers className="w-4 h-4 text-teal-700" />
            <span>01. Unified Monorepo Modules</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Single TypeScript codebase serving three role-protected applications: Passenger Booking &amp; Live Tracking, Driver Onboarding &amp; Dispatch Console, and the Owner/Administrator Financial Command Center. Real-time trip states stream bi-directionally over WebSockets (`/ws`).
          </p>
        </section>

        <section className="p-5 bg-white border border-slate-200 rounded-2xl space-y-2.5">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Database className="w-4 h-4 text-teal-700" />
            <span>02. Relational PostgreSQL Ledger</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            15+ normalized tables managed via Drizzle ORM (`countries`, `cities`, `vehicle_categories`, `commission_rules`, `users`, `drivers`, `rides`, `ride_messages`, `financial_ledger`, `operating_expenses`, `payout_requests`, `promo_campaigns`, `safety_incidents`). Every completed trip writes double-entry financial ledger lines for gross fare, commission, fees, processing cost, and driver payout.
          </p>
        </section>

        <section className="p-5 bg-white border border-slate-200 rounded-2xl space-y-2.5">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Globe2 className="w-4 h-4 text-teal-700" />
            <span>03. Kiribati Operating Areas &amp; Outer-Island Ready</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Purpose-built for Kiribati (`KI`, `AUD`, `+686`) across South Tarawa, Betio, and Bikenibeu / Bonriki. Administrators can add new Kiribati operating areas, village hubs, or outer-island geofences (such as North Tarawa, Abaiang, or Kiritimati) and configure surge multipliers dynamically without code rebuilds.
          </p>
        </section>

        <section className="p-5 bg-white border border-slate-200 rounded-2xl space-y-2.5">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Map className="w-4 h-4 text-teal-700" />
            <span>04. Hybrid Google Maps + Tarawa Offline Fallback</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Primary mapping uses Google Maps Platform (`@vis.gl/react-google-maps`, `AdvancedMarker`, `Route.computeRoutes`, and Kiribati-scoped Places API New `AutocompleteSuggestion`). Areas with intermittent 2G/3G connectivity automatically or manually switch to the isolated OpenStreetMap / Offline Vector Canvas with a curated South Tarawa &amp; Kiribati landmark gazetteer and local booking queue.
          </p>
        </section>

        <section className="p-5 bg-white border border-slate-200 rounded-2xl space-y-2.5">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Wallet className="w-4 h-4 text-teal-700" />
            <span>05. Transparent Commission &amp; Net Profit Engine</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Dynamic commission rules resolve by Kiribati operating area, vehicle tier, and service type (`ride`, `scheduled`, `corporate`, `delivery`). Real-time Owner P&amp;L computes: Gross Company Revenue (Commissions + Booking Fees + Service Fees) minus Payment Processing Costs, Customer Refunds, Promo Subsidies, and Operating Expenses = Net Company Profit.
          </p>
        </section>

        <section className="p-5 bg-white border border-slate-200 rounded-2xl space-y-2.5">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Lock className="w-4 h-4 text-teal-700" />
            <span>06. Security, RBAC &amp; Safety</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Authentication uses Google / Firebase ID tokens &amp; signed HttpOnly sessions verified server-side. Administrator routes enforce strict RBAC (`owner` / `admin` role checks). Safety includes one-tap Kiribati emergency dialing (`192`), live trip share tokens (`/track/:shareToken`), masked driver phone calls, and incident tracking.
          </p>
        </section>
      </div>

      <section className="p-5 bg-slate-900 text-slate-100 rounded-2xl space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Radio className="w-4 h-4 text-teal-400" />
          <span>Core API &amp; Real-Time Dispatch Endpoints</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono text-slate-300">
          <div>GET  /api/public/catalog</div>
          <div>GET  /api/public/track/:shareToken</div>
          <div>POST /api/rides (Fare + Kiribati Dispatch)</div>
          <div>POST /api/driver/register (Kiribati +686 &amp; Docs)</div>
          <div>POST /api/driver/rides/:id/accept</div>
          <div>PATCH /api/driver/rides/:id/status</div>
          <div>POST /api/driver/payouts</div>
          <div>GET  /api/admin/overview (Live P&amp;L)</div>
          <div>POST /api/admin/commission-rules</div>
          <div>POST /api/admin/cities (Add Kiribati Area)</div>
          <div>POST /api/admin/rides/:id/refund</div>
          <div>WS   /ws (Live GPS, Ride &amp; Chat Stream)</div>
        </div>
        <div className="pt-2 border-t border-slate-800 flex items-center gap-2 text-xs text-teal-300">
          <ShieldCheck className="w-4 h-4" />
          <span>Kiribati-exclusive deployment: South Tarawa, Betio, Bikenibeu / Bonriki · AUD · +686 · 192 Emergency.</span>
        </div>
      </section>
    </div>
  );
}
