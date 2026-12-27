import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  accountStatus: text('account_status').notNull().default('active'),
  fullName: text('full_name').notNull().default('Traveler'),
  phone: text('phone').notNull().default(''),
  sessionVersion: integer('session_version').notNull().default(1),
  role: text('role').notNull().default('passenger'), // 'passenger' | 'driver' | 'admin' | 'owner'
  countryCode: text('country_code').notNull().default('KI'),
  preferredCityId: integer('preferred_city_id'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  preferredCurrency: text('preferred_currency').notNull().default('AUD'),
  referralCode: text('referral_code').notNull().default(''),
  referredBy: text('referred_by').notNull().default(''),
  rating: doublePrecision('rating').notNull().default(4.95),
  rewardPoints: integer('reward_points').notNull().default(250),
  avatarUrl: text('avatar_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const googleIdentityLinks = pgTable('google_identity_links', {
  firebaseUid: text('firebase_uid').notNull(),
  canonicalUid: text('canonical_uid').notNull().references(() => users.uid, { onDelete: 'restrict' }),
  verifiedEmail: text('verified_email').notNull(),
  firebaseProjectId: text('firebase_project_id').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.firebaseProjectId, table.firebaseUid] }),
  unique('google_identity_links_project_canonical_key').on(table.firebaseProjectId, table.canonicalUid),
  check('google_identity_links_project_not_blank', sql`length(trim(${table.firebaseProjectId})) > 0`),
  check('google_identity_links_uid_not_blank', sql`length(trim(${table.firebaseUid})) > 0`),
]);

