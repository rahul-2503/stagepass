import { Booking, BookingIntent } from '../domain/entities/Booking';
import { Event } from '../domain/entities/Event';
import { InventoryChangeEvent } from '../domain/entities/InventoryChangeEvent';
import { ConflictError, ForbiddenError, NotFoundError } from '../domain/errors/DomainError';
import { IBookingRepository } from '../domain/ports/IBookingRepository';
import { IClock } from '../domain/ports/IClock';
import { IEventReader } from '../domain/ports/IEventRepository';
import {
  assertEventInFuture,
  assertQuoteMatches,
  assertSufficientSeats,
  buildConfirmedBooking,
} from './bookingGuards';
import { retryOnConcurrency } from './concurrency';
import { buildInventoryChangeEvent } from './inventoryEvents';
import { requireWholeNumber } from './validation';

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
    private readonly onInventoryChange?: (change: InventoryChangeEvent) => void,
    private readonly reclaimExpiredHolds?: (eventId: string) => Promise<void>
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

    if (this.reclaimExpiredHolds) {
      await this.reclaimExpiredHolds(eventId).catch(() => undefined);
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

      assertEventInFuture(
        event,
        now,
        'Cannot book tickets for a past or already started event'
      );

      assertQuoteMatches(event, options);
      assertSufficientSeats(event, validTickets);

      const nowIso = now.toISOString();
      const booking = buildConfirmedBooking(userId, event, validTickets, nowIso, {
        requestKey,
      });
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

      assertEventInFuture(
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
}
