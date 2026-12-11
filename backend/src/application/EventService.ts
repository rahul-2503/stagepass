import { randomUUID } from 'node:crypto';
import { Event, EventSearchCriteria } from '../domain/entities/Event';
import { InventoryChangeEvent } from '../domain/entities/InventoryChangeEvent';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../domain/errors/DomainError';
import { IClock } from '../domain/ports/IClock';
import { IEventRepository } from '../domain/ports/IEventRepository';
import { retryOnConcurrency } from './concurrency';
import { buildInventoryChangeEvent } from './inventoryEvents';
import {
  DEFAULT_VENUE_TIME_ZONE,
  parseIsoDate,
  requireNonEmptyString,
  requireNonNegativePrice,
  requireWholeNumber,
  validateTimeZone,
} from './validation';

export interface CreateEventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  venueTimeZone?: string;
  ticketPrice: number;
  seatsAvailable: number;
  sourceUrl?: string;
}

export type UpdateEventInput = Partial<CreateEventInput> & {
  expectedMetadataVersion?: number;
  expectedVersion?: number;
};

export interface AddSeatsOptions {
  requestKey?: string;
  actorId?: string;
}

/**
 * Application service managing event lifecycle, uniqueness rules, search, versioning, and seat additions.
 */
export class EventService {
  constructor(
    private readonly eventRepo: IEventRepository,
    private readonly clock: IClock,
    private readonly onInventoryChange?: (change: InventoryChangeEvent) => void
  ) {}

  async createEvent(input: CreateEventInput): Promise<Event> {
    const nowIso = this.clock.now().toISOString();
    const validated = this.validateEventFields(input);

    const event: Event = {
      id: randomUUID(),
      ...validated,
      version: 1,
      metadataVersion: 1,
      scheduleRevision: 1,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const created = await this.eventRepo.create(event);
    this.emitChange(buildInventoryChangeEvent(created, nowIso));
    return created;
  }

  async getUpcomingEvents(): Promise<Event[]> {
    return this.eventRepo.findUpcoming(this.clock.now());
  }

  async getEventById(id: string): Promise<Event> {
    const event = await this.eventRepo.findById(id);
    if (!event || event.status === 'archived') {
      throw new NotFoundError(`Event with id '${id}' was not found`);
    }
    return event;
  }

  async searchEvents(criteria: EventSearchCriteria): Promise<Event[]> {
    const minPrice =
      criteria.minPrice !== undefined
        ? requireNonNegativePrice(criteria.minPrice, 'Minimum price')
        : undefined;
    const maxPrice =
      criteria.maxPrice !== undefined
        ? requireNonNegativePrice(criteria.maxPrice, 'Maximum price')
        : undefined;

    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      throw new ValidationError('Minimum price cannot exceed maximum price');
    }

    const searchZone = criteria.timeZone ? validateTimeZone(criteria.timeZone) : undefined;
    const start = criteria.startDate
      ? parseIsoDate(criteria.startDate, 'startDate', false, searchZone)
      : undefined;
    const end = criteria.endDate
      ? parseIsoDate(criteria.endDate, 'endDate', true, searchZone)
      : undefined;
    if (start && end && start.ms > end.ms) {
      throw new ValidationError('Start date cannot be after end date');
    }

    return this.eventRepo.search(
      {
        ...criteria,
        timeZone: searchZone,
        minPrice,
        maxPrice,
        startDate: start?.iso,
        endDate: end?.iso,
      },
      this.clock.now()
    );
  }

  async updateEvent(id: string, input: UpdateEventInput): Promise<Event> {
    return retryOnConcurrency(async () => {
      const existing = await this.getEventById(id);
      const currentMetadataVersion = existing.metadataVersion ?? 1;

      if (
        input.expectedMetadataVersion !== undefined &&
        currentMetadataVersion !== input.expectedMetadataVersion
      ) {
        throw new ConflictError(
          'Event details were modified by another admin. Please reload before saving.',
          { reason: 'METADATA_CONFLICT', event: existing }
        );
      }

      // Preserve live seatsAvailable so stale metadata edits never overwrite concurrent bookings.
      const validated = this.validateEventFields({
        eventCode: input.eventCode ?? existing.eventCode,
        name: input.name ?? existing.name,
        venue: input.venue ?? existing.venue,
        category: input.category ?? existing.category,
        dateTime: input.dateTime ?? existing.dateTime,
        venueTimeZone: input.venueTimeZone ?? existing.venueTimeZone ?? DEFAULT_VENUE_TIME_ZONE,
        ticketPrice: input.ticketPrice ?? existing.ticketPrice,
        seatsAvailable: existing.seatsAvailable,
      });

      const codeChanged =
        existing.eventCode.toUpperCase() !== validated.eventCode.toUpperCase();
      const scheduleChanged =
        existing.dateTime !== validated.dateTime ||
        existing.venue !== validated.venue ||
        (existing.venueTimeZone ?? DEFAULT_VENUE_TIME_ZONE) !== validated.venueTimeZone ||
        existing.ticketPrice !== validated.ticketPrice;

      const nowIso = this.clock.now().toISOString();
      const updated: Event = {
        ...existing,
        ...validated,
        seatsAvailable: existing.seatsAvailable,
        version: (existing.version ?? 1) + 1,
        metadataVersion: currentMetadataVersion + 1,
        scheduleRevision: (existing.scheduleRevision ?? 1) + (scheduleChanged ? 1 : 0),
        status: existing.status ?? 'active',
        updatedAt: nowIso,
      };
      const outboxEvent = buildInventoryChangeEvent(updated, nowIso);

      const saved = await this.eventRepo.update(
        updated,
        codeChanged ? existing.eventCode : undefined,
        outboxEvent
      );
      this.emitChange(outboxEvent);
      return saved;
    }, 'Event was modified concurrently; please reload and try again.');
  }

