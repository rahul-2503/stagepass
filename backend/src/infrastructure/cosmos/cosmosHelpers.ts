import { createHash } from 'node:crypto';
import type { Container, JSONObject, OperationInput, OperationResponse } from '@azure/cosmos';
import { Booking, BookingIntent } from '../../domain/entities/Booking';
import { Event } from '../../domain/entities/Event';
import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';
import { GatewaySettlement, TicketHold } from '../../domain/entities/TicketHold';
import { ConcurrencyRetryError } from '../../domain/errors/DomainError';

export function getCosmosStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as { code?: unknown; statusCode?: unknown };
  if (typeof err.code === 'number') return err.code;
  if (typeof err.statusCode === 'number') return err.statusCode;
  return undefined;
}

export async function executeTransactionalBatch(
  container: Container,
  operations: OperationInput[],
  partitionKey: string,
  conflictMessage: string
): Promise<OperationResponse[]> {
  try {
    const response = await container.items.batch(operations, partitionKey);
    const responseCode = response.code ?? 200;
    const results = response.result ?? [];
    const hasRetryableCollision =
      responseCode === 412 ||
      responseCode === 409 ||
      results.some((op) => op.statusCode === 412 || op.statusCode === 409);

    if (hasRetryableCollision) {
      throw new ConcurrencyRetryError(conflictMessage);
    }

    const failedOp = results.find((op) => op.statusCode >= 400);
    if (responseCode >= 400 || failedOp) {
      const status = failedOp?.statusCode ?? responseCode;
      throw new Error(`Cosmos transactional batch failed with status ${status}`);
    }

    return results;
  } catch (error) {
    const status = getCosmosStatusCode(error);
    if (status === 412 || status === 409) {
      throw new ConcurrencyRetryError(conflictMessage);
    }
    throw error;
  }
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
  if (event.sourceUrl) {
    doc.sourceUrl = event.sourceUrl;
  }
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
    ...(typeof doc.sourceUrl === 'string' ? { sourceUrl: doc.sourceUrl } : {}),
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
  if (booking.holdId) {
    doc.holdId = booking.holdId;
  }
  if (booking.paymentMethod) {
    doc.paymentMethod = booking.paymentMethod;
  }
  if (booking.paymentRef) {
    doc.paymentRef = booking.paymentRef;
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
    ...(typeof doc.holdId === 'string' ? { holdId: doc.holdId } : {}),
    ...(typeof doc.paymentMethod === 'string' ? { paymentMethod: doc.paymentMethod } : {}),
    ...(typeof doc.paymentRef === 'string' ? { paymentRef: doc.paymentRef } : {}),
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

export function toCosmosHold(hold: TicketHold): JSONObject {
  const doc: JSONObject = {
    id: hold.id,
    docType: 'HOLD',
    eventId: hold.eventId,
    eventCode: hold.eventCode,
    eventName: hold.eventName,
    eventVenue: hold.eventVenue,
    eventDateTime: hold.eventDateTime,
    venueTimeZone: hold.venueTimeZone ?? 'Asia/Kolkata',
    userId: hold.userId,
    tickets: hold.tickets,
    unitPrice: hold.unitPrice,
    totalAmount: hold.totalAmount,
    currency: hold.currency,
    status: hold.status,
    expiresAt: hold.expiresAt,
    createdAt: hold.createdAt,
    updatedAt: hold.updatedAt,
  };
  if (hold.expectedPrice !== undefined) doc.expectedPrice = hold.expectedPrice;
  if (hold.expectedScheduleRevision !== undefined) {
    doc.expectedScheduleRevision = hold.expectedScheduleRevision;
  }
  if (hold.bookingId) doc.bookingId = hold.bookingId;
  if (hold.gatewayMethod) doc.gatewayMethod = hold.gatewayMethod;
  if (hold.gatewayRef) doc.gatewayRef = hold.gatewayRef;
  if (hold.gatewayEventId) doc.gatewayEventId = hold.gatewayEventId;
  return doc;
}

export function fromCosmosHold(doc: Record<string, unknown>, explicitEtag?: string): TicketHold {
  const rawStatus = String(doc.status ?? 'active');
  const status: TicketHold['status'] =
    rawStatus === 'confirmed' ||
    rawStatus === 'released' ||
    rawStatus === 'expired' ||
    rawStatus === 'refund_pending'
      ? rawStatus
      : 'active';

  return {
    id: String(doc.id),
    eventId: String(doc.eventId),
    eventCode: String(doc.eventCode),
    eventName: String(doc.eventName),
    eventVenue: String(doc.eventVenue),
    eventDateTime: String(doc.eventDateTime),
    ...(typeof doc.venueTimeZone === 'string' ? { venueTimeZone: doc.venueTimeZone } : {}),
    userId: String(doc.userId),
    tickets: Number(doc.tickets),
    unitPrice: Number(doc.unitPrice),
    totalAmount: Number(doc.totalAmount),
    currency: typeof doc.currency === 'string' ? doc.currency : 'INR',
    ...(typeof doc.expectedPrice === 'number' ? { expectedPrice: doc.expectedPrice } : {}),
    ...(typeof doc.expectedScheduleRevision === 'number'
      ? { expectedScheduleRevision: doc.expectedScheduleRevision }
      : {}),
    status,
    expiresAt: String(doc.expiresAt),
    createdAt: String(doc.createdAt),
    updatedAt: String(doc.updatedAt),
    ...(typeof doc.bookingId === 'string' ? { bookingId: doc.bookingId } : {}),
    ...(typeof doc.gatewayMethod === 'string' ? { gatewayMethod: doc.gatewayMethod } : {}),
    ...(typeof doc.gatewayRef === 'string' ? { gatewayRef: doc.gatewayRef } : {}),
    ...(typeof doc.gatewayEventId === 'string' ? { gatewayEventId: doc.gatewayEventId } : {}),
    etag: explicitEtag ?? (typeof doc._etag === 'string' ? doc._etag : undefined),
  };
}

export function toCosmosGatewaySettlement(settlement: GatewaySettlement): JSONObject {
  const doc: JSONObject = {
    id: settlement.id,
    docType: 'GATEWAY_EVENT',
    gatewayEventId: settlement.gatewayEventId,
    holdId: settlement.holdId,
    eventId: settlement.eventId,
    userId: settlement.userId,
    method: settlement.method,
    instrumentLabel: settlement.instrumentLabel,
    outcome: settlement.outcome,
    status: settlement.status,
    message: settlement.message,
    settledAt: settlement.settledAt,
  };
  if (settlement.booking) doc.booking = toCosmosBooking(settlement.booking);
  if (settlement.refundReference) doc.refundReference = settlement.refundReference;
  return doc;
}

export function fromCosmosGatewaySettlement(doc: Record<string, unknown>): GatewaySettlement {
  const rawMethod = String(doc.method);
  const method: GatewaySettlement['method'] =
    rawMethod === 'upi' || rawMethod === 'netbanking' ? rawMethod : 'card';
  const rawStatus = String(doc.status);
  const status: GatewaySettlement['status'] =
    rawStatus === 'confirmed' || rawStatus === 'refund_pending' ? rawStatus : 'failed';

  return {
    id: String(doc.id),
    gatewayEventId: String(doc.gatewayEventId),
    holdId: String(doc.holdId),
    eventId: String(doc.eventId),
    userId: String(doc.userId),
    method,
    instrumentLabel: String(doc.instrumentLabel),
    outcome: doc.outcome === 'failed' ? 'failed' : 'captured',
    status,
    ...(doc.booking ? { booking: fromCosmosBooking(doc.booking as Record<string, unknown>) } : {}),
    ...(typeof doc.refundReference === 'string' ? { refundReference: doc.refundReference } : {}),
    message: String(doc.message),
    settledAt: String(doc.settledAt),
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
