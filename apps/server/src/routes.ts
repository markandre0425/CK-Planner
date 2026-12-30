import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import {
  Booking,
  BookingPlatform,
  CreateBookingInput,
  CreateTaxiDeductionInput,
  CreateTaxiDriverInput,
  CreateTaxiExpenseInput,
  CreateTaxiPettyCashInput,
  CreateTaxiStaffAccountInput,
  IcalFeed,
  TaxiDayEntry,
  TaxiDeduction,
  TaxiDeductionType,
  TaxiDriver,
  TaxiExpense,
  TaxiExpenseCategory,
  TaxiPettyCashEntry,
  TaxiPettyCashEntryType,
  TaxiStaffAccount,
  TaxiStaffAccountPublic,
  TaxiWednesdayNote,
  UnitArtMode,
  UpdateBookingInput,
  UpdateTaxiExpenseInput,
  UpdateTaxiSettingsInput,
  UpdateTaxiStaffAccountInput,
  UpdateUnitPreferencesInput,
  UpsertTaxiDayInput,
} from './types.js';
import {
  getAllBookings,
  getBookingById,
  insertBooking,
  updateBooking,
  deleteBooking,
  setBookingBoothPin,
  getBoothDriveRootFolderId,
  getAllTaxiDrivers,
  getTaxiDriverById,
  insertTaxiDriver,
  deleteTaxiDriver,
  updateTaxiDriverBondSettings,
  updateTaxiDriverColor,
  addTaxiDriverDeduction,
  removeTaxiDriverDeduction,
  getAllTaxiDays,
  getTaxiDayByDate,
  upsertTaxiDay,
  deleteTaxiDay,
  addTaxiWednesdayNote,
  removeTaxiWednesdayNote,
  updateTaxiWednesdayOdometer,
  updateTaxiWednesdayChecklist,
  getAllTaxiExpenses,
  insertTaxiExpense,
  updateTaxiExpense,
  deleteTaxiExpense,
  deletePendingTaxiExpenseBySubmitter,
  getAllTaxiPettyCashEntries,
  insertTaxiPettyCashEntry,
  deleteTaxiPettyCashEntry,
  getTaxiSettings,
  saveTaxiSettings,
  getUnitPreferences,
  saveUnitPreferences,
  getOrCreateUnitIcalConfig,
  addUnitIcalFeed,
  removeUnitIcalFeed,
  updateUnitIcalFeeds,
  getAllTaxiStaffAccounts,
  getTaxiStaffAccountByUsername,
  insertTaxiStaffAccount,
  updateTaxiStaffAccount,
  touchTaxiStaffAccountLogin,
  deleteTaxiStaffAccount,
  checkLoginRateLimit,
  recordLoginFailure,
  clearLoginRateLimit,
  consumeDailyAiQuota,
  DAILY_AI_QUOTA_LIMIT,
} from './db.js';
import { generateBookingsIcs, parseIcsEvents } from './icalUtils.js';
import { checkBookingConflict } from './conflictEngine.js';
import { buildBookingBoothUrl, generateNonCollidingBoothPin } from './boothUtils.js';
import { ensureBoothRootFolder, isGoogleDriveConfigured } from './googleDrive.js';
import {
  askAdminOpsAssistant,
  GeminiConfigError,
  GeminiValidationError,
  getGeminiStatus,
  OpsAssistantMessage,
  parseBookingWithGemini,
  parseVoiceEntryWithGemini,
  streamAdminOpsAssistant,
  synthesizeOpsSpeechWithGemini,
} from './geminiAi.js';
import {
  buildPublicTaxiState,
  hasWednesdayChecklistItems,
  isValidIsoDate,
  isWednesdayIso,
  parseDefaultBoundary,
  parseOptionalReceiptImage,
  parseTaxiDriverColor,
  parseTaxiExpensePaymentSource,
  parseWednesdayChecklist,
  resolveScopedDriver,
} from './taxiUtils.js';
import {
  authenticateAdminCredentials,
  authenticateUser,
  clearSessionCookie,
  createSessionToken,
  getAuthConfig,
  getAuthenticatedSession,
  hashStaffPassword,
  requireAdmin,
  requireViewer,
  resolveActiveSession,
  setSessionCookie,
  verifyStaffPassword,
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

function parseOptionalBookingMoney(raw: unknown): number | undefined | 'invalid' {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 'invalid';
  return Math.round(parsed * 100) / 100;
}

// GET /api/auth/me
router.get('/auth/me', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const session = await resolveActiveSession(req);
    if (!session) {
      if (req.headers.cookie?.includes('ck_session=')) {
        clearSessionCookie(res);
      }
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: session.u, role: session.r });
  } catch (err) {
    next(err);
  }
});

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0 && forwarded[0]) {
    return forwarded[0].split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

// POST /api/auth/login
router.post('/auth/login', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
    const loginThrottleKey = `login:${getClientIp(req)}:${normalizedUsername.toLowerCase()}`;
    const limitCheck = await checkLoginRateLimit(loginThrottleKey);
    if (limitCheck.blocked) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
      const mins = Math.max(1, Math.ceil(limitCheck.retryAfterSec / 60));
      res.status(429).json({
        error: `Too many failed login attempts for this account. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
        retryAfterSec: limitCheck.retryAfterSec,
      });
      return;
    }

    const { sessionSecret } = getAuthConfig();

    // 1. Env-var Admin always takes precedence (prevents lockout)
    if (authenticateAdminCredentials(normalizedUsername, password)) {
      await clearLoginRateLimit(loginThrottleKey);
      const token = createSessionToken(normalizedUsername, sessionSecret, 'admin');
      setSessionCookie(res, token);
      res.json({ authenticated: true, username: normalizedUsername, role: 'admin' });
      return;
    }

    // 2. MongoDB-managed staff accounts
    const dbStaff = await getTaxiStaffAccountByUsername(normalizedUsername);
    if (dbStaff) {
      if (!dbStaff.active) {
        await recordLoginFailure(loginThrottleKey);
        res.status(401).json({ error: 'This staff account is disabled. Contact admin.' });
        return;
      }
      const validPassword = await verifyStaffPassword(password, dbStaff.passwordHash);
      if (!validPassword) {
        const failState = await recordLoginFailure(loginThrottleKey);
        if (failState.blocked) {
          res.setHeader('Retry-After', String(failState.retryAfterSec));
          res.status(429).json({
            error: 'Too many failed login attempts. Please wait 15 minutes before trying again.',
            retryAfterSec: failState.retryAfterSec,
          });
          return;
        }
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      await clearLoginRateLimit(loginThrottleKey);
      await touchTaxiStaffAccountLogin(dbStaff.id, new Date().toISOString());
      const token = createSessionToken(
        dbStaff.username,
        sessionSecret,
        'viewer',
        undefined,
        dbStaff.driverId ?? undefined,
        { sid: dbStaff.id, v: dbStaff.tokenVersion }
      );
      setSessionCookie(res, token);
      res.json({ authenticated: true, username: dbStaff.username, role: 'viewer' });
      return;
    }

    // 3. Fallback to env-var STAFF_ACCOUNTS / VIEWER_USERNAME
    const authResult = authenticateUser(normalizedUsername, password);
    if (!authResult) {
      const failState = await recordLoginFailure(loginThrottleKey);
      if (failState.blocked) {
        res.setHeader('Retry-After', String(failState.retryAfterSec));
        res.status(429).json({
          error: 'Too many failed login attempts. Please wait 15 minutes before trying again.',
          retryAfterSec: failState.retryAfterSec,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    await clearLoginRateLimit(loginThrottleKey);
    const token = createSessionToken(
      normalizedUsername,
      sessionSecret,
      authResult.role,
      undefined,
      authResult.driver
    );
    setSessionCookie(res, token);
    res.json({
      authenticated: true,
      username: normalizedUsername,
      role: authResult.role,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post('/auth/logout', (_req: Request, res: Response): void => {
  clearSessionCookie(res);
  res.json({ authenticated: false });
});

// GET /api/taxi/public (viewer/staff: scoped driver cashbond, dates driven, Wednesday notes, own submissions & recent decisions, read-only PMS/renewal reminders)
router.get('/taxi/public', requireViewer, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const session = getAuthenticatedSession(req);
    const [drivers, days, expenses, settings] = await Promise.all([
      getAllTaxiDrivers(),
      getAllTaxiDays(),
      getAllTaxiExpenses(),
      getTaxiSettings(),
    ]);
    const scopedDriverRef = session?.r === 'viewer' ? session.d ?? null : null;
    res.json(
      buildPublicTaxiState(
        drivers,
        days,
        expenses,
        session?.u ?? null,
        settings,
        scopedDriverRef
      )
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/taxi/wednesday/:date/notes (accessible to both admin and staff/viewer)
router.post(
  '/taxi/wednesday/:date/notes',
  requireViewer,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const date = req.params.date as string;
      if (!isValidIsoDate(date) || !isWednesdayIso(date)) {
        res.status(400).json({ error: 'Wednesday notes can only be added on Wednesdays.' });
        return;
      }

      const body = req.body as { driverId?: unknown; text?: unknown };
      const noteText = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!noteText || noteText.length > 500) {
        res.status(400).json({ error: 'Note text is required (max 500 characters).' });
        return;
      }

      const session = getAuthenticatedSession(req);
      let effectiveDriverId =
        typeof body?.driverId === 'string' && body.driverId.trim()
          ? body.driverId.trim()
          : null;

      let authorDriverName = 'Admin';
      if (session?.r === 'viewer' && session.d) {
        const allDrivers = await getAllTaxiDrivers();
        const scopedDriver = resolveScopedDriver(allDrivers, session.d);
        if (scopedDriver) {
          effectiveDriverId = scopedDriver.id;
          authorDriverName = scopedDriver.name;
        }
      }

      if (authorDriverName === 'Admin') {
        if (effectiveDriverId) {
          const driver = await getTaxiDriverById(effectiveDriverId);
          if (!driver) {
            res.status(404).json({ error: 'Selected driver not found.' });
            return;
          }
          authorDriverName = driver.name;
        } else if (session?.r !== 'admin') {
          res.status(400).json({ error: 'Select your driver name.' });
          return;
        }
      }

      const now = new Date().toISOString();
      const wednesdayNote: TaxiWednesdayNote = {
        id: `wnote-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        driverId: effectiveDriverId,
        driverName: authorDriverName,
        text: noteText,
        createdAt: now,
      };

      const day = await addTaxiWednesdayNote(date, wednesdayNote, now);
      res.status(201).json({ success: true, day, note: wednesdayNote });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/taxi/wednesday/:date/notes/:noteId (accessible to both admin and staff/viewer)
router.delete(
  '/taxi/wednesday/:date/notes/:noteId',
  requireViewer,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const date = req.params.date as string;
      const noteId = req.params.noteId as string;
      if (!isValidIsoDate(date) || !isWednesdayIso(date)) {
        res.status(400).json({ error: 'Wednesday notes can only be removed on Wednesdays.' });
        return;
      }

      const deleteOutcome = await removeTaxiWednesdayNote(
        date,
        noteId,
        new Date().toISOString()
      );
      if (!deleteOutcome.found) {
        res.status(404).json({ error: 'Wednesday note not found.' });
        return;
      }
      res.json({ success: true, day: deleteOutcome.day });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/taxi/wednesday/:date/odometer (accessible to both admin and staff/viewer)
router.patch(
  '/taxi/wednesday/:date/odometer',
  requireViewer,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const date = req.params.date as string;
      if (!isValidIsoDate(date) || !isWednesdayIso(date)) {
        res.status(400).json({ error: 'Odometer readings can only be logged on Wednesday coding days.' });
        return;
      }

      const rawReading = (req.body as { odometerReading?: unknown })?.odometerReading;
      let parsedReading: number | null;
      if (rawReading === null || rawReading === undefined || rawReading === '') {
        parsedReading = null;
      } else {
        const numericReading = Number(rawReading);
        if (!Number.isFinite(numericReading) || numericReading < 0 || numericReading > 9999999) {
          res.status(400).json({ error: 'Enter a valid odometer reading in km (0 or greater).' });
          return;
        }
        parsedReading = Math.round(numericReading);
      }

      const updatedDay = await updateTaxiWednesdayOdometer(
        date,
        parsedReading,
        new Date().toISOString()
      );
      res.json({ success: true, day: updatedDay });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/taxi/wednesday/:date/checklist (accessible to both admin and staff/viewer)
router.patch(
  '/taxi/wednesday/:date/checklist',
  requireViewer,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const date = req.params.date as string;
      if (!isValidIsoDate(date) || !isWednesdayIso(date)) {
        res.status(400).json({ error: 'Inspection checklists can only be logged on Wednesday coding days.' });
        return;
      }

      const rawChecklist = (req.body as { checklist?: unknown })?.checklist;
      const parsed = parseWednesdayChecklist(rawChecklist);
      if (parsed === 'invalid') {
        res.status(400).json({ error: 'Invalid checklist values. Use "ok" or "issue".' });
        return;
      }

      const session = getAuthenticatedSession(req);
      let updatedBy = session?.r === 'admin' ? 'Admin' : session?.u || 'Staff';
      if (session?.r === 'viewer' && session.d) {
        const allDrivers = await getAllTaxiDrivers();
        const scopedDriver = resolveScopedDriver(allDrivers, session.d);
        if (scopedDriver) {
          updatedBy = scopedDriver.name;
        }
      }

      const now = new Date().toISOString();
      const checklistPayload = parsed ? { ...parsed, updatedBy, updatedAt: now } : null;
      const updatedDay = await updateTaxiWednesdayChecklist(date, checklistPayload, now);
      res.json({ success: true, day: updatedDay });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/taxi/drivers/:id/color (staff can choose once when unset; admin can change anytime)
router.patch(
  '/taxi/drivers/:id/color',
  requireViewer,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const driverId = req.params.id as string;
      const parsedColor = parseTaxiDriverColor((req.body as { color?: unknown })?.color);
      if (parsedColor === 'invalid') {
        res.status(400).json({ error: 'Invalid driver color selected.' });
        return;
      }

      const session = getAuthenticatedSession(req);
      const isAdminSession = session?.r === 'admin';
      if (!isAdminSession && session?.d) {
        const allDrivers = await getAllTaxiDrivers();
        const scopedDriver = resolveScopedDriver(allDrivers, session.d);
        if (scopedDriver && scopedDriver.id !== driverId) {
          res.status(403).json({ error: 'You can only choose a color for your own driver profile.' });
          return;
        }
      }
      const colorOutcome = await updateTaxiDriverColor(
        driverId,
        parsedColor,
        isAdminSession,
        new Date().toISOString()
      );

      if (colorOutcome.status === 'not_found') {
        res.status(404).json({ error: 'Driver not found.' });
        return;
      }
      if (colorOutcome.status === 'locked') {
        res.status(403).json({
          error: 'Color is already chosen for this driver. Only an admin can change it.',
        });
        return;
      }

      res.json({ success: true, driver: colorOutcome.driver });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/taxi/expenses/submit (staff/viewer submits a pending maintenance or expense request)
router.post(
  '/taxi/expenses/submit',
  requireViewer,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const session = getAuthenticatedSession(req);
      if (!session) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const body = req.body as CreateTaxiExpenseInput;
      if (typeof body.date !== 'string' || !isValidIsoDate(body.date)) {
        res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
        return;
      }

      if (!VALID_EXPENSE_CATEGORIES.includes(body.category)) {
        res.status(400).json({ error: 'Select a valid category.' });
        return;
      }

      const rawAmount =
        body.amount === undefined || body.amount === null || (body.amount as unknown) === ''
          ? 0
          : Number(body.amount);
      if (!Number.isFinite(rawAmount) || rawAmount < 0) {
        res.status(400).json({ error: 'Amount must be 0 or greater.' });
        return;
      }

      const description = typeof body.description === 'string' ? body.description.trim() : '';
      if (!description || description.length > 200) {
        res.status(400).json({ error: 'Description is required (max 200 characters).' });
        return;
      }

      const parsedReceipt = parseOptionalReceiptImage(body.receiptImage);
      if (parsedReceipt === 'invalid') {
        res.status(400).json({ error: 'Receipt image must be a JPEG, PNG, or WebP under 500 KB.' });
        return;
      }

      let submittedByLabel: string | null = null;
      if (session.d) {
        const allDrivers = await getAllTaxiDrivers();
        const scopedDriver = resolveScopedDriver(allDrivers, session.d);
        submittedByLabel = scopedDriver?.name ?? session.d;
      }

      const roundedAmount = roundCurrency(rawAmount);
      const expense: TaxiExpense = {
        id: `exp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        date: body.date,
        category: body.category,
        amount: roundedAmount,
        submittedAmount: roundedAmount,
        description,
        status: 'pending',
        submittedBy: session.u,
        submittedByLabel,
        approvedAt: null,
        reviewedAt: null,
        reviewNote: null,
        receiptImage: parsedReceipt,
        createdAt: new Date().toISOString(),
      };

      await insertTaxiExpense(expense);
      res.status(201).json({ success: true, expense });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/taxi/expenses/pending/:id (staff/viewer can only cancel their own still-pending submission)
router.delete(
  '/taxi/expenses/pending/:id',
  requireViewer,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const session = getAuthenticatedSession(req);
      if (!session) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const id = req.params.id as string;
      const outcome = await deletePendingTaxiExpenseBySubmitter(id, session.u);
      if (outcome === 'not_found') {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }
      if (outcome === 'forbidden') {
        res.status(403).json({
          error: 'Only your own still-pending submissions can be cancelled.',
        });
        return;
      }
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/ical/unit-4224.ics?token=... (public token-gated iCal feed for Airbnb/Agoda/Google Calendar)
router.get('/ical/unit-4224.ics', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const providedToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const config = await getOrCreateUnitIcalConfig();

    const expectedBuf = Buffer.from(config.exportToken, 'utf8');
    const providedBuf = Buffer.from(providedToken, 'utf8');
    const tokenValid =
      providedToken.length > 0 &&
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!tokenValid) {
      res.status(401).type('text/plain').send('Unauthorized: invalid or missing iCal token.');
      return;
    }

    const bookings = await getAllBookings();
    const icsBody = generateBookingsIcs(bookings);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="ck-unit-4-224.ics"');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(icsBody);
  } catch (err) {
    next(err);
  }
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

async function enrichBookingsWithBoothAccess(
  bookings: Booking[],
  collisionPool?: Booking[]
): Promise<Booking[]> {
  const { sessionSecret } = getAuthConfig();
  const prefs = await getUnitPreferences();
  const working = bookings.map((b) => ({ ...b }));
  const pool = collisionPool ? [...collisionPool] : working;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < working.length; i++) {
    const booking = working[i];
    if (booking.status === 'cancelled') continue;
    let pin = booking.boothPin?.trim();
    if (!pin || !/^\d{4}$/.test(pin)) {
      pin = generateNonCollidingBoothPin({
        when: booking.when,
        untilWhen: booking.untilWhen,
        existingBookings: pool,
        excludeBookingId: booking.id,
        avoidPins: [prefs.lockboxPin],
      });
      booking.boothPin = pin;
      await setBookingBoothPin(booking.id, pin, nowIso).catch(() => {});
    }
    const { boothToken, boothUrl } = buildBookingBoothUrl(booking.id, pin, sessionSecret);
    booking.boothToken = boothToken;
    booking.boothUrl = boothUrl;
  }

  return working;
}

// GET /api/bookings
router.get('/bookings', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const bookings = await getAllBookings();
    const enriched = await enrichBookingsWithBoothAccess(bookings);
    res.json({ bookings: enriched });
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

    const parsedAmount = parseOptionalBookingMoney(body.amount);
    const parsedDp = parseOptionalBookingMoney(body.dp);
    if (parsedAmount === 'invalid' || parsedDp === 'invalid') {
      res.status(400).json({ error: 'Booking amount and downpayment must be 0 or greater.' });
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

    const prefs = await getUnitPreferences();
    const now = new Date().toISOString();
    const boothPin =
      (body.status || 'confirmed') !== 'cancelled'
        ? generateNonCollidingBoothPin({
            when: body.when.trim(),
            untilWhen: body.untilWhen.trim(),
            existingBookings: bookings,
            avoidPins: [prefs.lockboxPin],
          })
        : undefined;

    const newBooking: Booking = {
      id: `bk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      who: body.who.trim(),
      where: body.where,
      when: body.when.trim(),
      untilWhen: body.untilWhen.trim(),
      status: body.status || 'confirmed',
      amount: parsedAmount ?? 0,
      dp: parsedDp ?? 0,
      notes: body.notes?.trim() || '',
      ...(boothPin ? { boothPin } : {}),
      createdAt: now,
      updatedAt: now,
    };

    await insertBooking(newBooking);

    const { sessionSecret } = getAuthConfig();
    const enrichedBooking: Booking = boothPin
      ? { ...newBooking, ...buildBookingBoothUrl(newBooking.id, boothPin, sessionSecret) }
      : newBooking;

    res.status(201).json({
      success: true,
      booking: enrichedBooking,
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

    const parsedAmount = parseOptionalBookingMoney(updates.amount);
    const parsedDp = parseOptionalBookingMoney(updates.dp);
    if (parsedAmount === 'invalid' || parsedDp === 'invalid') {
      res.status(400).json({ error: 'Booking amount and downpayment must be 0 or greater.' });
      return;
    }

    const updatedBooking: Booking = {
      ...current,
      ...updates,
      id: current.id,
      amount: parsedAmount !== undefined ? parsedAmount : (current.amount ?? 0),
      dp: parsedDp !== undefined ? parsedDp : (current.dp ?? 0),
      when: targetWhen,
      untilWhen: targetUntilWhen,
      updatedAt: new Date().toISOString(),
    };

    const updated = await updateBooking(updatedBooking);
    if (!updated) {
      res.status(404).json({ error: `Booking with ID "${id}" not found.` });
      return;
    }

    const allBookingsForPool = !updatedBooking.boothPin && updatedBooking.status !== 'cancelled'
      ? await getAllBookings()
      : undefined;
    const [enrichedBooking] = await enrichBookingsWithBoothAccess(
      [updatedBooking],
      allBookingsForPool
    );
    res.json({
      success: true,
      booking: enrichedBooking,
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

// POST /api/bookings/:id/rotate-booth-pin
router.post('/bookings/:id/rotate-booth-pin', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const current = await getBookingById(id);
    if (!current) {
      res.status(404).json({ error: `Booking with ID "${id}" not found.` });
      return;
    }

    const [bookings, prefs] = await Promise.all([getAllBookings(), getUnitPreferences()]);
    const nextPin = generateNonCollidingBoothPin({
      when: current.when,
      untilWhen: current.untilWhen,
      existingBookings: bookings,
      excludeBookingId: current.id,
      avoidPins: [prefs.lockboxPin, ...(current.boothPin ? [current.boothPin] : [])],
    });

    const updated = await setBookingBoothPin(current.id, nextPin, new Date().toISOString());
    if (!updated) {
      res.status(404).json({ error: `Booking with ID "${id}" not found.` });
      return;
    }

    const { sessionSecret } = getAuthConfig();
    const enriched: Booking = {
      ...updated,
      ...buildBookingBoothUrl(updated.id, nextPin, sessionSecret),
    };
    res.json({ success: true, booking: enriched });
  } catch (err) {
    next(err);
  }
});

const VALID_ART_MODES: UnitArtMode[] = ['watermark', 'full'];

// GET /api/unit/preferences
router.get('/unit/preferences', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const preferences = await getUnitPreferences();
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/unit/preferences
router.patch('/unit/preferences', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as UpdateUnitPreferencesInput;
    const current = await getUnitPreferences();

    let theme = current.theme;
    if (body.theme !== undefined) {
      if (typeof body.theme !== 'string' || !body.theme.trim() || body.theme.length > 40) {
        res.status(400).json({ error: 'Invalid theme identifier.' });
        return;
      }
      theme = body.theme.trim();
    }

    let font = current.font;
    if (body.font !== undefined) {
      if (typeof body.font !== 'string' || !body.font.trim() || body.font.length > 40) {
        res.status(400).json({ error: 'Invalid font identifier.' });
        return;
      }
      font = body.font.trim();
    }

    let artMode: UnitArtMode = current.artMode;
    if (body.artMode !== undefined) {
      if (!VALID_ART_MODES.includes(body.artMode)) {
        res.status(400).json({ error: 'Invalid artMode. Use watermark or full.' });
        return;
      }
      artMode = body.artMode;
    }

    let exportPromoText = current.exportPromoText;
    if (body.exportPromoText !== undefined) {
      if (typeof body.exportPromoText !== 'string' || body.exportPromoText.length > 140) {
        res.status(400).json({ error: 'Export promo text must be 140 characters or fewer.' });
        return;
      }
      exportPromoText = body.exportPromoText.trim();
    }

    let weekdayRate = current.weekdayRate;
    if (body.weekdayRate !== undefined) {
      const parsedWeekday = Number(body.weekdayRate);
      if (!Number.isFinite(parsedWeekday) || parsedWeekday < 0) {
        res.status(400).json({ error: 'Weekday rate must be 0 or greater.' });
        return;
      }
      weekdayRate = Math.round(parsedWeekday);
    }

    let weekendRate = current.weekendRate;
    if (body.weekendRate !== undefined) {
      const parsedWeekend = Number(body.weekendRate);
      if (!Number.isFinite(parsedWeekend) || parsedWeekend < 0) {
        res.status(400).json({ error: 'Weekend / holiday rate must be 0 or greater.' });
        return;
      }
      weekendRate = Math.round(parsedWeekend);
    }

    let wifiSsid = current.wifiSsid;
    if (body.wifiSsid !== undefined) {
      if (typeof body.wifiSsid !== 'string' || !body.wifiSsid.trim() || body.wifiSsid.trim().length > 64) {
        res.status(400).json({ error: 'Wi-Fi network name (SSID) must be 1 to 64 characters.' });
        return;
      }
      wifiSsid = body.wifiSsid.trim();
    }

    let wifiPassword = current.wifiPassword;
    if (body.wifiPassword !== undefined) {
      if (typeof body.wifiPassword !== 'string' || body.wifiPassword.trim().length < 4 || body.wifiPassword.trim().length > 64) {
        res.status(400).json({ error: 'Wi-Fi password must be 4 to 64 characters.' });
        return;
      }
      wifiPassword = body.wifiPassword.trim();
    }

    let lockboxPin = current.lockboxPin;
    if (body.lockboxPin !== undefined) {
      if (
        typeof body.lockboxPin !== 'string' ||
        !/^[A-Za-z0-9#* -]{3,12}$/.test(body.lockboxPin.trim())
      ) {
        res.status(400).json({ error: 'Lockbox PIN must be 3 to 12 digits or characters.' });
        return;
      }
      lockboxPin = body.lockboxPin.trim();
    }

    const preferences = await saveUnitPreferences(
      {
        theme,
        font,
        artMode,
        exportPromoText,
        weekdayRate,
        weekendRate,
        wifiSsid,
        wifiPassword,
        lockboxPin,
      },
      new Date().toISOString()
    );
    res.json({ success: true, preferences });
  } catch (err) {
    next(err);
  }
});

// GET /api/unit/booth-drive-status
router.get('/unit/booth-drive-status', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const configured = isGoogleDriveConfigured();
    const rootFolderId = configured ? await getBoothDriveRootFolderId() : null;
    res.json({ configured, rootFolderId });
  } catch (err) {
    next(err);
  }
});

// POST /api/unit/booth-drive-test
router.post('/unit/booth-drive-test', async (_req: Request, res: Response): Promise<void> => {
  if (!isGoogleDriveConfigured()) {
    res.status(400).json({
      configured: false,
      connected: false,
      error: 'Add GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, and GOOGLE_DRIVE_REFRESH_TOKEN first.',
    });
    return;
  }
  try {
    const { rootFolderId, folderName } = await ensureBoothRootFolder();
    res.json({ configured: true, connected: true, rootFolderId, folderName });
  } catch (err) {
    res.status(502).json({
      configured: true,
      connected: false,
      error: err instanceof Error ? err.message : 'Could not connect to Google Drive.',
    });
  }
});

// GET /api/ical/config
router.get('/ical/config', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const config = await getOrCreateUnitIcalConfig();
    res.json({ config });
  } catch (err) {
    next(err);
  }
});

// POST /api/ical/feeds
router.post('/ical/feeds', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as { platform?: unknown; label?: unknown; url?: unknown };
    const platform = body.platform as BookingPlatform;
    if (!VALID_PLATFORMS.includes(platform)) {
      res.status(400).json({ error: 'Select a valid platform for this iCal feed.' });
      return;
    }

    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Enter a valid http:// or https:// iCal (.ics) URL.' });
      return;
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      res.status(400).json({ error: 'Only http:// and https:// iCal URLs are supported.' });
      return;
    }

    const label =
      typeof body.label === 'string' && body.label.trim()
        ? body.label.trim().slice(0, 80)
        : `${platform} Calendar`;

    const existing = await getOrCreateUnitIcalConfig();
    if (existing.feeds.some((f) => f.url === rawUrl)) {
      res.status(409).json({ error: 'This iCal feed URL is already connected.' });
      return;
    }

    const now = new Date().toISOString();
    const feed: IcalFeed = {
      id: `ical-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      platform,
      label,
      url: rawUrl,
      createdAt: now,
    };

    const config = await addUnitIcalFeed(feed, now);
    res.status(201).json({ success: true, feed, config });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/ical/feeds/:id
router.delete('/ical/feeds/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const feedId = req.params.id as string;
    const result = await removeUnitIcalFeed(feedId, new Date().toISOString());
    if (!result.removed) {
      res.status(404).json({ error: 'iCal feed not found.' });
      return;
    }
    res.json({ success: true, config: result.config });
  } catch (err) {
    next(err);
  }
});

// POST /api/ical/sync
router.post('/ical/sync', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const config = await getOrCreateUnitIcalConfig();
    if (config.feeds.length === 0) {
      res.json({
        success: true,
        imported: 0,
        skipped: 0,
        conflicts: 0,
        errors: [],
        config,
      });
      return;
    }

    const bookings = await getAllBookings();
    const existingUids = new Set(
      bookings.map((b) => b.externalUid).filter((uid): uid is string => Boolean(uid))
    );
    const todayIso = new Date().toISOString().slice(0, 10);

    let totalImported = 0;
    let totalSkipped = 0;
    let totalConflicts = 0;
    const errors: string[] = [];
    const updatedFeeds: IcalFeed[] = [];
    const syncTimestamp = new Date().toISOString();

    for (const feed of config.feeds) {
      let feedImported = 0;
      let feedSkipped = 0;
      let feedError: string | null = null;

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        let response: globalThis.Response;
        try {
          response = await fetch(feed.url, {
            signal: controller.signal,
            headers: { Accept: 'text/calendar, text/plain, */*' },
          });
        } finally {
          clearTimeout(timeout);
        }

        if (!response.ok) {
          throw new Error(`HTTP ${response.status} ${response.statusText}`);
        }

        const rawIcs = await response.text();
        if (!rawIcs.includes('BEGIN:VCALENDAR')) {
          throw new Error('Response is not a valid iCalendar (.ics) file.');
        }

        const events = parseIcsEvents(rawIcs);
        for (const ev of events) {
          if (ev.checkOut <= todayIso) {
            feedSkipped += 1;
            continue;
          }

          const scopedUid = `${feed.id}::${ev.uid}`;
          if (existingUids.has(scopedUid) || existingUids.has(ev.uid)) {
            feedSkipped += 1;
            continue;
          }

          const conflict = checkBookingConflict(ev.checkIn, ev.checkOut, bookings);
          if (conflict.hasConflict) {
            totalConflicts += 1;
            feedSkipped += 1;
            continue;
          }

          const guestLabel =
            ev.summary && !/^(reserved|not available|blocked|unavailable)$/i.test(ev.summary)
              ? ev.summary.slice(0, 80)
              : `${feed.platform} Guest (iCal)`;

          const nowIso = new Date().toISOString();
          const newBooking: Booking = {
            id: `bk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            who: guestLabel,
            where: feed.platform,
            when: ev.checkIn,
            untilWhen: ev.checkOut,
            status: 'confirmed',
            amount: 0,
            dp: 0,
            notes: `Imported from ${feed.label} iCal`,
            externalUid: scopedUid,
            externalFeedId: feed.id,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          await insertBooking(newBooking);
          bookings.push(newBooking);
          existingUids.add(scopedUid);
          feedImported += 1;
        }
      } catch (err) {
        feedError = err instanceof Error ? err.message : 'Failed to fetch iCal feed.';
        errors.push(`${feed.label}: ${feedError}`);
      }

      totalImported += feedImported;
      totalSkipped += feedSkipped;
      updatedFeeds.push({
        ...feed,
        lastSyncedAt: syncTimestamp,
        lastImportedCount: feedImported,
        lastSkippedCount: feedSkipped,
        lastError: feedError,
      });
    }

    const updatedConfig = await updateUnitIcalFeeds(updatedFeeds, syncTimestamp);
    res.json({
      success: true,
      imported: totalImported,
      skipped: totalSkipped,
      conflicts: totalConflicts,
      errors,
      config: updatedConfig,
    });
  } catch (err) {
    next(err);
  }
});

function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100;
}

