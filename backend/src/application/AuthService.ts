import { User } from '../domain/entities/User';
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

export class AuthService {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly authGateway: IAuthGateway,
    private readonly clock: IClock,
    private readonly adminRegistrationSecret?: string
  ) {}

  async register(_input: RegisterInput): Promise<AuthResult> {
    throw new Error('Not implemented');
  }

  async login(_input: LoginInput): Promise<AuthResult> {
    throw new Error('Not implemented');
  }
}
