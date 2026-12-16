import {
  TaxiChecklistItemStatus,
  TaxiDayEntry,
  TaxiDriver,
  TaxiDriverColor,
  TaxiExpense,
  TaxiExpensePaymentSource,
  TaxiPettyCashEntry,
  TaxiSettings,
  TaxiWednesdayChecklist,
} from './types.js';

export const DEFAULT_TAXI_BOUNDARY = 1700;
export const DEFAULT_TAXI_CASHBOND = 100;
export const DEFAULT_TAXI_PETTY_CASH_LOW_THRESHOLD = 500;

export const VALID_TAXI_DRIVER_COLORS: readonly TaxiDriverColor[] = [
  'sky',
  'emerald',
  'violet',
  'amber',
  'cyan',
  'fuchsia',
  'teal',
  'orange',
];

export function parseTaxiDriverColor(rawInput: unknown): TaxiDriverColor | 'invalid' {
  if (typeof rawInput !== 'string') {
    return 'invalid';
  }
  const normalizedColor = rawInput.trim().toLowerCase() as TaxiDriverColor;
  return VALID_TAXI_DRIVER_COLORS.includes(normalizedColor) ? normalizedColor : 'invalid';
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function parseDefaultBoundary(rawInput: unknown): number | 'invalid' {
  if (rawInput === undefined || rawInput === null || rawInput === '') {
    return 'invalid';
  }
  const parsedAmount = Number(rawInput);
  if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
    return 'invalid';
  }
  return roundCurrency(parsedAmount);
}

function parseUtcDateParts(date: string): Date | null {
  if (!ISO_DATE_RE.test(date)) return null;
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function isValidIsoDate(date: string): boolean {
  return parseUtcDateParts(date) !== null;
}

export function isWednesdayIso(date: string): boolean {
  const dt = parseUtcDateParts(date);
  return dt !== null && dt.getUTCDay() === 3;
}

export function getDayBoundaryShort(day: TaxiDayEntry): number {
  if (isWednesdayIso(day.date) || !day.driverId || day.shortSettled) {
    return 0;
  }
  const target = day.expectedBoundary ?? 0;
  if (target <= 0) return 0;
  return Math.max(0, roundCurrency(target - (day.boundary || 0)));
}

export interface DriverCashbondSummary {
  daysDriven: number;
  earned: number;
  deducted: number;
  refunded: number;
  balance: number;
  unsettledShort: number;
  capReached: boolean;
}

export function calculateDriverCashbond(
  driver: TaxiDriver,
  days: TaxiDayEntry[]
): DriverCashbondSummary {
  const matchingDays = days.filter(
    (day) => !isWednesdayIso(day.date) && day.driverId === driver.id
  );
  const daysDriven = matchingDays.length;
  const earned = roundCurrency(
    matchingDays.reduce((sum, d) => sum + Math.max(0, d.cashbond || 0), 0)
  );
  const entries = driver.deductions || [];
  const deducted = roundCurrency(
    entries
      .filter((d) => d.type !== 'refund')
      .reduce((sum, d) => sum + Math.max(0, d.amount || 0), 0)
  );
  const refunded = roundCurrency(
    entries
      .filter((d) => d.type === 'refund')
      .reduce((sum, d) => sum + Math.max(0, d.amount || 0), 0)
  );
  const balance = roundCurrency(
    (driver.initialCashbond || 0) + earned - deducted - refunded
  );
  const unsettledShort = roundCurrency(
    matchingDays.reduce((sum, d) => sum + getDayBoundaryShort(d), 0)
  );
  const capReached = Boolean(
    driver.cashbondCap && driver.cashbondCap > 0 && balance >= driver.cashbondCap
  );

  return {
    daysDriven,
    earned,
    deducted,
    refunded,
    balance,
    unsettledShort,
    capReached,
  };
}

export interface BoundarySummary {
  monthIncome: number;
  monthLoggedDays: number;
  totalIncome: number;
  totalLoggedDays: number;
  avgDailyIncome: number;
}

export function calculateBoundarySummary(
  days: TaxiDayEntry[],
  monthPrefix: string,
  driverId?: string | null
): BoundarySummary {
  const activeDays = days.filter(
    (day) =>
      !isWednesdayIso(day.date) && (!driverId || day.driverId === driverId)
  );

  let monthIncome = 0;
  let monthLoggedDays = 0;
  let totalIncome = 0;
  let totalLoggedDays = 0;

  for (const day of activeDays) {
    const amount = Math.max(0, day.boundary || 0);
    if (amount > 0) {
      totalIncome += amount;
      totalLoggedDays += 1;
      if (day.date.startsWith(monthPrefix)) {
        monthIncome += amount;
        monthLoggedDays += 1;
      }
    }
  }

  const avgDailyIncome = totalLoggedDays > 0 ? totalIncome / totalLoggedDays : 0;

  return {
    monthIncome,
    monthLoggedDays,
    totalIncome,
    totalLoggedDays,
    avgDailyIncome,
  };
}

export interface ExpenseSummary {
  monthExpenses: number;
  monthCount: number;
  totalExpenses: number;
  totalCount: number;
}

const RECEIPT_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_RECEIPT_IMAGE_LENGTH = 700_000;

export function parseOptionalReceiptImage(raw: unknown): string | null | 'invalid' {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') return 'invalid';
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_RECEIPT_IMAGE_LENGTH) return 'invalid';
  if (!RECEIPT_IMAGE_DATA_URL_RE.test(trimmed)) return 'invalid';
  return trimmed;
}

