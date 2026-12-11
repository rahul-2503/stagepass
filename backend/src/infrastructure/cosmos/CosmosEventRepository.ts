import { Container, OperationInput, SqlParameter } from '@azure/cosmos';
import { Event, EventSearchCriteria } from '../../domain/entities/Event';
import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';
import {
  ConcurrencyRetryError,
  ConflictError,
  NotFoundError,
} from '../../domain/errors/DomainError';
import { IEventRepository } from '../../domain/ports/IEventRepository';
import {
  fromCosmosEvent,
  getCosmosStatusCode,
  toCosmosEvent,
  toCosmosInventoryEvent,
  toSeatAddIntentDocId,
} from './cosmosHelpers';

/**
 * Azure Cosmos DB repository for events with global eventCode uniqueness, archiving, and transactional outbox updates.
 */
export class CosmosEventRepository implements IEventRepository {
  constructor(
    private readonly eventsBookingsContainer: Container,
    private readonly eventCodesContainer: Container
  ) {}

  async findById(id: string): Promise<Event | null> {
    const event = await this.findByIdIncludingArchived(id);
    if (!event || event.status === 'archived') {
      return null;
    }
    return event;
  }

  async findByIdIncludingArchived(id: string): Promise<Event | null> {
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

    return resources
      .map((doc) => fromCosmosEvent(doc))
      .filter((event) => event.status !== 'archived');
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

    return resources
      .map((doc) => fromCosmosEvent(doc))
      .filter((event) => event.status !== 'archived');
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

  async update(
    event: Event,
    previousEventCode?: string,
    outboxEvent?: InventoryChangeEvent
  ): Promise<Event> {
    if (previousEventCode) {
      await this.reserveEventCode(event.eventCode, event.id);
    }

    try {
      const updated = outboxEvent
        ? await this.batchReplaceEvent(event, [{ operationType: 'Create', resourceBody: toCosmosInventoryEvent(outboxEvent) }])
        : await this.replaceEventWithConcurrency(event);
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

  async hasBookings(eventId: string): Promise<boolean> {
    const { resources } = await this.eventsBookingsContainer.items
      .query(
        {
          query:
            "SELECT TOP 1 c.id FROM c WHERE c.eventId = @eventId AND c.docType = 'BOOKING'",
          parameters: [{ name: '@eventId', value: eventId }],
        },
        { partitionKey: eventId }
      )
      .fetchAll();

    return resources.length > 0;
  }

  async archive(
    event: Event,
    releaseEventCode: string,
    outboxEvent?: InventoryChangeEvent
  ): Promise<Event> {
    const extraOps: OperationInput[] = outboxEvent
      ? [{ operationType: 'Create', resourceBody: toCosmosInventoryEvent(outboxEvent) }]
      : [];
    const archived = await this.batchReplaceEvent(event, extraOps);
    await this.releaseEventCode(releaseEventCode);
    return archived;
  }

  async delete(id: string): Promise<void> {
    const existing = await this.findByIdIncludingArchived(id);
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

  async findSeatAdditionByRequestKey(
    actorId: string,
    eventId: string,
    requestKey: string
  ): Promise<{ seatsAdded: number; event: Event } | null> {
    const id = toSeatAddIntentDocId(actorId, eventId, requestKey);
    try {
      const { resource } = await this.eventsBookingsContainer.item(id, eventId).read();
      if (!resource || resource.docType !== 'SEAT_ADD_INTENT') {
        return null;
      }
      return {
        seatsAdded: Number(resource.seatsAdded),
        event: fromCosmosEvent((resource.event ?? {}) as Record<string, unknown>),
      };
    } catch (error) {
      if (getCosmosStatusCode(error) === 404) {
        return null;
      }
      throw error;
    }
  }

  async updateSeats(
    event: Event,
    options?: {
      requestKey?: string;
      actorId?: string;
      addedSeats?: number;
      outboxEvent?: InventoryChangeEvent;
    }
  ): Promise<Event> {
    const extraOps: OperationInput[] = [];
    if (options?.requestKey && options.actorId && options.addedSeats !== undefined) {
      extraOps.push({
        operationType: 'Create',
        resourceBody: {
          id: toSeatAddIntentDocId(options.actorId, event.id, options.requestKey),
          docType: 'SEAT_ADD_INTENT',
          eventId: event.id,
          actorId: options.actorId,
          requestKey: options.requestKey,
          seatsAdded: options.addedSeats,
          event: toCosmosEvent(event),
          createdAt: event.updatedAt,
        },
      });
    }
    if (options?.outboxEvent) {
      extraOps.push({
        operationType: 'Create',
        resourceBody: toCosmosInventoryEvent(options.outboxEvent),
      });
    }

    if (extraOps.length === 0) {
      return this.replaceEventWithConcurrency(event);
    }
    return this.batchReplaceEvent(event, extraOps);
  }

  private async batchReplaceEvent(
    event: Event,
    extraOps: OperationInput[]
  ): Promise<Event> {
    const operations: OperationInput[] = [
      {
        operationType: 'Replace',
        id: event.id,
        resourceBody: toCosmosEvent(event),
        ...(event.etag ? { ifMatch: event.etag } : {}),
      },
      ...extraOps,
    ];

    try {
      const response = await this.eventsBookingsContainer.items.batch(operations, event.id);
      const responseCode = response.code ?? 200;
      const results = response.result ?? [];
      const hasRetryable =
        responseCode === 412 ||
        responseCode === 409 ||
        results.some((op) => op.statusCode === 412 || op.statusCode === 409);
      if (hasRetryable) {
        throw new ConcurrencyRetryError('Event was modified concurrently; please retry');
      }
      const failed = results.find((op) => op.statusCode >= 400);
      if (responseCode >= 400 || failed) {
        const status = failed?.statusCode ?? responseCode;
        if (status === 404) {
          throw new NotFoundError(`Event with id '${event.id}' was not found`);
        }
        throw new Error(`Cosmos event batch failed with status ${status}`);
      }
      const first = results[0];
      return first?.resourceBody
        ? fromCosmosEvent(first.resourceBody, first.eTag)
        : { ...event, etag: first?.eTag ?? event.etag };
    } catch (error) {
      const code = getCosmosStatusCode(error);
      if (code === 412 || code === 409) {
        throw new ConcurrencyRetryError('Event was modified concurrently; please retry');
      }
      if (code === 404) {
        throw new NotFoundError(`Event with id '${event.id}' was not found`);
      }
      throw error;
    }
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
        throw new ConcurrencyRetryError('Event was modified concurrently; please retry');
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
