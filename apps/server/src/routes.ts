import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { Booking, BookingPlatform, CreateBookingInput, UpdateBookingInput } from './types.js';
import {
  getAllBookings,
  getBookingById,
  insertBooking,
  updateBooking,
  deleteBooking,
} from './db.js';
import { checkBookingConflict } from './conflictEngine.js';
import {
  clearSessionCookie,
  createSessionToken,
  getAuthConfig,
  getAuthenticatedSession,
  requireAdmin,
  setSessionCookie,
  verifyCredentials,
} from './auth.js';

const router = Router();

const VALID_PLATFORMS: BookingPlatform[] = [
  'Facebook',
  'Airbnb',
  'Agoda',
  'Booking.com',
  'Walk-in',
  'Direct',
];

// GET /api/auth/me
router.get('/auth/me', (req: Request, res: Response, next: NextFunction): void => {
  try {
    const session = getAuthenticatedSession(req);
    if (!session) {
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: session.u });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/auth/login', (req: Request, res: Response, next: NextFunction): void => {
  try {
    const { username, password } = req.body as { username?: unknown; password?: unknown };
    if (
      typeof username !== 'string' ||
      username.trim().length === 0 ||
      typeof password !== 'string' ||
      password.length === 0
    ) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const normalizedUsername = username.trim();
    if (!verifyCredentials(normalizedUsername, password)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const { sessionSecret } = getAuthConfig();
    const token = createSessionToken(normalizedUsername, sessionSecret);
    setSessionCookie(res, token);
    res.json({ authenticated: true, username: normalizedUsername });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post('/auth/logout', (_req: Request, res: Response): void => {
  clearSessionCookie(res);
  res.json({ authenticated: false });
});

router.use(requireAdmin);

// GET /api/platforms
router.get('/platforms', (_req: Request, res: Response) => {
  res.json({ platforms: VALID_PLATFORMS });
});

// GET /api/check-availability?when=YYYY-MM-DD&untilWhen=YYYY-MM-DD&excludeId=xxx
router.get('/check-availability', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { when, untilWhen, excludeId } = req.query;

    if (typeof when !== 'string' || typeof untilWhen !== 'string') {
      res.status(400).json({ error: 'Missing when or untilWhen query parameters.' });
      return;
    }

    const bookings = await getAllBookings();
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
  } catch (err) {
    next(err);
  }
});

// GET /api/bookings
router.get('/bookings', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const bookings = await getAllBookings();
    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

// POST /api/bookings
router.post('/bookings', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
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

    const bookings = await getAllBookings();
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

    await insertBooking(newBooking);

    res.status(201).json({
      success: true,
      booking: newBooking,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/bookings/:id
router.patch('/bookings/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const updates = req.body as UpdateBookingInput;

    const current = await getBookingById(id);
    if (!current) {
      res.status(404).json({ error: `Booking with ID "${id}" not found.` });
      return;
    }

    const targetWhen = updates.when ?? current.when;
    const targetUntilWhen = updates.untilWhen ?? current.untilWhen;

    // Run conflict check if date changed or uncancelled
    const statusChanged = updates.status && updates.status !== current.status;
    const datesChanged = updates.when !== undefined || updates.untilWhen !== undefined;

    if (
      (datesChanged || (statusChanged && updates.status !== 'cancelled')) &&
      updates.status !== 'cancelled'
    ) {
      const bookings = await getAllBookings();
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
      id: current.id,
      when: targetWhen,
      untilWhen: targetUntilWhen,
      updatedAt: new Date().toISOString(),
    };

    const updated = await updateBooking(updatedBooking);
    if (!updated) {
      res.status(404).json({ error: `Booking with ID "${id}" not found.` });
      return;
    }

    res.json({
      success: true,
      booking: updatedBooking,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/bookings/:id
router.delete('/bookings/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const deleted = await deleteBooking(id);

    if (!deleted) {
      res.status(404).json({ error: `Booking with ID "${id}" not found.` });
      return;
    }

    res.json({ success: true, message: `Booking ${id} deleted.` });
  } catch (err) {
    next(err);
  }
});

export default router;
