import { Container, SqlParameter } from '@azure/cosmos';
import { Event, EventSearchCriteria } from '../../domain/entities/Event';
import { ConflictError, NotFoundError } from '../../domain/errors/DomainError';
import { IEventRepository } from '../../domain/ports/IEventRepository';
import {
  fromCosmosEvent,
  getCosmosStatusCode,
  toCosmosEvent,
} from './cosmosHelpers';

/**
 * Azure Cosmos DB repository for events with global eventCode uniqueness via event_codes container.
 */
export class CosmosEventRepository implements IEventRepository {
  constructor(
    private readonly eventsBookingsContainer: Container,
    private readonly eventCodesContainer: Container
  ) {}

  async findById(id: string): Promise<Event | null> {
    try {
      const { resource } = await this.eventsBookingsContainer.item(id, id).read();
      if (!resource || resource.docType !== 'EVENT') {
        return null;
      }
      return fromCosmosEvent(resource);
    } catch (error) {
      if (getCosmosStatusCode(error) === 404) {
        return null;
      }
      throw error;
    }
  }

  async findUpcoming(now: Date): Promise<Event[]> {
    const { resources } = await this.eventsBookingsContainer.items
      .query({
        query:
          "SELECT * FROM c WHERE c.docType = 'EVENT' AND c.dateTime > @now ORDER BY c.dateTime ASC",
        parameters: [{ name: '@now', value: now.toISOString() }],
      })
      .fetchAll();

    return resources.map((doc) => fromCosmosEvent(doc));
  }

  async search(criteria: EventSearchCriteria, now: Date): Promise<Event[]> {
    const clauses: string[] = ["c.docType = 'EVENT'"];
    const parameters: SqlParameter[] = [];

    if (!criteria.includePast) {
      clauses.push('c.dateTime > @now');
      parameters.push({ name: '@now', value: now.toISOString() });
    }
    if (criteria.name) {
      clauses.push('CONTAINS(LOWER(c.name), @name)');
      parameters.push({ name: '@name', value: criteria.name.trim().toLowerCase() });
    }
    if (criteria.venue) {
      clauses.push('CONTAINS(LOWER(c.venue), @venue)');
      parameters.push({ name: '@venue', value: criteria.venue.trim().toLowerCase() });
    }
    if (criteria.category) {
      clauses.push('LOWER(c.category) = @category');
      parameters.push({ name: '@category', value: criteria.category.trim().toLowerCase() });
    }
    if (criteria.startDate) {
      clauses.push('c.dateTime >= @startDate');
      parameters.push({ name: '@startDate', value: criteria.startDate });
    }
    if (criteria.endDate) {
      clauses.push('c.dateTime <= @endDate');
      parameters.push({ name: '@endDate', value: criteria.endDate });
    }
    if (criteria.minPrice !== undefined) {
      clauses.push('c.ticketPrice >= @minPrice');
      parameters.push({ name: '@minPrice', value: criteria.minPrice });
    }
    if (criteria.maxPrice !== undefined) {
      clauses.push('c.ticketPrice <= @maxPrice');
      parameters.push({ name: '@maxPrice', value: criteria.maxPrice });
    }

    const query = `SELECT * FROM c WHERE ${clauses.join(' AND ')} ORDER BY c.dateTime ASC`;
    const { resources } = await this.eventsBookingsContainer.items
      .query({ query, parameters })
      .fetchAll();

    return resources.map((doc) => fromCosmosEvent(doc));
  }

  async create(event: Event): Promise<Event> {
    await this.reserveEventCode(event.eventCode, event.id);

    try {
      const { resource } = await this.eventsBookingsContainer.items.create(
        toCosmosEvent(event)
      );
      return resource ? fromCosmosEvent(resource) : event;
    } catch (error) {
      await this.releaseEventCode(event.eventCode);
      throw error;
    }
  }

  async update(event: Event, previousEventCode?: string): Promise<Event> {
    if (previousEventCode) {
      await this.reserveEventCode(event.eventCode, event.id);
    }

    try {
      const updated = await this.replaceEventWithConcurrency(event);
      if (previousEventCode) {
        await this.releaseEventCode(previousEventCode);
      }
      return updated;
    } catch (error) {
      if (previousEventCode) {
        await this.releaseEventCode(event.eventCode);
      }
      throw error;
    }
  }

  async delete(id: string): Promise<void> {
    const existing = await this.findById(id);
    if (!existing) {
      throw new NotFoundError(`Event with id '${id}' was not found`);
    }

    try {
      await this.eventsBookingsContainer.item(id, id).delete();
    } catch (error) {
      if (getCosmosStatusCode(error) === 404) {
        throw new NotFoundError(`Event with id '${id}' was not found`);
      }
      throw error;
    }

    await this.releaseEventCode(existing.eventCode);
  }

  async updateSeats(event: Event): Promise<Event> {
    return this.replaceEventWithConcurrency(event);
  }

  private async replaceEventWithConcurrency(event: Event): Promise<Event> {
    try {
      const options = event.etag
        ? { accessCondition: { type: 'IfMatch' as const, condition: event.etag } }
        : undefined;
      const { resource } = await this.eventsBookingsContainer
        .item(event.id, event.id)
        .replace(toCosmosEvent(event), options);
      return resource ? fromCosmosEvent(resource) : event;
    } catch (error) {
      const code = getCosmosStatusCode(error);
      if (code === 412) {
        throw new ConflictError('Event was modified concurrently; please retry');
      }
      if (code === 404) {
        throw new NotFoundError(`Event with id '${event.id}' was not found`);
      }
      throw error;
    }
  }

  private normalizeCodeKey(eventCode: string): string {
    return eventCode.trim().toUpperCase();
  }

  private async reserveEventCode(eventCode: string, eventId: string): Promise<void> {
    const key = this.normalizeCodeKey(eventCode);
    try {
      await this.eventCodesContainer.items.create({
        id: key,
        eventId,
      });
    } catch (error) {
      if (getCosmosStatusCode(error) === 409) {
        throw new ConflictError(`Event code '${eventCode}' already exists`);
      }
      throw error;
    }
  }

  private async releaseEventCode(eventCode: string): Promise<void> {
    const key = this.normalizeCodeKey(eventCode);
    try {
      await this.eventCodesContainer.item(key, key).delete();
    } catch (error) {
      if (getCosmosStatusCode(error) !== 404) {
        throw error;
      }
    }
  }
}