const VALID_EXPENSE_CATEGORIES: TaxiExpenseCategory[] = [
  'Maintenance',
  'Oil & Fluids',
  'Tires & Brakes',
  'Registration / LTO',
  'Fuel',
  'Other',
];

function parseOptionalCashbondCap(raw: unknown): number | null | 'invalid' {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 'invalid';
  return num === 0 ? null : roundCurrency(num);
}

// GET /api/taxi/state
router.get('/taxi/state', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const [drivers, days, expenses, pettyCash, settings] = await Promise.all([
      getAllTaxiDrivers(),
      getAllTaxiDays(),
      getAllTaxiExpenses(),
      getAllTaxiPettyCashEntries(),
      getTaxiSettings(),
    ]);
    res.json({ drivers, days, expenses, pettyCash, settings });
  } catch (err) {
    next(err);
  }
});

function parseOptionalExpiryDate(raw: unknown): string | null | 'invalid' {
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !isValidIsoDate(raw.trim())) return 'invalid';
  return raw.trim();
}

// PATCH /api/taxi/settings
router.patch('/taxi/settings', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as UpdateTaxiSettingsInput;
    const hasBoundary = body?.defaultBoundary !== undefined;
    const hasCashbond = body?.defaultCashbond !== undefined;
    const hasPettyCashLowThreshold = body?.pettyCashLowThreshold !== undefined;
    const hasPmsInterval = body?.pmsIntervalKm !== undefined;
    const hasLastPmsOdo = body?.lastPmsOdometer !== undefined;
    const hasLtoExpiry = body?.ltoExpiry !== undefined;
    const hasFranchiseExpiry = body?.franchiseExpiry !== undefined;
    const hasInsuranceExpiry = body?.insuranceExpiry !== undefined;

    if (
      !hasBoundary &&
      !hasCashbond &&
      !hasPettyCashLowThreshold &&
      !hasPmsInterval &&
      !hasLastPmsOdo &&
      !hasLtoExpiry &&
      !hasFranchiseExpiry &&
      !hasInsuranceExpiry
    ) {
      res.status(400).json({ error: 'Provide at least one taxi setting to update.' });
      return;
    }

    const parsedBoundary = hasBoundary ? parseDefaultBoundary(body.defaultBoundary) : undefined;
    if (parsedBoundary === 'invalid') {
      res.status(400).json({ error: 'Default boundary must be 0 or greater.' });
      return;
    }

    const parsedCashbond = hasCashbond ? parseDefaultBoundary(body.defaultCashbond) : undefined;
    if (parsedCashbond === 'invalid') {
      res.status(400).json({ error: 'Default cashbond must be 0 or greater.' });
      return;
    }

    const parsedPettyCashThreshold = hasPettyCashLowThreshold
      ? parseDefaultBoundary(body.pettyCashLowThreshold)
      : undefined;
    if (parsedPettyCashThreshold === 'invalid') {
      res.status(400).json({ error: 'Petty cash low alert threshold must be 0 or greater.' });
      return;
    }

    let parsedPmsInterval: number | undefined;
    if (hasPmsInterval) {
      const intervalNum = Number(body.pmsIntervalKm);
      if (!Number.isFinite(intervalNum) || intervalNum < 100 || intervalNum > 100000) {
        res.status(400).json({ error: 'PMS interval must be between 100 and 100,000 km.' });
        return;
      }
      parsedPmsInterval = Math.round(intervalNum);
    }

    let parsedLastPmsOdo: number | null | undefined;
    if (hasLastPmsOdo) {
      if (body.lastPmsOdometer === null || (body.lastPmsOdometer as unknown) === '') {
        parsedLastPmsOdo = null;
      } else {
        const odoNum = Number(body.lastPmsOdometer);
        if (!Number.isFinite(odoNum) || odoNum < 0 || odoNum > 9999999) {
          res.status(400).json({ error: 'Last PMS odometer must be 0 or greater.' });
          return;
        }
        parsedLastPmsOdo = Math.round(odoNum);
      }
    }

    const parsedLtoExpiry = hasLtoExpiry ? parseOptionalExpiryDate(body.ltoExpiry) : undefined;
    if (parsedLtoExpiry === 'invalid') {
      res.status(400).json({ error: 'LTO expiry must be a valid YYYY-MM-DD date.' });
      return;
    }

    const parsedFranchiseExpiry = hasFranchiseExpiry
      ? parseOptionalExpiryDate(body.franchiseExpiry)
      : undefined;
    if (parsedFranchiseExpiry === 'invalid') {
      res.status(400).json({ error: 'Franchise expiry must be a valid YYYY-MM-DD date.' });
      return;
    }

    const parsedInsuranceExpiry = hasInsuranceExpiry
      ? parseOptionalExpiryDate(body.insuranceExpiry)
      : undefined;
    if (parsedInsuranceExpiry === 'invalid') {
      res.status(400).json({ error: 'Insurance expiry must be a valid YYYY-MM-DD date.' });
      return;
    }

    const currentSettings = await getTaxiSettings();
    const settings = await saveTaxiSettings(
      {
        defaultBoundary: parsedBoundary ?? currentSettings.defaultBoundary,
        defaultCashbond: parsedCashbond ?? currentSettings.defaultCashbond,
        pettyCashLowThreshold:
          parsedPettyCashThreshold ?? currentSettings.pettyCashLowThreshold,
        pmsIntervalKm: parsedPmsInterval ?? currentSettings.pmsIntervalKm,
        lastPmsOdometer:
          parsedLastPmsOdo !== undefined ? parsedLastPmsOdo : currentSettings.lastPmsOdometer,
        ltoExpiry: parsedLtoExpiry !== undefined ? parsedLtoExpiry : currentSettings.ltoExpiry,
        franchiseExpiry:
          parsedFranchiseExpiry !== undefined
            ? parsedFranchiseExpiry
            : currentSettings.franchiseExpiry,
        insuranceExpiry:
          parsedInsuranceExpiry !== undefined
            ? parsedInsuranceExpiry
            : currentSettings.insuranceExpiry,
      },
      new Date().toISOString()
    );
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
});

