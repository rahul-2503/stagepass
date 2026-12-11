import { Container } from '@azure/cosmos';
import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';
import { IInventoryOutbox } from '../../domain/ports/IInventoryOutbox';
import {
  fromCosmosInventoryEvent,
  getCosmosStatusCode,
  toCosmosInventoryEvent,
} from './cosmosHelpers';

/**
 * Azure Cosmos DB repository for durable public inventory change outbox records.
 */
export class CosmosInventoryOutbox implements IInventoryOutbox {
  constructor(private readonly eventsBookingsContainer: Container) {}

  async findChangesSince(eventId: string, sinceVersion: number): Promise<InventoryChangeEvent[]> {
    const { resources } = await this.eventsBookingsContainer.items
      .query(
        {
          query:
            "SELECT * FROM c WHERE c.docType = 'INVENTORY_EVENT' AND c.eventId = @eventId AND c.version > @sinceVersion ORDER BY c.version ASC",
          parameters: [
            { name: '@eventId', value: eventId },
            { name: '@sinceVersion', value: sinceVersion },
          ],
        },
        { partitionKey: eventId }
      )
      .fetchAll();

    return resources.map((doc) => fromCosmosInventoryEvent(doc));
  }

  async findPendingDeliveries(): Promise<InventoryChangeEvent[]> {
    const { resources } = await this.eventsBookingsContainer.items
      .query({
        query:
          "SELECT * FROM c WHERE c.docType = 'INVENTORY_EVENT' AND c.deliveryStatus = 'pending' ORDER BY c.version ASC",
      })
      .fetchAll();

    return resources.map((doc) => fromCosmosInventoryEvent(doc));
  }

  async markDelivered(eventId: string, changeId: string): Promise<void> {
    try {
      const { resource } = await this.eventsBookingsContainer.item(changeId, eventId).read();
      if (!resource || resource.deliveryStatus === 'delivered') {
        return;
      }
      const updated = fromCosmosInventoryEvent(resource);
      updated.deliveryStatus = 'delivered';
      await this.eventsBookingsContainer
        .item(changeId, eventId)
        .replace(toCosmosInventoryEvent(updated));
    } catch (error) {
      if (getCosmosStatusCode(error) !== 404) {
        throw error;
      }
    }
  }
}
