export type BookingStatus = 'confirmed' | 'cancelled';

export interface Booking {
  id: string;
  userId: string;
  eventId: string;
  eventCode: string;
  eventName: string;
  eventVenue: string;
  eventDateTime: string;
  venueTimeZone?: string;
  tickets: number;
  unitPrice: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
  cancelledAt?: string;
  requestKey?: string;
  holdId?: string;
  paymentMethod?: string;
  paymentRef?: string;
  etag?: string;
}

export interface BookingIntent {
  id: string;
  userId: string;
  eventId: string;
  requestKey: string;
  tickets: number;
  expectedPrice?: number;
  expectedScheduleRevision?: number;
  booking: Booking;
  createdAt: string;
}
