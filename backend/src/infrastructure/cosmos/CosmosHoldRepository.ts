import { Container, OperationInput } from '@azure/cosmos';
import { Booking } from '../../domain/entities/Booking';
import { Event } from '../../domain/entities/Event';
import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';
import { GatewaySettlement, TicketHold } from '../../domain/entities/TicketHold';
import { IHoldRepository } from '../../domain/ports/IHoldRepository';
import {
  executeTransactionalBatch,
  fromCosmosBooking,
  fromCosmosGatewaySettlement,
  fromCosmosHold,
  getCosmosStatusCode,
  toCosmosBooking,
  toCosmosEvent,
  toCosmosGatewaySettlement,
  toCosmosHold,
  toCosmosInventoryEvent,
} from './cosmosHelpers';

/**
 * Azure Cosmos DB repository managing short checkout holds, atomic expiry recovery, and deduplicated payment gateway settlements inside /eventId partitions.
 */
export class CosmosHoldRepository implements IHoldRepository {
  constructor(private readonly eventsBookingsContainer: Container) {}

  async findHoldById(holdId: string): Promise<TicketHold | null> {
    const { resources } = await this.eventsBookingsContainer.items
      .query({
        query: "SELECT * FROM c WHERE c.id = @id AND c.docType = 'HOLD'",
        parameters: [{ name: '@id', value: holdId }],
      })
      .fetchAll();

    return resources.length > 0 ? fromCosmosHold(resources[0]) : null;
  }

  async findExpiredActiveHolds(eventId: string, nowIso: string): Promise<TicketHold[]> {
    const { resources } = await this.eventsBookingsContainer.items
      .query(
        {
          query:
            "SELECT * FROM c WHERE c.docType = 'HOLD' AND c.status = 'active' AND c.expiresAt <= @nowIso",
          parameters: [{ name: '@nowIso', value: nowIso }],
        },
        { partitionKey: eventId }
      )
      .fetchAll();

    return resources.map((doc) => fromCosmosHold(doc));
  }

  async findGatewaySettlement(
    gatewayEventId: string,
    eventId: string
  ): Promise<GatewaySettlement | null> {
    const id = `gw_${gatewayEventId}`;
    try {
      const { resource } = await this.eventsBookingsContainer.item(id, eventId).read();
      if (!resource || resource.docType !== 'GATEWAY_EVENT') {
        return null;
      }
      return fromCosmosGatewaySettlement(resource);
    } catch (error) {
      if (getCosmosStatusCode(error) === 404) {
        return null;
      }
      throw error;
    }
  }

  async createHoldAndDecrementSeats(
    hold: TicketHold,
    updatedEvent: Event,
    outboxEvent?: InventoryChangeEvent
  ): Promise<TicketHold> {
    const operations: OperationInput[] = [
      {
        operationType: 'Replace',
        id: updatedEvent.id,
        resourceBody: toCosmosEvent(updatedEvent),
        ...(updatedEvent.etag ? { ifMatch: updatedEvent.etag } : {}),
      },
      {
        operationType: 'Create',
        resourceBody: toCosmosHold(hold),
      },
    ];

    if (outboxEvent) {
      operations.push({
        operationType: 'Create',
        resourceBody: toCosmosInventoryEvent(outboxEvent),
      });
    }

    const results = await executeTransactionalBatch(
      this.eventsBookingsContainer,
      operations,
      updatedEvent.id,
      'Event inventory changed while creating hold; please retry'
    );

    const holdOp = results[1];
    return holdOp?.resourceBody
      ? fromCosmosHold(holdOp.resourceBody, holdOp.eTag)
      : { ...hold, etag: holdOp?.eTag ?? hold.etag };
  }

  async releaseHoldAndRestoreSeats(
    releasedHold: TicketHold,
    updatedEvent: Event,
    outboxEvent?: InventoryChangeEvent
  ): Promise<TicketHold> {
    const operations: OperationInput[] = [
      {
        operationType: 'Replace',
        id: releasedHold.id,
        resourceBody: toCosmosHold(releasedHold),
        ...(releasedHold.etag ? { ifMatch: releasedHold.etag } : {}),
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

    const results = await executeTransactionalBatch(
      this.eventsBookingsContainer,
      operations,
      updatedEvent.id,
      'Hold or event changed concurrently during release'
    );

    const holdOp = results[0];
    return holdOp?.resourceBody
      ? fromCosmosHold(holdOp.resourceBody, holdOp.eTag)
      : { ...releasedHold, etag: holdOp?.eTag ?? releasedHold.etag };
  }

  async confirmHoldWithBooking(
    confirmedHold: TicketHold,
    booking: Booking,
    settlement: GatewaySettlement
  ): Promise<{ hold: TicketHold; booking: Booking; settlement: GatewaySettlement }> {
    const operations: OperationInput[] = [
      {
        operationType: 'Replace',
        id: confirmedHold.id,
        resourceBody: toCosmosHold(confirmedHold),
        ...(confirmedHold.etag ? { ifMatch: confirmedHold.etag } : {}),
      },
      {
        operationType: 'Create',
        resourceBody: toCosmosBooking(booking),
      },
      {
        operationType: 'Create',
        resourceBody: toCosmosGatewaySettlement(settlement),
      },
    ];

    const results = await executeTransactionalBatch(
      this.eventsBookingsContainer,
      operations,
      confirmedHold.eventId,
      'Hold changed concurrently during gateway confirmation'
    );

    const hold = results[0]?.resourceBody
      ? fromCosmosHold(results[0].resourceBody, results[0].eTag)
      : confirmedHold;
    const savedBooking = results[1]?.resourceBody
      ? fromCosmosBooking(results[1].resourceBody, results[1].eTag)
      : booking;
    const savedSettlement = results[2]?.resourceBody
      ? fromCosmosGatewaySettlement(results[2].resourceBody)
      : settlement;

    return { hold, booking: savedBooking, settlement: savedSettlement };
  }

  async recordExpiredPaymentRefund(
    refundHold: TicketHold,
    settlement: GatewaySettlement
  ): Promise<GatewaySettlement> {
    const operations: OperationInput[] = [
      {
        operationType: 'Upsert',
        resourceBody: toCosmosHold(refundHold),
      },
      {
        operationType: 'Create',
        resourceBody: toCosmosGatewaySettlement(settlement),
      },
    ];

    if (settlement.status === 'refund_pending') {
      operations.push({
        operationType: 'Create',
        resourceBody: {
          id: `refund_${refundHold.id}`,
          docType: 'REFUND_OBLIGATION',
          eventId: refundHold.eventId,
          holdId: refundHold.id,
          userId: refundHold.userId,
          refundReference: settlement.refundReference ?? refundHold.id,
          amount: refundHold.totalAmount,
          currency: refundHold.currency,
          method: settlement.method,
          instrumentLabel: settlement.instrumentLabel,
          createdAt: settlement.settledAt,
          status: 'pending',
        },
      });
    }

    const results = await executeTransactionalBatch(
      this.eventsBookingsContainer,
      operations,
      refundHold.eventId,
      'Gateway settlement already processed concurrently'
    );

    return results[1]?.resourceBody
      ? fromCosmosGatewaySettlement(results[1].resourceBody)
      : settlement;
  }
}
