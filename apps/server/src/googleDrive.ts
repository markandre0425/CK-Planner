import crypto from 'node:crypto';
import type { Booking } from './types.js';
import {
  claimBookingDriveFolderId,
  getBookingById,
  getBoothDriveRootFolderId,
  saveBoothDriveRootFolderId,
} from './db.js';

export const BOOTH_ROOT_FOLDER_NAME = 'CK Stay Booth — Unit 4-224';

let cachedAccessToken: string | null = null;
let cachedExpiresAtMs = 0;

// Deduplicates simultaneous subfolder creation within the same Node process
const bookingFolderLocks = new Map<string, Promise<string>>();

export function resetDriveTokenCacheForTests(): void {
  cachedAccessToken = null;
  cachedExpiresAtMs = 0;
  bookingFolderLocks.clear();
}

export function isGoogleDriveConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_DRIVE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim()
  );
}

async function getDriveAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedAccessToken && cachedExpiresAtMs - 60_000 > now) {
    return cachedAccessToken;
  }

  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google Drive OAuth credentials are not configured.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!resp.ok) {
    throw new Error(`Google Drive OAuth token refresh failed (${resp.status}).`);
  }

  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google Drive OAuth response missing access_token.');
  }

  cachedAccessToken = data.access_token;
  const ttlSec = typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 3500;
  cachedExpiresAtMs = now + ttlSec * 1000;
  return cachedAccessToken;
}

async function verifyDriveFolderExists(folderId: string, token: string): Promise<boolean> {
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,trashed`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!resp.ok) return false;
  const data = (await resp.json()) as { id?: string; trashed?: boolean };
  return Boolean(data.id) && data.trashed !== true;
}

async function createDriveFolder(
  name: string,
  token: string,
  parentId?: string
): Promise<{ id: string; name: string }> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const resp = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  if (!resp.ok) {
    throw new Error(`Failed to create Google Drive folder (${resp.status}).`);
  }

  const created = (await resp.json()) as { id?: string; name?: string };
  if (!created.id) {
    throw new Error('Google Drive folder creation did not return an ID.');
  }
  return { id: created.id, name: created.name || name };
}

export interface DrivePersistenceDeps {
  getRootFolderId: () => Promise<string | null>;
  saveRootFolderId: (id: string) => Promise<void>;
  getBookingById: (id: string) => Promise<Booking | null>;
  claimBookingFolderId: (
    id: string,
    folderId: string,
    updatedAt: string
  ) => Promise<{ folderId: string; claimed: boolean }>;
}

const defaultDeps: DrivePersistenceDeps = {
  getRootFolderId: getBoothDriveRootFolderId,
  saveRootFolderId: saveBoothDriveRootFolderId,
  getBookingById,
  claimBookingFolderId: claimBookingDriveFolderId,
};

export async function ensureBoothRootFolder(
  deps: Pick<DrivePersistenceDeps, 'getRootFolderId' | 'saveRootFolderId'> = defaultDeps
): Promise<{ rootFolderId: string; folderName: string }> {
  const token = await getDriveAccessToken();
  const existingId = await deps.getRootFolderId();
  if (existingId && (await verifyDriveFolderExists(existingId, token))) {
    return { rootFolderId: existingId, folderName: BOOTH_ROOT_FOLDER_NAME };
  }

  const created = await createDriveFolder(BOOTH_ROOT_FOLDER_NAME, token);
  await deps.saveRootFolderId(created.id);
  return { rootFolderId: created.id, folderName: created.name };
}

function sanitizeFolderSegment(raw: string): string {
  return raw.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Guest';
}

export async function ensureBookingDriveFolder(
  booking: Booking,
  deps: DrivePersistenceDeps = defaultDeps
): Promise<string> {
  const inflight = bookingFolderLocks.get(booking.id);
  if (inflight) return inflight;

  const task = (async () => {
    const token = await getDriveAccessToken();
    const latest = (await deps.getBookingById(booking.id)) ?? booking;
    if (latest.driveFolderId && (await verifyDriveFolderExists(latest.driveFolderId, token))) {
      return latest.driveFolderId;
    }

    const { rootFolderId } = await ensureBoothRootFolder(deps);
    const folderName = `${latest.when} to ${latest.untilWhen} — ${sanitizeFolderSegment(latest.who)}`;
    const created = await createDriveFolder(folderName, token, rootFolderId);

    const claimed = await deps.claimBookingFolderId(
      latest.id,
      created.id,
      new Date().toISOString()
    );
    if (!claimed.claimed && claimed.folderId !== created.id) {
      await trashDriveFile(created.id).catch(() => {});
    }
    return claimed.folderId;
  })();

  bookingFolderLocks.set(booking.id, task);
  try {
    return await task;
  } finally {
    bookingFolderLocks.delete(booking.id);
  }
}

export async function uploadBoothPhotoToDrive(
  params: {
    booking: Booking;
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png';
    buffer: Buffer;
    description?: string;
  },
  deps: DrivePersistenceDeps = defaultDeps
): Promise<{ driveFileId: string }> {
  const token = await getDriveAccessToken();
  const folderId = await ensureBookingDriveFolder(params.booking, deps);

  const boundary = `ck_booth_${crypto.randomBytes(12).toString('hex')}`;
  const metadataJson = JSON.stringify({
    name: params.fileName,
    parents: [folderId],
    ...(params.description ? { description: params.description } : {}),
  });

  const prefix = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataJson}\r\n--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`,
    'utf8'
  );
  const suffix = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const multipartBody = Buffer.concat([prefix, params.buffer, suffix]);

  const resp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(multipartBody.length),
      },
      body: multipartBody,
    }
  );

  if (!resp.ok) {
    throw new Error(`Google Drive upload failed (${resp.status}).`);
  }

  const uploaded = (await resp.json()) as { id?: string };
  if (!uploaded.id) {
    throw new Error('Google Drive upload did not return a file ID.');
  }
  return { driveFileId: uploaded.id };
}

export async function downloadBoothPhotoFromDrive(
  driveFileId: string
): Promise<{ buffer: Buffer; contentType: string }> {
  const token = await getDriveAccessToken();
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (!resp.ok) {
    throw new Error(`Google Drive download failed (${resp.status}).`);
  }

  const arrayBuf = await resp.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    contentType: resp.headers.get('content-type') || 'image/jpeg',
  };
}

export async function trashDriveFile(driveFileId: string): Promise<void> {
  const token = await getDriveAccessToken();
  await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
}
