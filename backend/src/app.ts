import express, { Express } from 'express';
import { AuthService } from './application/AuthService';
import { BookingService } from './application/BookingService';
import { EventService } from './application/EventService';
import { ITokenVerifier } from './domain/ports/IAuthGateway';

export interface AppDependencies {
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
  tokenVerifier: ITokenVerifier;
  corsOrigin: string;
}

export function createApp(_deps: AppDependencies): Express {
  const app = express();
  app.use((_req, res) => {
    res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Not implemented' } });
  });
  return app;
}
