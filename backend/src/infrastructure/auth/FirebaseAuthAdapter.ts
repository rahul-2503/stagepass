import { App, applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { Auth, getAuth } from 'firebase-admin/auth';
import { AuthenticatedUser, UserRole } from '../../domain/entities/User';
import { ConflictError, UnauthorizedError } from '../../domain/errors/DomainError';
import {
  AuthProviderRegistrationInput,
  AuthProviderResult,
  IAuthGateway,
  ITokenVerifier,
} from '../../domain/ports/IAuthGateway';

export interface FirebaseConfig {
  projectId: string;
  webApiKey: string;
  authEmulatorHost?: string;
  clientEmail?: string;
  privateKey?: string;
}

/**
 * Initializes Firebase Admin Auth SDK, supporting both cloud credentials and local Auth Emulator.
 */
export function initFirebaseAuth(config: FirebaseConfig): Auth {
  if (config.authEmulatorHost) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = config.authEmulatorHost;
  }

  let app: App;
  if (getApps().length > 0) {
    app = getApps()[0];
  } else if (config.clientEmail && config.privateKey) {
    app = initializeApp({
      projectId: config.projectId,
      credential: cert({
        projectId: config.projectId,
        clientEmail: config.clientEmail,
        privateKey: config.privateKey.replace(/\\n/g, '\n'),
      }),
    });
  } else if (config.authEmulatorHost) {
    app = initializeApp({ projectId: config.projectId });
  } else {
    app = initializeApp({
      projectId: config.projectId,
      credential: applicationDefault(),
    });
  }

  return getAuth(app);
}

/**
 * Firebase Authentication adapter handling user lifecycle, password login via Identity Toolkit, and JWT verification.
 */
export class FirebaseAuthAdapter implements IAuthGateway, ITokenVerifier {
  constructor(
    private readonly firebaseAuth: Auth,
    private readonly webApiKey: string,
    private readonly authEmulatorHost?: string,
    private readonly fetchFn: typeof fetch = fetch
  ) {}

  async registerUser(input: AuthProviderRegistrationInput): Promise<AuthProviderResult> {
    let uid: string;
    try {
      const userRecord = await this.firebaseAuth.createUser({
        email: input.email,
        password: input.password,
        displayName: input.name,
      });
      uid = userRecord.uid;
    } catch (error) {
      if (this.getFirebaseErrorCode(error) === 'auth/email-already-exists') {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }

    try {
      await this.firebaseAuth.setCustomUserClaims(uid, { role: input.role });
      const signIn = await this.signInWithPassword(input.email, input.password);
      return {
        uid,
        email: input.email,
        name: input.name,
        role: input.role,
        token: signIn.idToken,
      };
    } catch (error) {
      await this.firebaseAuth.deleteUser(uid).catch(() => undefined);
      throw error;
    }
  }

  async loginUser(email: string, password: string): Promise<AuthProviderResult> {
    const signIn = await this.signInWithPassword(email, password);
    const userRecord = await this.firebaseAuth.getUser(signIn.localId);
    const role: UserRole =
      userRecord.customClaims?.role === 'admin' ? 'admin' : 'user';

    return {
      uid: userRecord.uid,
      email: userRecord.email ?? email,
      name: userRecord.displayName ?? signIn.displayName,
      role,
      token: signIn.idToken,
    };
  }

  async deleteUser(uid: string): Promise<void> {
    await this.firebaseAuth.deleteUser(uid);
  }

  async verifyToken(token: string): Promise<AuthenticatedUser> {
    try {
      const decoded = await this.firebaseAuth.verifyIdToken(token);
      const role: UserRole = decoded.role === 'admin' ? 'admin' : 'user';
      return {
        id: decoded.uid,
        email: decoded.email ?? '',
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
        role,
      };
    } catch {
      throw new UnauthorizedError('Invalid or expired authentication token');
    }
  }

  private async signInWithPassword(
    email: string,
    password: string
  ): Promise<{ idToken: string; localId: string; displayName?: string }> {
    const baseUrl = this.authEmulatorHost
      ? `http://${this.authEmulatorHost}/identitytoolkit.googleapis.com/v1`
      : 'https://identitytoolkit.googleapis.com/v1';

    const response = await this.fetchFn(
      `${baseUrl}/accounts:signInWithPassword?key=${encodeURIComponent(this.webApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );

    const payload = (await response.json()) as {
      idToken?: string;
      localId?: string;
      displayName?: string;
      error?: { message?: string };
    };

    if (!response.ok || !payload.idToken || !payload.localId) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return {
      idToken: payload.idToken,
      localId: payload.localId,
      displayName: payload.displayName,
    };
  }

  private getFirebaseErrorCode(error: unknown): string | undefined {
    if (!error || typeof error !== 'object') return undefined;
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
}
