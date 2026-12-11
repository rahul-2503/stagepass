import { describe, expect, it } from 'vitest';
import { CloudJwtAuthAdapter } from '../../src/infrastructure/auth/CloudJwtAuthAdapter';
import { UnauthorizedError } from '../../src/domain/errors/DomainError';

describe('CloudJwtAuthAdapter', () => {
  it('registers users with scrypt password hashing, logs in, and signs/verifies HS256 JWTs', async () => {
    const store = new Map<string, Record<string, unknown>>();
    const mockContainer = {
      items: {
        query: () => ({
          fetchAll: async () => ({ resources: [] }),
        }),
        create: async (doc: Record<string, unknown>) => {
          const id = String(doc.id);
          if (store.has(id)) throw { code: 409 };
          store.set(id, doc);
          return { resource: doc };
        },
      },
      item: (id: string) => ({
        read: async () => {
          if (!store.has(id)) throw { code: 404 };
          return { resource: store.get(id) };
        },
        delete: async () => {
          store.delete(id);
        },
      }),
    } as never;

    const adapter = new CloudJwtAuthAdapter(mockContainer, 'super-secret-cloud-signing-key-123');
    const reg = await adapter.registerUser({
      name: 'Cloud User',
      email: 'cloud@stagepass.dev',
      password: 'Password@123',
      role: 'admin',
    });

    expect(reg.token.split('.')).toHaveLength(3);
    const decoded = await adapter.verifyToken(reg.token);
    expect(decoded).toMatchObject({
      id: reg.uid,
      email: 'cloud@stagepass.dev',
      name: 'Cloud User',
      role: 'admin',
    });

    const logged = await adapter.loginUser('cloud@stagepass.dev', 'Password@123');
    expect(logged.uid).toBe(reg.uid);

    await expect(adapter.loginUser('cloud@stagepass.dev', 'WrongPass')).rejects.toThrow(
      UnauthorizedError
    );
  });
});
