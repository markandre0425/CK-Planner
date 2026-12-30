import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import {
  getAuthConfig,
  getAuthenticatedSession,
  parseCookie,
  requireAdmin,
} from './auth.js';
import {
  BOOTH_COOKIE_NAME,
  MAX_BOOTH_PHOTOS_PER_BOOKING,
  clearBoothSessionCookie,
  computeBoothWindow,
  createBoothCookieToken,
  parseAndValidateBoothImageDataUrl,
  parseSignedBoothLinkToken,
  setBoothSessionCookie,
  verifyBoothCookieToken,
  verifySignedBoothLinkToken,
} from './boothUtils.js';
import {
  checkCustomRateLimit,
  clearCustomRateLimit,
  countBoothPhotosByBookingId,
  deleteBoothPhotoById,
  getAllBookings,
  getBookingById,
  getBoothPhotoById,
  getBoothPhotosByBookingId,
  insertBoothPhoto,
  recordCustomRateLimitHit,
} from './db.js';
import {
  downloadBoothPhotoFromDrive,
  isGoogleDriveConfigured,
  trashDriveFile,
  uploadBoothPhotoToDrive,
} from './googleDrive.js';
import type { Booking, BoothLayout, BoothPhoto } from './types.js';

const boothRouter = Router();

const PIN_MAX_ATTEMPTS = 10;
const PIN_WINDOW_MS = 15 * 60 * 1000;
const UPLOAD_MAX_PER_WINDOW = 20;
const UPLOAD_WINDOW_MS = 10 * 60 * 1000;
const VALID_LAYOUTS: BoothLayout[] = ['strip', 'grid', 'polaroid'];
const UPCOMING_PIN_PREVIEW_MS = 7 * 24 * 60 * 60 * 1000;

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

boothRouter.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

interface ResolvedBoothContext {
  booking: Booking;
  isAdminViewer: boolean;
  window: ReturnType<typeof computeBoothWindow>;
}

async function resolveBoothContext(
  req: Request,
  res: Response,
  options: { allowTokenQuery?: boolean; allowAdminBookingId?: boolean } = {}
): Promise<{ ctx: ResolvedBoothContext | null; explicitError?: { status: number; message: string } }> {
  const { sessionSecret } = getAuthConfig();
  const adminSession = getAuthenticatedSession(req);
  const isAdmin = adminSession?.r === 'admin';

  // Admin direct album preview (?bookingId=...)
  if (options.allowAdminBookingId && isAdmin && typeof req.query.bookingId === 'string' && req.query.bookingId.trim()) {
    const booking = await getBookingById(req.query.bookingId.trim());
    if (!booking) {
      return { ctx: null, explicitError: { status: 404, message: 'Booking not found.' } };
    }
    return {
      ctx: {
        booking,
        isAdminViewer: true,
        window: computeBoothWindow(booking.when, booking.untilWhen),
      },
    };
  }

  // One-tap signed link token exchange (?token=...)
  if (options.allowTokenQuery && typeof req.query.token === 'string' && req.query.token.trim()) {
    const rawToken = req.query.token.trim();
    const parsed = parseSignedBoothLinkToken(rawToken);
    if (!parsed) {
      return { ctx: null, explicitError: { status: 401, message: 'Invalid Stay Booth link.' } };
    }
    const booking = await getBookingById(parsed.bookingId);
    if (!booking || !booking.boothPin || !verifySignedBoothLinkToken(rawToken, booking.id, booking.boothPin, sessionSecret)) {
      return { ctx: null, explicitError: { status: 401, message: 'This Stay Booth link is invalid or has been rotated.' } };
    }
    if (booking.status !== 'confirmed' && !isAdmin) {
      return { ctx: null, explicitError: { status: 403, message: 'Stay Booth is only available for confirmed reservations.' } };
    }

    const window = computeBoothWindow(booking.when, booking.untilWhen);
    const cookieExpMs = Math.max(Date.now() + 3600 * 1000, window.graceEndsAtMs + 24 * 3600 * 1000);
    const cookieToken = createBoothCookieToken(booking.id, booking.boothPin, cookieExpMs, sessionSecret);
    setBoothSessionCookie(res, cookieToken, Math.max(3600, Math.floor((cookieExpMs - Date.now()) / 1000)));
    return {
      ctx: {
        booking,
        isAdminViewer: isAdmin,
        window,
      },
    };
  }

  // Existing ck_booth cookie
  const cookieRaw = parseCookie(req.headers.cookie, BOOTH_COOKIE_NAME);
  if (!cookieRaw) {
    return { ctx: null };
  }
  const cookiePayload = verifyBoothCookieToken(cookieRaw, sessionSecret);
  if (!cookiePayload) {
    clearBoothSessionCookie(res);
    return { ctx: null };
  }

  const booking = await getBookingById(cookiePayload.b);
  if (!booking || !booking.boothPin || booking.boothPin !== cookiePayload.p) {
    clearBoothSessionCookie(res);
    return { ctx: null };
  }
  if (booking.status !== 'confirmed' && !isAdmin) {
    clearBoothSessionCookie(res);
    return { ctx: null, explicitError: { status: 403, message: 'This reservation is no longer confirmed.' } };
  }

  return {
    ctx: {
      booking,
      isAdminViewer: isAdmin,
      window: computeBoothWindow(booking.when, booking.untilWhen),
    },
  };
}

