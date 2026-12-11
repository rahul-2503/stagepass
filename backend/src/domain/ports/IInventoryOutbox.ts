import { InventoryChangeEvent } from '../entities/InventoryChangeEvent';

/**
 * Persistence contract for durable public inventory change outbox records.
 */
export interface IInventoryOutbox {
  findChangesSince(eventId: string, sinceVersion: number): Promise<InventoryChangeEvent[]>;
  findPendingDeliveries(): Promise<InventoryChangeEvent[]>;
  markDelivered(eventId: string, changeId: string): Promise<void>;
}
