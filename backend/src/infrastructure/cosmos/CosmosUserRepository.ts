import { Container } from '@azure/cosmos';
import { User, UserRole } from '../../domain/entities/User';
import { ConflictError } from '../../domain/errors/DomainError';
import { IUserRepository } from '../../domain/ports/IUserRepository';
import { getCosmosStatusCode } from './cosmosHelpers';

/**
 * Azure Cosmos DB repository for user profile records.
 */
export class CosmosUserRepository implements IUserRepository {
  constructor(private readonly container: Container) {}

  async findById(id: string): Promise<User | null> {
    try {
      const { resource } = await this.container.item(id, id).read();
      return resource ? this.mapUser(resource) : null;
    } catch (error) {
      if (getCosmosStatusCode(error) === 404) {
        return null;
      }
      throw error;
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    const { resources } = await this.container.items
      .query({
        query: 'SELECT * FROM c WHERE c.email = @email',
        parameters: [{ name: '@email', value: email.trim().toLowerCase() }],
      })
      .fetchAll();

    return resources.length > 0 ? this.mapUser(resources[0]) : null;
  }

  async create(user: User): Promise<User> {
    try {
      const { resource } = await this.container.items.create({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      });
      return resource ? this.mapUser(resource) : user;
    } catch (error) {
      if (getCosmosStatusCode(error) === 409) {
        throw new ConflictError('An account with this email or id already exists');
      }
      throw error;
    }
  }

  private mapUser(doc: {
    id: string;
    name: string;
    email: string;
    role: unknown;
    createdAt: string;
  }): User {
    const role: UserRole = doc.role === 'admin' ? 'admin' : 'user';
    return {
      id: String(doc.id),
      name: String(doc.name),
      email: String(doc.email),
      role,
      createdAt: String(doc.createdAt),
    };
  }
}
