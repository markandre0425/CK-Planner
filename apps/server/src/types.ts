export type BookingPlatform =
  | 'Facebook'
  | 'Airbnb'
  | 'Agoda'
  | 'Booking.com'
  | 'Walk-in'
  | 'Direct';

export type BookingStatus = 'confirmed' | 'pending' | 'cancelled';

export interface Booking {
  id: string;
  who: string;
  where: BookingPlatform;
  when: string; // YYYY-MM-DD (check-in)
  untilWhen: string; // YYYY-MM-DD (check-out)
  status: BookingStatus;
  amount?: number;
  dp?: number;
  notes?: string;
  externalUid?: string;
  externalFeedId?: string;
  boothPin?: string;
  boothToken?: string;
  boothUrl?: string;
  driveFolderId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BoothLayout = 'strip' | 'grid' | 'polaroid';

export type BoothWindowState =
  | 'before_checkin'
  | 'active_stay'
  | 'grace_download_only'
  | 'expired';

export interface BoothPhoto {
  id: string;
  bookingId: string;
  driveFileId: string;
  authorName: string;
  layout: BoothLayout;
  frameId: string;
  caption: string;
  mimeType: 'image/jpeg' | 'image/png';
  byteSize: number;
  createdAt: string;
}

export type UnitArtMode = 'watermark' | 'full';

export interface UnitPreferences {
  theme: string;
  font: string;
  artMode: UnitArtMode;
  exportPromoText: string;
  weekdayRate: number;
  weekendRate: number;
  wifiSsid: string;
  wifiPassword: string;
  lockboxPin: string;
  updatedAt?: string;
}

export interface UpdateUnitPreferencesInput {
  theme?: string;
  font?: string;
  artMode?: UnitArtMode;
  exportPromoText?: string;
  weekdayRate?: number;
  weekendRate?: number;
  wifiSsid?: string;
  wifiPassword?: string;
  lockboxPin?: string;
}

export interface IcalFeed {
  id: string;
  platform: BookingPlatform;
  label: string;
  url: string;
  createdAt: string;
  lastSyncedAt?: string;
  lastImportedCount?: number;
  lastSkippedCount?: number;
  lastError?: string | null;
}

export interface UnitIcalConfig {
  exportToken: string;
  feeds: IcalFeed[];
  updatedAt?: string;
}

export interface CreateBookingInput {
  who: string;
  where: BookingPlatform;
  when: string;
  untilWhen: string;
  status?: BookingStatus;
  amount?: number;
  dp?: number;
  notes?: string;
}

export interface UpdateBookingInput {
  who?: string;
  where?: BookingPlatform;
  when?: string;
  untilWhen?: string;
  status?: BookingStatus;
  amount?: number;
  dp?: number;
  notes?: string;
}

export type TaxiDeductionType = 'deduction' | 'refund';

export interface TaxiDeduction {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  reason: string;
  type?: TaxiDeductionType;
  createdAt: string;
}

export type TaxiDriverColor =
  | 'sky'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'cyan'
  | 'fuchsia'
  | 'teal'
  | 'orange';

export interface TaxiDriver {
  id: string;
  name: string;
  initialCashbond: number;
  cashbondCap?: number | null;
  color?: TaxiDriverColor | null;
  deductions: TaxiDeduction[];
  createdAt: string;
  updatedAt: string;
}

export interface TaxiWednesdayNote {
  id: string;
  driverId: string | null;
  driverName: string;
  text: string;
  createdAt: string;
}

export type TaxiChecklistItemStatus = 'ok' | 'issue';

export interface TaxiWednesdayChecklist {
  oil?: TaxiChecklistItemStatus;
  coolant?: TaxiChecklistItemStatus;
  tires?: TaxiChecklistItemStatus;
  brakes?: TaxiChecklistItemStatus;
  lightsAc?: TaxiChecklistItemStatus;
  updatedBy?: string;
  updatedAt?: string;
}

export interface TaxiDayEntry {
  date: string; // YYYY-MM-DD
  driverId: string | null;
  driverName: string | null;
  boundary: number;
  expectedBoundary?: number;
  shortSettled?: boolean;
  cashbond: number;
  note: string;
  wednesdayNotes?: TaxiWednesdayNote[];
  wednesdayChecklist?: TaxiWednesdayChecklist | null;
  odometerReading?: number | null;
  updatedAt: string;
}

export type TaxiExpenseCategory =
  | 'Maintenance'
  | 'Oil & Fluids'
  | 'Tires & Brakes'
  | 'Registration / LTO'
  | 'Fuel'
  | 'Other';

export type TaxiExpenseStatus = 'pending' | 'approved' | 'rejected';

export type TaxiExpensePaymentSource = 'owner' | 'petty_cash';

export interface TaxiExpense {
  id: string;
  date: string; // YYYY-MM-DD
  category: TaxiExpenseCategory;
  amount: number;
  submittedAmount?: number | null;
  description: string;
  paymentSource?: TaxiExpensePaymentSource;
  status?: TaxiExpenseStatus;
  submittedBy?: string | null;
  submittedByLabel?: string | null;
  approvedAt?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  receiptImage?: string | null;
  createdAt: string;
}

export type TaxiPettyCashEntryType = 'topup' | 'withdrawal' | 'adjustment';

export interface TaxiPettyCashEntry {
  id: string;
  date: string; // YYYY-MM-DD
  type: TaxiPettyCashEntryType;
  amount: number;
  note: string;
  createdAt: string;
}

export interface CreateTaxiPettyCashInput {
  date: string;
  type: TaxiPettyCashEntryType;
  amount: number;
  note: string;
}

export interface CreateTaxiDriverInput {
  name: string;
  initialCashbond?: number;
  cashbondCap?: number | null;
}

export interface CreateTaxiDeductionInput {
  date: string;
  amount: number;
  reason: string;
  type?: TaxiDeductionType;
}

export interface UpsertTaxiDayInput {
  driverId?: string | null;
  boundary?: number;
  expectedBoundary?: number;
  shortSettled?: boolean;
  cashbond?: number;
  note?: string;
}

export interface CreateTaxiExpenseInput {
  date: string;
  category: TaxiExpenseCategory;
  amount: number;
  description: string;
  paymentSource?: TaxiExpensePaymentSource;
  receiptImage?: string | null;
}

export interface UpdateTaxiExpenseInput {
  date?: string;
  category?: TaxiExpenseCategory;
  amount?: number;
  description?: string;
  paymentSource?: TaxiExpensePaymentSource;
  status?: TaxiExpenseStatus;
  reviewNote?: string | null;
  receiptImage?: string | null;
}

export interface TaxiSettings {
  defaultBoundary: number;
  defaultCashbond: number;
  pettyCashLowThreshold: number;
  pmsIntervalKm: number;
  lastPmsOdometer: number | null;
  ltoExpiry: string | null;
  franchiseExpiry: string | null;
  insuranceExpiry: string | null;
  updatedAt?: string;
}

export interface UpdateTaxiSettingsInput {
  defaultBoundary?: number;
  defaultCashbond?: number;
  pettyCashLowThreshold?: number;
  pmsIntervalKm?: number;
  lastPmsOdometer?: number | null;
  ltoExpiry?: string | null;
  franchiseExpiry?: string | null;
  insuranceExpiry?: string | null;
}

export interface TaxiStaffAccount {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  driverId: string | null;
  active: boolean;
  tokenVersion: number;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaxiStaffAccountPublic {
  id: string;
  username: string;
  driverId: string | null;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaxiStaffAccountInput {
  username: string;
  password: string;
  driverId?: string | null;
}

export interface UpdateTaxiStaffAccountInput {
  password?: string;
  driverId?: string | null;
  active?: boolean;
}