  async deleteEvent(id: string): Promise<void> {
    const existing = await this.getEventById(id);
    const hasBookings = this.eventRepo.hasBookings ? await this.eventRepo.hasBookings(id) : false;

    if (hasBookings && this.eventRepo.archive) {
      const nowIso = this.clock.now().toISOString();
      const archived: Event = {
        ...existing,
        status: 'archived',
        archivedAt: nowIso,
        updatedAt: nowIso,
        version: (existing.version ?? 1) + 1,
      };
      const outboxEvent = buildInventoryChangeEvent(archived, nowIso);
      await this.eventRepo.archive(archived, existing.eventCode, outboxEvent);
      this.emitChange(outboxEvent);
      return;
    }

    await this.eventRepo.delete(id);
    this.emitChange(
      buildInventoryChangeEvent(
        {
          ...existing,
          status: 'archived',
          version: (existing.version ?? 1) + 1,
        },
        this.clock.now().toISOString()
      )
    );
  }

  async addSeats(id: string, seats: number, options?: AddSeatsOptions): Promise<Event> {
    const validSeats = requireWholeNumber(seats, 'Seats', 1);
    const requestKey = options?.requestKey?.trim() || undefined;
    const actorId = options?.actorId ?? 'admin';

    return retryOnConcurrency(async () => {
      if (requestKey && this.eventRepo.findSeatAdditionByRequestKey) {
        const existingAddition = await this.eventRepo.findSeatAdditionByRequestKey(
          actorId,
          id,
          requestKey
        );
        if (existingAddition) {
          if (existingAddition.seatsAdded !== validSeats) {
            throw new ConflictError(
              'Request key cannot be reused with a different seat count.',
              { reason: 'IDEMPOTENCY_MISMATCH', requestKey }
            );
          }
          return existingAddition.event;
        }
      }

      const existing = await this.getEventById(id);
      const nowIso = this.clock.now().toISOString();

      const updated: Event = {
        ...existing,
        seatsAvailable: existing.seatsAvailable + validSeats,
        version: (existing.version ?? 1) + 1,
        updatedAt: nowIso,
      };
      const outboxEvent = buildInventoryChangeEvent(updated, nowIso);

      const saved = await this.eventRepo.updateSeats(updated, {
        requestKey,
        actorId,
        addedSeats: validSeats,
        outboxEvent,
      });
      this.emitChange(outboxEvent);
      return saved;
    }, 'Event capacity changed concurrently; please retry');
  }

  private validateEventFields(input: CreateEventInput): Omit<CreateEventInput, 'venueTimeZone'> & {
    venueTimeZone: string;
  } {
    const trimmedUrl = input.sourceUrl?.trim();
    return {
      eventCode: requireNonEmptyString(input.eventCode, 'Event code'),
      name: requireNonEmptyString(input.name, 'Event name'),
      venue: requireNonEmptyString(input.venue, 'Venue'),
      category: requireNonEmptyString(input.category, 'Category'),
      dateTime: parseIsoDate(input.dateTime, 'dateTime').iso,
      venueTimeZone: validateTimeZone(input.venueTimeZone, DEFAULT_VENUE_TIME_ZONE),
      ticketPrice: requireNonNegativePrice(input.ticketPrice, 'Ticket price'),
      seatsAvailable: requireWholeNumber(input.seatsAvailable, 'Seats available', 0),
      ...(trimmedUrl ? { sourceUrl: trimmedUrl } : {}),
    };
  }

  private emitChange(change: InventoryChangeEvent): void {
    this.onInventoryChange?.(change);
  }
}
