import { Booking } from '../domain/entities/Booking';
import { IBookingRepository } from '../domain/ports/IBookingRepository';
import { IClock } from '../domain/ports/IClock';
import { IEventReader } from '../domain/ports/IEventRepository';

export class BookingService {
  constructor(
    private readonly bookingRepo: IBookingRepository,
    private readonly eventReader: IEventReader,
    private readonly clock: IClock
  ) {}

  async bookTickets(_userId: string, _eventId: string, _tickets: number): Promise<Booking> {
    throw new Error('Not implemented');
  }

  async getMyBookings(_userId: string): Promise<Booking[]> {
    throw new Error('Not implemented');
  }

  async cancelBooking(_userId: string, _bookingId: string): Promise<Booking> {
    throw new Error('Not implemented');
  }
}
