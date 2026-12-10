import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthService } from '../../src/application/AuthService';
import { IUserRepository } from '../../src/domain/ports/IUserRepository';
import { IAuthGateway } from '../../src/domain/ports/IAuthGateway';
import { IClock } from '../../src/domain/ports/IClock';
import { User } from '../../src/domain/entities/User';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '../../src/domain/errors/DomainError';

describe('AuthService', () => {
  const fixedNow = new Date('2026-12-11T10:00:00.000Z');
  let userStore: Map<string, User>;
  let userRepo: IUserRepository;
  let authGateway: IAuthGateway;
  let clock: IClock;
  let authService: AuthService;

  beforeEach(() => {
    userStore = new Map<string, User>();

    userRepo = {
      findById: vi.fn(async (id: string) => userStore.get(id) ?? null),
      findByEmail: vi.fn(async (email: string) => {
        for (const user of userStore.values()) {
          if (user.email === email) return user;
        }
        return null;
      }),
      create: vi.fn(async (user: User) => {
        userStore.set(user.id, user);
        return user;
      }),
    };

    authGateway = {
      registerUser: vi.fn(async ({ name, email, role }) => ({
        uid: 'firebase-uid-1',
        name,
        email,
        role,
        token: 'jwt-token-123',
      })),
      loginUser: vi.fn(async (email) => ({
        uid: 'firebase-uid-1',
        name: 'Aarav Sharma',
        email,
        role: 'user' as const,
        token: 'jwt-login-456',
      })),
      deleteUser: vi.fn(async () => undefined),
    };

    clock = {
      now: () => fixedNow,
    };

    authService = new AuthService(userRepo, authGateway, clock, 'super-secret-admin');
  });

  describe('register', () => {
    it('registers a standard user with normalized email and returns token and user profile', async () => {
      const result = await authService.register({
        name: '  Aarav Sharma  ',
        email: '  Aarav@Example.COM ',
        password: 'password123',
      });

      expect(result.token).toBe('jwt-token-123');
      expect(result.user).toEqual({
        id: 'firebase-uid-1',
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        role: 'user',
        createdAt: fixedNow.toISOString(),
      });
      expect(authGateway.registerUser).toHaveBeenCalledWith({
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        password: 'password123',
        role: 'user',
      });
      expect(userRepo.create).toHaveBeenCalledOnce();
    });

    it('registers an admin user when valid adminSecret is supplied', async () => {
      const result = await authService.register({
        name: 'Admin User',
        email: 'admin@stagepass.dev',
        password: 'securePassword1',
        adminSecret: 'super-secret-admin',
      });

      expect(result.user.role).toBe('admin');
      expect(authGateway.registerUser).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'admin' })
      );
    });

    it('rejects registration with ForbiddenError when adminSecret is invalid', async () => {
      await expect(
        authService.register({
          name: 'Sneaky User',
          email: 'sneaky@stagepass.dev',
          password: 'password123',
          adminSecret: 'wrong-secret',
        })
      ).rejects.toThrow(ForbiddenError);

      expect(authGateway.registerUser).not.toHaveBeenCalled();
    });

    it('rejects duplicate email registration with ConflictError', async () => {
      userStore.set('existing-1', {
        id: 'existing-1',
        name: 'Existing',
        email: 'aarav@example.com',
        role: 'user',
        createdAt: fixedNow.toISOString(),
      });

      await expect(
        authService.register({
          name: 'Aarav',
          email: 'AARAV@example.com',
          password: 'password123',
        })
      ).rejects.toThrow(ConflictError);

      expect(authGateway.registerUser).not.toHaveBeenCalled();
    });

    it('rejects invalid name, invalid email, or password shorter than 6 characters', async () => {
      await expect(
        authService.register({ name: 'A', email: 'a@b.com', password: 'password123' })
      ).rejects.toThrow(ValidationError);

      await expect(
        authService.register({ name: 'Aarav', email: 'not-an-email', password: 'password123' })
      ).rejects.toThrow(ValidationError);

      await expect(
        authService.register({ name: 'Aarav', email: 'a@b.com', password: '123' })
      ).rejects.toThrow(ValidationError);
    });

    it('rolls back Firebase user creation if persisting user profile to Cosmos DB fails', async () => {
      vi.mocked(userRepo.create).mockRejectedValueOnce(new Error('Cosmos write failed'));

      await expect(
        authService.register({
          name: 'Aarav Sharma',
          email: 'aarav@example.com',
          password: 'password123',
        })
      ).rejects.toThrow('Cosmos write failed');

      expect(authGateway.deleteUser).toHaveBeenCalledWith('firebase-uid-1');
    });
  });

  describe('login', () => {
    it('authenticates existing user and returns token and stored user profile', async () => {
      const existingUser: User = {
        id: 'firebase-uid-1',
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        role: 'user',
        createdAt: fixedNow.toISOString(),
      };
      userStore.set(existingUser.id, existingUser);

      const result = await authService.login({
        email: '  AARAV@example.com ',
        password: 'password123',
      });

      expect(result).toEqual({
        token: 'jwt-login-456',
        user: existingUser,
      });
      expect(authGateway.loginUser).toHaveBeenCalledWith('aarav@example.com', 'password123');
    });

    it('propagates UnauthorizedError when credentials are invalid', async () => {
      vi.mocked(authGateway.loginUser).mockRejectedValueOnce(
        new UnauthorizedError('Invalid email or password')
      );

      await expect(
        authService.login({
          email: 'aarav@example.com',
          password: 'wrong-password',
        })
      ).rejects.toThrow(UnauthorizedError);
    });

    it('rejects login with empty password or malformed email using ValidationError', async () => {
      await expect(
        authService.login({ email: 'bad-email', password: 'password123' })
      ).rejects.toThrow(ValidationError);

      await expect(
        authService.login({ email: 'a@b.com', password: '' })
      ).rejects.toThrow(ValidationError);
    });

    it('hydrates and stores user profile on login if Firebase account exists without a Cosmos profile', async () => {
      const result = await authService.login({
        email: 'aarav@example.com',
        password: 'password123',
      });

      expect(result.user).toEqual({
        id: 'firebase-uid-1',
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        role: 'user',
        createdAt: fixedNow.toISOString(),
      });
      expect(userRepo.create).toHaveBeenCalledOnce();
    });
  });
});
