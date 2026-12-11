import { randomUUID } from 'node:crypto';
import { Booking } from '../domain/entities/Booking';
import { Event } from '../domain/entities/Event';
import { ConflictError, ValidationError } from '../domain/errors/DomainError';
import { DEFAULT_VENUE_TIME_ZONE } from './validation';

export interface QuoteExpectation {
  expectedPrice?: number;
  expectedScheduleRevision?: number;
}

export function assertEventInFuture(event: Event, now: Date, message: string): void {
  if (new Date(event.dateTime).getTime() <= now.getTime()) {
    throw new ValidationError(message, {
      reason: 'EVENT_STARTED',
      eventId: event.id,
      dateTime: event.dateTime,
    });
  }
}

export function assertQuoteMatches(event: Event, options?: QuoteExpectation): void {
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

export function assertSufficientSeats(event: Event, requestedTickets: number): void {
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

export function buildConfirmedBooking(
  userId: string,
  event: Event,
  tickets: number,
  bookedAt: string,
  extras?: {
    requestKey?: string;
    holdId?: string;
    paymentMethod?: string;
    paymentRef?: string;
  }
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
    ...(extras?.requestKey ? { requestKey: extras.requestKey } : {}),
    ...(extras?.holdId ? { holdId: extras.holdId } : {}),
    ...(extras?.paymentMethod ? { paymentMethod: extras.paymentMethod } : {}),
    ...(extras?.paymentRef ? { paymentRef: extras.paymentRef } : {}),
  };
}
