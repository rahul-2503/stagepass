import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FirebaseAuthAdapter } from '../../src/infrastructure/auth/FirebaseAuthAdapter';
import { ConflictError, UnauthorizedError } from '../../src/domain/errors/DomainError';

describe('FirebaseAuthAdapter', () => {
  let mockFirebaseAuth: {
    createUser: ReturnType<typeof vi.fn>;
    setCustomUserClaims: ReturnType<typeof vi.fn>;
    verifyIdToken: ReturnType<typeof vi.fn>;
    getUser: ReturnType<typeof vi.fn>;
    deleteUser: ReturnType<typeof vi.fn>;
  };
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFirebaseAuth = {
      createUser: vi.fn(),
      setCustomUserClaims: vi.fn(),
      verifyIdToken: vi.fn(),
      getUser: vi.fn(),
      deleteUser: vi.fn(),
    };
    mockFetch = vi.fn();
  });

  it('registers user in Firebase, sets custom role claim, and returns ID token', async () => {
    const adapter = new FirebaseAuthAdapter(
      mockFirebaseAuth as never,
      'web-api-key',
      undefined,
      mockFetch as never
    );

    mockFirebaseAuth.createUser.mockResolvedValue({ uid: 'fb-uid-1' });
    mockFirebaseAuth.setCustomUserClaims.mockResolvedValue(undefined);
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ idToken: 'firebase-jwt-token', localId: 'fb-uid-1' }),
    });

    const result = await adapter.registerUser({
      name: 'Neha',
      email: 'neha@example.com',
      password: 'password123',
      role: 'admin',
    });

    expect(mockFirebaseAuth.createUser).toHaveBeenCalledWith({
      email: 'neha@example.com',
      password: 'password123',
      displayName: 'Neha',
    });
    expect(mockFirebaseAuth.setCustomUserClaims).toHaveBeenCalledWith('fb-uid-1', {
      role: 'admin',
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=web-api-key',
      expect.objectContaining({ method: 'POST' })
    );
    expect(result).toEqual({
      uid: 'fb-uid-1',
      email: 'neha@example.com',
      name: 'Neha',
      role: 'admin',
      token: 'firebase-jwt-token',
    });
  });

  it('uses Firebase Auth Emulator REST endpoint when authEmulatorHost is configured', async () => {
    const adapter = new FirebaseAuthAdapter(
      mockFirebaseAuth as never,
      'fake-key',
      '127.0.0.1:9099',
      mockFetch as never
    );

    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        idToken: 'emu-jwt',
        localId: 'fb-uid-2',
        displayName: 'Dev User',
      }),
    });
    mockFirebaseAuth.getUser.mockResolvedValue({
      uid: 'fb-uid-2',
      email: 'dev@example.com',
      displayName: 'Dev User',
      customClaims: { role: 'user' },
    });

    const result = await adapter.loginUser('dev@example.com', 'password123');

    expect(mockFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-key',
      expect.objectContaining({ method: 'POST' })
    );
    expect(result.token).toBe('emu-jwt');
    expect(result.role).toBe('user');
  });

  it('maps duplicate email error to ConflictError and invalid login credentials to UnauthorizedError', async () => {
    const adapter = new FirebaseAuthAdapter(
      mockFirebaseAuth as never,
      'web-api-key',
      undefined,
      mockFetch as never
    );

    mockFirebaseAuth.createUser.mockRejectedValue({ code: 'auth/email-already-exists' });
    await expect(
      adapter.registerUser({
        name: 'Dup',
        email: 'dup@example.com',
        password: 'password123',
        role: 'user',
      })
    ).rejects.toThrow(ConflictError);

    mockFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }),
    });
    await expect(adapter.loginUser('dup@example.com', 'wrong')).rejects.toThrow(
      UnauthorizedError
    );
  });

  it('verifies Firebase ID token and extracts user identity and role', async () => {
    const adapter = new FirebaseAuthAdapter(
      mockFirebaseAuth as never,
      'web-api-key',
      undefined,
      mockFetch as never
    );

    mockFirebaseAuth.verifyIdToken.mockResolvedValue({
      uid: 'fb-uid-9',
      email: 'admin@stagepass.dev',
      name: 'Admin',
      role: 'admin',
    });

    const user = await adapter.verifyToken('valid-token');
    expect(user).toEqual({
      id: 'fb-uid-9',
      email: 'admin@stagepass.dev',
      name: 'Admin',
      role: 'admin',
    });

    mockFirebaseAuth.verifyIdToken.mockRejectedValue(new Error('Token expired'));
    await expect(adapter.verifyToken('expired-token')).rejects.toThrow(UnauthorizedError);
  });

  it('deletes Firebase user on rollback if assigning custom role claims fails during registration', async () => {
    const adapter = new FirebaseAuthAdapter(
      mockFirebaseAuth as never,
      'web-api-key',
      undefined,
      mockFetch as never
    );

    mockFirebaseAuth.createUser.mockResolvedValue({ uid: 'fb-uid-rollback' });
    mockFirebaseAuth.setCustomUserClaims.mockRejectedValue(new Error('Claims error'));
    mockFirebaseAuth.deleteUser.mockResolvedValue(undefined);

    await expect(
      adapter.registerUser({
        name: 'Rollback User',
        email: 'rb@example.com',
        password: 'password123',
        role: 'user',
      })
    ).rejects.toThrow('Claims error');

    expect(mockFirebaseAuth.deleteUser).toHaveBeenCalledWith('fb-uid-rollback');
  });
});
