import crypto from 'node:crypto';
import type { Response } from 'express';
import { safeEqual } from './auth.js';
import type { BoothWindowState } from './types.js';

export const DEFAULT_UNIT_LOCKBOX_PIN = '2424';
export const DEFAULT_PUBLIC_BASE_URL = 'https://cktransientinn.tech';
export const BOOTH_COOKIE_NAME = 'ck_booth';
export const MAX_BOOTH_PHOTOS_PER_BOOKING = 50;
export const MAX_BOOTH_IMAGE_BYTES = 3_500_000;
export const GRACE_WINDOW_MS = 72 * 60 * 60 * 1000; // check-out + 3 days
export const PIN_COLLISION_BUFFER_MS = 14 * 24 * 60 * 60 * 1000;

export function getPublicBaseUrl(): string {
  const raw = process.env.PUBLIC_BASE_URL?.trim();
  if (!raw) return DEFAULT_PUBLIC_BASE_URL;
  return raw.replace(/\/+$/, '');
}

export interface BoothWindowInfo {
  state: BoothWindowState;
  checkInAtMs: number;
  checkOutAtMs: number;
  graceEndsAtMs: number;
  nowMs: number;
}

// Baguio / Philippines local time is fixed UTC+8 with no DST.
export function computeBoothWindow(
  whenIso: string,
  untilWhenIso: string,
  nowMs = Date.now()
): BoothWindowInfo {
  const checkInAtMs = Date.parse(`${whenIso.trim()}T14:00:00+08:00`);
  const checkOutAtMs = Date.parse(`${untilWhenIso.trim()}T11:00:00+08:00`);

  if (!Number.isFinite(checkInAtMs) || !Number.isFinite(checkOutAtMs) || checkOutAtMs <= checkInAtMs) {
    return {
      state: 'expired',
      checkInAtMs: Number.isFinite(checkInAtMs) ? checkInAtMs : 0,
      checkOutAtMs: Number.isFinite(checkOutAtMs) ? checkOutAtMs : 0,
      graceEndsAtMs: 0,
      nowMs,
    };
  }

  const graceEndsAtMs = checkOutAtMs + GRACE_WINDOW_MS;
  let state: BoothWindowState;
  if (nowMs < checkInAtMs) {
    state = 'before_checkin';
  } else if (nowMs < checkOutAtMs) {
    state = 'active_stay';
  } else if (nowMs < graceEndsAtMs) {
    state = 'grace_download_only';
  } else {
    state = 'expired';
  }

  return { state, checkInAtMs, checkOutAtMs, graceEndsAtMs, nowMs };
}

export function generateNonCollidingBoothPin(params: {
  when: string;
  untilWhen: string;
  existingBookings: Array<{
    id: string;
    when: string;
    untilWhen: string;
    status: string;
    boothPin?: string;
  }>;
  excludeBookingId?: string;
  avoidPins?: string[];
}): string {
  const targetStart = Date.parse(`${params.when.trim()}T00:00:00+08:00`);
  const targetEnd = Date.parse(`${params.untilWhen.trim()}T23:59:59+08:00`);

  const forbidden = new Set<string>(['0000']);
  for (const pin of params.avoidPins ?? []) {
    if (pin && pin.trim()) forbidden.add(pin.trim());
  }

  for (const b of params.existingBookings) {
    if (b.id === params.excludeBookingId) continue;
    if (b.status === 'cancelled' || !b.boothPin) continue;
    const bStart = Date.parse(`${b.when.trim()}T00:00:00+08:00`);
    const bEnd = Date.parse(`${b.untilWhen.trim()}T23:59:59+08:00`);
    const overlaps =
      !Number.isFinite(targetStart) ||
      !Number.isFinite(targetEnd) ||
      !Number.isFinite(bStart) ||
      !Number.isFinite(bEnd) ||
      (bStart - PIN_COLLISION_BUFFER_MS <= targetEnd &&
        bEnd + PIN_COLLISION_BUFFER_MS >= targetStart);
    if (overlaps) {
      forbidden.add(b.boothPin.trim());
    }
  }

  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = String(crypto.randomInt(1000, 10000));
    if (!forbidden.has(candidate)) {
      return candidate;
    }
  }

  // Deterministic fallback scan if random attempts ever collided in a synthetic stress test
  for (let code = 1000; code <= 9999; code++) {
    const candidate = String(code);
    if (!forbidden.has(candidate)) return candidate;
  }
  return String(crypto.randomInt(1000, 10000));
}

