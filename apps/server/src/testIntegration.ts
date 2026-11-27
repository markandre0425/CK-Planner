import { checkBookingConflict } from './conflictEngine.js';
import { Booking } from './types.js';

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

console.log('--- Running CK-Planner Validation Engine Verification ---');

// Case 1: Same day turnover check (checkout 11 AM, check-in 2 PM on 2026-12-08)
const adjacentTurnoverResult = checkBookingConflict(
  '2026-12-08',
  '2026-12-10',
  mockBookings
);
console.log(
  'Case 1: Same-day turnover (Dec 08 checkout -> Dec 08 check-in):',
  adjacentTurnoverResult.hasConflict === false ? 'PASS (Allowed)' : 'FAIL'
);

// Case 2: Exact overlap
const exactOverlapResult = checkBookingConflict(
  '2026-12-05',
  '2026-12-08',
  mockBookings
);
console.log(
  'Case 2: Exact overlap (Dec 05 to Dec 08):',
  exactOverlapResult.hasConflict === true ? 'PASS (Blocked)' : 'FAIL'
);

// Case 3: Partial overlap (clashes on Dec 07)
const partialOverlapResult = checkBookingConflict(
  '2026-12-07',
  '2026-12-11',
  mockBookings
);
console.log(
  'Case 3: Partial overlap (Dec 07 to Dec 11):',
  partialOverlapResult.hasConflict === true ? 'PASS (Blocked)' : 'FAIL'
);

// Case 4: Reverse / invalid date order
const invalidDateOrderResult = checkBookingConflict(
  '2026-12-12',
  '2026-12-10',
  mockBookings
);
console.log(
  'Case 4: Invalid date order (Check-out before Check-in):',
  invalidDateOrderResult.hasConflict === true ? 'PASS (Blocked)' : 'FAIL'
);

// Case 5: Fully vacant dates (Dec 20 to Dec 23)
const vacantDatesResult = checkBookingConflict(
  '2026-12-20',
  '2026-12-23',
  mockBookings
);
console.log(
  'Case 5: Vacant dates (Dec 20 to Dec 23):',
  vacantDatesResult.hasConflict === false ? 'PASS (Allowed)' : 'FAIL'
);

console.log('--- All Verification Cases Completed ---');
