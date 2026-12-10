import { AuthenticatedUser, UserRole } from '../entities/User';

export interface AuthProviderRegistrationInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface AuthProviderResult {
  uid: string;
  email: string;
  name?: string;
  role: UserRole;
  token: string;
}

/**
 * Identity provider gateway for registering and signing in users.
 */
export interface IAuthGateway {
  registerUser(input: AuthProviderRegistrationInput): Promise<AuthProviderResult>;
  loginUser(email: string, password: string): Promise<AuthProviderResult>;
  deleteUser(uid: string): Promise<void>;
}

/**
 * Token verification contract used by HTTP authentication middleware.
 */
export interface ITokenVerifier {
  verifyToken(token: string): Promise<AuthenticatedUser>;
}
