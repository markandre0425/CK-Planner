import { TaxiDayEntry, TaxiDriver, TaxiDriverColor, TaxiExpense } from './types.js';

export const DEFAULT_TAXI_BOUNDARY = 1700;
export const DEFAULT_TAXI_CASHBOND = 100;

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

export function calculateExpenseSummary(
  expenses: TaxiExpense[],
  monthPrefix: string
): ExpenseSummary {
  let monthExpenses = 0;
  let monthCount = 0;
  let totalExpenses = 0;
  let totalCount = 0;

  for (const expense of expenses) {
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

export interface PublicTaxiState {
  drivers: TaxiDriver[];
  days: TaxiDayEntry[];
}

export function buildPublicTaxiState(
  drivers: TaxiDriver[],
  days: TaxiDayEntry[]
): PublicTaxiState {
  const publicDays: TaxiDayEntry[] = [];

  for (const entry of days) {
    if (isWednesdayIso(entry.date)) {
      const wednesdayNotes = entry.wednesdayNotes ?? [];
      const odometerReading =
        typeof entry.odometerReading === 'number' && Number.isFinite(entry.odometerReading)
          ? entry.odometerReading
          : null;
      if (wednesdayNotes.length > 0 || Boolean(entry.note) || odometerReading !== null) {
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
          odometerReading,
          updatedAt: entry.updatedAt,
        });
      }
      continue;
    }

    if (entry.driverId) {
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

  return { drivers, days: publicDays };
}