async function buildSessionResponse(ctx: ResolvedBoothContext) {
  const photoCount = await countBoothPhotosByBookingId(ctx.booking.id);
  return {
    authenticated: true,
    isAdminViewer: ctx.isAdminViewer,
    state: ctx.window.state,
    bookingId: ctx.booking.id,
    guestName: ctx.booking.who,
    when: ctx.booking.when,
    untilWhen: ctx.booking.untilWhen,
    checkInAtMs: ctx.window.checkInAtMs,
    checkOutAtMs: ctx.window.checkOutAtMs,
    graceEndsAtMs: ctx.window.graceEndsAtMs,
    nowMs: ctx.window.nowMs,
    photoCount,
    maxPhotos: MAX_BOOTH_PHOTOS_PER_BOOKING,
    driveConfigured: isGoogleDriveConfigured(),
  };
}

// GET /api/booth/session
boothRouter.get('/session', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { ctx, explicitError } = await resolveBoothContext(req, res, {
      allowTokenQuery: true,
      allowAdminBookingId: true,
    });
    if (explicitError) {
      res.status(explicitError.status).json({ authenticated: false, error: explicitError.message });
      return;
    }
    if (!ctx) {
      res.json({ authenticated: false, driveConfigured: isGoogleDriveConfigured() });
      return;
    }
    res.json(await buildSessionResponse(ctx));
  } catch (err) {
    next(err);
  }
});

