// shortcut: single env-var admin without brute-force rate limiting; switch to DB users + rate limiter if multiple admins are added
import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';

const COOKIE_NAME = 'ck_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionRole = 'admin' | 'viewer';

export interface StaffAccountConfig {
  username: string;
  password: string;
  driver?: string; // optional driver ID or exact driver name (case-insensitive)
}

export interface AuthConfig {
  adminUsername: string;
  adminPassword: string;
  viewerUsername?: string;
  viewerPassword?: string;
  viewerDriver?: string;
  staffAccounts: StaffAccountConfig[];
  sessionSecret: string;
}

export interface SessionPayload {
  u: string;
  r: SessionRole;
  d?: string; // optional driver ID or name for driver-scoped staff accounts
  exp: number;
}

export function parseStaffAccountsEnv(raw: string | undefined): StaffAccountConfig[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!Array.isArray(parsed)) return [];
      const accounts: StaffAccountConfig[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const username = typeof rec.username === 'string' ? rec.username.trim() : '';
        const password = typeof rec.password === 'string' ? rec.password : '';
        const driverRaw =
          typeof rec.driver === 'string'
            ? rec.driver.trim()
            : typeof rec.driverId === 'string'
            ? rec.driverId.trim()
            : '';
        if (username && password) {
          accounts.push({
            username,
            password,
            ...(driverRaw ? { driver: driverRaw } : {}),
          });
        }
      }
      return accounts;
    } catch {
      return [];
    }
  }

  const accounts: StaffAccountConfig[] = [];
  for (const entry of trimmed.split(',')) {
    const parts = entry.split(':');
    if (parts.length < 2) continue;
    const username = parts[0].trim();
    const password = parts[1];
    const driver = parts.slice(2).join(':').trim();
    if (username && password) {
      accounts.push({
        username,
        password,
        ...(driver ? { driver } : {}),
      });
    }
  }
  return accounts;
}

export function getAuthConfig(): AuthConfig {
  const adminUsername = process.env.ADMIN_USERNAME;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const viewerUsername = process.env.VIEWER_USERNAME?.trim() || undefined;
  const viewerPassword = process.env.VIEWER_PASSWORD || undefined;
  const viewerDriver = process.env.VIEWER_DRIVER?.trim() || undefined;
  const staffAccounts = parseStaffAccountsEnv(process.env.STAFF_ACCOUNTS);
  const sessionSecret = process.env.SESSION_SECRET;

  if (!adminUsername || !adminPassword || !sessionSecret) {
    throw new Error(
      'Missing required auth environment variables: ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET'
    );
  }

  return {
    adminUsername,
    adminPassword,
    viewerUsername: viewerUsername && viewerPassword ? viewerUsername : undefined,
    viewerPassword: viewerUsername && viewerPassword ? viewerPassword : undefined,
    viewerDriver: viewerUsername && viewerPassword ? viewerDriver : undefined,
    staffAccounts,
    sessionSecret,
  };
}

export function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export interface AuthResult {
  role: SessionRole;
  driver?: string;
}

export function authenticateUser(
  username: string,
  password: string
): AuthResult | null {
  const {
    adminUsername,
    adminPassword,
    viewerUsername,
    viewerPassword,
    viewerDriver,
    staffAccounts,
  } = getAuthConfig();
  if (safeEqual(username, adminUsername) && safeEqual(password, adminPassword)) {
    return { role: 'admin' };
  }
  for (const account of staffAccounts) {
    if (safeEqual(username, account.username) && safeEqual(password, account.password)) {
      return { role: 'viewer', ...(account.driver ? { driver: account.driver } : {}) };
    }
  }
  if (
    viewerUsername &&
    viewerPassword &&
    safeEqual(username, viewerUsername) &&
    safeEqual(password, viewerPassword)
  ) {
    return { role: 'viewer', ...(viewerDriver ? { driver: viewerDriver } : {}) };
  }
  return null;
}

export function authenticateCredentials(
  username: string,
  password: string
): SessionRole | null {
  return authenticateUser(username, password)?.role ?? null;
}

export function verifyCredentials(username: string, password: string): boolean {
  return authenticateCredentials(username, password) === 'admin';
}

export function createSessionToken(
  username: string,
  secret: string,
  role: SessionRole = 'admin',
  ttlMs = SESSION_TTL_MS,
  driver?: string
): string {
  const payloadObj: SessionPayload = {
    u: username,
    r: role,
    exp: Date.now() + ttlMs,
    ...(driver ? { d: driver } : {}),
  };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string
): SessionPayload | null {
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');

  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'u' in parsed &&
      'exp' in parsed &&
      typeof parsed.u === 'string' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    ) {
      const rawRole = 'r' in parsed ? parsed.r : 'admin';
      if (rawRole !== 'admin' && rawRole !== 'viewer') {
        return null;
      }
      const rawDriver =
        'd' in parsed && typeof (parsed as Record<string, unknown>).d === 'string'
          ? ((parsed as Record<string, unknown>).d as string).trim()
          : '';
      return {
        u: parsed.u,
        r: rawRole,
        exp: parsed.exp,
        ...(rawDriver ? { d: rawDriver } : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key !== name) continue;
    const rawVal = part.slice(eqIndex + 1).trim();
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }

  return undefined;
}

function buildCookieHeader(value: string, maxAgeSeconds: number): string {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function setSessionCookie(res: Response, token: string): void {
  res.setHeader('Set-Cookie', buildCookieHeader(token, Math.floor(SESSION_TTL_MS / 1000)));
}

export function clearSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', buildCookieHeader('', 0));
}

export function getAuthenticatedSession(req: Request): SessionPayload | null {
  const { sessionSecret } = getAuthConfig();
  const token = parseCookie(req.headers.cookie, COOKIE_NAME);
  return verifySessionToken(token, sessionSecret);
}

export function requireViewer(req: Request, res: Response, next: NextFunction): void {
  try {
    const session = getAuthenticatedSession(req);
    if (!session) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  try {
    const session = getAuthenticatedSession(req);
    if (!session) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (session.r !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}
