import { User, UserRole } from '../domain/entities/User';
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
} from '../domain/errors/DomainError';
import { IAuthGateway } from '../domain/ports/IAuthGateway';
import { IClock } from '../domain/ports/IClock';
import { IUserRepository } from '../domain/ports/IUserRepository';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  adminSecret?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResult {
  token: string;
  user: User;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Coordinates user registration and login across the identity provider and user profile store.
 */
export class AuthService {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly authGateway: IAuthGateway,
    private readonly clock: IClock,
    private readonly adminRegistrationSecret?: string
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();

    if (name.length < 2) {
      throw new ValidationError('Name must be at least 2 characters long');
    }
    if (!EMAIL_PATTERN.test(email)) {
      throw new ValidationError('A valid email address is required');
    }
    if (!input.password || input.password.length < 6) {
      throw new ValidationError('Password must be at least 6 characters long');
    }

    const role = this.resolveRole(input.adminSecret);

    const existing = await this.userRepo.findByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const authResult = await this.authGateway.registerUser({
      name,
      email,
      password: input.password,
      role,
    });

    const user: User = {
      id: authResult.uid,
      name,
      email,
      role,
      createdAt: this.clock.now().toISOString(),
    };

    try {
      await this.userRepo.create(user);
    } catch (error) {
      // Compensating rollback avoids orphaned Firebase accounts if Cosmos persistence fails.
      await this.authGateway.deleteUser(authResult.uid).catch(() => undefined);
      throw error;
    }

    return {
      token: authResult.token,
      user,
    };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) {
      throw new ValidationError('A valid email address is required');
    }
    if (!input.password) {
      throw new ValidationError('Password is required');
    }

    const authResult = await this.authGateway.loginUser(email, input.password);
    let user = await this.userRepo.findById(authResult.uid);

    if (!user) {
      user = await this.userRepo.create({
        id: authResult.uid,
        name: authResult.name?.trim() || email.split('@')[0],
        email: authResult.email.toLowerCase(),
        role: authResult.role,
        createdAt: this.clock.now().toISOString(),
      });
    }

    return {
      token: authResult.token,
      user,
    };
  }

  private resolveRole(adminSecret?: string): UserRole {
    if (adminSecret === undefined || adminSecret === '') {
      return 'user';
    }
    if (!this.adminRegistrationSecret || adminSecret !== this.adminRegistrationSecret) {
      throw new ForbiddenError('Invalid admin registration secret');
    }
    return 'admin';
  }
}