export const WEDNESDAY_CHECKLIST_KEYS = [
  'oil',
  'coolant',
  'tires',
  'brakes',
  'lightsAc',
] as const;

export type WednesdayChecklistKey = (typeof WEDNESDAY_CHECKLIST_KEYS)[number];

export function hasWednesdayChecklistItems(
  checklist: TaxiWednesdayChecklist | null | undefined
): boolean {
  if (!checklist) return false;
  return WEDNESDAY_CHECKLIST_KEYS.some(
    (key) => checklist[key] === 'ok' || checklist[key] === 'issue'
  );
}

export function parseWednesdayChecklist(
  raw: unknown
): Omit<TaxiWednesdayChecklist, 'updatedBy' | 'updatedAt'> | null | 'invalid' {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return 'invalid';
  const rec = raw as Record<string, unknown>;
  const normalized: Omit<TaxiWednesdayChecklist, 'updatedBy' | 'updatedAt'> = {};
  let count = 0;
  for (const key of WEDNESDAY_CHECKLIST_KEYS) {
    const val = rec[key];
    if (val === undefined || val === null || val === '') continue;
    if (val !== 'ok' && val !== 'issue') return 'invalid';
    normalized[key] = val as TaxiChecklistItemStatus;
    count += 1;
  }
  return count > 0 ? normalized : null;
}

export function isApprovedTaxiExpense(expense: TaxiExpense): boolean {
  return expense.status !== 'pending' && expense.status !== 'rejected';
}

export function parseTaxiExpensePaymentSource(
  raw: unknown
): TaxiExpensePaymentSource | 'invalid' {
  if (raw === undefined || raw === null || raw === '') return 'owner';
  if (raw === 'owner' || raw === 'petty_cash') return raw;
  return 'invalid';
}

export interface PettyCashSummary {
  balance: number;
  totalTopups: number;
  totalWithdrawals: number;
  totalAdjustments: number;
  totalSpent: number;
  lowBalance: boolean;
  negative: boolean;
}

export function calculatePettyCashSummary(
  entries: TaxiPettyCashEntry[],
  expenses: TaxiExpense[],
  lowThreshold = DEFAULT_TAXI_PETTY_CASH_LOW_THRESHOLD
): PettyCashSummary {
  let totalTopups = 0;
  let totalWithdrawals = 0;
  let totalAdjustments = 0;

  for (const entry of entries) {
    const amt = Number(entry.amount) || 0;
    if (entry.type === 'topup') {
      totalTopups = roundCurrency(totalTopups + Math.max(0, amt));
    } else if (entry.type === 'withdrawal') {
      totalWithdrawals = roundCurrency(totalWithdrawals + Math.max(0, amt));
    } else if (entry.type === 'adjustment') {
      totalAdjustments = roundCurrency(totalAdjustments + amt);
    }
  }

  let totalSpent = 0;
  for (const expense of expenses) {
    if (!isApprovedTaxiExpense(expense)) continue;
    if (expense.paymentSource !== 'petty_cash') continue;
    totalSpent = roundCurrency(totalSpent + Math.max(0, expense.amount || 0));
  }

  const balance = roundCurrency(
    totalTopups - totalWithdrawals + totalAdjustments - totalSpent
  );
  const negative = balance < 0;
  const lowBalance = !negative && balance <= lowThreshold;

  return {
    balance,
    totalTopups,
    totalWithdrawals,
    totalAdjustments,
    totalSpent,
    lowBalance,
    negative,
  };
}

export function resolveScopedDriver(
  drivers: TaxiDriver[],
  driverRef?: string | null
): TaxiDriver | null {
  if (!driverRef || !driverRef.trim()) return null;
  const needle = driverRef.trim().toLowerCase();
  return (
    drivers.find((d) => d.id.toLowerCase() === needle) ??
    drivers.find((d) => d.name.trim().toLowerCase() === needle) ??
    null
  );
}

