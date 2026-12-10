import { NextFunction, Response } from 'express';
import { UserRole } from '../../domain/entities/User';
import { ForbiddenError, UnauthorizedError } from '../../domain/errors/DomainError';
import { ITokenVerifier } from '../../domain/ports/IAuthGateway';
import { AuthenticatedRequest } from '../types/AuthenticatedRequest';

/**
 * Creates middleware verifying Bearer JWT tokens against the configured token verifier.
 */
export function createAuthMiddleware(tokenVerifier: ITokenVerifier) {
  return async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or invalid Authorization header');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new UnauthorizedError('Authentication token is missing');
      }

      req.user = await tokenVerifier.verifyToken(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Restricts route access to users carrying the specified role.
 */
export function requireRole(role: UserRole) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }
    if (req.user.role !== role) {
      next(new ForbiddenError(`Access restricted to ${role} accounts`));
      return;
    }
    next();
  };
}
