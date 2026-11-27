export type BookingPlatform =
  | 'Facebook'
  | 'Airbnb'
  | 'Agoda'
  | 'Booking.com'
  | 'Walk-in'
  | 'Direct';

export type BookingStatus = 'confirmed' | 'pending' | 'cancelled';

export interface Booking {
  id: string;
  who: string;
  where: BookingPlatform;
  when: string; // YYYY-MM-DD (check-in)
  untilWhen: string; // YYYY-MM-DD (check-out)
  status: BookingStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBookingInput {
  who: string;
  where: BookingPlatform;
  when: string;
  untilWhen: string;
  status?: BookingStatus;
  notes?: string;
}

export interface UpdateBookingInput {
  who?: string;
  where?: BookingPlatform;
  when?: string;
  untilWhen?: string;
  status?: BookingStatus;
  notes?: string;
}
