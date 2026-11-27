import assert from 'node:assert/strict';
import { checkBookingConflict } from './conflictEngine.js';
import {
  createSessionToken,
  parseCookie,
  verifyCredentials,
  verifySessionToken,
} from './auth.js';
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
  SESSION_SECRET: process.env.SESSION_SECRET,
};
process.env.ADMIN_USERNAME = 'ckadmin';
process.env.ADMIN_PASSWORD = 'super-secret-password';
process.env.SESSION_SECRET = 'test-secret-key';

try {
  assert.equal(verifyCredentials('ckadmin', 'super-secret-password'), true);
  assert.equal(verifyCredentials('ckadmin', 'wrong-password'), false);
  assert.equal(verifyCredentials('other', 'super-secret-password'), false);

  const token = createSessionToken('ckadmin', process.env.SESSION_SECRET);
  const validPayload = verifySessionToken(token, process.env.SESSION_SECRET);
  assert.ok(validPayload, 'Valid token should verify');
  assert.equal(validPayload.u, 'ckadmin');

  const [payloadPart, sigPart] = token.split('.');
  assert.equal(verifySessionToken(`${payloadPart}x.${sigPart}`, process.env.SESSION_SECRET), null);
  assert.equal(verifySessionToken(`${payloadPart}.${sigPart}x`, process.env.SESSION_SECRET), null);
  assert.equal(verifySessionToken(token, 'wrong-secret'), null);

  const expiredToken = createSessionToken('ckadmin', process.env.SESSION_SECRET, -1000);
  assert.equal(verifySessionToken(expiredToken, process.env.SESSION_SECRET), null);

  const cookieHeader = `other=123; ck_session=${encodeURIComponent(token)}; theme=dark`;
  assert.equal(parseCookie(cookieHeader, 'ck_session'), token);
  assert.equal(parseCookie(cookieHeader, 'missing'), undefined);
} finally {
  process.env.ADMIN_USERNAME = prevEnv.ADMIN_USERNAME;
  process.env.ADMIN_PASSWORD = prevEnv.ADMIN_PASSWORD;
  process.env.SESSION_SECRET = prevEnv.SESSION_SECRET;
}

console.log('--- All Conflict & Auth Assertions Passed ---');
