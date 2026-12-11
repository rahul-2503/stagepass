import { createHash } from 'node:crypto';
import type { JSONObject } from '@azure/cosmos';
import { Booking, BookingIntent } from '../../domain/entities/Booking';
import { Event } from '../../domain/entities/Event';
import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';

export function getCosmosStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as { code?: unknown; statusCode?: unknown };
  if (typeof err.code === 'number') return err.code;
  if (typeof err.statusCode === 'number') return err.statusCode;
  return undefined;
}

function hashKey(raw: string): string {
  return createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

export function toBookingIntentDocId(userId: string, requestKey: string): string {
  return `idem_book_${hashKey(`${userId}:${requestKey}`)}`;
}

export function toSeatAddIntentDocId(
  actorId: string,
  eventId: string,
  requestKey: string
): string {
  return `idem_seats_${hashKey(`${actorId}:${eventId}:${requestKey}`)}`;
}

export function toCosmosEvent(event: Event): JSONObject {
  const doc: JSONObject = {
    id: event.id,
    eventId: event.id,
    docType: 'EVENT',
    eventCode: event.eventCode,
    name: event.name,
    venue: event.venue,
    venueTimeZone: event.venueTimeZone ?? 'Asia/Kolkata',
    category: event.category,
    dateTime: event.dateTime,
    ticketPrice: event.ticketPrice,
    seatsAvailable: event.seatsAvailable,
    version: event.version ?? 1,
    metadataVersion: event.metadataVersion ?? 1,
    scheduleRevision: event.scheduleRevision ?? 1,
    status: event.status ?? 'active',
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
  if (event.archivedAt) {
    doc.archivedAt = event.archivedAt;
  }
  return doc;
}

export function fromCosmosEvent(
  doc: Record<string, unknown>,
  explicitEtag?: string
): Event {
  return {
    id: String(doc.id),
    eventCode: String(doc.eventCode),
    name: String(doc.name),
    venue: String(doc.venue),
    venueTimeZone: typeof doc.venueTimeZone === 'string' ? doc.venueTimeZone : 'Asia/Kolkata',
    category: String(doc.category),
    dateTime: String(doc.dateTime),
    ticketPrice: Number(doc.ticketPrice),
    seatsAvailable: Number(doc.seatsAvailable),
    version: typeof doc.version === 'number' ? doc.version : 1,
    metadataVersion: typeof doc.metadataVersion === 'number' ? doc.metadataVersion : 1,
    scheduleRevision: typeof doc.scheduleRevision === 'number' ? doc.scheduleRevision : 1,
    status: doc.status === 'archived' ? 'archived' : 'active',
    ...(typeof doc.archivedAt === 'string' ? { archivedAt: doc.archivedAt } : {}),
    createdAt: String(doc.createdAt),
    updatedAt: String(doc.updatedAt),
    etag: explicitEtag ?? (typeof doc._etag === 'string' ? doc._etag : undefined),
  };
}

export function toCosmosBooking(booking: Booking): JSONObject {
  const doc: JSONObject = {
    id: booking.id,
    docType: 'BOOKING',
    userId: booking.userId,
    eventId: booking.eventId,
    eventCode: booking.eventCode,
    eventName: booking.eventName,
    eventVenue: booking.eventVenue,
    eventDateTime: booking.eventDateTime,
    venueTimeZone: booking.venueTimeZone ?? 'Asia/Kolkata',
    tickets: booking.tickets,
    unitPrice: booking.unitPrice,
    totalPrice: booking.totalPrice,
    bookedAt: booking.bookedAt,
    status: booking.status,
  };
  if (booking.cancelledAt) {
    doc.cancelledAt = booking.cancelledAt;
  }
  if (booking.requestKey) {
    doc.requestKey = booking.requestKey;
  }
  return doc;
}

export function fromCosmosBooking(
  doc: Record<string, unknown>,
  explicitEtag?: string
): Booking {
  return {
    id: String(doc.id),
    userId: String(doc.userId),
    eventId: String(doc.eventId),
    eventCode: String(doc.eventCode),
    eventName: String(doc.eventName),
    eventVenue: String(doc.eventVenue),
    eventDateTime: String(doc.eventDateTime),
    ...(typeof doc.venueTimeZone === 'string' ? { venueTimeZone: doc.venueTimeZone } : {}),
    tickets: Number(doc.tickets),
    unitPrice: Number(doc.unitPrice),
    totalPrice: Number(doc.totalPrice),
    bookedAt: String(doc.bookedAt),
    status: doc.status === 'cancelled' ? 'cancelled' : 'confirmed',
    ...(typeof doc.cancelledAt === 'string' ? { cancelledAt: doc.cancelledAt } : {}),
    ...(typeof doc.requestKey === 'string' ? { requestKey: doc.requestKey } : {}),
    etag: explicitEtag ?? (typeof doc._etag === 'string' ? doc._etag : undefined),
  };
}

export function toCosmosBookingIntent(intent: BookingIntent): JSONObject {
  const doc: JSONObject = {
    id: intent.id,
    docType: 'BOOKING_INTENT',
    userId: intent.userId,
    eventId: intent.eventId,
    requestKey: intent.requestKey,
    tickets: intent.tickets,
    booking: toCosmosBooking(intent.booking),
    createdAt: intent.createdAt,
  };
  if (intent.expectedPrice !== undefined) {
    doc.expectedPrice = intent.expectedPrice;
  }
  if (intent.expectedScheduleRevision !== undefined) {
    doc.expectedScheduleRevision = intent.expectedScheduleRevision;
  }
  return doc;
}

export function fromCosmosBookingIntent(doc: Record<string, unknown>): BookingIntent {
  return {
    id: String(doc.id),
    userId: String(doc.userId),
    eventId: String(doc.eventId),
    requestKey: String(doc.requestKey),
    tickets: Number(doc.tickets),
    ...(typeof doc.expectedPrice === 'number' ? { expectedPrice: doc.expectedPrice } : {}),
    ...(typeof doc.expectedScheduleRevision === 'number'
      ? { expectedScheduleRevision: doc.expectedScheduleRevision }
      : {}),
    booking: fromCosmosBooking((doc.booking ?? {}) as Record<string, unknown>),
    createdAt: String(doc.createdAt),
  };
}

export function toCosmosInventoryEvent(change: InventoryChangeEvent): JSONObject {
  return {
    id: change.id,
    docType: 'INVENTORY_EVENT',
    eventId: change.eventId,
    version: change.version,
    seatsAvailable: change.seatsAvailable,
    ticketPrice: change.ticketPrice,
    scheduleRevision: change.scheduleRevision,
    status: change.status,
    dateTime: change.dateTime,
    venue: change.venue,
    venueTimeZone: change.venueTimeZone,
    name: change.name,
    occurredAt: change.occurredAt,
    deliveryStatus: change.deliveryStatus,
  };
}

export function fromCosmosInventoryEvent(doc: Record<string, unknown>): InventoryChangeEvent {
  return {
    id: String(doc.id),
    eventId: String(doc.eventId),
    version: Number(doc.version),
    seatsAvailable: Number(doc.seatsAvailable),
    ticketPrice: Number(doc.ticketPrice),
    scheduleRevision: Number(doc.scheduleRevision ?? 1),
    status: doc.status === 'archived' ? 'archived' : 'active',
    dateTime: String(doc.dateTime),
    venue: String(doc.venue),
    venueTimeZone: typeof doc.venueTimeZone === 'string' ? doc.venueTimeZone : 'Asia/Kolkata',
    name: String(doc.name),
    occurredAt: String(doc.occurredAt),
    deliveryStatus: doc.deliveryStatus === 'delivered' ? 'delivered' : 'pending',
  };
}
