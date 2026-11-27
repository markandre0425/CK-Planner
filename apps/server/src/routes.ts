import { Router, Request, Response } from 'express';
import crypto from 'node:crypto';
import { Booking, BookingPlatform, CreateBookingInput, UpdateBookingInput } from './types.js';
import { getAllBookings, saveBookings } from './db.js';
import { checkBookingConflict } from './conflictEngine.js';

const router = Router();

const VALID_PLATFORMS: BookingPlatform[] = [
  'Facebook',
  'Airbnb',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

// GET /api/platforms
router.get('/platforms', (_req: Request, res: Response) => {
  res.json({ platforms: VALID_PLATFORMS });
});

// GET /api/check-availability?when=YYYY-MM-DD&untilWhen=YYYY-MM-DD&excludeId=xxx
router.get('/check-availability', (req: Request, res: Response): void => {
  const { when, untilWhen, excludeId } = req.query;

  if (typeof when !== 'string' || typeof untilWhen !== 'string') {
    res.status(400).json({ error: 'Missing when or untilWhen query parameters.' });
    return;
  }

  const bookings = getAllBookings();
  const conflict = checkBookingConflict(
    when,
    untilWhen,
    bookings,
    typeof excludeId === 'string' ? excludeId : undefined
  );

  res.json({
    available: !conflict.hasConflict,
    conflict: conflict.hasConflict ? conflict : null,
  });
});

// GET /api/bookings
router.get('/bookings', (_req: Request, res: Response) => {
  const bookings = getAllBookings();
  // Sort chronologically by check-in date
  bookings.sort((a, b) => a.when.localeCompare(b.when));
  res.json({ bookings });
});

// POST /api/bookings
router.post('/bookings', (req: Request, res: Response): void => {
  const body = req.body as CreateBookingInput;

  if (!body.who || !body.where || !body.when || !body.untilWhen) {
    res.status(400).json({
      error: 'Validation failed. Fields "who", "where", "when", and "untilWhen" are required.',
    });
    return;
  }

  if (!VALID_PLATFORMS.includes(body.where)) {
    res.status(400).json({
      error: `Invalid platform. Allowed values: ${VALID_PLATFORMS.join(', ')}`,
    });
    return;
  }

  const bookings = getAllBookings();
  const conflictResult = checkBookingConflict(body.when, body.untilWhen, bookings);

  if (conflictResult.hasConflict) {
    res.status(409).json({
      error: 'Booking Conflict Detected',
      message: conflictResult.reason,
      conflictingBooking: conflictResult.conflictingBooking,
    });
    return;
  }

  const now = new Date().toISOString();
  const newBooking: Booking = {
    id: `bk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    who: body.who.trim(),
    where: body.where,
    when: body.when.trim(),
    untilWhen: body.untilWhen.trim(),
    status: body.status || 'confirmed',
    notes: body.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  bookings.push(newBooking);
  saveBookings(bookings);

  res.status(201).json({
    success: true,
    booking: newBooking,
  });
});

// PATCH /api/bookings/:id
router.patch('/bookings/:id', (req: Request, res: Response): void => {
  const id = req.params.id as string;
  const updates = req.body as UpdateBookingInput;

  const bookings = getAllBookings();
  const index = bookings.findIndex((b) => b.id === id);

  if (index === -1) {
    res.status(404).json({ error: `Booking with ID "${id}" not found.` });
    return;
  }

  const current = bookings[index];
  const targetWhen = updates.when ?? current.when;
  const targetUntilWhen = updates.untilWhen ?? current.untilWhen;

  // Run conflict check if date changed or uncancelled
  const statusChanged = updates.status && updates.status !== current.status;
  const datesChanged = updates.when !== undefined || updates.untilWhen !== undefined;

  if (
    (datesChanged || (statusChanged && updates.status !== 'cancelled')) &&
    updates.status !== 'cancelled'
  ) {
    const conflictResult = checkBookingConflict(targetWhen, targetUntilWhen, bookings, id);
    if (conflictResult.hasConflict) {
      res.status(409).json({
        error: 'Booking Conflict Detected',
        message: conflictResult.reason,
        conflictingBooking: conflictResult.conflictingBooking,
      });
      return;
    }
  }

  if (updates.where && !VALID_PLATFORMS.includes(updates.where)) {
    res.status(400).json({
      error: `Invalid platform. Allowed values: ${VALID_PLATFORMS.join(', ')}`,
    });
    return;
  }

  const updatedBooking: Booking = {
    ...current,
    ...updates,
    when: targetWhen,
    untilWhen: targetUntilWhen,
    updatedAt: new Date().toISOString(),
  };

  bookings[index] = updatedBooking;
  saveBookings(bookings);

  res.json({
    success: true,
    booking: updatedBooking,
  });
});

// DELETE /api/bookings/:id
router.delete('/bookings/:id', (req: Request, res: Response): void => {
  const id = req.params.id as string;
  const bookings = getAllBookings();
  const filtered = bookings.filter((b) => b.id !== id);

  if (filtered.length === bookings.length) {
    res.status(404).json({ error: `Booking with ID "${id}" not found.` });
    return;
  }

  saveBookings(filtered);
  res.json({ success: true, message: `Booking ${id} deleted.` });
});

export default router;
