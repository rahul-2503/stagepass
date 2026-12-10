import { randomUUID } from 'node:crypto';
import { Event, EventSearchCriteria } from '../domain/entities/Event';
import { NotFoundError, ValidationError } from '../domain/errors/DomainError';
import { IClock } from '../domain/ports/IClock';
import { IEventRepository } from '../domain/ports/IEventRepository';
import { requireNonEmptyString, requireWholeNumber } from './validation';

export interface CreateEventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export type UpdateEventInput = Partial<CreateEventInput>;

/**
 * Application service managing event lifecycle, uniqueness rules, search, and seat additions.
 */
export class EventService {
  constructor(
    private readonly eventRepo: IEventRepository,
    private readonly clock: IClock
  ) {}

  async createEvent(input: CreateEventInput): Promise<Event> {
    const nowIso = this.clock.now().toISOString();
    const validated = this.validateEventFields(input);

    const event: Event = {
      id: randomUUID(),
      ...validated,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return this.eventRepo.create(event);
  }

  async getUpcomingEvents(): Promise<Event[]> {
    return this.eventRepo.findUpcoming(this.clock.now());
  }

  async getEventById(id: string): Promise<Event> {
    const event = await this.eventRepo.findById(id);
    if (!event) {
      throw new NotFoundError(`Event with id '${id}' was not found`);
    }
    return event;
  }

  async searchEvents(criteria: EventSearchCriteria): Promise<Event[]> {
    if (
      criteria.minPrice !== undefined &&
      (typeof criteria.minPrice !== 'number' || !Number.isFinite(criteria.minPrice) || criteria.minPrice < 0)
    ) {
      throw new ValidationError('Minimum price must be a non-negative number');
    }
    if (
      criteria.maxPrice !== undefined &&
      (typeof criteria.maxPrice !== 'number' || !Number.isFinite(criteria.maxPrice) || criteria.maxPrice < 0)
    ) {
      throw new ValidationError('Maximum price must be a non-negative number');
    }
    if (
      criteria.minPrice !== undefined &&
      criteria.maxPrice !== undefined &&
      criteria.minPrice > criteria.maxPrice
    ) {
      throw new ValidationError('Minimum price cannot exceed maximum price');
    }

    const startMs = criteria.startDate ? this.parseDateMs(criteria.startDate, 'startDate') : undefined;
    const endMs = criteria.endDate ? this.parseDateMs(criteria.endDate, 'endDate') : undefined;
    if (startMs !== undefined && endMs !== undefined && startMs > endMs) {
      throw new ValidationError('Start date cannot be after end date');
    }

    return this.eventRepo.search(criteria, this.clock.now());
  }

  async updateEvent(id: string, input: UpdateEventInput): Promise<Event> {
    const existing = await this.getEventById(id);

    const merged: CreateEventInput = {
      eventCode: input.eventCode ?? existing.eventCode,
      name: input.name ?? existing.name,
      venue: input.venue ?? existing.venue,
      category: input.category ?? existing.category,
      dateTime: input.dateTime ?? existing.dateTime,
      ticketPrice: input.ticketPrice ?? existing.ticketPrice,
      seatsAvailable: input.seatsAvailable ?? existing.seatsAvailable,
    };

    const validated = this.validateEventFields(merged);
    const codeChanged =
      existing.eventCode.toUpperCase() !== validated.eventCode.toUpperCase();

    const updated: Event = {
      ...existing,
      ...validated,
      updatedAt: this.clock.now().toISOString(),
    };

    return this.eventRepo.update(updated, codeChanged ? existing.eventCode : undefined);
  }

  async deleteEvent(id: string): Promise<void> {
    await this.getEventById(id);
    await this.eventRepo.delete(id);
  }

  async addSeats(id: string, seats: number): Promise<Event> {
    const validSeats = requireWholeNumber(seats, 'Seats', 1);
    const existing = await this.getEventById(id);

    const updated: Event = {
      ...existing,
      seatsAvailable: existing.seatsAvailable + validSeats,
      updatedAt: this.clock.now().toISOString(),
    };

    return this.eventRepo.updateSeats(updated);
  }

  private validateEventFields(input: CreateEventInput): CreateEventInput {
    const eventCode = requireNonEmptyString(input.eventCode, 'Event code');
    const name = requireNonEmptyString(input.name, 'Event name');
    const venue = requireNonEmptyString(input.venue, 'Venue');
    const category = requireNonEmptyString(input.category, 'Category');
    const dateMs = this.parseDateMs(input.dateTime, 'dateTime');

    if (
      typeof input.ticketPrice !== 'number' ||
      !Number.isFinite(input.ticketPrice) ||
      input.ticketPrice < 0
    ) {
      throw new ValidationError('Ticket price must be a non-negative number');
    }

    const seatsAvailable = requireWholeNumber(input.seatsAvailable, 'Seats available', 0);

    return {
      eventCode,
      name,
      venue,
      category,
      dateTime: new Date(dateMs).toISOString(),
      ticketPrice: Math.round(input.ticketPrice * 100) / 100,
      seatsAvailable,
    };
  }

  private parseDateMs(raw: string, fieldName: string): number {
    const parsed = Date.parse(raw);
    if (!raw || Number.isNaN(parsed)) {
      throw new ValidationError(`Invalid date format for ${fieldName}`);
    }
    return parsed;
  }
}
