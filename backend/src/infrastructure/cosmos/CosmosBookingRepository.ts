import { Container, OperationInput } from '@azure/cosmos';
import { Booking, BookingIntent } from '../../domain/entities/Booking';
import { Event } from '../../domain/entities/Event';
import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';
import { ConcurrencyRetryError } from '../../domain/errors/DomainError';
import {
  CreateBookingOptions,
  IBookingRepository,
} from '../../domain/ports/IBookingRepository';
import {
  fromCosmosBooking,
  fromCosmosBookingIntent,
  getCosmosStatusCode,
  toBookingIntentDocId,
  toCosmosBooking,
  toCosmosBookingIntent,
  toCosmosEvent,
  toCosmosInventoryEvent,
} from './cosmosHelpers';

/**
 * Azure Cosmos DB repository managing bookings, idempotency intents, outbox events, and atomic seat updates via TransactionalBatch.
 */
export class CosmosBookingRepository implements IBookingRepository {
  constructor(private readonly eventsBookingsContainer: Container) {}

  async findById(id: string): Promise<Booking | null> {
    const { resources } = await this.eventsBookingsContainer.items
      .query({
        query: "SELECT * FROM c WHERE c.id = @id AND c.docType = 'BOOKING'",
        parameters: [{ name: '@id', value: id }],
      })
      .fetchAll();

    return resources.length > 0 ? fromCosmosBooking(resources[0]) : null;
  }

  async findByUserId(userId: string): Promise<Booking[]> {
    const { resources } = await this.eventsBookingsContainer.items
      .query({
        query:
          "SELECT * FROM c WHERE c.docType = 'BOOKING' AND c.userId = @userId ORDER BY c.bookedAt DESC",
        parameters: [{ name: '@userId', value: userId }],
      })
      .fetchAll();

    return resources.map((doc) => fromCosmosBooking(doc));
  }

  async findByRequestKey(userId: string, requestKey: string): Promise<BookingIntent | null> {
    const { resources } = await this.eventsBookingsContainer.items
      .query({
        query:
          "SELECT * FROM c WHERE c.docType = 'BOOKING_INTENT' AND c.userId = @userId AND c.requestKey = @requestKey",
        parameters: [
          { name: '@userId', value: userId },
          { name: '@requestKey', value: requestKey },
        ],
      })
      .fetchAll();

    return resources.length > 0 ? fromCosmosBookingIntent(resources[0]) : null;
  }

  async createBookingAndDecrementSeats(
    booking: Booking,
    updatedEvent: Event,
    options?: CreateBookingOptions
  ): Promise<Booking> {
    const operations: OperationInput[] = [
      {
        operationType: 'Replace',
        id: updatedEvent.id,
        resourceBody: toCosmosEvent(updatedEvent),
        ...(updatedEvent.etag ? { ifMatch: updatedEvent.etag } : {}),
      },
      {
        operationType: 'Create',
        resourceBody: toCosmosBooking(booking),
      },
    ];

    if (options?.requestKey) {
      const intent: BookingIntent = {
        id: toBookingIntentDocId(booking.userId, options.requestKey),
        userId: booking.userId,
        eventId: booking.eventId,
        requestKey: options.requestKey,
        tickets: booking.tickets,
        expectedPrice: options.expectedPrice,
        expectedScheduleRevision: options.expectedScheduleRevision,
        booking,
        createdAt: booking.bookedAt,
      };
      operations.push({
        operationType: 'Create',
        resourceBody: toCosmosBookingIntent(intent),
      });
    }

    if (options?.outboxEvent) {
      operations.push({
        operationType: 'Create',
        resourceBody: toCosmosInventoryEvent(options.outboxEvent),
      });
    }

    return this.executeBatch(
      operations,
      updatedEvent.id,
      1,
      booking,
      'Event seat availability changed while booking; please retry'
    );
  }

  async cancelBookingAndRestoreSeats(
    cancelledBooking: Booking,
    updatedEvent: Event,
    outboxEvent?: InventoryChangeEvent
  ): Promise<Booking> {
    const operations: OperationInput[] = [
      {
        operationType: 'Replace',
        id: cancelledBooking.id,
        resourceBody: toCosmosBooking(cancelledBooking),
        ...(cancelledBooking.etag ? { ifMatch: cancelledBooking.etag } : {}),
      },
      {
        operationType: 'Replace',
        id: updatedEvent.id,
        resourceBody: toCosmosEvent(updatedEvent),
        ...(updatedEvent.etag ? { ifMatch: updatedEvent.etag } : {}),
      },
    ];

    if (outboxEvent) {
      operations.push({
        operationType: 'Create',
        resourceBody: toCosmosInventoryEvent(outboxEvent),
      });
    }

    return this.executeBatch(
      operations,
      updatedEvent.id,
      0,
      cancelledBooking,
      'Booking or event was modified concurrently; please retry'
    );
  }

  private async executeBatch(
    operations: OperationInput[],
    partitionKey: string,
    bookingResultIndex: number,
    fallbackBooking: Booking,
    conflictMessage: string
  ): Promise<Booking> {
    try {
      const response = await this.eventsBookingsContainer.items.batch(
        operations,
        partitionKey
      );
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

      const bookingResult = results[bookingResultIndex];
      if (bookingResult?.resourceBody) {
        return fromCosmosBooking(bookingResult.resourceBody, bookingResult.eTag);
      }
      return {
        ...fallbackBooking,
        etag: bookingResult?.eTag ?? fallbackBooking.etag,
      };
    } catch (error) {
      const status = getCosmosStatusCode(error);
      if (status === 412 || status === 409) {
        throw new ConcurrencyRetryError(conflictMessage);
      }
      throw error;
    }
  }
}
