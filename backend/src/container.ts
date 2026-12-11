import { Express } from 'express';
import { createApp } from './app';
import { AuthService } from './application/AuthService';
import { BookingService } from './application/BookingService';
import { EventService } from './application/EventService';
import { PaymentHoldService } from './application/PaymentHoldService';
import { AppConfig } from './config/env';
import { IAuthGateway, ITokenVerifier } from './domain/ports/IAuthGateway';
import { CloudJwtAuthAdapter } from './infrastructure/auth/CloudJwtAuthAdapter';
import { SystemClock } from './infrastructure/clock/SystemClock';
import { CosmosBookingRepository } from './infrastructure/cosmos/CosmosBookingRepository';
import { initCosmosContainers } from './infrastructure/cosmos/CosmosDatabase';
import { CosmosEventRepository } from './infrastructure/cosmos/CosmosEventRepository';
import { CosmosHoldRepository } from './infrastructure/cosmos/CosmosHoldRepository';
import { CosmosInventoryOutbox } from './infrastructure/cosmos/CosmosInventoryOutbox';
import { CosmosUserRepository } from './infrastructure/cosmos/CosmosUserRepository';
import { RealEventFeedImporter } from './infrastructure/feeds/RealEventFeedImporter';
import {
  LiveAvailabilityHub,
  OutboxDispatcher,
} from './infrastructure/live/LiveAvailabilityHub';

export interface WiredContainer {
  app: Express;
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
  paymentHoldService: PaymentHoldService;
  authAdapter: IAuthGateway & ITokenVerifier;
  liveHub: LiveAvailabilityHub;
  outboxDispatcher: OutboxDispatcher;
}

/**
 * Composition root wiring SOLID service interfaces to concrete Cosmos DB, auth, and live SSE adapters.
 */
export async function buildContainer(config: AppConfig): Promise<WiredContainer> {
  const { usersContainer, eventsBookingsContainer, eventCodesContainer } =
    await initCosmosContainers({
      endpoint: config.cosmosEndpoint,
      key: config.cosmosKey,
      databaseId: config.cosmosDatabase,
      allowSelfSigned: config.cosmosAllowSelfSigned,
    });

  let authAdapter: IAuthGateway & ITokenVerifier;
  if (config.authMode === 'cloud-jwt') {
    authAdapter = new CloudJwtAuthAdapter(usersContainer, config.jwtSecret!);
  } else {
    const { FirebaseAuthAdapter, initFirebaseAuth } = await import(
      './infrastructure/auth/FirebaseAuthAdapter'
    );
    const firebaseAuth = initFirebaseAuth({
      projectId: config.firebaseProjectId,
      webApiKey: config.firebaseWebApiKey,
      authEmulatorHost: config.firebaseAuthEmulatorHost,
      clientEmail: config.firebaseClientEmail,
      privateKey: config.firebasePrivateKey,
    });
    authAdapter = new FirebaseAuthAdapter(
      firebaseAuth,
      config.firebaseWebApiKey,
      config.firebaseAuthEmulatorHost
    );
  }

  const clock = new SystemClock();
  const userRepo = new CosmosUserRepository(usersContainer);
  const eventRepo = new CosmosEventRepository(eventsBookingsContainer, eventCodesContainer);
  const bookingRepo = new CosmosBookingRepository(eventsBookingsContainer);
  const holdRepo = new CosmosHoldRepository(eventsBookingsContainer);
  const inventoryOutbox = new CosmosInventoryOutbox(eventsBookingsContainer);
  const liveHub = new LiveAvailabilityHub();
  const outboxDispatcher = new OutboxDispatcher(inventoryOutbox, liveHub);
  const publishChange = (change: Parameters<typeof outboxDispatcher.dispatchNow>[0]) => {
    void outboxDispatcher.dispatchNow(change).catch(() => undefined);
  };

  const authService = new AuthService(
    userRepo,
    authAdapter,
    clock,
    config.adminRegistrationSecret
  );
  const eventService = new EventService(eventRepo, clock, publishChange);
  const paymentHoldService = new PaymentHoldService(holdRepo, eventRepo, clock, publishChange);
  const bookingService = new BookingService(
    bookingRepo,
    eventRepo,
    clock,
    publishChange,
    (eventId) => paymentHoldService.reclaimExpiredHolds(eventId)
  );
  const realEventImporter = new RealEventFeedImporter();

  void outboxDispatcher.flushPending().catch(() => undefined);
  outboxDispatcher.startPolling(3000);

  const app = createApp({
    authService,
    eventService,
    bookingService,
    tokenVerifier: authAdapter,
    corsOrigin: config.corsOrigin,
    inventoryOutbox,
    liveHub,
    paymentHoldService,
    realEventImporter,
    staticDir: config.staticDir,
  });

  return {
    app,
    authService,
    eventService,
    bookingService,
    paymentHoldService,
    authAdapter,
    liveHub,
    outboxDispatcher,
  };
}
