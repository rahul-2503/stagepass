import { Express } from 'express';
import { createApp } from './app';
import { AuthService } from './application/AuthService';
import { BookingService } from './application/BookingService';
import { EventService } from './application/EventService';
import { AppConfig } from './config/env';
import {
  FirebaseAuthAdapter,
  initFirebaseAuth,
} from './infrastructure/auth/FirebaseAuthAdapter';
import { SystemClock } from './infrastructure/clock/SystemClock';
import { CosmosBookingRepository } from './infrastructure/cosmos/CosmosBookingRepository';
import { initCosmosContainers } from './infrastructure/cosmos/CosmosDatabase';
import { CosmosEventRepository } from './infrastructure/cosmos/CosmosEventRepository';
import { CosmosUserRepository } from './infrastructure/cosmos/CosmosUserRepository';

export interface WiredContainer {
  app: Express;
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
}

/**
 * Composition root wiring SOLID service interfaces to concrete Cosmos DB and Firebase adapters.
 */
export async function buildContainer(config: AppConfig): Promise<WiredContainer> {
  const { usersContainer, eventsBookingsContainer, eventCodesContainer } =
    await initCosmosContainers({
      endpoint: config.cosmosEndpoint,
      key: config.cosmosKey,
      databaseId: config.cosmosDatabase,
      allowSelfSigned: config.cosmosAllowSelfSigned,
    });

  const firebaseAuth = initFirebaseAuth({
    projectId: config.firebaseProjectId,
    webApiKey: config.firebaseWebApiKey,
    authEmulatorHost: config.firebaseAuthEmulatorHost,
    clientEmail: config.firebaseClientEmail,
    privateKey: config.firebasePrivateKey,
  });

  const clock = new SystemClock();
  const userRepo = new CosmosUserRepository(usersContainer);
  const eventRepo = new CosmosEventRepository(eventsBookingsContainer, eventCodesContainer);
  const bookingRepo = new CosmosBookingRepository(eventsBookingsContainer);
  const authAdapter = new FirebaseAuthAdapter(
    firebaseAuth,
    config.firebaseWebApiKey,
    config.firebaseAuthEmulatorHost
  );

  const authService = new AuthService(
    userRepo,
    authAdapter,
    clock,
    config.adminRegistrationSecret
  );
  const eventService = new EventService(eventRepo, clock);
  const bookingService = new BookingService(bookingRepo, eventRepo, clock);

  const app = createApp({
    authService,
    eventService,
    bookingService,
    tokenVerifier: authAdapter,
    corsOrigin: config.corsOrigin,
  });

  return { app, authService, eventService, bookingService };
}
