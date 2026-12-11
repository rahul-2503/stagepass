import { randomUUID } from 'node:crypto';
import { Event } from '../domain/entities/Event';
import { InventoryChangeEvent } from '../domain/entities/InventoryChangeEvent';
import { DEFAULT_VENUE_TIME_ZONE } from './validation';

/**
 * Creates a public inventory change outbox event containing zero customer PII.
 */
export function buildInventoryChangeEvent(
  event: Event,
  occurredAt: string
): InventoryChangeEvent {
  return {
    id: randomUUID(),
    eventId: event.id,
    version: event.version ?? 1,
    seatsAvailable: event.seatsAvailable,
    ticketPrice: event.ticketPrice,
    scheduleRevision: event.scheduleRevision ?? 1,
    status: event.status ?? 'active',
    dateTime: event.dateTime,
    venue: event.venue,
    venueTimeZone: event.venueTimeZone ?? DEFAULT_VENUE_TIME_ZONE,
    name: event.name,
    occurredAt,
    deliveryStatus: 'pending',
  };
}
