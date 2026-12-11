import { randomUUID } from 'node:crypto';
import { Booking, BookingIntent } from '../domain/entities/Booking';
import { Event } from '../domain/entities/Event';
import { InventoryChangeEvent } from '../domain/entities/InventoryChangeEvent';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../domain/errors/DomainError';
import { IBookingRepository } from '../domain/ports/IBookingRepository';
import { IClock } from '../domain/ports/IClock';
import { IEventReader } from '../domain/ports/IEventRepository';
import { retryOnConcurrency } from './concurrency';
import { buildInventoryChangeEvent } from './inventoryEvents';
import { DEFAULT_VENUE_TIME_ZONE, requireWholeNumber } from './validation';

export interface BookTicketsOptions {
  requestKey?: string;
  expectedPrice?: number;
  expectedScheduleRevision?: number;
}

/**
 * Application service enforcing ticket booking, idempotency, price/schedule snapshots, and cancellation invariants.
 */
export class BookingService {
  constructor(
    private readonly bookingRepo: IBookingRepository,
    private readonly eventReader: IEventReader,
    private readonly clock: IClock,
    private readonly onInventoryChange?: (change: InventoryChangeEvent) => void
  ) {}

  async bookTickets(
    userId: string,
    eventId: string,
    tickets: number,
    options?: BookTicketsOptions
  ): Promise<Booking> {
    const validTickets = requireWholeNumber(tickets, 'Tickets', 1);
    const requestKey = options?.requestKey?.trim() || undefined;

    if (requestKey && this.bookingRepo.findByRequestKey) {
      const existingIntent = await this.bookingRepo.findByRequestKey(userId, requestKey);
      if (existingIntent) {
        this.assertMatchingIntent(existingIntent, eventId, validTickets, options);
        return existingIntent.booking;
      }
    }

    return retryOnConcurrency(async () => {
      if (requestKey && this.bookingRepo.findByRequestKey) {
        const existingIntent = await this.bookingRepo.findByRequestKey(userId, requestKey);
        if (existingIntent) {
          this.assertMatchingIntent(existingIntent, eventId, validTickets, options);
          return existingIntent.booking;
        }
      }

      const event = await this.requireActiveEvent(eventId);
      const now = this.clock.now();

      this.assertEventInFuture(
        event,
        now,
        'Cannot book tickets for a past or already started event'
      );

      this.assertQuoteMatches(event, options);
      this.assertSufficientSeats(event, validTickets);

      const nowIso = now.toISOString();
      const booking = this.buildConfirmedBooking(userId, event, validTickets, nowIso, requestKey);
      const updatedEvent: Event = {
        ...event,
        seatsAvailable: event.seatsAvailable - validTickets,
        version: (event.version ?? 1) + 1,
        updatedAt: nowIso,
      };
      const outboxEvent = buildInventoryChangeEvent(updatedEvent, nowIso);

      const saved = await this.bookingRepo.createBookingAndDecrementSeats(
        booking,
        updatedEvent,
        {
          requestKey,
          expectedPrice: options?.expectedPrice,
          expectedScheduleRevision: options?.expectedScheduleRevision,
          outboxEvent,
        }
      );
      this.onInventoryChange?.(outboxEvent);
      return saved;
    }, 'Event seat availability changed while booking; please retry');
  }

  async getMyBookings(userId: string): Promise<Booking[]> {
    return this.bookingRepo.findByUserId(userId);
  }

  async getBookingByRequestKey(userId: string, requestKey: string): Promise<Booking | null> {
    const trimmed = requestKey.trim();
    if (!trimmed || !this.bookingRepo.findByRequestKey) {
      return null;
    }
    const intent = await this.bookingRepo.findByRequestKey(userId, trimmed);
    if (!intent || intent.userId !== userId) {
      return null;
    }
    return intent.booking;
  }

  async cancelBooking(userId: string, bookingId: string): Promise<Booking> {
    return retryOnConcurrency(async () => {
      const booking = await this.bookingRepo.findById(bookingId);
      if (!booking) {
        throw new NotFoundError(`Booking with id '${bookingId}' was not found`);
      }
      if (booking.userId !== userId) {
        throw new ForbiddenError('Only the user who made this booking can cancel it');
      }
      if (booking.status === 'cancelled') {
        throw new ConflictError('This booking has already been cancelled.', {
          reason: 'ALREADY_CANCELLED',
          bookingId: booking.id,
        });
      }

      const event = await this.requireEventForCancellation(booking.eventId);
      const now = this.clock.now();

      this.assertEventInFuture(
        event,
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
        version: (event.version ?? 1) + 1,
        updatedAt: nowIso,
      };
      const outboxEvent = buildInventoryChangeEvent(updatedEvent, nowIso);

      const saved = await this.bookingRepo.cancelBookingAndRestoreSeats(
        cancelledBooking,
        updatedEvent,
        outboxEvent
      );
      this.onInventoryChange?.(outboxEvent);
      return saved;
    }, 'Booking or event was modified concurrently; please retry');
  }

