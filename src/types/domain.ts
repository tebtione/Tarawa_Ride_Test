export interface CountryConfig {
  id: number;
  code: string;
  name: string;
  region: string;
  currencyCode: string;
  currencySymbol: string;
  exchangeRateToUsd: number;
  defaultLanguage: string;
  mapProvider: 'google' | 'osm_offline' | string;
  cashAllowed: boolean;
  commercialInsuranceRequired?: boolean;
  paymentGateways: string[];
  complianceNotes: string;
  emergencyNumber: string;
  isActive: boolean;
}

export interface CityConfig {
  id: number;
  countryCode: string;
  name: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  timezone: string;
  surgeMultiplier: number;
  isActive: boolean;
}

export interface VehicleCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  capacity: number;
  baseFareUsd: number;
  perKmUsd: number;
  perMinUsd: number;
  bookingFeeUsd: number;
  serviceFeePct: number;
  commissionPct: number;
  imageUrl: string;
  isActive: boolean;
}

export interface DriverRecord {
  id: number;
  uid: string;
  fullName: string;
  email?: string;
  phone?: string;
  countryCode: string;
  cityId: number;
  vehicleCategorySlug: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear?: number;
  vehicleColor?: string;
  passengerCapacity?: number;
  plateNumber: string;
  licenseNumber?: string;
  insurancePolicy?: string;
  verificationStatus: string;
  backgroundCheckStatus?: string;
  isOnline: boolean;
  currentLat: number;
  currentLng: number;
  heading: number;
  lastLocationAt?: string | null;
  lastAvailabilityAt?: string | null;
  rating: number;
  totalTrips: number;
  availableBalanceUsd?: number;
  avatarUrl: string;
  safetyRulesAcceptedAt?: string | null;
  safetyChecklistDone?: boolean;
}

export interface DriverDocumentRecord {
  id: number;
  driverId: number | null;
  driverUid: string;
  docType:
    | 'vehicle_photo'
    | 'drivers_license'
    | 'vehicle_registration'
    | 'commercial_insurance'
    | 'police_clearance'
    | 'roadworthy_inspection'
    | 'dashcam_emergency_kit'
    | string;
  docTitle: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  dataUrl: string;
  expiryDate: string;
  status: 'submitted' | 'verified' | 'rejected' | string;
  notes: string;
  uploadedAt: string;
}

export interface DriverSubmittedVehicle {
  driverId: number;
  driverUid: string;
  driverName: string;
  driverRating: number;
  totalTrips: number;
  isOnline: boolean;
  countryCode: string;
  cityId: number;
  vehicleCategorySlug: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number;
  plateNumber: string;
  capacity: number;
  imageUrl: string | null;
  documentType: string | null;
  documentTitle: string | null;
  documentFileName: string | null;
  documentStatus: string | null;
  hasVehicleDocument: boolean;
}

export interface RideRecord {
  id: number;
  rideCode: string;
  passengerUid: string;
  passengerName: string;
  driverUid: string | null;
  driverName: string | null;
  countryCode: string;
  cityId: number;
  serviceType: string;
  vehicleCategorySlug: string;
  status: 'requested' | 'accepted' | 'arriving' | 'in_progress' | 'completed' | 'cancelled' | string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm: number;
  durationMin: number;
  scheduledFor: string | null;
  currencyCode: string;
  exchangeRate: number;
  grossFareUsd: number;
  bookingFeeUsd: number;
  serviceFeeUsd: number;
  tipUsd: number;
  promoCode: string;
  promoDiscountUsd: number;
  pointsRedeemed?: number;
  rewardDiscountUsd?: number;
  pointsEarned?: number;
  paymentProcessingFeeUsd: number;
  commissionPct: number;
  commissionAmountUsd: number;
  driverEarningsUsd: number;
  netCompanyProfitUsd: number;
  paymentMethod: string;
  paymentStatus: string;
  shareToken: string;
  pickupPin?: string;
  pinVerifiedAt?: string | null;
  driverRating: number | null;
  reviewText: string;
  createdAt: string;
  completedAt: string | null;
  cancelledAt?: string | null;
  driverLat?: number | null;
  driverLng?: number | null;
  driverHeading?: number | null;
  driverVehicle?: string | null;
  driverPlate?: string | null;
  distanceFromDriverKm?: number | null;
}