// POST /api/taxi/drivers
router.post('/taxi/drivers', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as CreateTaxiDriverInput;
    const trimmedName = typeof body.name === 'string' ? body.name.trim() : '';

    if (!trimmedName || trimmedName.length > 80) {
      res.status(400).json({ error: 'Driver name is required (max 80 characters).' });
      return;
    }

    const rawInitial =
      body.initialCashbond === undefined || body.initialCashbond === null
        ? 0
        : Number(body.initialCashbond);

    if (!Number.isFinite(rawInitial) || rawInitial < 0) {
      res.status(400).json({ error: 'Starting cashbond must be 0 or greater.' });
      return;
    }

    const parsedCap = parseOptionalCashbondCap(body.cashbondCap);
    if (parsedCap === 'invalid') {
      res.status(400).json({ error: 'Cashbond cap must be 0 or greater.' });
      return;
    }

    const existingDrivers = await getAllTaxiDrivers();
    if (existingDrivers.some((d) => d.name.toLowerCase() === trimmedName.toLowerCase())) {
      res.status(409).json({ error: 'A driver with that name already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const driver: TaxiDriver = {
      id: `drv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name: trimmedName,
      initialCashbond: roundCurrency(rawInitial),
      cashbondCap: parsedCap,
      deductions: [],
      createdAt: now,
      updatedAt: now,
    };

    await insertTaxiDriver(driver);
    res.status(201).json({ success: true, driver });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/taxi/drivers/:id
router.patch('/taxi/drivers/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const body = req.body as { initialCashbond?: unknown; cashbondCap?: unknown };

    const updates: { initialCashbond?: number; cashbondCap?: number | null } = {};

    if (body.initialCashbond !== undefined) {
      const rawInitial =
        body.initialCashbond === null ? NaN : Number(body.initialCashbond);
      if (!Number.isFinite(rawInitial) || rawInitial < 0) {
        res.status(400).json({ error: 'Starting cashbond must be 0 or greater.' });
        return;
      }
      updates.initialCashbond = roundCurrency(rawInitial);
    }

    if (body.cashbondCap !== undefined) {
      const parsedCap = parseOptionalCashbondCap(body.cashbondCap);
      if (parsedCap === 'invalid') {
        res.status(400).json({ error: 'Cashbond cap must be 0 or greater.' });
        return;
      }
      updates.cashbondCap = parsedCap;
    }

    if (updates.initialCashbond === undefined && updates.cashbondCap === undefined) {
      res.status(400).json({ error: 'Provide initialCashbond or cashbondCap to update.' });
      return;
    }

    const driver = await updateTaxiDriverBondSettings(
      id,
      updates,
      new Date().toISOString()
    );
    if (!driver) {
      res.status(404).json({ error: 'Driver not found.' });
      return;
    }

    res.json({ success: true, driver });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/taxi/drivers/:id
router.delete('/taxi/drivers/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const deleted = await deleteTaxiDriver(id);
    if (!deleted) {
      res.status(404).json({ error: 'Driver not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/taxi/drivers/:id/deductions
router.post(
  '/taxi/drivers/:id/deductions',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id as string;
      const body = req.body as CreateTaxiDeductionInput;

      if (typeof body.date !== 'string' || !isValidIsoDate(body.date)) {
        res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
        return;
      }

      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: 'Amount must be greater than 0.' });
        return;
      }

      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (!reason || reason.length > 200) {
        res.status(400).json({ error: 'Reason is required (max 200 characters).' });
        return;
      }

      const entryType: TaxiDeductionType =
        body.type === 'refund' ? 'refund' : 'deduction';
      if (body.type !== undefined && body.type !== 'deduction' && body.type !== 'refund') {
        res.status(400).json({ error: 'Type must be "deduction" or "refund".' });
        return;
      }

      const now = new Date().toISOString();
      const deduction: TaxiDeduction = {
        id: `ded-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        date: body.date,
        amount: roundCurrency(amount),
        reason,
        type: entryType,
        createdAt: now,
      };

      const driver = await addTaxiDriverDeduction(id, deduction, now);
      if (!driver) {
        res.status(404).json({ error: 'Driver not found.' });
        return;
      }

      res.status(201).json({ success: true, driver, deduction });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/taxi/drivers/:id/deductions/:deductionId
router.delete(
  '/taxi/drivers/:id/deductions/:deductionId',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id as string;
      const deductionId = req.params.deductionId as string;
      const driver = await removeTaxiDriverDeduction(
        id,
        deductionId,
        new Date().toISOString()
      );
      if (!driver) {
        res.status(404).json({ error: 'Driver or entry not found.' });
        return;
      }
      res.json({ success: true, driver });
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/taxi/days/:date
router.put('/taxi/days/:date', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const date = req.params.date as string;
    if (!isValidIsoDate(date)) {
      res.status(400).json({ error: 'Invalid date. Use YYYY-MM-DD.' });
      return;
    }

    const body = req.body as UpsertTaxiDayInput;
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 500) {
      res.status(400).json({ error: 'Note must be 500 characters or fewer.' });
      return;
    }

    const rawDriverId =
      typeof body.driverId === 'string' && body.driverId.trim()
        ? body.driverId.trim()
        : null;

    const needsTaxiSettings =
      Boolean(rawDriverId) &&
      (body.boundary === undefined ||
        body.boundary === null ||
        body.expectedBoundary === undefined ||
        body.expectedBoundary === null ||
        body.cashbond === undefined ||
        body.cashbond === null);
    const taxiSettings = needsTaxiSettings ? await getTaxiSettings() : null;
    const defaultBoundaryRate = taxiSettings?.defaultBoundary ?? 0;
    const defaultCashbondRate = taxiSettings?.defaultCashbond ?? 0;

    const boundary =
      body.boundary === undefined || body.boundary === null
        ? rawDriverId
          ? defaultBoundaryRate
          : 0
        : typeof body.boundary === 'string' && body.boundary === ''
          ? 0
          : Number(body.boundary);

    if (!Number.isFinite(boundary) || boundary < 0) {
      res.status(400).json({ error: 'Boundary income must be 0 or greater.' });
      return;
    }

    const expectedBoundary =
      body.expectedBoundary === undefined || body.expectedBoundary === null
        ? rawDriverId
          ? defaultBoundaryRate
          : 0
        : typeof body.expectedBoundary === 'string' && body.expectedBoundary === ''
          ? 0
          : Number(body.expectedBoundary);

    if (!Number.isFinite(expectedBoundary) || expectedBoundary < 0) {
      res.status(400).json({ error: 'Target boundary must be 0 or greater.' });
      return;
    }

    const cashbond =
      body.cashbond === undefined || body.cashbond === null
        ? rawDriverId
          ? defaultCashbondRate
          : 0
        : Number(body.cashbond);

    if (!Number.isFinite(cashbond) || cashbond < 0) {
      res.status(400).json({ error: 'Cashbond must be 0 or greater.' });
      return;
    }

    const shortSettled = Boolean(body.shortSettled);
    const now = new Date().toISOString();

    if (isWednesdayIso(date)) {
      if (rawDriverId !== null || boundary > 0 || cashbond > 0) {
        res.status(400).json({
          error: 'Wednesdays are blocked out. Only notes can be saved on Wednesdays.',
        });
        return;
      }
      const existingWed = await getTaxiDayByDate(date);
      const existingWedNotes = existingWed?.wednesdayNotes ?? [];
      const existingOdometer = existingWed?.odometerReading ?? null;
      const existingChecklist = hasWednesdayChecklistItems(existingWed?.wednesdayChecklist)
        ? existingWed?.wednesdayChecklist ?? null
        : null;
      if (
        !note &&
        existingWedNotes.length === 0 &&
        existingOdometer === null &&
        existingChecklist === null
      ) {
        await deleteTaxiDay(date);
        res.json({ success: true, day: null });
        return;
      }
      const wedEntry: TaxiDayEntry = {
        date,
        driverId: null,
        driverName: null,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: 0,
        note,
        wednesdayNotes: existingWedNotes,
        wednesdayChecklist: existingChecklist,
        odometerReading: existingOdometer,
        updatedAt: now,
      };
      await upsertTaxiDay(wedEntry);
      res.json({ success: true, day: wedEntry });
      return;
    }

    if (cashbond > 0 && !rawDriverId) {
      res.status(400).json({ error: 'Assign a driver before recording cashbond.' });
      return;
    }

    let driverName: string | null = null;
    if (rawDriverId) {
      const driver = await getTaxiDriverById(rawDriverId);
      if (!driver) {
        res.status(404).json({ error: 'Selected driver not found.' });
        return;
      }
      driverName = driver.name;
    }

    if (rawDriverId === null && boundary === 0 && cashbond === 0 && !note) {
      await deleteTaxiDay(date);
      res.json({ success: true, day: null });
      return;
    }

    const day: TaxiDayEntry = {
      date,
      driverId: rawDriverId,
      driverName,
      boundary: roundCurrency(boundary),
      expectedBoundary: rawDriverId ? roundCurrency(expectedBoundary) : 0,
      shortSettled: rawDriverId ? shortSettled : false,
      cashbond: roundCurrency(cashbond),
      note,
      updatedAt: now,
    };

    await upsertTaxiDay(day);
    res.json({ success: true, day });
  } catch (err) {
    next(err);
  }
});

// POST /api/taxi/expenses
router.post('/taxi/expenses', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as CreateTaxiExpenseInput;

    if (typeof body.date !== 'string' || !isValidIsoDate(body.date)) {
      res.status(400).json({ error: 'Valid expense date (YYYY-MM-DD) is required.' });
      return;
    }

    if (!VALID_EXPENSE_CATEGORIES.includes(body.category)) {
      res.status(400).json({ error: 'Select a valid expense category.' });
      return;
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Expense amount must be greater than 0.' });
      return;
    }

    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description || description.length > 200) {
      res.status(400).json({ error: 'Description is required (max 200 characters).' });
      return;
    }

    const parsedSource = parseTaxiExpensePaymentSource(body.paymentSource);
    if (parsedSource === 'invalid') {
      res.status(400).json({ error: 'Payment source must be "owner" or "petty_cash".' });
      return;
    }

    const parsedReceipt = parseOptionalReceiptImage(body.receiptImage);
    if (parsedReceipt === 'invalid') {
      res.status(400).json({ error: 'Receipt image must be a JPEG, PNG, or WebP under 500 KB.' });
      return;
    }

    const now = new Date().toISOString();
    const expense: TaxiExpense = {
      id: `exp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      date: body.date,
      category: body.category,
      amount: roundCurrency(amount),
      description,
      paymentSource: parsedSource,
      status: 'approved',
      approvedAt: now,
      receiptImage: parsedReceipt,
      createdAt: now,
    };

    await insertTaxiExpense(expense);
    res.status(201).json({ success: true, expense });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/taxi/expenses/:id
router.patch('/taxi/expenses/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const body = req.body as UpdateTaxiExpenseInput;
    const updates: Partial<Omit<TaxiExpense, 'id' | 'createdAt'>> = {};

    if (body.date !== undefined) {
      if (typeof body.date !== 'string' || !isValidIsoDate(body.date)) {
        res.status(400).json({ error: 'Valid expense date (YYYY-MM-DD) is required.' });
        return;
      }
      updates.date = body.date;
    }

    if (body.category !== undefined) {
      if (!VALID_EXPENSE_CATEGORIES.includes(body.category)) {
        res.status(400).json({ error: 'Select a valid expense category.' });
        return;
      }
      updates.category = body.category;
    }

    if (body.amount !== undefined) {
      const parsedAmount = Number(body.amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
        res.status(400).json({ error: 'Expense amount must be 0 or greater.' });
        return;
      }
      updates.amount = roundCurrency(parsedAmount);
    }

    if (body.description !== undefined) {
      const trimmedDescription = typeof body.description === 'string' ? body.description.trim() : '';
      if (!trimmedDescription || trimmedDescription.length > 200) {
        res.status(400).json({ error: 'Description is required (max 200 characters).' });
        return;
      }
      updates.description = trimmedDescription;
    }

    if (body.paymentSource !== undefined) {
      const parsedSource = parseTaxiExpensePaymentSource(body.paymentSource);
      if (parsedSource === 'invalid') {
        res.status(400).json({ error: 'Payment source must be "owner" or "petty_cash".' });
        return;
      }
      updates.paymentSource = parsedSource;
    }

    if (body.status !== undefined) {
      if (
        body.status !== 'approved' &&
        body.status !== 'pending' &&
        body.status !== 'rejected'
      ) {
        res.status(400).json({ error: 'Status must be "approved", "pending", or "rejected".' });
        return;
      }
      const nowIso = new Date().toISOString();
      updates.status = body.status;
      updates.approvedAt = body.status === 'approved' ? nowIso : null;
      updates.reviewedAt = body.status === 'pending' ? null : nowIso;
    }

    if (body.reviewNote !== undefined) {
      if (body.reviewNote === null || body.reviewNote === '') {
        updates.reviewNote = null;
      } else if (typeof body.reviewNote === 'string') {
        const trimmedNote = body.reviewNote.trim();
        if (trimmedNote.length > 200) {
          res.status(400).json({ error: 'Review note must be 200 characters or fewer.' });
          return;
        }
        updates.reviewNote = trimmedNote || null;
      } else {
        res.status(400).json({ error: 'Invalid review note.' });
        return;
      }
    }

    if (body.receiptImage !== undefined) {
      const parsedReceipt = parseOptionalReceiptImage(body.receiptImage);
      if (parsedReceipt === 'invalid') {
        res.status(400).json({ error: 'Receipt image must be a JPEG, PNG, or WebP under 500 KB.' });
        return;
      }
      updates.receiptImage = parsedReceipt;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'Provide at least one expense field to update.' });
      return;
    }

    const updatedExpense = await updateTaxiExpense(id, updates);
    if (!updatedExpense) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }

    res.json({ success: true, expense: updatedExpense });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/taxi/expenses/:id
router.delete('/taxi/expenses/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const deleted = await deleteTaxiExpense(id);
    if (!deleted) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

const VALID_PETTY_CASH_TYPES: TaxiPettyCashEntryType[] = ['topup', 'withdrawal', 'adjustment'];

// POST /api/taxi/petty-cash
router.post('/taxi/petty-cash', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as CreateTaxiPettyCashInput;

    if (typeof body.date !== 'string' || !isValidIsoDate(body.date)) {
      res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
      return;
    }

    if (!VALID_PETTY_CASH_TYPES.includes(body.type)) {
      res.status(400).json({ error: 'Type must be "topup", "withdrawal", or "adjustment".' });
      return;
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount === 0 || (body.type !== 'adjustment' && amount <= 0)) {
      res.status(400).json({
        error:
          body.type === 'adjustment'
            ? 'Adjustment amount must be a non-zero number.'
            : 'Amount must be greater than 0.',
      });
      return;
    }

    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note || note.length > 200) {
      res.status(400).json({ error: 'Note is required (max 200 characters).' });
      return;
    }

    const entry: TaxiPettyCashEntry = {
      id: `pc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      date: body.date,
      type: body.type,
      amount: roundCurrency(amount),
      note,
      createdAt: new Date().toISOString(),
    };

    await insertTaxiPettyCashEntry(entry);
    res.status(201).json({ success: true, entry });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/taxi/petty-cash/:id
router.delete('/taxi/petty-cash/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const deleted = await deleteTaxiPettyCashEntry(id);
    if (!deleted) {
      res.status(404).json({ error: 'Petty cash entry not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

const STAFF_USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,40}$/;

function toPublicStaffAccount(account: TaxiStaffAccount): TaxiStaffAccountPublic {
  return {
    id: account.id,
    username: account.username,
    driverId: account.driverId,
    active: account.active,
    lastLoginAt: account.lastLoginAt,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

// GET /api/taxi/staff (Admin-only list of MongoDB-managed staff logins)
router.get('/taxi/staff', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const accounts = await getAllTaxiStaffAccounts();
    const { staffAccounts, viewerUsername } = getAuthConfig();
    const envFallbackCount = staffAccounts.length + (viewerUsername ? 1 : 0);
    res.json({
      accounts: accounts.map(toPublicStaffAccount),
      envFallbackCount,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/taxi/staff (Admin-only create staff login)
router.post('/taxi/staff', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as CreateTaxiStaffAccountInput;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    if (!STAFF_USERNAME_REGEX.test(username)) {
      res.status(400).json({
        error: 'Username must be 3–40 characters (letters, numbers, dots, hyphens, or underscores).',
      });
      return;
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      return;
    }

    const { adminUsername } = getAuthConfig();
    if (username.toLowerCase() === adminUsername.trim().toLowerCase()) {
      res.status(409).json({ error: 'Username cannot match the admin username.' });
      return;
    }

    const existing = await getTaxiStaffAccountByUsername(username);
    if (existing) {
      res.status(409).json({ error: `Username "${username}" already exists.` });
      return;
    }

    let driverId: string | null = null;
    if (typeof body.driverId === 'string' && body.driverId.trim()) {
      const driver = await getTaxiDriverById(body.driverId.trim());
      if (!driver) {
        res.status(404).json({ error: 'Selected driver not found.' });
        return;
      }
      driverId = driver.id;
    }

    const now = new Date().toISOString();
    const passwordHash = await hashStaffPassword(password);
    const account: TaxiStaffAccount = {
      id: `staff-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      username,
      usernameLower: username.toLowerCase(),
      passwordHash,
      driverId,
      active: true,
      tokenVersion: 1,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await insertTaxiStaffAccount(account);
    res.status(201).json({ success: true, account: toPublicStaffAccount(account) });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/taxi/staff/:id (Admin-only reset password, re-scope driver, or enable/disable)
router.patch('/taxi/staff/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const body = req.body as UpdateTaxiStaffAccountInput;
    const updates: Partial<Pick<TaxiStaffAccount, 'passwordHash' | 'driverId' | 'active' | 'updatedAt'>> = {};
    let shouldRevokeSessions = false;

    if (body.password !== undefined) {
      if (typeof body.password !== 'string' || body.password.length < 4 || body.password.length > 128) {
        res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
        return;
      }
      updates.passwordHash = await hashStaffPassword(body.password);
      shouldRevokeSessions = true;
    }

    if (body.driverId !== undefined) {
      if (body.driverId === null || body.driverId === '') {
        updates.driverId = null;
      } else if (typeof body.driverId === 'string') {
        const driver = await getTaxiDriverById(body.driverId.trim());
        if (!driver) {
          res.status(404).json({ error: 'Selected driver not found.' });
          return;
        }
        updates.driverId = driver.id;
      } else {
        res.status(400).json({ error: 'Invalid driver selection.' });
        return;
      }
    }

    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') {
        res.status(400).json({ error: 'Active status must be true or false.' });
        return;
      }
      updates.active = body.active;
      if (!body.active) {
        shouldRevokeSessions = true;
      }
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'Provide password, driverId, or active status to update.' });
      return;
    }

    updates.updatedAt = new Date().toISOString();
    const updated = await updateTaxiStaffAccount(id, updates, shouldRevokeSessions);
    if (!updated) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }

    res.json({ success: true, account: toPublicStaffAccount(updated) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/taxi/staff/:id (Admin-only delete staff login)
router.delete('/taxi/staff/:id', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const deleted = await deleteTaxiStaffAccount(id);
    if (!deleted) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

function getManilaTodayIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function enforceDailyAiQuota(res: Response, todayIso: string): Promise<boolean> {
  const quota = await consumeDailyAiQuota(todayIso, DAILY_AI_QUOTA_LIMIT);
  if (!quota.allowed) {
    res.status(429).json({
      error: `Daily AI request limit reached (${quota.limit}/day). Resets at midnight (Asia/Manila).`,
      quota,
    });
    return false;
  }
  return true;
}

function isStreamRequested(req: Request): boolean {
  if (req.query.stream === '1' || req.query.stream === 'true') return true;
  const accept = typeof req.headers.accept === 'string' ? req.headers.accept : '';
  return accept.includes('text/event-stream');
}

function initSse(res: Response): { send: (event: string, data: unknown) => void; end: () => void } {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
  return {
    send(event: string, data: unknown) {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    end() {
      if (!res.writableEnded) res.end();
    },
  };
}

// GET /api/ai/status (Admin-only)
router.get('/ai/status', (_req: Request, res: Response): void => {
  res.json({ ...getGeminiStatus(), dailyLimit: DAILY_AI_QUOTA_LIMIT });
});

// POST /api/ai/parse-booking (Admin-only: messy Taglish text + optional screenshot -> structured booking + conflict check)
router.post('/ai/parse-booking', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  let sse: ReturnType<typeof initSse> | null = null;
  try {
    const body = req.body as {
      text?: unknown;
      imageBase64?: unknown;
      imageMimeType?: unknown;
      excludeId?: unknown;
    };
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const imageBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    if (!text && !imageBase64) {
      res.status(400).json({ error: 'Provide booking text/Taglish chat or a screenshot image.' });
      return;
    }

    const todayIso = getManilaTodayIso();
    if (!(await enforceDailyAiQuota(res, todayIso))) return;

    if (isStreamRequested(req)) {
      sse = initSse(res);
      sse.send('status', { text: 'Validating message & screenshot…' });
      sse.send('status', { text: 'Extracting booking details with Gemini…' });
    }

    const parsed = await parseBookingWithGemini({
      text: text || undefined,
      imageBase64: imageBase64 || undefined,
      imageMimeType: typeof body?.imageMimeType === 'string' ? body.imageMimeType : undefined,
      todayIso,
    });

    let availability: { available: boolean; conflict: ReturnType<typeof checkBookingConflict> | null } | null = null;
    if (parsed.when && parsed.untilWhen) {
      sse?.send('status', { text: 'Checking Unit 4-224 date conflicts…' });
      const bookings = await getAllBookings();
      const conflict = checkBookingConflict(
        parsed.when,
        parsed.untilWhen,
        bookings,
        typeof body?.excludeId === 'string' ? body.excludeId : undefined
      );
      availability = {
        available: !conflict.hasConflict,
        conflict: conflict.hasConflict ? conflict : null,
      };
    }

    const payload = {
      success: true,
      draft: parsed,
      availability,
    };
    if (sse) {
      sse.send('done', payload);
      sse.end();
      return;
    }
    res.json(payload);
  } catch (err) {
    if (sse) {
      sse.send('error', { error: err instanceof Error ? err.message : 'Failed to parse booking.' });
      sse.end();
      return;
    }
    if (err instanceof GeminiConfigError) {
      res.status(503).json({ error: err.message });
      return;
    }
    if (err instanceof GeminiValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error) {
      res.status(502).json({ error: err.message });
      return;
    }
    next(err);
  }
});

// POST /api/ai/voice-entry (Admin-only: Taglish voice audio or text -> Unit 4-224 booking or Taxi day / Wednesday note)
router.post('/ai/voice-entry', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  let sse: ReturnType<typeof initSse> | null = null;
  try {
    const body = req.body as {
      audioBase64?: unknown;
      audioMimeType?: unknown;
      text?: unknown;
    };
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    if (!text && !audioBase64) {
      res.status(400).json({ error: 'Record voice audio or enter a quick Taglish command.' });
      return;
    }

    const todayIso = getManilaTodayIso();
    if (!(await enforceDailyAiQuota(res, todayIso))) return;

    if (isStreamRequested(req)) {
      sse = initSse(res);
      sse.send('status', { text: 'Loading Taxi drivers & rates…' });
    }

    const [drivers, taxiSettings] = await Promise.all([
      getAllTaxiDrivers(),
      getTaxiSettings(),
    ]);

    sse?.send('status', { text: 'Transcribing & parsing with Gemini…' });
    const parsed = await parseVoiceEntryWithGemini({
      audioBase64: audioBase64 || undefined,
      audioMimeType: typeof body?.audioMimeType === 'string' ? body.audioMimeType : undefined,
      text: text || undefined,
      drivers,
      defaultBoundary: taxiSettings.defaultBoundary,
      defaultCashbond: taxiSettings.defaultCashbond,
      todayIso,
    });

    let availability: { available: boolean; conflict: ReturnType<typeof checkBookingConflict> | null } | null = null;
    if (parsed.intent === 'unit_booking' && parsed.booking?.when && parsed.booking?.untilWhen) {
      sse?.send('status', { text: 'Checking Unit 4-224 date conflicts…' });
      const bookings = await getAllBookings();
      const conflict = checkBookingConflict(parsed.booking.when, parsed.booking.untilWhen, bookings);
      availability = {
        available: !conflict.hasConflict,
        conflict: conflict.hasConflict ? conflict : null,
      };
    }

    const payload = {
      success: true,
      result: parsed,
      availability,
      drivers: drivers.map((d) => ({ id: d.id, name: d.name })),
    };
    if (sse) {
      sse.send('done', payload);
      sse.end();
      return;
    }
    res.json(payload);
  } catch (err) {
    if (sse) {
      sse.send('error', { error: err instanceof Error ? err.message : 'Failed to process voice entry.' });
      sse.end();
      return;
    }
    if (err instanceof GeminiConfigError) {
      res.status(503).json({ error: err.message });
      return;
    }
    if (err instanceof GeminiValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error) {
      res.status(502).json({ error: err.message });
      return;
    }
    next(err);
  }
});

// POST /api/ai/ops-assistant (Admin-only: live MongoDB Unit 4-224 + Taxi Q&A)
router.post('/ai/ops-assistant', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  let sse: ReturnType<typeof initSse> | null = null;
  let abortController: AbortController | null = null;
  const onClientClose = () => {
    if (!res.writableEnded) {
      abortController?.abort();
    }
  };
  try {
    const body = req.body as { question?: unknown; history?: unknown };
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    if (!question) {
      res.status(400).json({ error: 'Enter a question for the Ops Assistant.' });
      return;
    }
    if (question.length > 1500) {
      res.status(400).json({ error: 'Ask a question up to 1,500 characters.' });
      return;
    }

    const history: OpsAssistantMessage[] = Array.isArray(body?.history)
      ? body.history
          .filter(
            (m): m is OpsAssistantMessage =>
              Boolean(m) &&
              typeof m === 'object' &&
              ((m as OpsAssistantMessage).role === 'user' ||
                (m as OpsAssistantMessage).role === 'assistant') &&
              typeof (m as OpsAssistantMessage).text === 'string'
          )
          .slice(-8)
      : [];

    const todayIso = getManilaTodayIso();
    if (!(await enforceDailyAiQuota(res, todayIso))) return;

    const wantsStream = isStreamRequested(req);
    if (wantsStream) {
      sse = initSse(res);
      abortController = new AbortController();
      res.on('close', onClientClose);
      sse.send('status', { text: 'Fetching Unit 4-224 & Taxi records…' });
    }

    const [bookings, unitPreferences, taxiDrivers, taxiDays, taxiExpenses, taxiPettyCash, taxiSettings] =
      await Promise.all([
        getAllBookings(),
        getUnitPreferences(),
        getAllTaxiDrivers(),
        getAllTaxiDays(),
        getAllTaxiExpenses(),
        getAllTaxiPettyCashEntries(),
        getTaxiSettings(),
      ]);

    const liveContext = {
      todayIso,
      bookings,
      unitPreferences,
      taxiDrivers,
      taxiDays,
      taxiExpenses,
      taxiPettyCash,
      taxiSettings,
    };

    if (sse) {
      sse.send('status', { text: 'Summarizing live figures…' });
      sse.send('status', { text: 'Analyzing with Gemini…' });
      const answer = await streamAdminOpsAssistant(
        { question, history, context: liveContext },
        (delta) => sse?.send('chunk', { text: delta }),
        abortController?.signal
      );
      sse.send('done', {
        success: true,
        answer,
        generatedAt: new Date().toISOString(),
      });
      sse.end();
      return;
    }

    const answer = await askAdminOpsAssistant({
      question,
      history,
      context: liveContext,
    });

    res.json({
      success: true,
      answer,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (sse) {
      if (abortController?.signal.aborted) {
        sse.end();
        return;
      }
      sse.send('error', { error: err instanceof Error ? err.message : 'Ops Assistant request failed.' });
      sse.end();
      return;
    }
    if (err instanceof GeminiConfigError) {
      res.status(503).json({ error: err.message });
      return;
    }
    if (err instanceof GeminiValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error) {
      res.status(502).json({ error: err.message });
      return;
    }
    next(err);
  } finally {
    if (abortController) {
      res.off('close', onClientClose);
    }
  }
});

// POST /api/ai/tts (Admin-only: synthesize Ops Assistant answer to WAV audio via Gemini TTS)
router.post('/ai/tts', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const abortController = new AbortController();
  const onClientClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on('close', onClientClose);
  try {
    const body = req.body as { text?: unknown; voice?: unknown };
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Provide answer text to synthesize.' });
      return;
    }
    if (text.length > 4000) {
      res.status(400).json({ error: 'Text is too long to synthesize (max 4,000 characters).' });
      return;
    }

    const todayIso = getManilaTodayIso();
    if (!(await enforceDailyAiQuota(res, todayIso))) return;

    const voice = typeof body?.voice === 'string' && body.voice.trim() ? body.voice.trim() : undefined;
    const ttsResult = await synthesizeOpsSpeechWithGemini({ text, voice }, abortController.signal);

    res.json({
      success: true,
      ...ttsResult,
    });
  } catch (err) {
    if (abortController.signal.aborted) {
      return;
    }
    if (err instanceof GeminiConfigError) {
      res.status(503).json({ error: err.message });
      return;
    }
    if (err instanceof GeminiValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error) {
      res.status(502).json({ error: err.message });
      return;
    }
    next(err);
  } finally {
    res.off('close', onClientClose);
  }
});

export default router;
