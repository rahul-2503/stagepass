import { randomUUID } from 'node:crypto';
import { Event, EventSearchCriteria } from '../domain/entities/Event';
import { NotFoundError, ValidationError } from '../domain/errors/DomainError';
import { IClock } from '../domain/ports/IClock';
import { IEventRepository } from '../domain/ports/IEventRepository';
import {
  parseIsoDate,
  requireNonEmptyString,
  requireNonNegativePrice,
  requireWholeNumber,
} from './validation';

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

    const start = criteria.startDate ? parseIsoDate(criteria.startDate, 'startDate') : undefined;
    const end = criteria.endDate ? parseIsoDate(criteria.endDate, 'endDate', true) : undefined;
    if (start && end && start.ms > end.ms) {
      throw new ValidationError('Start date cannot be after end date');
    }

    return this.eventRepo.search(
      {
        ...criteria,
        minPrice,
        maxPrice,
        startDate: start?.iso,
        endDate: end?.iso,
      },
      this.clock.now()
    );
  }

  async updateEvent(id: string, input: UpdateEventInput): Promise<Event> {
    const existing = await this.getEventById(id);

    const validated = this.validateEventFields({
      eventCode: input.eventCode ?? existing.eventCode,
      name: input.name ?? existing.name,
      venue: input.venue ?? existing.venue,
      category: input.category ?? existing.category,
      dateTime: input.dateTime ?? existing.dateTime,
      ticketPrice: input.ticketPrice ?? existing.ticketPrice,
      seatsAvailable: input.seatsAvailable ?? existing.seatsAvailable,
    });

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
    return {
      eventCode: requireNonEmptyString(input.eventCode, 'Event code'),
      name: requireNonEmptyString(input.name, 'Event name'),
      venue: requireNonEmptyString(input.venue, 'Venue'),
      category: requireNonEmptyString(input.category, 'Category'),
      dateTime: parseIsoDate(input.dateTime, 'dateTime').iso,
      ticketPrice: requireNonNegativePrice(input.ticketPrice, 'Ticket price'),
      seatsAvailable: requireWholeNumber(input.seatsAvailable, 'Seats available', 0),
    };
  }
}
