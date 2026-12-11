import cors from 'cors';
import express, { Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { AuthService } from './application/AuthService';
import { BookingService } from './application/BookingService';
import { EventService } from './application/EventService';
import { PaymentHoldService } from './application/PaymentHoldService';
import { ITokenVerifier } from './domain/ports/IAuthGateway';
import { IInventoryOutbox } from './domain/ports/IInventoryOutbox';
import { RealEventFeedImporter } from './infrastructure/feeds/RealEventFeedImporter';
import { LiveAvailabilityHub } from './infrastructure/live/LiveAvailabilityHub';
import { AuthController } from './presentation/controllers/AuthController';
import { BookingController } from './presentation/controllers/BookingController';
import { EventController } from './presentation/controllers/EventController';
import { PaymentController } from './presentation/controllers/PaymentController';
import { createAuthMiddleware } from './presentation/middlewares/authMiddleware';
import { errorHandler } from './presentation/middlewares/errorHandler';
import { createAuthRoutes } from './presentation/routes/authRoutes';
import { createBookingRoutes } from './presentation/routes/bookingRoutes';
import { createEventRoutes } from './presentation/routes/eventRoutes';
import { createPaymentRoutes } from './presentation/routes/paymentRoutes';

export interface AppDependencies {
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
  tokenVerifier: ITokenVerifier;
  corsOrigin: string;
  inventoryOutbox?: IInventoryOutbox;
  liveHub?: LiveAvailabilityHub;
  paymentHoldService?: PaymentHoldService;
  realEventImporter?: RealEventFeedImporter;
  staticDir?: string;
}

/**
 * Constructs and configures the Express application with injected dependencies.
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();

  const allowedOrigins = deps.corsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins.length <= 1 ? allowedOrigins[0] ?? '*' : allowedOrigins,
    })
  );
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  const authenticate = createAuthMiddleware(deps.tokenVerifier);
  const authController = new AuthController(deps.authService);
  const eventController = new EventController(
    deps.eventService,
    deps.inventoryOutbox,
    deps.liveHub,
    deps.realEventImporter
  );
  const bookingController = new BookingController(deps.bookingService);
  const paymentController = deps.paymentHoldService
    ? new PaymentController(deps.paymentHoldService)
    : undefined;

  app.use('/api/auth', createAuthRoutes(authController));
  app.use(
    '/api/events',
    createEventRoutes(eventController, bookingController, authenticate, paymentController)
  );
  app.use('/api/bookings', createBookingRoutes(bookingController, authenticate));

  if (paymentController) {
    const { holdRouter, gatewayRouter } = createPaymentRoutes(paymentController, authenticate);
    app.use('/api/holds', holdRouter);
    app.use('/api/payments', gatewayRouter);
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Requested endpoint does not exist',
      },
    });
  });

  if (deps.staticDir && fs.existsSync(path.join(deps.staticDir, 'index.html'))) {
    app.use(express.static(deps.staticDir));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(path.join(deps.staticDir!, 'index.html'));
        return;
      }
      next();
    });
  }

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
