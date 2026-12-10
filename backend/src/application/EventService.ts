import { Event, EventSearchCriteria } from '../domain/entities/Event';
import { IClock } from '../domain/ports/IClock';
import { IEventRepository } from '../domain/ports/IEventRepository';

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

export class EventService {
  constructor(
    private readonly eventRepo: IEventRepository,
    private readonly clock: IClock
  ) {}

  async createEvent(_input: CreateEventInput): Promise<Event> {
    throw new Error('Not implemented');
  }

  async getUpcomingEvents(): Promise<Event[]> {
    throw new Error('Not implemented');
  }

  async getEventById(_id: string): Promise<Event> {
    throw new Error('Not implemented');
  }

  async searchEvents(_criteria: EventSearchCriteria): Promise<Event[]> {
    throw new Error('Not implemented');
  }

  async updateEvent(_id: string, _input: UpdateEventInput): Promise<Event> {
    throw new Error('Not implemented');
  }

  async deleteEvent(_id: string): Promise<void> {
    throw new Error('Not implemented');
  }

  async addSeats(_id: string, _seats: number): Promise<Event> {
    throw new Error('Not implemented');
  }
}