export interface RideCancellationAuditRecord {
  eventId: string;
  eventType: 'ride.cancelled';
  rideId: number;
  rideCode: string;
  status: 'cancelled';
  occurredAt: string;
  actorUid: string;
}

export interface RideMessage {
  id: number;
  rideId: number;
  senderUid: string;
  senderName: string;
  senderRole: string;
  body: string;
  createdAt: string;
}

export interface CommissionRule {
  id: number;
  label: string;
  countryCode: string | null;
  cityId: number | null;
  vehicleCategorySlug: string | null;
  serviceType: string;
  commissionPct: number;
  bookingFeeUsd: number;
  serviceFeePct: number;
  minFareUsd: number;
  isActive: boolean;
}

export interface PromoCampaign {
  id: number;
  code: string;
  title: string;
  countryCode: string | null;
  discountPct: number;
  maxDiscountUsd: number;
  usageLimit: number;
  usedCount: number;
  isActive: boolean;
}

export interface PayoutRequest {
  id: number;
  driverUid: string;
  driverName: string;
  countryCode: string;
  currencyCode: string;
  amountUsd: number;
  payoutMethod: string;
  status: string;
  requestedAt: string;
}

export interface SafetyIncident {
  id: number;
  rideId: number | null;
  reporterUid: string;
  reporterName: string;
  reporterRole: string;
  countryCode: string;
  severity: string;
  category: string;
  description: string;
  lat: number | null;
  lng: number | null;
  status: string;
  resolutionNotes: string;
  createdAt: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: string;
  countryCode: string;
  preferredCityId?: number | null;
  preferredLanguage: string;
  preferredCurrency: string;
  referralCode: string;
  rating: number;
  rewardPoints?: number;
  avatarUrl: string;
}

export interface RewardTransactionRecord {
  id: number;
  userUid: string;
  rideId: number | null;
  type: 'welcome' | 'ride_earned' | 'ride_redeemed' | 'refund' | 'bonus' | string;
  pointsDelta: number;
  discountUsd: number;
  description: string;
  createdAt: string;
}

export interface RewardsSummary {
  balance: number;
  lifetimeEarned: number;
  tier: 'Island Bronze' | 'Lagoon Silver' | 'Pacific Gold' | 'Tarawa Platinum';
  nextTier: string | null;
  pointsToNextTier: number;
  multiplier: number;
  usdValue: number;
  transactions: RewardTransactionRecord[];
}

export interface PassengerPaymentMethodRecord {
  id: number;
  userUid: string;
  providerType: 'anz_pacific' | 'card' | string;
  label: string;
  cardBrand: string;
  last4: string;
  expiry: string;
  holderName: string;
  isDefault: boolean;
  createdAt: string;
}

export interface RouteDirectionStep {
  instruction: string;
  distanceText: string;
  durationText?: string;
  maneuver?: string;
}

export interface PassengerDocumentRecord {
  id: number;
  userUid: string;
  docType: 'government_id' | 'selfie_verification' | 'emergency_contact_id' | string;
  docTitle: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  dataUrl: string;
  documentNumber: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  status: 'submitted' | 'verified' | 'rejected' | string;
  uploadedAt: string;
}

export interface PassengerComplianceStatus {
  hasFullName: boolean;
  hasVerifiedPhone: boolean;
  uploadedDocTypes: string[];
  missingDocTypes: string[];
  requiredDocCount: number;
  uploadedDocCount: number;
  hasLinkedCard: boolean;
  cashAllowed?: boolean;
  defaultPaymentMethod: PassengerPaymentMethodRecord | null;
  isReadyToRide: boolean;
  missingRequirements: string[];
}

export interface DriverComplianceStatus {
  hasProfile: boolean;
  commercialInsuranceRequired?: boolean;
  verificationApproved?: boolean;
  backgroundCheckPassed?: boolean;
  uploadedDocTypes: string[];
  missingDocTypes: string[];
  requiredDocCount: number;
  uploadedDocCount: number;
  safetyChecklistDone: boolean;
  isReadyToDrive: boolean;
  missingRequirements: string[];
}


