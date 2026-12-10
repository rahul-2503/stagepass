import { Container } from '@azure/cosmos';
import { Event, EventSearchCriteria } from '../../domain/entities/Event';
import { IEventRepository } from '../../domain/ports/IEventRepository';

export class CosmosEventRepository implements IEventRepository {
  constructor(
    private readonly eventsBookingsContainer: Container,
    private readonly eventCodesContainer: Container
  ) {}

  async findById(_id: string): Promise<Event | null> {
    throw new Error('Not implemented');
  }

  async findUpcoming(_now: Date): Promise<Event[]> {
    throw new Error('Not implemented');
  }

  async search(_criteria: EventSearchCriteria, _now: Date): Promise<Event[]> {
    throw new Error('Not implemented');
  }

  async create(_event: Event): Promise<Event> {
    throw new Error('Not implemented');
  }

  async update(_event: Event, _previousEventCode?: string): Promise<Event> {
    throw new Error('Not implemented');
  }

  async delete(_id: string): Promise<void> {
    throw new Error('Not implemented');
  }

  async updateSeats(_event: Event): Promise<Event> {
    throw new Error('Not implemented');
  }
}
