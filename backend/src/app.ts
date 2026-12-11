import cors from 'cors';
import express, { Express } from 'express';
import { AuthService } from './application/AuthService';
import { BookingService } from './application/BookingService';
import { EventService } from './application/EventService';
import { ITokenVerifier } from './domain/ports/IAuthGateway';
import { IInventoryOutbox } from './domain/ports/IInventoryOutbox';
import { LiveAvailabilityHub } from './infrastructure/live/LiveAvailabilityHub';
import { AuthController } from './presentation/controllers/AuthController';
import { BookingController } from './presentation/controllers/BookingController';
import { EventController } from './presentation/controllers/EventController';
import { createAuthMiddleware } from './presentation/middlewares/authMiddleware';
import { errorHandler } from './presentation/middlewares/errorHandler';
import { createAuthRoutes } from './presentation/routes/authRoutes';
import { createBookingRoutes } from './presentation/routes/bookingRoutes';
import { createEventRoutes } from './presentation/routes/eventRoutes';

export interface AppDependencies {
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
  tokenVerifier: ITokenVerifier;
  corsOrigin: string;
  inventoryOutbox?: IInventoryOutbox;
  liveHub?: LiveAvailabilityHub;
}

/**
 * Constructs and configures the Express application with injected dependencies.
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.use(cors({ origin: deps.corsOrigin }));
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  const authenticate = createAuthMiddleware(deps.tokenVerifier);
  const authController = new AuthController(deps.authService);
  const eventController = new EventController(
    deps.eventService,
    deps.inventoryOutbox,
    deps.liveHub
  );
  const bookingController = new BookingController(deps.bookingService);

  app.use('/api/auth', createAuthRoutes(authController));
  app.use('/api/events', createEventRoutes(eventController, bookingController, authenticate));
  app.use('/api/bookings', createBookingRoutes(bookingController, authenticate));

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Requested endpoint does not exist',
      },
    });
  });

  app.use(errorHandler);

  return app;
}