// POST /api/booth/unlock-pin
boothRouter.post('/unlock-pin', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const rawPin = (req.body as { pin?: unknown })?.pin;
    const pin = typeof rawPin === 'string' ? rawPin.trim() : '';
    if (!/^\d{4}$/.test(pin)) {
      res.status(400).json({ error: 'Enter a valid 4-digit Booth PIN.' });
      return;
    }

    const ip = getClientIp(req);
    const rateKey = `booth_pin:${ip}`;
    const rateCheck = await checkCustomRateLimit(rateKey, PIN_MAX_ATTEMPTS);
    if (rateCheck.blocked) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
      res.status(429).json({
        error: `Too many PIN attempts. Please wait ${Math.ceil(rateCheck.retryAfterSec / 60)} minute(s) and try again.`,
      });
      return;
    }

    const bookings = await getAllBookings();
    const nowMs = Date.now();
    const candidates = bookings
      .filter((b) => b.status === 'confirmed' && b.boothPin === pin)
      .map((b) => ({ booking: b, window: computeBoothWindow(b.when, b.untilWhen, nowMs) }));

    // Prefer currently active stay or grace window, then upcoming within 7 days
    const activeMatch =
      candidates.find((c) => c.window.state === 'active_stay') ??
      candidates.find((c) => c.window.state === 'grace_download_only') ??
      candidates.find(
        (c) =>
          c.window.state === 'before_checkin' &&
          c.window.checkInAtMs - nowMs <= UPCOMING_PIN_PREVIEW_MS
      );

    if (!activeMatch) {
      const hit = await recordCustomRateLimitHit(rateKey, PIN_MAX_ATTEMPTS, PIN_WINDOW_MS);
      if (hit.blocked) {
        res.setHeader('Retry-After', String(hit.retryAfterSec));
      }
      res.status(401).json({
        error: 'Booth PIN not found for an active or upcoming stay. Double-check the 4-digit Booth PIN on your confirmation.',
      });
      return;
    }

    await clearCustomRateLimit(rateKey);
    const { sessionSecret } = getAuthConfig();
    const adminSession = getAuthenticatedSession(req);
    const isAdminViewer = adminSession?.r === 'admin';
    const cookieExpMs = Math.max(nowMs + 3600 * 1000, activeMatch.window.graceEndsAtMs + 24 * 3600 * 1000);
    const cookieToken = createBoothCookieToken(
      activeMatch.booking.id,
      activeMatch.booking.boothPin!,
      cookieExpMs,
      sessionSecret
    );
    setBoothSessionCookie(res, cookieToken, Math.max(3600, Math.floor((cookieExpMs - nowMs) / 1000)));

    res.json(
      await buildSessionResponse({
        booking: activeMatch.booking,
        isAdminViewer,
        window: activeMatch.window,
      })
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/booth/logout
boothRouter.post('/logout', (_req: Request, res: Response): void => {
  clearBoothSessionCookie(res);
  res.json({ success: true });
});

// GET /api/booth/photos
boothRouter.get('/photos', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { ctx, explicitError } = await resolveBoothContext(req, res, {
      allowAdminBookingId: true,
    });
    if (explicitError) {
      res.status(explicitError.status).json({ error: explicitError.message });
      return;
    }
    if (!ctx) {
      res.status(401).json({ error: 'Stay Booth session required.' });
      return;
    }
    const canView =
      ctx.isAdminViewer ||
      ctx.window.state === 'active_stay' ||
      ctx.window.state === 'grace_download_only';
    if (!canView) {
      res.status(403).json({
        error:
          ctx.window.state === 'before_checkin'
            ? 'Your Stay Album opens at check-in (2:00 PM).'
            : 'This Stay Album window has expired.',
      });
      return;
    }

    const photos = await getBoothPhotosByBookingId(ctx.booking.id);
    res.json({
      photos: photos.map((p) => ({
        id: p.id,
        bookingId: p.bookingId,
        authorName: p.authorName,
        layout: p.layout,
        frameId: p.frameId,
        caption: p.caption,
        mimeType: p.mimeType,
        byteSize: p.byteSize,
        createdAt: p.createdAt,
        url: `/api/booth/photos/${encodeURIComponent(p.id)}`,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/booth/photos/:photoId
boothRouter.get('/photos/:photoId', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const photoId = String(req.params.photoId || '').trim();
    if (!photoId) {
      res.status(400).json({ error: 'Photo ID is required.' });
      return;
    }

    const photo = await getBoothPhotoById(photoId);
    if (!photo) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }

    const adminSession = getAuthenticatedSession(req);
    const isAdmin = adminSession?.r === 'admin';
    if (!isAdmin) {
      const { ctx, explicitError } = await resolveBoothContext(req, res);
      if (explicitError) {
        res.status(explicitError.status).json({ error: explicitError.message });
        return;
      }
      if (!ctx || ctx.booking.id !== photo.bookingId) {
        res.status(403).json({ error: 'Access denied for this photo.' });
        return;
      }
      if (ctx.window.state !== 'active_stay' && ctx.window.state !== 'grace_download_only') {
        res.status(403).json({ error: 'This Stay Album is not currently open.' });
        return;
      }
    }

    const { buffer, contentType } = await downloadBoothPhotoFromDrive(photo.driveFileId);
    res.setHeader('Content-Type', photo.mimeType || contentType);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// POST /api/booth/photos
boothRouter.post('/photos', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { ctx, explicitError } = await resolveBoothContext(req, res, {
      allowAdminBookingId: true,
    });
    if (explicitError) {
      res.status(explicitError.status).json({ error: explicitError.message });
      return;
    }
    if (!ctx) {
      res.status(401).json({ error: 'Stay Booth session required.' });
      return;
    }
    if (ctx.window.state !== 'active_stay') {
      res.status(403).json({
        error:
          ctx.window.state === 'grace_download_only'
            ? 'Camera closed after check-out; your album is download-only.'
            : ctx.window.state === 'before_checkin'
            ? 'Booth uploads unlock at check-in (2:00 PM).'
            : 'This Stay Booth window has expired.',
      });
      return;
    }

    if (!isGoogleDriveConfigured()) {
      res.status(503).json({
        error: 'Shared Group Album storage is not connected yet. You can still save strips directly to your phone.',
      });
      return;
    }

    const ip = getClientIp(req);
    const uploadRateKey = `booth_upload:${ip}`;
    const rateCheck = await checkCustomRateLimit(uploadRateKey, UPLOAD_MAX_PER_WINDOW);
    if (rateCheck.blocked) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
      res.status(429).json({ error: 'Upload limit reached. Please wait a few minutes.' });
      return;
    }

    const currentCount = await countBoothPhotosByBookingId(ctx.booking.id);
    if (currentCount >= MAX_BOOTH_PHOTOS_PER_BOOKING) {
      res.status(400).json({
        error: `This stay album reached the ${MAX_BOOTH_PHOTOS_PER_BOOKING}-photo limit. You can still save new strips directly to your phone.`,
      });
      return;
    }

    const body = req.body as {
      imageDataUrl?: unknown;
      authorName?: unknown;
      layout?: unknown;
      frameId?: unknown;
      caption?: unknown;
    };

    const parsedImg = parseAndValidateBoothImageDataUrl(body.imageDataUrl);
    if (!parsedImg.ok) {
      res.status(400).json({ error: parsedImg.error });
      return;
    }

    const layout: BoothLayout = VALID_LAYOUTS.includes(body.layout as BoothLayout)
      ? (body.layout as BoothLayout)
      : 'strip';
    const frameId =
      typeof body.frameId === 'string' && body.frameId.trim().length > 0 && body.frameId.trim().length <= 32
        ? body.frameId.trim()
        : 'pine-brass';
    const authorName =
      typeof body.authorName === 'string' && body.authorName.trim().length > 0
        ? body.authorName.trim().slice(0, 24)
        : 'Guest';
    const caption =
      typeof body.caption === 'string' ? body.caption.trim().slice(0, 40) : '';

    await recordCustomRateLimitHit(uploadRateKey, UPLOAD_MAX_PER_WINDOW, UPLOAD_WINDOW_MS);

    const ext = parsedImg.mimeType === 'image/png' ? 'png' : 'jpg';
    const safeAuthor = authorName.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 18) || 'guest';
    const fileName = `CK-4224-${layout}-${safeAuthor}-${Date.now()}.${ext}`;
    const { driveFileId } = await uploadBoothPhotoToDrive({
      booking: ctx.booking,
      fileName,
      mimeType: parsedImg.mimeType,
      buffer: parsedImg.buffer,
      description: `${authorName}${caption ? ` — ${caption}` : ''} (${layout}/${frameId})`,
    });

    const photo: BoothPhoto = {
      id: `bp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      bookingId: ctx.booking.id,
      driveFileId,
      authorName,
      layout,
      frameId,
      caption,
      mimeType: parsedImg.mimeType,
      byteSize: parsedImg.buffer.length,
      createdAt: new Date().toISOString(),
    };
    await insertBoothPhoto(photo);

    res.status(201).json({
      photo: {
        id: photo.id,
        bookingId: photo.bookingId,
        authorName: photo.authorName,
        layout: photo.layout,
        frameId: photo.frameId,
        caption: photo.caption,
        mimeType: photo.mimeType,
        byteSize: photo.byteSize,
        createdAt: photo.createdAt,
        url: `/api/booth/photos/${encodeURIComponent(photo.id)}`,
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/booth/photos/:photoId (Admin-only moderation)
boothRouter.delete(
  '/photos/:photoId',
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const photoId = String(req.params.photoId || '').trim();
      const photo = await getBoothPhotoById(photoId);
      if (!photo) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }
      await deleteBoothPhotoById(photoId);
      if (isGoogleDriveConfigured() && photo.driveFileId) {
        await trashDriveFile(photo.driveFileId).catch(() => {});
      }
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }
);

export default boothRouter;