export function calculateExpenseSummary(
  expenses: TaxiExpense[],
  monthPrefix: string
): ExpenseSummary {
  let monthExpenses = 0;
  let monthCount = 0;
  let totalExpenses = 0;
  let totalCount = 0;

  for (const expense of expenses) {
    if (!isApprovedTaxiExpense(expense)) continue;
    const amount = Math.max(0, expense.amount || 0);
    totalExpenses = roundCurrency(totalExpenses + amount);
    totalCount += 1;
    if (expense.date.startsWith(monthPrefix)) {
      monthExpenses = roundCurrency(monthExpenses + amount);
      monthCount += 1;
    }
  }

  return { monthExpenses, monthCount, totalExpenses, totalCount };
}

export interface PublicTaxiServiceReminders {
  pmsIntervalKm: number;
  lastPmsOdometer: number | null;
  ltoExpiry: string | null;
  franchiseExpiry: string | null;
  insuranceExpiry: string | null;
}

export interface PublicTaxiState {
  drivers: TaxiDriver[];
  days: TaxiDayEntry[];
  expenses: TaxiExpense[];
  reminders?: PublicTaxiServiceReminders;
  scopedDriverId?: string | null;
}

export function buildPublicTaxiState(
  drivers: TaxiDriver[],
  days: TaxiDayEntry[],
  allExpenses: TaxiExpense[] = [],
  viewerUsername: string | null = null,
  settings: TaxiSettings | null = null,
  scopedDriverRef: string | null = null
): PublicTaxiState {
  const scopedDriver = resolveScopedDriver(drivers, scopedDriverRef);
  const scopedDriverId = scopedDriver?.id ?? null;
  const visibleDrivers = scopedDriver ? [scopedDriver] : drivers;

  const publicDays: TaxiDayEntry[] = [];

  for (const entry of days) {
    if (isWednesdayIso(entry.date)) {
      const wednesdayNotes = entry.wednesdayNotes ?? [];
      const wednesdayChecklist = hasWednesdayChecklistItems(entry.wednesdayChecklist)
        ? entry.wednesdayChecklist ?? null
        : null;
      const odometerReading =
        typeof entry.odometerReading === 'number' && Number.isFinite(entry.odometerReading)
          ? entry.odometerReading
          : null;
      if (
        wednesdayNotes.length > 0 ||
        Boolean(entry.note) ||
        odometerReading !== null ||
        wednesdayChecklist !== null
      ) {
        publicDays.push({
          date: entry.date,
          driverId: null,
          driverName: null,
          boundary: 0,
          expectedBoundary: 0,
          shortSettled: false,
          cashbond: 0,
          note: entry.note || '',
          wednesdayNotes,
          wednesdayChecklist,
          odometerReading,
          updatedAt: entry.updatedAt,
        });
      }
      continue;
    }

    if (entry.driverId && (!scopedDriverId || entry.driverId === scopedDriverId)) {
      publicDays.push({
        date: entry.date,
        driverId: entry.driverId,
        driverName: entry.driverName,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: entry.cashbond,
        note: '',
        wednesdayNotes: [],
        updatedAt: entry.updatedAt,
      });
    }
  }

  let viewerExpenses: TaxiExpense[] = [];
  if (viewerUsername) {
    const owned = allExpenses.filter((expense) => expense.submittedBy === viewerUsername);
    const pending = owned.filter((expense) => expense.status === 'pending');
    const recentDecisions = owned
      .filter((expense) => expense.status === 'approved' || expense.status === 'rejected')
      .sort((a, b) =>
        (b.reviewedAt || b.approvedAt || b.createdAt).localeCompare(
          a.reviewedAt || a.approvedAt || a.createdAt
        )
      )
      .slice(0, 10);
    viewerExpenses = [...pending, ...recentDecisions];
  }

  const reminders: PublicTaxiServiceReminders | undefined = settings
    ? {
        pmsIntervalKm: settings.pmsIntervalKm,
        lastPmsOdometer: settings.lastPmsOdometer,
        ltoExpiry: settings.ltoExpiry,
        franchiseExpiry: settings.franchiseExpiry,
        insuranceExpiry: settings.insuranceExpiry,
      }
    : undefined;

  return {
    drivers: visibleDrivers,
    days: publicDays,
    expenses: viewerExpenses,
    ...(reminders ? { reminders } : {}),
    ...(scopedDriverId ? { scopedDriverId } : {}),
  };
}
