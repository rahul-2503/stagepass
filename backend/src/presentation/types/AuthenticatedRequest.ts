import { Request } from 'express';
import { AuthenticatedUser } from '../../domain/entities/User';

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}
