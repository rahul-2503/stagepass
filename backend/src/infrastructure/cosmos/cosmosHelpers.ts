import type { JSONObject } from '@azure/cosmos';
import { Booking } from '../../domain/entities/Booking';
import { Event } from '../../domain/entities/Event';

export interface CosmosEventDocument extends JSONObject {
  id: string;
  eventId: string;
  docType: 'EVENT';
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
  createdAt: string;
  updatedAt: string;
}

export function getCosmosStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as { code?: unknown; statusCode?: unknown };
  if (typeof err.code === 'number') return err.code;
  if (typeof err.statusCode === 'number') return err.statusCode;
  return undefined;
}

export function toCosmosEvent(event: Event): CosmosEventDocument {
  return {
    id: event.id,
    eventId: event.id,
    docType: 'EVENT',
    eventCode: event.eventCode,
    name: event.name,
    venue: event.venue,
    category: event.category,
    dateTime: event.dateTime,
    ticketPrice: event.ticketPrice,
    seatsAvailable: event.seatsAvailable,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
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
    category: String(doc.category),
    dateTime: String(doc.dateTime),
    ticketPrice: Number(doc.ticketPrice),
    seatsAvailable: Number(doc.seatsAvailable),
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
    tickets: booking.tickets,
    unitPrice: booking.unitPrice,
    totalPrice: booking.totalPrice,
    bookedAt: booking.bookedAt,
    status: booking.status,
  };
  if (booking.cancelledAt) {
    doc.cancelledAt = booking.cancelledAt;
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
    tickets: Number(doc.tickets),
    unitPrice: Number(doc.unitPrice),
    totalPrice: Number(doc.totalPrice),
    bookedAt: String(doc.bookedAt),
    status: doc.status === 'cancelled' ? 'cancelled' : 'confirmed',
    ...(typeof doc.cancelledAt === 'string' ? { cancelledAt: doc.cancelledAt } : {}),
    etag: explicitEtag ?? (typeof doc._etag === 'string' ? doc._etag : undefined),
  };
}
