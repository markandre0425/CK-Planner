export type BookingPlatform =
  | 'Facebook'
  | 'Airbnb'
  | 'Agoda'
  | 'Booking.com'
  | 'Walk-in'
  | 'Direct';

export type BookingStatus = 'confirmed' | 'pending' | 'cancelled';

export interface BookingRecord {
  id: string;
  who: string;
  where: BookingPlatform;
  when: string; // YYYY-MM-DD
  untilWhen: string; // YYYY-MM-DD
  status: BookingStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBookingPayload {
  who: string;
  where: BookingPlatform;
  when: string;
  untilWhen: string;
  status?: BookingStatus;
  notes?: string;
}

export interface AvailabilityCheckResponse {
  available: boolean;
  conflict?: {
    hasConflict: boolean;
    reason?: string;
    conflictingBooking?: BookingRecord;
  } | null;
}
