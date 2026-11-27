import {
  BookingRecord,
  BookingStatus,
  CreateBookingPayload,
  AvailabilityCheckResponse,
} from './types.js';

const API_BASE_URL = '/api';

export class UnauthorizedError extends Error {
  constructor(message = 'Session expired. Please sign in again.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export interface SessionStatus {
  authenticated: boolean;
  username?: string;
}

async function parseJsonSafe(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function fetchSession(): Promise<SessionStatus> {
  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error(`Failed to check session: ${response.statusText}`);
  }
  return (await response.json()) as SessionStatus;
}

export async function loginAdmin(
  username: string,
  password: string
): Promise<SessionStatus> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    if (typeof body.error === 'string') {
      throw new Error(body.error);
    }
    throw new Error(
      response.status >= 500
        ? 'Server error. Check Vercel runtime logs.'
        : 'Invalid username or password.'
    );
  }
  return body as unknown as SessionStatus;
}

export async function logoutAdmin(): Promise<void> {
  await fetch(`${API_BASE_URL}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}

export async function fetchAllBookings(): Promise<BookingRecord[]> {
  const response = await fetch(`${API_BASE_URL}/bookings`, {
    credentials: 'include',
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch bookings: ${response.statusText}`);
  }
  const responseBody = await response.json();
  return responseBody.bookings || [];
}

export async function createNewBooking(
  payload: CreateBookingPayload
): Promise<BookingRecord> {
  const response = await fetch(`${API_BASE_URL}/bookings`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  const responseBody = await parseJsonSafe(response);

  if (!response.ok) {
    const errorMessage =
      (typeof responseBody.message === 'string' && responseBody.message) ||
      (typeof responseBody.error === 'string' && responseBody.error) ||
      'Failed to create booking';
    throw new Error(errorMessage);
  }

  return responseBody.booking as BookingRecord;
}

export async function updateBookingStatus(
  bookingId: string,
  status: BookingStatus
): Promise<BookingRecord> {
  const response = await fetch(`${API_BASE_URL}/bookings/${bookingId}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  const responseBody = await parseJsonSafe(response);
  if (!response.ok) {
    const errorMessage =
      (typeof responseBody.message === 'string' && responseBody.message) ||
      (typeof responseBody.error === 'string' && responseBody.error) ||
      'Failed to update booking';
    throw new Error(errorMessage);
  }

  return responseBody.booking as BookingRecord;
}

export async function deleteBookingById(bookingId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/bookings/${bookingId}`, {
    method: 'DELETE',
    credentials: 'include',
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    const responseBody = await parseJsonSafe(response);
    throw new Error(
      typeof responseBody.error === 'string'
        ? responseBody.error
        : 'Failed to delete booking'
    );
  }
}

export async function checkDatesAvailability(
  when: string,
  untilWhen: string,
  excludeId?: string
): Promise<AvailabilityCheckResponse> {
  const queryParams = new URLSearchParams({ when, untilWhen });
  if (excludeId) {
    queryParams.append('excludeId', excludeId);
  }

  const response = await fetch(
    `${API_BASE_URL}/check-availability?${queryParams.toString()}`,
    { credentials: 'include' }
  );
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  if (!response.ok) {
    throw new Error('Failed to verify dates availability');
  }

  const availabilityResult =
    (await response.json()) as AvailabilityCheckResponse;
  return availabilityResult;
}