export function createSignedBoothLinkToken(
  bookingId: string,
  boothPin: string,
  secret: string
): string {
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`booth-link:${bookingId}:${boothPin}`)
    .digest('base64url')
    .slice(0, 14);
  return `${bookingId}.${sig}`;
}

export function parseSignedBoothLinkToken(
  token: string
): { bookingId: string; sig: string } | null {
  const trimmed = token.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return null;
  const bookingId = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!bookingId || sig.length < 10 || sig.length > 32) return null;
  return { bookingId, sig };
}

export function verifySignedBoothLinkToken(
  token: string,
  bookingId: string,
  boothPin: string,
  secret: string
): boolean {
  const parsed = parseSignedBoothLinkToken(token);
  if (!parsed || parsed.bookingId !== bookingId || !boothPin) return false;
  const expected = createSignedBoothLinkToken(bookingId, boothPin, secret);
  return safeEqual(token.trim(), expected);
}

export function buildBookingBoothUrl(
  bookingId: string,
  boothPin: string,
  secret: string,
  baseUrl = getPublicBaseUrl()
): { boothToken: string; boothUrl: string } {
  const boothToken = createSignedBoothLinkToken(bookingId, boothPin, secret);
  return {
    boothToken,
    boothUrl: `${baseUrl.replace(/\/+$/, '')}/booth/s/${boothToken}`,
  };
}

export interface BoothCookiePayload {
  b: string; // bookingId
  p: string; // boothPin (rotating pin invalidates cookie)
  exp: number;
}

export function createBoothCookieToken(
  bookingId: string,
  boothPin: string,
  expMs: number,
  secret: string
): string {
  const payloadObj: BoothCookiePayload = { b: bookingId, p: boothPin, exp: expMs };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`booth-cookie:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyBoothCookieToken(
  raw: string | undefined,
  secret: string,
  nowMs = Date.now()
): BoothCookiePayload | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`booth-cookie:${payload}`)
    .digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as BoothCookiePayload).b === 'string' &&
      typeof (parsed as BoothCookiePayload).p === 'string' &&
      typeof (parsed as BoothCookiePayload).exp === 'number' &&
      (parsed as BoothCookiePayload).exp > nowMs
    ) {
      return parsed as BoothCookiePayload;
    }
    return null;
  } catch {
    return null;
  }
}

function buildBoothCookieHeader(value: string, maxAgeSeconds: number): string {
  const parts = [
    `${BOOTH_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'Path=/api/booth',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function setBoothSessionCookie(
  res: Response,
  token: string,
  maxAgeSeconds: number
): void {
  res.setHeader('Set-Cookie', buildBoothCookieHeader(token, maxAgeSeconds));
}

export function clearBoothSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', buildBoothCookieHeader('', 0));
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function parseAndValidateBoothImageDataUrl(
  raw: unknown,
  maxBytes = MAX_BOOTH_IMAGE_BYTES
): { ok: true; mimeType: 'image/jpeg' | 'image/png'; buffer: Buffer } | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, error: 'Image data is required.' };
  }
  const match = raw.trim().match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return { ok: false, error: 'Only JPEG and PNG image uploads are supported.' };
  }

  const mimeType = match[1] as 'image/jpeg' | 'image/png';
  const base64Clean = match[2].replace(/\s+/g, '');
  if (!base64Clean || base64Clean.length > Math.ceil((maxBytes * 4) / 3) + 16) {
    return { ok: false, error: 'Image exceeds the 3.5 MB size limit.' };
  }

  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) {
    return { ok: false, error: 'Image exceeds the 3.5 MB size limit.' };
  }

  if (mimeType === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return { ok: false, error: 'Invalid JPEG file header.' };
    }
  } else {
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_MAGIC)) {
      return { ok: false, error: 'Invalid PNG file header.' };
    }
  }

  return { ok: true, mimeType, buffer };
}