  private async requireActiveEvent(eventId: string): Promise<Event> {
    const event = await this.eventReader.findById(eventId);
    if (!event || event.status === 'archived') {
      throw new NotFoundError(`Event with id '${eventId}' was not found`);
    }
    return event;
  }

  private async requireEventForCancellation(eventId: string): Promise<Event> {
    const event = this.eventReader.findByIdIncludingArchived
      ? await this.eventReader.findByIdIncludingArchived(eventId)
      : await this.eventReader.findById(eventId);
    if (!event) {
      throw new NotFoundError(`Event with id '${eventId}' no longer exists`);
    }
    return event;
  }

  private assertEventInFuture(event: Event, now: Date, message: string): void {
    if (new Date(event.dateTime).getTime() <= now.getTime()) {
      throw new ValidationError(message, {
        reason: 'EVENT_STARTED',
        eventId: event.id,
        dateTime: event.dateTime,
      });
    }
  }

  private assertQuoteMatches(event: Event, options?: BookTicketsOptions): void {
    if (options?.expectedPrice !== undefined && event.ticketPrice !== options.expectedPrice) {
      throw new ConflictError(
        `Ticket price changed from ₹${options.expectedPrice} to ₹${event.ticketPrice}. Please confirm the updated total.`,
        {
          reason: 'PRICE_CHANGED',
          eventId: event.id,
          expectedPrice: options.expectedPrice,
          currentPrice: event.ticketPrice,
          seatsAvailable: event.seatsAvailable,
          currentVersion: event.version ?? 1,
          scheduleRevision: event.scheduleRevision ?? 1,
        }
      );
    }

    const currentRevision = event.scheduleRevision ?? 1;
    if (
      options?.expectedScheduleRevision !== undefined &&
      currentRevision !== options.expectedScheduleRevision
    ) {
      throw new ConflictError(
        'Event schedule or details were updated. Please review the current show details before confirming.',
        {
          reason: 'SCHEDULE_CHANGED',
          eventId: event.id,
          dateTime: event.dateTime,
          venue: event.venue,
          venueTimeZone: event.venueTimeZone ?? DEFAULT_VENUE_TIME_ZONE,
          ticketPrice: event.ticketPrice,
          seatsAvailable: event.seatsAvailable,
          currentVersion: event.version ?? 1,
          scheduleRevision: currentRevision,
        }
      );
    }
  }

  private assertSufficientSeats(event: Event, requestedTickets: number): void {
    if (event.seatsAvailable === 0) {
      throw new ConflictError('This event has sold out.', {
        reason: 'SOLD_OUT',
        eventId: event.id,
        seatsAvailable: 0,
        currentVersion: event.version ?? 1,
        ticketPrice: event.ticketPrice,
        scheduleRevision: event.scheduleRevision ?? 1,
      });
    }

    if (requestedTickets > event.seatsAvailable) {
      const message =
        event.seatsAvailable === 1
          ? 'Only 1 ticket is left'
          : `Only ${event.seatsAvailable} tickets are available`;
      throw new ConflictError(message, {
        reason: 'INSUFFICIENT_SEATS',
        eventId: event.id,
        seatsAvailable: event.seatsAvailable,
        requestedTickets,
        currentVersion: event.version ?? 1,
        ticketPrice: event.ticketPrice,
        scheduleRevision: event.scheduleRevision ?? 1,
      });
    }
  }

  private assertMatchingIntent(
    intent: BookingIntent,
    eventId: string,
    tickets: number,
    options?: BookTicketsOptions
  ): void {
    if (
      intent.eventId !== eventId ||
      intent.tickets !== tickets ||
      intent.expectedPrice !== options?.expectedPrice ||
      intent.expectedScheduleRevision !== options?.expectedScheduleRevision
    ) {
      throw new ConflictError(
        'Request key cannot be reused with different purchase parameters.',
        { reason: 'IDEMPOTENCY_MISMATCH', requestKey: intent.requestKey }
      );
    }
  }

  private buildConfirmedBooking(
    userId: string,
    event: Event,
    tickets: number,
    bookedAt: string,
    requestKey?: string
  ): Booking {
    return {
      id: randomUUID(),
      userId,
      eventId: event.id,
      eventCode: event.eventCode,
      eventName: event.name,
      eventVenue: event.venue,
      eventDateTime: event.dateTime,
      venueTimeZone: event.venueTimeZone ?? DEFAULT_VENUE_TIME_ZONE,
      tickets,
      unitPrice: event.ticketPrice,
      totalPrice: Math.round(event.ticketPrice * tickets * 100) / 100,
      bookedAt,
      status: 'confirmed',
      ...(requestKey ? { requestKey } : {}),
    };
  }
}
