import React from 'react';
import {
  ArrowLeft,
  FileText,
  Mail,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

export type LegalPageKind = 'privacy' | 'terms' | 'delete-account';

interface LegalDocumentViewProps {
  kind: LegalPageKind;
  isSignedIn: boolean;
  onBack: () => void;
  onNavigate: (kind: LegalPageKind) => void;
  onOpenAccountDelete?: () => void;
}

const EFFECTIVE_DATE = 'April 2026';
const SUPPORT_EMAIL = 'tebakaro.tione@gmail.com';

export function LegalDocumentView({
  kind,
  isSignedIn,
  onBack,
  onNavigate,
  onOpenAccountDelete,
}: LegalDocumentViewProps) {
  const tabs: Array<{ key: LegalPageKind; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'privacy', label: 'Privacy Policy', Icon: ShieldCheck },
    { key: 'terms', label: 'Terms of Service', Icon: FileText },
    { key: 'delete-account', label: 'Account Deletion', Icon: Trash2 },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top sticky navigation header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/Car_Ride_App_Icon_794b37ff.png"
              alt="Tarawa Ride"
              className="w-9 h-9 rounded-xl object-cover shadow-sm shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight text-slate-950 dark:text-white truncate">
                Tarawa Ride
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Legal &amp; Privacy Center · South Tarawa, Kiribati
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isSignedIn ? 'Back to App' : 'Back to Sign In'}</span>
          </button>
        </div>

        {/* Sub-navigation between legal documents */}
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-3 flex items-center gap-2 overflow-x-auto">
          {tabs.map(({ key, label, Icon }) => {
            const active = kind === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onNavigate(key)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 pb-16">
        <article className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6">
          {kind === 'privacy' && (
            <>
              <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  Tarawa Ride · Effective {EFFECTIVE_DATE}
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                  Privacy Policy
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  This Privacy Policy explains how Tarawa Ride (&ldquo;we&rdquo;, &ldquo;our&rdquo;,
                  or &ldquo;us&rdquo;) collects, uses, stores, and protects personal information
                  when you use the Tarawa Ride mobile and web application in South Tarawa, Kiribati.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  1. Information We Collect
                </h2>
                <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>
                    <strong>Account &amp; Profile Details:</strong> Full name, email address,
                    Kiribati mobile phone number (+686), language preference, and sign-in provider
                    (Google, Email, or Phone).
                  </li>
                  <li>
                    <strong>Location Information:</strong> Pickup and drop-off addresses and GPS
                    coordinates provided when booking a trip, and live driver location updates while
                    a driver is online or completing an active ride.
                  </li>
                  <li>
                    <strong>Payment Card Metadata:</strong> Masked card details (card brand, last
                    4 digits, expiration month/year, and cardholder name) to link your preferred
                    payment card for automatic ride billing. We never store full card numbers or
                    security CVV codes on our servers.
                  </li>
                  <li>
                    <strong>Driver Verification Documents:</strong> For users who apply to drive,
                    we collect required compliance files (Kiribati driver&apos;s license, vehicle
                    registration, commercial insurance when required in your market, police
                    clearance, and roadworthy inspection). Passengers are not required to upload
                    identity documents.
                  </li>
                  <li>
                    <strong>Trip Activity &amp; Communications:</strong> Ride history, fare
                    receipts, in-app trip messages between matched passenger and driver, ratings,
                    and optional safety/SOS or feedback reports.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  2. How We Use Your Information
                </h2>
                <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>Connect passengers with verified nearby drivers across South Tarawa.</li>
                  <li>Calculate distance, estimated arrival times, fares, and trip receipts.</li>
                  <li>Process automatic card authorizations, trip fare charges, and driver payouts.</li>
                  <li>Verify driver eligibility, roadworthiness, and safety compliance.</li>
                  <li>Support live trip sharing, 4-digit pickup PIN safety checks, and emergency SOS alerts.</li>
                  <li>Prevent fraud, resolve disputes, and improve service reliability.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  3. How We Share Information
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  We do not sell your personal data. We share limited information only when needed:
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>
                    <strong>Between Matched Passenger &amp; Driver:</strong> First/display name,
                    pickup/drop-off points, vehicle details, and trip status during an active ride.
                  </li>
                  <li>
                    <strong>Infrastructure &amp; Map Providers:</strong> Cloud hosting, database,
                    authentication, and mapping providers acting solely to deliver the app.
                  </li>
                  <li>
                    <strong>Safety &amp; Legal Obligations:</strong> Emergency responders when you
                    trigger an SOS alert, or Kiribati authorities when strictly required by law.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  4. Data Security &amp; Retention
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  All traffic between your device and Tarawa Ride is encrypted in transit over
                  HTTPS. Passwords are stored using salted cryptographic hashing and sessions use
                  signed tokens with HttpOnly cookies. We retain your profile and driver documents
                  only while your account remains active. Financial ledger entries for completed
                  trips may be retained in anonymized form as required for accounting and tax
                  compliance.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  5. Your Rights &amp; Account Deletion
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  You may update your profile details, remove saved payment cards, or permanently
                  delete your Tarawa Ride account at any time directly inside the app under{' '}
                  <strong>Account → Privacy, Legal &amp; Account Deletion</strong>. You can also
                  view full deletion details on our{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('delete-account')}
                    className="text-teal-700 dark:text-teal-400 font-semibold underline cursor-pointer"
                  >
                    Account Deletion page
                  </button>
                  .
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  6. Children&apos;s Privacy
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  Tarawa Ride accounts are intended for individuals aged 18 and older. Minors may
                  only ride when accompanied by a parent or responsible adult guardian.
                </p>
              </section>

              <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  7. Contact Us
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  For privacy questions or data requests, contact Tarawa Ride support at{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="text-teal-700 dark:text-teal-400 font-semibold underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </section>
            </>
          )}

          {kind === 'terms' && (
            <>
              <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  Tarawa Ride · Effective {EFFECTIVE_DATE}
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                  Terms of Service
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  By creating an account or using Tarawa Ride, you agree to these Terms of Service.
                  Please read them carefully before booking a ride or driving on the platform.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  1. Eligibility &amp; Account Security
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  You must be at least 18 years old to register an account. You agree to provide
                  accurate contact details (including a valid Kiribati +686 phone number or email
                  address) and keep your login credentials secure. You are responsible for all
                  activity that occurs under your account.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  2. Passenger Rules &amp; Payments
                </h2>
                <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>
                    Passengers may pay using Cash (AUD) directly to the driver or by linking a
                    valid payment card for automatic fare settlement upon trip completion.
                  </li>
                  <li>
                    Upfront fare estimates reflect distance, travel time, booking fee, and local
                    service rates in South Tarawa (AUD/USD).
                  </li>
                  <li>
                    Passengers must verify the 4-digit pickup PIN with their driver, wear seatbelts
                    where equipped, and treat drivers and vehicles with respect.
                  </li>
                  <li>
                    Unaccompanied minors are not permitted; children must travel with an adult.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  3. Driver Verification &amp; Compliance
                </h2>
                <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>
                    Drivers must submit and maintain current copies of their Kiribati driver&apos;s
                    license, vehicle registration, insurance policy (when required in their market),
                    police clearance, and roadworthiness inspection before going online.
                  </li>
                  <li>
                    Drivers act as independent transport providers and must follow all Republic of
                    Kiribati traffic laws, speed limits, and passenger safety standards.
                  </li>
                  <li>
                    Platform commission rates and payout schedules are displayed transparently in
                    the Driver dashboard.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  4. Safety, Cancellations &amp; Conduct
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  Harassment, impaired driving, fraudulent bookings, or unsafe conduct will result
                  in immediate account suspension or permanent removal. In an urgent emergency on
                  South Tarawa, contact Kiribati Police (192) or Ambulance (194) and use the in-app
                  SOS button to alert platform operations.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  5. Account Deletion &amp; Termination
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  You may permanently delete your account at any time from the Account tab inside
                  the app. Tarawa Ride may suspend or terminate access if these Terms are violated
                  or to protect passenger and driver safety.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  6. Service Availability &amp; Liability
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  Tarawa Ride provides a technology platform connecting riders and drivers. While we
                  strive for continuous availability across Betio, Bairiki, Bikenibeu, and Bonriki,
                  mobile connectivity and GPS accuracy depend on local network conditions. To the
                  maximum extent permitted by Kiribati law, Tarawa Ride is not liable for indirect
                  or incidental losses arising from third-party network outages or traffic delays.
                </p>
              </section>

              <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  7. Governing Law &amp; Contact
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  These Terms are governed by the laws of the Republic of Kiribati. Questions about
                  these Terms may be sent to{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="text-teal-700 dark:text-teal-400 font-semibold underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </section>
            </>
          )}

          {kind === 'delete-account' && (
            <>
              <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  Tarawa Ride · User Data Control
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                  Delete Your Account &amp; Data
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  You can permanently delete your Tarawa Ride account and associated personal data
                  directly inside the app at any time.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  How to Delete Your Account in the App
                </h2>
                <ol className="list-decimal list-inside space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>Sign in to your Tarawa Ride account on mobile or web.</li>
                  <li>Open the <strong>Account</strong> tab from the navigation menu.</li>
                  <li>Scroll to the <strong>Privacy, Legal &amp; Account Deletion</strong> section.</li>
                  <li>Tap <strong>Delete Account Permanently</strong>, type <strong>DELETE</strong> to confirm, and submit.</li>
                </ol>

                {isSignedIn && onOpenAccountDelete && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onOpenAccountDelete}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Go to Account Deletion Settings</span>
                    </button>
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Data Permanently Deleted Immediately
                </h2>
                <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <li>Your user profile (name, email, Kiribati phone number, avatar, and referral code).</li>
                  <li>Your password credentials and active sign-in session (including linked Google sign-in record if used).</li>
                  <li>All linked payment card metadata stored in your wallet.</li>
                  <li>Your driver profile and all uploaded driver verification documents.</li>
                  <li>Your reward points history, payout requests, safety/feedback submissions, and sent trip chat messages.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Data Retained in Anonymized Form
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  To preserve accurate financial accounting and the other party&apos;s completed
                  trip receipt, completed historical ride entries have your name and account ID
                  permanently replaced with an anonymous label (&ldquo;Deleted Passenger&rdquo; or
                  &ldquo;Deleted Driver&rdquo;). Any unaccepted ride requests you created are
                  automatically cancelled.
                </p>
              </section>

              <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Need Assistance Deleting Your Account?
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  If you can no longer access your account, email our support team from the email
                  address or with the Kiribati phone number linked to your account and we will
                  process your deletion request within 7 days.
                </p>
                <a
                  href="mailto:tarawaride@gmail.com?subject=Tarawa%20Ride%20Account%20Deletion%20Request"
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2 transition-colors"
                >
                  <Mail className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Email tarawaride@gmail.com</span>
                </a>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
}
