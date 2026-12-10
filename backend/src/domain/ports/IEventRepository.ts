import { Event, EventSearchCriteria } from '../entities/Event';

/**
 * Read-only query contract for events.
 */
export interface IEventReader {
  findById(id: string): Promise<Event | null>;
  findUpcoming(now: Date): Promise<Event[]>;
  search(criteria: EventSearchCriteria, now: Date): Promise<Event[]>;
}

/**
 * Write operations for managing event records and seat capacity.
 */
export interface IEventWriter {
  create(event: Event): Promise<Event>;
  update(event: Event, previousEventCode?: string): Promise<Event>;
  delete(id: string): Promise<void>;
  updateSeats(event: Event): Promise<Event>;
}

/**
 * Combined event persistence repository contract.
 */
export interface IEventRepository extends IEventReader, IEventWriter {}
