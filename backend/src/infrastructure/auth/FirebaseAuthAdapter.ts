import { Auth } from 'firebase-admin/auth';
import { AuthenticatedUser } from '../../domain/entities/User';
import {
  AuthProviderRegistrationInput,
  AuthProviderResult,
  IAuthGateway,
  ITokenVerifier,
} from '../../domain/ports/IAuthGateway';

export class FirebaseAuthAdapter implements IAuthGateway, ITokenVerifier {
  constructor(
    private readonly firebaseAuth: Auth,
    private readonly webApiKey: string,
    private readonly authEmulatorHost?: string,
    private readonly fetchFn: typeof fetch = fetch
  ) {}

  async registerUser(_input: AuthProviderRegistrationInput): Promise<AuthProviderResult> {
    throw new Error('Not implemented');
  }

  async loginUser(_email: string, _password: string): Promise<AuthProviderResult> {
    throw new Error('Not implemented');
  }

  async deleteUser(_uid: string): Promise<void> {
    throw new Error('Not implemented');
  }

  async verifyToken(_token: string): Promise<AuthenticatedUser> {
    throw new Error('Not implemented');
  }
}
