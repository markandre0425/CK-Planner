import { Booking } from './types.js';

export interface ConflictCheckResult {
  hasConflict: boolean;
  conflictingBooking?: Booking;
  reason?: string;
}

/**
 * Validates check-in/check-out order and detects overlapping reservation dates.
 * Overlap condition:
 * (newWhen < existing.untilWhen && newUntilWhen > existing.when)
 */
export function checkBookingConflict(
  when: string,
  untilWhen: string,
  existingBookings: Booking[],
  excludeId?: string
): ConflictCheckResult {
  // Validate basic chronological order
  if (!when || !untilWhen) {
    return {
      hasConflict: true,
      reason: 'Both "when" (check-in) and "untilWhen" (check-out) dates are required.',
    };
  }

  const checkIn = new Date(`${when}T00:00:00Z`);
  const checkOut = new Date(`${untilWhen}T00:00:00Z`);

  if (isNaN(checkIn.getTime()) || isNaN(checkOut.getTime())) {
    return {
      hasConflict: true,
      reason: 'Invalid date format. Use YYYY-MM-DD.',
    };
  }

  if (checkIn >= checkOut) {
    return {
      hasConflict: true,
      reason: 'Check-out date ("untilWhen") must be after check-in date ("when").',
    };
  }

  // Check overlap against non-cancelled existing bookings
  for (const existing of existingBookings) {
    if (excludeId && existing.id === excludeId) {
      continue;
    }
    if (existing.status === 'cancelled') {
      continue;
    }

    const existingCheckIn = new Date(`${existing.when}T00:00:00Z`);
    const existingCheckOut = new Date(`${existing.untilWhen}T00:00:00Z`);

    // Standard interval overlap formula:
    // (StartA < EndB) and (EndA > StartB)
    const isOverlapping = checkIn < existingCheckOut && checkOut > existingCheckIn;

    if (isOverlapping) {
      return {
        hasConflict: true,
        conflictingBooking: existing,
        reason: `Dates conflict with existing reservation for "${existing.who}" booked via ${existing.where} (${existing.when} to ${existing.untilWhen}).`,
      };
    }
  }

  return { hasConflict: false };
}
