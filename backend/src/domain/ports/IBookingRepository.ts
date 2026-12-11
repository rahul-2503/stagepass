import { Booking, BookingIntent } from '../entities/Booking';
import { Event } from '../entities/Event';
import { InventoryChangeEvent } from '../entities/InventoryChangeEvent';

export interface CreateBookingOptions {
  requestKey?: string;
  expectedPrice?: number;
  expectedScheduleRevision?: number;
  outboxEvent?: InventoryChangeEvent;
}

/**
 * Persistence contract for ticket bookings, idempotency intents, and atomic seat synchronization.
 */
export interface IBookingRepository {
  findById(id: string): Promise<Booking | null>;
  findByUserId(userId: string): Promise<Booking[]>;
  findByRequestKey?(userId: string, requestKey: string): Promise<BookingIntent | null>;
  createBookingAndDecrementSeats(
    booking: Booking,
    updatedEvent: Event,
    options?: CreateBookingOptions
  ): Promise<Booking>;
  cancelBookingAndRestoreSeats(
    cancelledBooking: Booking,
    updatedEvent: Event,
    outboxEvent?: InventoryChangeEvent
  ): Promise<Booking>;
}
