import { EventStatus } from './Event';

export type DeliveryStatus = 'pending' | 'delivered';

/**
 * Public inventory change event persisted in the transactional outbox and streamed to live viewers.
 * Deliberately excludes customer PII and private booking details.
 */
export interface InventoryChangeEvent {
  id: string;
  eventId: string;
  version: number;
  seatsAvailable: number;
  ticketPrice: number;
  scheduleRevision: number;
  status: EventStatus;
  dateTime: string;
  venue: string;
  venueTimeZone: string;
  name: string;
  occurredAt: string;
  deliveryStatus: DeliveryStatus;
}
