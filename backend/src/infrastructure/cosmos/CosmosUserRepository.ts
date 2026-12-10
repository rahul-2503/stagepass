import { Container } from '@azure/cosmos';
import { User } from '../../domain/entities/User';
import { IUserRepository } from '../../domain/ports/IUserRepository';

export class CosmosUserRepository implements IUserRepository {
  constructor(private readonly container: Container) {}

  async findById(_id: string): Promise<User | null> {
    throw new Error('Not implemented');
  }

  async findByEmail(_email: string): Promise<User | null> {
    throw new Error('Not implemented');
  }

  async create(_user: User): Promise<User> {
    throw new Error('Not implemented');
  }
}
