import { Event, EventSearchCriteria } from '../entities/Event';
import { InventoryChangeEvent } from '../entities/InventoryChangeEvent';

/**
 * Read-only query contract for events.
 */
export interface IEventReader {
  findById(id: string): Promise<Event | null>;
  findByIdIncludingArchived?(id: string): Promise<Event | null>;
  findUpcoming(now: Date): Promise<Event[]>;
  search(criteria: EventSearchCriteria, now: Date): Promise<Event[]>;
}

/**
 * Write operations for managing event records and seat capacity.
 */
export interface IEventWriter {
  create(event: Event): Promise<Event>;
  update(
    event: Event,
    previousEventCode?: string,
    outboxEvent?: InventoryChangeEvent
  ): Promise<Event>;
  delete(id: string): Promise<void>;
  hasBookings?(eventId: string): Promise<boolean>;
  archive?(
    event: Event,
    releaseEventCode: string,
    outboxEvent?: InventoryChangeEvent
  ): Promise<Event>;
  updateSeats(
    event: Event,
    options?: {
      requestKey?: string;
      actorId?: string;
      addedSeats?: number;
      outboxEvent?: InventoryChangeEvent;
    }
  ): Promise<Event>;
  findSeatAdditionByRequestKey?(
    actorId: string,
    eventId: string,
    requestKey: string
  ): Promise<{ seatsAdded: number; event: Event } | null>;
}

/**
 * Combined event persistence repository contract.
 */
export interface IEventRepository extends IEventReader, IEventWriter {}
