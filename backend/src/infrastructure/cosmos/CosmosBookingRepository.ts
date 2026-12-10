import { Container } from '@azure/cosmos';
import { Booking } from '../../domain/entities/Booking';
import { Event } from '../../domain/entities/Event';
import { IBookingRepository } from '../../domain/ports/IBookingRepository';

export class CosmosBookingRepository implements IBookingRepository {
  constructor(private readonly eventsBookingsContainer: Container) {}

  async findById(_id: string): Promise<Booking | null> {
    throw new Error('Not implemented');
  }

  async findByUserId(_userId: string): Promise<Booking[]> {
    throw new Error('Not implemented');
  }

  async createBookingAndDecrementSeats(
    _booking: Booking,
    _updatedEvent: Event
  ): Promise<Booking> {
    throw new Error('Not implemented');
  }

  async cancelBookingAndRestoreSeats(
    _cancelledBooking: Booking,
    _updatedEvent: Event
  ): Promise<Booking> {
    throw new Error('Not implemented');
  }
}
