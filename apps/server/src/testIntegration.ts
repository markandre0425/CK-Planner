import assert from 'node:assert/strict';
import { checkBookingConflict } from './conflictEngine.js';
import {
  authenticateCredentials,
  createSessionToken,
  parseCookie,
  verifyCredentials,
  verifySessionToken,
} from './auth.js';
import { Booking, TaxiDayEntry, TaxiDriver, TaxiExpense } from './types.js';
import {
  buildPublicTaxiState,
  calculateBoundarySummary,
  calculateDriverCashbond,
  calculateExpenseSummary,
  DEFAULT_TAXI_BOUNDARY,
  getDayBoundaryShort,
  isValidIsoDate,
  isWednesdayIso,
  parseDefaultBoundary,
  parseTaxiDriverColor,
} from './taxiUtils.js';

const mockBookings: Booking[] = [
  {
    id: 'test-1',
    who: 'Juan Dela Cruz (0918-111-2222)',
    where: 'Airbnb',
    when: '2026-12-05',
    untilWhen: '2026-12-08',
    status: 'confirmed',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

console.log('--- Running CK-Planner Verification ---');

// Conflict engine checks
const adjacentTurnoverResult = checkBookingConflict('2026-12-08', '2026-12-10', mockBookings);
assert.equal(adjacentTurnoverResult.hasConflict, false, 'Same-day turnover should be allowed');

const exactOverlapResult = checkBookingConflict('2026-12-05', '2026-12-08', mockBookings);
assert.equal(exactOverlapResult.hasConflict, true, 'Exact overlap should be blocked');

const partialOverlapResult = checkBookingConflict('2026-12-07', '2026-12-11', mockBookings);
assert.equal(partialOverlapResult.hasConflict, true, 'Partial overlap should be blocked');

const invalidDateOrderResult = checkBookingConflict('2026-12-12', '2026-12-10', mockBookings);
assert.equal(invalidDateOrderResult.hasConflict, true, 'Invalid date order should be blocked');

const vacantDatesResult = checkBookingConflict('2026-12-20', '2026-12-23', mockBookings);
assert.equal(vacantDatesResult.hasConflict, false, 'Vacant dates should be allowed');

// Auth checks
const prevEnv = {
  ADMIN_USERNAME: process.env.ADMIN_USERNAME,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  VIEWER_USERNAME: process.env.VIEWER_USERNAME,
  VIEWER_PASSWORD: process.env.VIEWER_PASSWORD,
  SESSION_SECRET: process.env.SESSION_SECRET,
};
process.env.ADMIN_USERNAME = 'ckadmin';
process.env.ADMIN_PASSWORD = 'super-secret-password';
delete process.env.VIEWER_USERNAME;
delete process.env.VIEWER_PASSWORD;
process.env.SESSION_SECRET = 'test-secret-key';

try {
  assert.equal(verifyCredentials('ckadmin', 'super-secret-password'), true);
  assert.equal(verifyCredentials('ckadmin', 'wrong-password'), false);
  assert.equal(verifyCredentials('other', 'super-secret-password'), false);
  assert.equal(authenticateCredentials('ckadmin', 'super-secret-password'), 'admin');
  assert.equal(authenticateCredentials('staff', 'staff-pass'), null);

  process.env.VIEWER_USERNAME = 'staff';
  process.env.VIEWER_PASSWORD = 'staff-secret-password';
  assert.equal(authenticateCredentials('staff', 'staff-secret-password'), 'viewer');
  assert.equal(authenticateCredentials('staff', 'wrong-password'), null);
  assert.equal(verifyCredentials('staff', 'staff-secret-password'), false);

  const token = createSessionToken('ckadmin', process.env.SESSION_SECRET);
  const validPayload = verifySessionToken(token, process.env.SESSION_SECRET);
  assert.ok(validPayload, 'Valid token should verify');
  assert.equal(validPayload.u, 'ckadmin');
  assert.equal(validPayload.r, 'admin');

  const viewerToken = createSessionToken('staff', process.env.SESSION_SECRET, 'viewer');
  const viewerPayload = verifySessionToken(viewerToken, process.env.SESSION_SECRET);
  assert.ok(viewerPayload, 'Valid viewer token should verify');
  assert.equal(viewerPayload.u, 'staff');
  assert.equal(viewerPayload.r, 'viewer');

  const [payloadPart, sigPart] = token.split('.');
  assert.equal(verifySessionToken(`${payloadPart}x.${sigPart}`, process.env.SESSION_SECRET), null);
  assert.equal(verifySessionToken(`${payloadPart}.${sigPart}x`, process.env.SESSION_SECRET), null);
  assert.equal(verifySessionToken(token, 'wrong-secret'), null);

  const expiredToken = createSessionToken('ckadmin', process.env.SESSION_SECRET, 'admin', -1000);
  assert.equal(verifySessionToken(expiredToken, process.env.SESSION_SECRET), null);

  const cookieHeader = `other=123; ck_session=${encodeURIComponent(token)}; theme=dark`;
  assert.equal(parseCookie(cookieHeader, 'ck_session'), token);
  assert.equal(parseCookie(cookieHeader, 'missing'), undefined);
} finally {
  process.env.ADMIN_USERNAME = prevEnv.ADMIN_USERNAME;
  process.env.ADMIN_PASSWORD = prevEnv.ADMIN_PASSWORD;
  if (prevEnv.VIEWER_USERNAME === undefined) {
    delete process.env.VIEWER_USERNAME;
  } else {
    process.env.VIEWER_USERNAME = prevEnv.VIEWER_USERNAME;
  }
  if (prevEnv.VIEWER_PASSWORD === undefined) {
    delete process.env.VIEWER_PASSWORD;
  } else {
    process.env.VIEWER_PASSWORD = prevEnv.VIEWER_PASSWORD;
  }
  process.env.SESSION_SECRET = prevEnv.SESSION_SECRET;
}

// Taxi date, Wednesday blocking, cashbond & boundary assertions
assert.equal(isValidIsoDate('2026-12-02'), true);
assert.equal(isValidIsoDate('2026-02-30'), false, 'Impossible calendar date should fail');
assert.equal(isValidIsoDate('12-02-2026'), false, 'Non-ISO format should fail');

assert.equal(isWednesdayIso('2026-12-02'), true, 'Dec 2, 2026 is a Wednesday');
assert.equal(isWednesdayIso('2026-12-30'), true, 'Dec 30, 2026 is a Wednesday');
assert.equal(isWednesdayIso('2026-12-01'), false, 'Dec 1, 2026 is Tuesday');
assert.equal(isWednesdayIso('2026-12-03'), false, 'Dec 3, 2026 is Thursday');

const testDriver: TaxiDriver = {
  id: 'drv-1',
  name: 'Juan Dela Cruz',
  initialCashbond: 500,
  deductions: [
    {
      id: 'ded-1',
      date: '2026-12-05',
      amount: 150,
      reason: 'Headlight bulb replacement',
      createdAt: '2026-12-05T10:00:00.000Z',
    },
  ],
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
};

const testDays: TaxiDayEntry[] = [
  { date: '2026-11-30', driverId: 'drv-1', driverName: 'Juan Dela Cruz', boundary: 1200, cashbond: 100, note: '', updatedAt: '' },
  { date: '2026-12-01', driverId: 'drv-1', driverName: 'Juan Dela Cruz', boundary: 1000, cashbond: 100, note: '', updatedAt: '' },
  // Defensive Wednesday entry should be ignored by cashbond/boundary calculations
  { date: '2026-12-02', driverId: 'drv-1', driverName: 'Juan Dela Cruz', boundary: 999, cashbond: 100, note: 'Coding', updatedAt: '' },
  { date: '2026-12-03', driverId: 'drv-1', driverName: 'Juan Dela Cruz', boundary: 1100, cashbond: 100, note: '', updatedAt: '' },
  { date: '2026-12-04', driverId: 'drv-2', driverName: 'Pedro Reyes', boundary: 900, cashbond: 100, note: '', updatedAt: '' },
];

const cashbondSummary = calculateDriverCashbond(testDriver, testDays);
assert.equal(cashbondSummary.daysDriven, 3);
assert.equal(cashbondSummary.earned, 300);
assert.equal(cashbondSummary.deducted, 150);
assert.equal(cashbondSummary.refunded, 0);
assert.equal(cashbondSummary.balance, 650);
assert.equal(cashbondSummary.unsettledShort, 0);
assert.equal(cashbondSummary.capReached, false);

// Boundary short, cap, refund & expense assertions
const cappedDriverWithRefund: TaxiDriver = {
  ...testDriver,
  cashbondCap: 500,
  deductions: [
    ...testDriver.deductions,
    {
      id: 'ref-1',
      date: '2026-12-06',
      amount: 150,
      reason: 'Partial refund',
      type: 'refund',
      createdAt: '2026-12-06T10:00:00.000Z',
    },
  ],
};
const shortDays: TaxiDayEntry[] = [
  ...testDays,
  {
    date: '2026-12-07',
    driverId: 'drv-1',
    driverName: 'Juan Dela Cruz',
    boundary: 1200,
    expectedBoundary: 1700,
    shortSettled: false,
    cashbond: 100,
    note: 'Half day',
    updatedAt: '',
  },
  {
    date: '2026-12-08',
    driverId: 'drv-1',
    driverName: 'Juan Dela Cruz',
    boundary: 1300,
    expectedBoundary: 1700,
    shortSettled: true,
    cashbond: 0,
    note: 'Paid cash',
    updatedAt: '',
  },
];
assert.equal(getDayBoundaryShort(shortDays[5]), 500);
assert.equal(getDayBoundaryShort(shortDays[6]), 0);
const cappedSummary = calculateDriverCashbond(cappedDriverWithRefund, shortDays);
assert.equal(cappedSummary.deducted, 150);
assert.equal(cappedSummary.refunded, 150);
assert.equal(cappedSummary.balance, 600);
assert.equal(cappedSummary.capReached, true);
assert.equal(cappedSummary.unsettledShort, 500);

const testExpenses: TaxiExpense[] = [
  { id: 'e1', date: '2026-12-02', category: 'Oil & Fluids', amount: 850, description: 'Oil change', createdAt: '' },
  { id: 'e2', date: '2026-12-09', category: 'Tires & Brakes', amount: 1200, description: 'Brake pads', createdAt: '' },
  { id: 'e3', date: '2026-11-25', category: 'Maintenance', amount: 500, description: 'Wiper blade', createdAt: '' },
];
const expSummary = calculateExpenseSummary(testExpenses, '2026-12');
assert.equal(expSummary.monthExpenses, 2050);
assert.equal(expSummary.monthCount, 2);
assert.equal(expSummary.totalExpenses, 2550);
assert.equal(expSummary.totalCount, 3);

const decAllBoundary = calculateBoundarySummary(testDays, '2026-12');
assert.equal(decAllBoundary.monthIncome, 3000);
assert.equal(decAllBoundary.monthLoggedDays, 3);
assert.equal(decAllBoundary.totalIncome, 4200);
assert.equal(decAllBoundary.totalLoggedDays, 4);
assert.equal(decAllBoundary.avgDailyIncome, 1050);

const decDriverOneBoundary = calculateBoundarySummary(testDays, '2026-12', 'drv-1');
assert.equal(decDriverOneBoundary.monthIncome, 2100);
assert.equal(decDriverOneBoundary.monthLoggedDays, 2);
assert.equal(decDriverOneBoundary.totalIncome, 3300);
assert.equal(decDriverOneBoundary.totalLoggedDays, 3);
assert.equal(decDriverOneBoundary.avgDailyIncome, 1100);

assert.equal(DEFAULT_TAXI_BOUNDARY, 1700);
assert.equal(parseDefaultBoundary(1800), 1800);
assert.equal(parseDefaultBoundary(0), 0);
assert.equal(parseDefaultBoundary(1650.556), 1650.56);
assert.equal(parseDefaultBoundary(-100), 'invalid');
assert.equal(parseDefaultBoundary(''), 'invalid');
assert.equal(parseDefaultBoundary('abc'), 'invalid');

const publicProjection = buildPublicTaxiState([cappedDriverWithRefund], [
  ...shortDays,
  {
    date: '2026-12-09', // Wednesday with staff & admin notes
    driverId: null,
    driverName: null,
    boundary: 0,
    cashbond: 0,
    note: 'Oil change reminder',
    wednesdayNotes: [
      {
        id: 'wnote-1',
        driverId: 'drv-1',
        driverName: 'Juan Dela Cruz',
        text: 'Front tire alignment check',
        createdAt: '2026-12-09T02:00:00.000Z',
      },
    ],
    updatedAt: '',
  },
  {
    date: '2026-12-10', // Unassigned non-Wednesday (must remain excluded)
    driverId: null,
    driverName: null,
    boundary: 999,
    cashbond: 0,
    note: 'Private note',
    updatedAt: '',
  },
  {
    date: '2026-12-16', // Empty Wednesday (must remain excluded)
    driverId: null,
    driverName: null,
    boundary: 0,
    cashbond: 0,
    note: '',
    updatedAt: '',
  },
]);
assert.equal(publicProjection.drivers.length, 1);
assert.equal(publicProjection.drivers[0].deductions.length, 2);
// ShortDays had 1 Wednesday with legacy note ('Coding') + 4 assigned + 2 short entries, plus Dec 9 Wednesday = 8 entries
assert.equal(publicProjection.days.length, 8);
const dec2Public = publicProjection.days.find((entry) => entry.date === '2026-12-02');
assert.ok(dec2Public);
assert.equal(dec2Public.driverId, null);
assert.equal(dec2Public.cashbond, 0);
assert.equal(dec2Public.note, 'Coding');
const dec7Public = publicProjection.days.find((entry) => entry.date === '2026-12-07');
assert.ok(dec7Public);
assert.equal(dec7Public.driverName, 'Juan Dela Cruz');
assert.equal(dec7Public.cashbond, 100);
assert.equal(dec7Public.boundary, 0);
assert.equal(dec7Public.expectedBoundary, 0);
assert.equal(dec7Public.shortSettled, false);
assert.equal(dec7Public.note, '');
const dec9Public = publicProjection.days.find((entry) => entry.date === '2026-12-09');
assert.ok(dec9Public);
assert.equal(dec9Public.wednesdayNotes?.length, 1);
assert.equal(dec9Public.wednesdayNotes?.[0].driverId, 'drv-1');
assert.equal(dec9Public.note, 'Oil change reminder');
assert.equal(
  publicProjection.days.some((entry) => entry.date === '2026-12-10' || entry.date === '2026-12-16'),
  false
);

assert.equal(parseTaxiDriverColor('sky'), 'sky');
assert.equal(parseTaxiDriverColor(' Orange '), 'orange');
assert.equal(parseTaxiDriverColor('rose'), 'invalid');
assert.equal(parseTaxiDriverColor(''), 'invalid');
assert.equal(parseTaxiDriverColor(null), 'invalid');
assert.equal(parseTaxiDriverColor(123), 'invalid');

console.log('--- All Conflict, Auth & Taxi Assertions Passed ---');