export const identityApprovalRequests = pgTable('identity_approval_requests', {
  id: serial('id').primaryKey(),
  firebaseProjectId: text('firebase_project_id').notNull(),
  firebaseUid: text('firebase_uid').notNull(),
  canonicalUid: text('canonical_uid').notNull(),
  status: text('status').notNull().default('pending'),
  requestedByUid: text('requested_by_uid').notNull(),
  reviewedByUid: text('reviewed_by_uid'),
  evidenceType: text('evidence_type').notNull(),
  evidenceFingerprint: text('evidence_fingerprint').notNull(),
  rejectionReason: text('rejection_reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  unique('identity_approval_project_uid_unique').on(table.firebaseProjectId, table.firebaseUid),
]);

export const identityApprovalAudit = pgTable('identity_approval_audit', {
  id: serial('id').primaryKey(),
  requestId: integer('request_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  action: text('action').notNull(),
  firebaseProjectId: text('firebase_project_id').notNull(),
  firebaseUidFingerprint: text('firebase_uid_fingerprint').notNull(),
  canonicalUid: text('canonical_uid').notNull(),
  detailsFingerprint: text('details_fingerprint').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accountDeletionJobs = pgTable('account_deletion_jobs', {
  id: serial('id').primaryKey(),
  requestId: uuid('request_id').notNull().defaultRandom(),
  canonicalUid: text('canonical_uid'),
  canonicalUidFingerprint: text('canonical_uid_fingerprint'),
  idempotencyKeyHash: text('idempotency_key_hash'),
  status: text('status').notNull().default('pending'),
  retentionReason: text('retention_reason').notNull().default('ride_financial_safety_and_audit_retention'),
  requestedByUid: text('requested_by_uid'),
  providerProjectId: text('provider_project_id'),
  providerUidCiphertext: text('provider_uid_ciphertext'),
  providerUidIv: text('provider_uid_iv'),
  providerUidTag: text('provider_uid_tag'),
  providerDeletedAt: timestamp('provider_deleted_at'),
  attemptCount: integer('attempt_count').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at').defaultNow().notNull(),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: timestamp('lease_expires_at'),
  lastErrorCode: text('last_error_code').notNull().default(''),
  anonymizedUid: text('anonymized_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
}, (table) => [
  uniqueIndex('account_deletion_request_id_unique').on(table.requestId),
  uniqueIndex('account_deletion_idempotency_unique')
    .on(table.canonicalUidFingerprint, table.idempotencyKeyHash)
    .where(sql`${table.canonicalUidFingerprint} IS NOT NULL AND ${table.idempotencyKeyHash} IS NOT NULL`),
  uniqueIndex('account_deletion_active_account_unique')
    .on(table.canonicalUidFingerprint)
    .where(sql`${table.canonicalUidFingerprint} IS NOT NULL AND ${table.status} IN ('pending', 'processing', 'retry', 'provider_deleted')`),
  uniqueIndex('account_deletion_active_legacy_uid_unique')
    .on(table.canonicalUid)
    .where(sql`${table.canonicalUid} IS NOT NULL AND ${table.status} IN ('pending', 'processing', 'retry', 'provider_deleted')`),
]);

export const accountDeletionIdentityOutbox = pgTable('account_deletion_identity_outbox', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id').notNull().references(() => accountDeletionJobs.id, { onDelete: 'restrict' }),
  firebaseProjectId: text('firebase_project_id').notNull(),
  firebaseUidFingerprint: text('firebase_uid_fingerprint').notNull(),
  action: text('action').notNull().default('revoke'),
  status: text('status').notNull().default('pending'),
  attemptCount: integer('attempt_count').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at').defaultNow().notNull(),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: timestamp('lease_expires_at'),
  lastError: text('last_error').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const accountDeletionEvents = pgTable('account_deletion_events', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id').notNull().references(() => accountDeletionJobs.id, { onDelete: 'restrict' }),
  eventType: text('event_type').notNull(),
  errorCode: text('error_code').notNull().default(''),
  attemptCount: integer('attempt_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('account_deletion_events_job_created_idx').on(table.jobId, table.createdAt),
]);

export const authSessionRevocations = pgTable('auth_session_revocations', {
  sessionId: text('session_id').primaryKey(),
  canonicalUid: text('canonical_uid').notNull(),
  revokedByUid: text('revoked_by_uid'),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userCredentials = pgTable('user_credentials', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull().unique(),
  authMethod: text('auth_method').notNull(), // 'email' | 'phone'
  emailNormalized: text('email_normalized').notNull().default(''),
  phoneNormalized: text('phone_normalized').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const countries = pgTable('countries', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  region: text('region').notNull(),
  currencyCode: text('currency_code').notNull(),
  currencySymbol: text('currency_symbol').notNull(),
  exchangeRateToUsd: doublePrecision('exchange_rate_to_usd').notNull().default(1.0),
  defaultLanguage: text('default_language').notNull().default('en'),
  mapProvider: text('map_provider').notNull().default('google'), // 'google' | 'osm_offline'
  cashAllowed: boolean('cash_allowed').notNull().default(true),
  commercialInsuranceRequired: boolean('commercial_insurance_required').notNull().default(false),
  paymentGateways: jsonb('payment_gateways').$type<string[]>().notNull().default([]),
  complianceNotes: text('compliance_notes').notNull().default(''),
  emergencyNumber: text('emergency_number').notNull().default('911'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cities = pgTable('cities', {
  id: serial('id').primaryKey(),
  countryCode: text('country_code').notNull(),
  name: text('name').notNull(),
  centerLat: doublePrecision('center_lat').notNull(),
  centerLng: doublePrecision('center_lng').notNull(),
  radiusKm: doublePrecision('radius_km').notNull().default(35),
  timezone: text('timezone').notNull().default('UTC'),
  surgeMultiplier: doublePrecision('surge_multiplier').notNull().default(1.0),
  geofencePolygon: jsonb('geofence_polygon').$type<Array<{ lat: number; lng: number }>>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
});

export const vehicleCategories = pgTable('vehicle_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  capacity: integer('capacity').notNull().default(4),
  baseFareUsd: doublePrecision('base_fare_usd').notNull(),
  perKmUsd: doublePrecision('per_km_usd').notNull(),
  perMinUsd: doublePrecision('per_min_usd').notNull(),
  bookingFeeUsd: doublePrecision('booking_fee_usd').notNull().default(0.85),
  serviceFeePct: doublePrecision('service_fee_pct').notNull().default(5.0),
  commissionPct: doublePrecision('commission_pct').notNull().default(20.0),
  imageUrl: text('image_url').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
});

export const commissionRules = pgTable('commission_rules', {
  id: serial('id').primaryKey(),
  label: text('label').notNull(),
  countryCode: text('country_code'), // null = global default
  cityId: integer('city_id'),
  vehicleCategorySlug: text('vehicle_category_slug'),
  serviceType: text('service_type').notNull().default('ride'), // 'ride' | 'scheduled' | 'corporate' | 'delivery'
  commissionPct: doublePrecision('commission_pct').notNull().default(20.0),
  bookingFeeUsd: doublePrecision('booking_fee_usd').notNull().default(0.85),
  serviceFeePct: doublePrecision('service_fee_pct').notNull().default(5.0),
  minFareUsd: doublePrecision('min_fare_usd').notNull().default(3.5),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const drivers = pgTable('drivers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  uid: text('uid').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  countryCode: text('country_code').notNull().default('KI'),
  cityId: integer('city_id').notNull().default(1),
  vehicleCategorySlug: text('vehicle_category_slug').notNull().default('economy'),
  vehicleMake: text('vehicle_make').notNull(),
  vehicleModel: text('vehicle_model').notNull(),
  vehicleYear: integer('vehicle_year').notNull().default(2023),
  vehicleColor: text('vehicle_color').notNull().default(''),
  plateNumber: text('plate_number').notNull(),
  licenseNumber: text('license_number').notNull(),
  insurancePolicy: text('insurance_policy').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('pending'), // 'pending' | 'under_review' | 'approved' | 'rejected'
  backgroundCheckStatus: text('background_check_status').notNull().default('pending'), // 'pending' | 'passed' | 'flagged'
  isOnline: boolean('is_online').notNull().default(false),
  currentLat: doublePrecision('current_lat').notNull().default(1.3291),
  currentLng: doublePrecision('current_lng').notNull().default(172.979),
  heading: doublePrecision('heading').notNull().default(0),
  lastLocationAt: timestamp('last_location_at'),
  lastAvailabilityAt: timestamp('last_availability_at'),
  rating: doublePrecision('rating').notNull().default(4.92),
  totalTrips: integer('total_trips').notNull().default(0),
  availableBalanceUsd: doublePrecision('available_balance_usd').notNull().default(0),
  avatarUrl: text('avatar_url').notNull().default(''),
  safetyRulesAcceptedAt: timestamp('safety_rules_accepted_at'),
  safetyChecklistDone: boolean('safety_checklist_done').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const driverDocuments = pgTable('driver_documents', {
  id: serial('id').primaryKey(),
  driverId: integer('driver_id').references(() => drivers.id),
  driverUid: text('driver_uid').notNull(),
  docType: text('doc_type').notNull(), // 'drivers_license' | 'vehicle_registration' | 'commercial_insurance' | 'police_clearance' | 'roadworthy_inspection' | 'dashcam_emergency_kit'
  docTitle: text('doc_title').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  dataUrl: text('data_url').notNull(),
  expiryDate: text('expiry_date').notNull().default(''),
  status: text('status').notNull().default('submitted'), // 'submitted' | 'verified' | 'rejected'
  notes: text('notes').notNull().default(''),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

export const passengerDocuments = pgTable('passenger_documents', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  docType: text('doc_type').notNull(), // 'government_id' | 'selfie_verification' | 'emergency_contact_id'
  docTitle: text('doc_title').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  dataUrl: text('data_url').notNull(),
  documentNumber: text('document_number').notNull().default(''),
  emergencyContactName: text('emergency_contact_name').notNull().default(''),
  emergencyContactPhone: text('emergency_contact_phone').notNull().default(''),
  status: text('status').notNull().default('verified'), // 'submitted' | 'verified' | 'rejected'
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

export const rides = pgTable('rides', {
  id: serial('id').primaryKey(),
  rideCode: text('ride_code').notNull().unique(),
  passengerUid: text('passenger_uid').notNull(),
  passengerName: text('passenger_name').notNull().default('Passenger'),
  driverUid: text('driver_uid'),
  driverName: text('driver_name'),
  countryCode: text('country_code').notNull().default('KI'),
  cityId: integer('city_id').notNull().default(1),
  serviceType: text('service_type').notNull().default('ride'), // 'ride' | 'scheduled' | 'corporate' | 'delivery'
  vehicleCategorySlug: text('vehicle_category_slug').notNull().default('economy'),
  status: text('status').notNull().default('requested'), // 'requested' | 'accepted' | 'arriving' | 'in_progress' | 'completed' | 'cancelled'
  pickupAddress: text('pickup_address').notNull(),
  pickupLat: doublePrecision('pickup_lat').notNull(),
  pickupLng: doublePrecision('pickup_lng').notNull(),
  dropoffAddress: text('dropoff_address').notNull(),
  dropoffLat: doublePrecision('dropoff_lat').notNull(),
  dropoffLng: doublePrecision('dropoff_lng').notNull(),
  distanceKm: doublePrecision('distance_km').notNull(),
  durationMin: integer('duration_min').notNull(),
  scheduledFor: timestamp('scheduled_for'),
  currencyCode: text('currency_code').notNull().default('USD'),
  exchangeRate: doublePrecision('exchange_rate').notNull().default(1.0),
  grossFareUsd: doublePrecision('gross_fare_usd').notNull(),
  bookingFeeUsd: doublePrecision('booking_fee_usd').notNull().default(0.85),
  serviceFeeUsd: doublePrecision('service_fee_usd').notNull().default(0),
  tipUsd: doublePrecision('tip_usd').notNull().default(0),
  promoCode: text('promo_code').notNull().default(''),
  promoDiscountUsd: doublePrecision('promo_discount_usd').notNull().default(0),
  pointsRedeemed: integer('points_redeemed').notNull().default(0),
  rewardDiscountUsd: doublePrecision('reward_discount_usd').notNull().default(0),
  pointsEarned: integer('points_earned').notNull().default(0),
  paymentProcessingFeeUsd: doublePrecision('payment_processing_fee_usd').notNull().default(0),
  commissionPct: doublePrecision('commission_pct').notNull().default(20.0),
  commissionAmountUsd: doublePrecision('commission_amount_usd').notNull().default(0),
  driverEarningsUsd: doublePrecision('driver_earnings_usd').notNull().default(0),
  netCompanyProfitUsd: doublePrecision('net_company_profit_usd').notNull().default(0),
  paymentMethod: text('payment_method').notNull().default('card'),
  paymentStatus: text('payment_status').notNull().default('authorized'), // 'pending' | 'authorized' | 'captured' | 'refunded'
  shareToken: text('share_token').notNull().default(''),
  pickupPin: text('pickup_pin').notNull().default(''),
  pinVerifiedAt: timestamp('pin_verified_at'),
  passengerRating: integer('passenger_rating'),
  driverRating: integer('driver_rating'),
  reviewText: text('review_text').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const rideMessages = pgTable('ride_messages', {
  id: serial('id').primaryKey(),
  rideId: integer('ride_id').references(() => rides.id).notNull(),
  senderUid: text('sender_uid').notNull(),
  senderName: text('sender_name').notNull(),
  senderRole: text('sender_role').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financialLedger = pgTable('financial_ledger', {
  id: serial('id').primaryKey(),
  rideId: integer('ride_id'),
  entryType: text('entry_type').notNull(), // 'gross_booking' | 'driver_payout' | 'commission' | 'booking_fee' | 'service_fee' | 'processing_cost' | 'operating_expense' | 'refund' | 'tip' | 'promo_cost'
  countryCode: text('country_code').notNull().default('US'),
  currencyCode: text('currency_code').notNull().default('USD'),
  amountUsd: doublePrecision('amount_usd').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payoutRequests = pgTable('payout_requests', {
  id: serial('id').primaryKey(),
  driverUid: text('driver_uid').notNull(),
  driverName: text('driver_name').notNull(),
  countryCode: text('country_code').notNull(),
  currencyCode: text('currency_code').notNull(),
  amountUsd: doublePrecision('amount_usd').notNull(),
  payoutMethod: text('payout_method').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'processing' | 'paid' | 'rejected'
  requestedAt: timestamp('requested_at').defaultNow().notNull(),
  processedAt: timestamp('processed_at'),
});

export const promoCampaigns = pgTable('promo_campaigns', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  countryCode: text('country_code'), // null = worldwide
  discountPct: doublePrecision('discount_pct').notNull(),
  maxDiscountUsd: doublePrecision('max_discount_usd').notNull().default(15.0),
  usageLimit: integer('usage_limit').notNull().default(500),
  usedCount: integer('used_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  expiresAt: timestamp('expires_at'),
});

export const safetyIncidents = pgTable('safety_incidents', {
  id: serial('id').primaryKey(),
  rideId: integer('ride_id'),
  reporterUid: text('reporter_uid').notNull(),
  reporterName: text('reporter_name').notNull().default('User'),
  reporterRole: text('reporter_role').notNull(),
  countryCode: text('country_code').notNull().default('FJ'),
  severity: text('severity').notNull().default('medium'), // 'low' | 'medium' | 'high' | 'critical'
  category: text('category').notNull(), // 'sos' | 'route_deviation' | 'complaint' | 'refund_dispute' | 'document_flag'
  description: text('description').notNull(),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  status: text('status').notNull().default('open'), // 'open' | 'investigating' | 'resolved'
  resolutionNotes: text('resolution_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const operatingExpenses = pgTable('operating_expenses', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(), // 'cloud_infra' | 'maps_api' | 'support_ops' | 'insurance_pool' | 'marketing'
  countryCode: text('country_code').notNull().default('GLOBAL'),
  amountUsd: doublePrecision('amount_usd').notNull(),
  description: text('description').notNull(),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const passengerPaymentMethods = pgTable('passenger_payment_methods', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  providerType: text('provider_type').notNull(), // 'anz_pacific' | 'card'
  label: text('label').notNull(),
  cardBrand: text('card_brand').notNull().default('ANZ Pacific'),
  last4: text('last4').notNull(),
  expiry: text('expiry').notNull().default(''),
  holderName: text('holder_name').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rewardTransactions = pgTable('reward_transactions', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  rideId: integer('ride_id'),
  type: text('type').notNull(), // 'welcome' | 'ride_earned' | 'ride_redeemed' | 'refund' | 'bonus'
  pointsDelta: integer('points_delta').notNull(),
  discountUsd: doublePrecision('discount_usd').notNull().default(0),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  drivers: many(drivers),
}));

export const ridesRelations = relations(rides, ({ many }) => ({
  messages: many(rideMessages),
}));

export const rideMessagesRelations = relations(rideMessages, ({ one }) => ({
  ride: one(rides, {
    fields: [rideMessages.rideId],
    references: [rides.id],
  }),
}));
