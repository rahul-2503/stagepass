import { randomUUID } from 'node:crypto';
import { Booking } from '../domain/entities/Booking';
import { Event } from '../domain/entities/Event';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../domain/errors/DomainError';
import { IBookingRepository } from '../domain/ports/IBookingRepository';
import { IClock } from '../domain/ports/IClock';
import { IEventReader } from '../domain/ports/IEventRepository';
import { requireWholeNumber } from './validation';

/**
 * Application service enforcing ticket booking, price snapshot, and cancellation invariants.
 */
export class BookingService {
  constructor(
    private readonly bookingRepo: IBookingRepository,
    private readonly eventReader: IEventReader,
    private readonly clock: IClock
  ) {}

  async bookTickets(userId: string, eventId: string, tickets: number): Promise<Booking> {
    const validTickets = requireWholeNumber(tickets, 'Tickets', 1);
    const event = await this.requireEvent(eventId);
    const now = this.clock.now();

    this.assertEventInFuture(
      event.dateTime,
      now,
      'Cannot book tickets for a past or already started event'
    );

    if (validTickets > event.seatsAvailable) {
      throw new ConflictError(
        `Only ${event.seatsAvailable} seat(s) available, cannot book ${validTickets}`
      );
    }

    const nowIso = now.toISOString();
    const booking = this.buildConfirmedBooking(userId, event, validTickets, nowIso);
    const updatedEvent: Event = {
      ...event,
      seatsAvailable: event.seatsAvailable - validTickets,
      updatedAt: nowIso,
    };

    return this.bookingRepo.createBookingAndDecrementSeats(booking, updatedEvent);
  }

  async getMyBookings(userId: string): Promise<Booking[]> {
    return this.bookingRepo.findByUserId(userId);
  }

  async cancelBooking(userId: string, bookingId: string): Promise<Booking> {
    const booking = await this.bookingRepo.findById(bookingId);
    if (!booking) {
      throw new NotFoundError(`Booking with id '${bookingId}' was not found`);
    }
    if (booking.userId !== userId) {
      throw new ForbiddenError('Only the user who made this booking can cancel it');
    }
    if (booking.status === 'cancelled') {
      throw new ConflictError('Booking has already been cancelled');
    }

    const event = await this.requireEvent(booking.eventId);
    const now = this.clock.now();

    this.assertEventInFuture(
      event.dateTime,
      now,
      'Cannot cancel a booking after the event has started'
    );

    const nowIso = now.toISOString();
    const cancelledBooking: Booking = {
      ...booking,
      status: 'cancelled',
      cancelledAt: nowIso,
    };
    const updatedEvent: Event = {
      ...event,
      seatsAvailable: event.seatsAvailable + booking.tickets,
      updatedAt: nowIso,
    };

    return this.bookingRepo.cancelBookingAndRestoreSeats(cancelledBooking, updatedEvent);
  }

  private async requireEvent(eventId: string): Promise<Event> {
    const event = await this.eventReader.findById(eventId);
    if (!event) {
      throw new NotFoundError(`Event with id '${eventId}' was not found`);
    }
    return event;
  }

  private assertEventInFuture(eventDateTime: string, now: Date, message: string): void {
    if (new Date(eventDateTime).getTime() <= now.getTime()) {
      throw new ValidationError(message);
    }
  }

  private buildConfirmedBooking(
    userId: string,
    event: Event,
    tickets: number,
    bookedAt: string
  ): Booking {
    return {
      id: randomUUID(),
      userId,
      eventId: event.id,
      eventCode: event.eventCode,
      eventName: event.name,
      eventVenue: event.venue,
      eventDateTime: event.dateTime,
      tickets,
      unitPrice: event.ticketPrice,
      totalPrice: Math.round(event.ticketPrice * tickets * 100) / 100,
      bookedAt,
      status: 'confirmed',
    };
  }
}
