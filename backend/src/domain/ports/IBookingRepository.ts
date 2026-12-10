import { Booking } from '../entities/Booking';
import { Event } from '../entities/Event';

/**
 * Persistence contract for ticket bookings and atomic seat synchronization.
 */
export interface IBookingRepository {
  findById(id: string): Promise<Booking | null>;
  findByUserId(userId: string): Promise<Booking[]>;
  createBookingAndDecrementSeats(booking: Booking, updatedEvent: Event): Promise<Booking>;
  cancelBookingAndRestoreSeats(cancelledBooking: Booking, updatedEvent: Event): Promise<Booking>;
}
