import { Container, OperationInput } from '@azure/cosmos';
import { Booking } from '../../domain/entities/Booking';
import { Event } from '../../domain/entities/Event';
import { ConflictError } from '../../domain/errors/DomainError';
import { IBookingRepository } from '../../domain/ports/IBookingRepository';
import {
  fromCosmosBooking,
  getCosmosStatusCode,
  toCosmosBooking,
  toCosmosEvent,
} from './cosmosHelpers';

/**
 * Azure Cosmos DB repository managing bookings and atomic seat updates via TransactionalBatch.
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

  async createBookingAndDecrementSeats(
    booking: Booking,
    updatedEvent: Event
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
    updatedEvent: Event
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
      const hasPreconditionFailure =
        responseCode === 412 || results.some((op) => op.statusCode === 412);

      if (hasPreconditionFailure) {
        throw new ConflictError(conflictMessage);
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
      if (getCosmosStatusCode(error) === 412) {
        throw new ConflictError(conflictMessage);
      }
      throw error;
    }
  }
}
