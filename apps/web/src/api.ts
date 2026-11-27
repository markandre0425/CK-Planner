import {
  BookingRecord,
  CreateBookingPayload,
  AvailabilityCheckResponse,
} from './types.js';

const API_BASE_URL = '/api';

export async function fetchAllBookings(): Promise<BookingRecord[]> {
  const response = await fetch(`${API_BASE_URL}/bookings`);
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const responseBody = await response.json();

  if (!response.ok) {
    const errorMessage =
      responseBody.message || responseBody.error || 'Failed to create booking';
    throw new Error(errorMessage);
  }

  return responseBody.booking;
}

export async function deleteBookingById(bookingId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/bookings/${bookingId}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    const responseBody = await response.json();
    throw new Error(responseBody.error || 'Failed to delete booking');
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
    `${API_BASE_URL}/check-availability?${queryParams.toString()}`
  );
  if (!response.ok) {
    throw new Error('Failed to verify dates availability');
  }

  const availabilityResult =
    (await response.json()) as AvailabilityCheckResponse;
  return availabilityResult;
}
