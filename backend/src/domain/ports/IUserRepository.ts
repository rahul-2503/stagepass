import { User } from '../entities/User';

/**
 * Persistence contract for application user profiles.
 */
export interface IUserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  create(user: User): Promise<User>;
}
