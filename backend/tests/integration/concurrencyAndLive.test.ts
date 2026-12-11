import { AddressInfo } from 'node:net';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { AuthService } from '../../src/application/AuthService';
import { BookingService } from '../../src/application/BookingService';
import { EventService } from '../../src/application/EventService';
import { Booking, BookingIntent } from '../../src/domain/entities/Booking';
import { Event, EventSearchCriteria } from '../../src/domain/entities/Event';
import { InventoryChangeEvent } from '../../src/domain/entities/InventoryChangeEvent';
import { AuthenticatedUser, User } from '../../src/domain/entities/User';
import {
  ConcurrencyRetryError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../../src/domain/errors/DomainError';
import { IAuthGateway, ITokenVerifier } from '../../src/domain/ports/IAuthGateway';
import { IBookingRepository } from '../../src/domain/ports/IBookingRepository';
import { IClock } from '../../src/domain/ports/IClock';
import { IEventRepository } from '../../src/domain/ports/IEventRepository';
import { IInventoryOutbox } from '../../src/domain/ports/IInventoryOutbox';
import { IUserRepository } from '../../src/domain/ports/IUserRepository';
import {
  LiveAvailabilityHub,
  OutboxDispatcher,
} from '../../src/infrastructure/live/LiveAvailabilityHub';

/**
 * Shared atomic durable store simulating Cosmos DB partition-level TransactionalBatch + ETag IfMatch
 * across two independent Express application instances.
 */
class AtomicSharedStore {
  users = new Map<string, User>();
  passwords = new Map<string, string>();
  events = new Map<string, Event>();
  eventCodes = new Map<string, string>();
  bookings = new Map<string, Booking>();
  intents = new Map<string, BookingIntent>();
  outbox: InventoryChangeEvent[] = [];
  failNextBookingCommit = false;
  private etagCounter = 0;

  nextEtag(): string {
    this.etagCounter += 1;
    return `etag-${this.etagCounter}`;
  }

  // Simulates single-partition TransactionalBatch commit (synchronous JS critical section + ETag check)
  commitBooking(
    booking: Booking,
    updatedEvent: Event,
    intent?: BookingIntent,
    outboxEvent?: InventoryChangeEvent
  ): Booking {
    if (this.failNextBookingCommit) {
      this.failNextBookingCommit = false;
      throw new Error('Injected crash before commit');
    }
    const currentEvent = this.events.get(updatedEvent.id);
    if (!currentEvent || currentEvent.etag !== updatedEvent.etag) {
      throw new ConcurrencyRetryError('Event ETag mismatch during concurrent booking');
    }
    if (intent && this.intents.has(`${intent.userId}:${intent.requestKey}`)) {
      throw new ConcurrencyRetryError('Concurrent identical requestKey');
    }

    const committedEvent: Event = { ...updatedEvent, etag: this.nextEtag() };
    const committedBooking: Booking = { ...booking, etag: this.nextEtag() };
    this.events.set(committedEvent.id, committedEvent);
    this.bookings.set(committedBooking.id, committedBooking);
    if (intent) {
      this.intents.set(`${intent.userId}:${intent.requestKey}`, {
        ...intent,
        booking: committedBooking,
      });
    }
    if (outboxEvent) {
      this.outbox.push({ ...outboxEvent });
    }
    return { ...committedBooking };
  }

  commitCancel(
    cancelledBooking: Booking,
    updatedEvent: Event,
    outboxEvent?: InventoryChangeEvent
  ): Booking {
    const curBooking = this.bookings.get(cancelledBooking.id);
    const curEvent = this.events.get(updatedEvent.id);
    if (
      !curBooking ||
      !curEvent ||
      curBooking.etag !== cancelledBooking.etag ||
      curEvent.etag !== updatedEvent.etag
    ) {
      throw new ConcurrencyRetryError('ETag mismatch during concurrent cancellation');
    }
    const committedBooking: Booking = { ...cancelledBooking, etag: this.nextEtag() };
    const committedEvent: Event = { ...updatedEvent, etag: this.nextEtag() };
    this.bookings.set(committedBooking.id, committedBooking);
    this.events.set(committedEvent.id, committedEvent);
    if (outboxEvent) {
      this.outbox.push({ ...outboxEvent });
    }
    return { ...committedBooking };
  }
}

function createBarrier(parties: number) {
  let arrived = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return async () => {
    arrived += 1;
    if (arrived >= parties) {
      release();
    }
    await gate;
  };
}

function createAppInstance(
  store: AtomicSharedStore,
  clock: IClock,
  options?: {
    beforeBookingCommit?: () => Promise<void>;
    skipAutoDispatch?: boolean;
  }
) {
  const liveHub = new LiveAvailabilityHub();
  const inventoryOutbox: IInventoryOutbox = {
    findChangesSince: async (eventId, sinceVersion) =>
      store.outbox
        .filter((c) => c.eventId === eventId && c.version > sinceVersion)
        .sort((a, b) => a.version - b.version)
        .map((c) => ({ ...c })),
    findPendingDeliveries: async () =>
      store.outbox
        .filter((c) => c.deliveryStatus === 'pending')
        .sort((a, b) => a.version - b.version)
        .map((c) => ({ ...c })),
    markDelivered: async (_eventId, changeId) => {
      const found = store.outbox.find((c) => c.id === changeId);
      if (found) found.deliveryStatus = 'delivered';
    },
  };
  const outboxDispatcher = new OutboxDispatcher(inventoryOutbox, liveHub);

  const userRepo: IUserRepository = {
    findById: async (id) => store.users.get(id) ?? null,
    findByEmail: async (email) =>
      Array.from(store.users.values()).find((u) => u.email === email) ?? null,
    create: async (user) => {
      store.users.set(user.id, user);
      return user;
    },
  };

  const authGateway: IAuthGateway = {
    registerUser: async ({ name, email, password, role }) => {
      const uid = `uid-${store.users.size + 1}`;
      store.passwords.set(email, password);
      return { uid, name, email, role, token: `token:${uid}:${role}` };
    },
    loginUser: async (email, password) => {
      const user = Array.from(store.users.values()).find((u) => u.email === email);
      if (!user || store.passwords.get(email) !== password) {
        throw new UnauthorizedError('Invalid credentials');
      }
      return {
        uid: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        token: `token:${user.id}:${user.role}`,
      };
    },
    deleteUser: async () => undefined,
  };

  const tokenVerifier: ITokenVerifier = {
    verifyToken: async (token): Promise<AuthenticatedUser> => {
      const parts = token.split(':');
      const user = parts.length === 3 ? store.users.get(parts[1]) : undefined;
      if (!user) throw new UnauthorizedError('Invalid token');
      return { id: user.id, email: user.email, name: user.name, role: user.role };
    },
  };

  const eventRepo: IEventRepository = {
    findById: async (id) => {
      const e = store.events.get(id);
      return e && e.status !== 'archived' ? { ...e } : null;
    },
    findByIdIncludingArchived: async (id) => {
      const e = store.events.get(id);
      return e ? { ...e } : null;
    },
    findUpcoming: async (now) =>
      Array.from(store.events.values())
        .filter((e) => e.status !== 'archived' && new Date(e.dateTime) > now)
        .map((e) => ({ ...e })),
    search: async (criteria: EventSearchCriteria, now) =>
      Array.from(store.events.values())
        .filter((e) => {
          if (e.status === 'archived') return false;
          if (!criteria.includePast && new Date(e.dateTime) <= now) return false;
          if (criteria.name && !e.name.toLowerCase().includes(criteria.name.toLowerCase())) return false;
          if (criteria.venue && !e.venue.toLowerCase().includes(criteria.venue.toLowerCase())) return false;
          if (criteria.category && e.category.toLowerCase() !== criteria.category.toLowerCase()) return false;
          return true;
        })
        .map((e) => ({ ...e })),
    create: async (event) => {
      const codeKey = event.eventCode.trim().toUpperCase();
      if (store.eventCodes.has(codeKey)) {
        throw new ConflictError(`Event code '${event.eventCode}' already exists`);
      }
      store.eventCodes.set(codeKey, event.id);
      const saved = { ...event, etag: store.nextEtag() };
      store.events.set(saved.id, saved);
      return { ...saved };
    },
    update: async (event, prevCode, outboxEvent) => {
      const cur = store.events.get(event.id);
      if (!cur || cur.etag !== event.etag) {
        throw new ConcurrencyRetryError();
      }
      if (prevCode) {
        const nextKey = event.eventCode.trim().toUpperCase();
        if (store.eventCodes.has(nextKey)) {
          throw new ConflictError(`Event code '${event.eventCode}' already exists`);
        }
        store.eventCodes.delete(prevCode.trim().toUpperCase());
        store.eventCodes.set(nextKey, event.id);
      }
      const saved = { ...event, etag: store.nextEtag() };
      store.events.set(saved.id, saved);
      if (outboxEvent) store.outbox.push({ ...outboxEvent });
      return { ...saved };
    },
    hasBookings: async (id) => Array.from(store.bookings.values()).some((b) => b.eventId === id),
    archive: async (event, releaseCode, outboxEvent) => {
      const saved = { ...event, etag: store.nextEtag() };
      store.events.set(saved.id, saved);
      store.eventCodes.delete(releaseCode.trim().toUpperCase());
      if (outboxEvent) store.outbox.push({ ...outboxEvent });
      return { ...saved };
    },
    delete: async (id) => {
      const existing = store.events.get(id);
      if (!existing) throw new NotFoundError('Not found');
      store.events.delete(id);
      store.eventCodes.delete(existing.eventCode.trim().toUpperCase());
    },
    updateSeats: async (event, opts) => {
      const cur = store.events.get(event.id);
      if (!cur || cur.etag !== event.etag) {
        throw new ConcurrencyRetryError();
      }
      const saved = { ...event, etag: store.nextEtag() };
      store.events.set(saved.id, saved);
      if (opts?.outboxEvent) store.outbox.push({ ...opts.outboxEvent });
      return { ...saved };
    },
  };

  const bookingRepo: IBookingRepository = {
    findById: async (id) => {
      const b = store.bookings.get(id);
      return b ? { ...b } : null;
    },
    findByUserId: async (userId) =>
      Array.from(store.bookings.values())
        .filter((b) => b.userId === userId)
        .map((b) => ({ ...b })),
    findByRequestKey: async (userId, requestKey) => {
      const intent = store.intents.get(`${userId}:${requestKey}`);
      return intent ? { ...intent, booking: { ...intent.booking } } : null;
    },
    createBookingAndDecrementSeats: async (booking, updatedEvent, opts) => {
      if (options?.beforeBookingCommit) {
        await options.beforeBookingCommit();
      }
      const intent = opts?.requestKey
        ? {
            id: `idem:${booking.userId}:${opts.requestKey}`,
            userId: booking.userId,
            eventId: booking.eventId,
            requestKey: opts.requestKey,
            tickets: booking.tickets,
            expectedPrice: opts.expectedPrice,
            expectedScheduleRevision: opts.expectedScheduleRevision,
            booking,
            createdAt: booking.bookedAt,
          }
        : undefined;
      return store.commitBooking(booking, updatedEvent, intent, opts?.outboxEvent);
    },
    cancelBookingAndRestoreSeats: async (cancelledBooking, updatedEvent, outboxEvent) => {
      return store.commitCancel(cancelledBooking, updatedEvent, outboxEvent);
    },
  };

  const publish = (change: InventoryChangeEvent) => {
    if (!options?.skipAutoDispatch) {
      void outboxDispatcher.dispatchNow(change).catch(() => undefined);
    }
  };

  const authService = new AuthService(userRepo, authGateway, clock, 'admin-secret');
  const eventService = new EventService(eventRepo, clock, publish);
  const bookingService = new BookingService(bookingRepo, eventRepo, clock, publish);
  const app = createApp({
    authService,
    eventService,
    bookingService,
    tokenVerifier,
    corsOrigin: 'http://localhost:5173',
    inventoryOutbox,
    liveHub,
  });

  return { app, liveHub, outboxDispatcher, eventService, bookingService };
}

describe('Real-World Concurrency, Failure Recovery, and Live SSE Proofs', () => {
  let store: AtomicSharedStore;
  let nowDate: Date;
  let clock: IClock;

  beforeEach(() => {
    store = new AtomicSharedStore();
    nowDate = new Date('2026-12-11T10:00:00.000Z');
    clock = { now: () => nowDate };
  });

  async function seedUsersAndEvent(seatsAvailable: number, suffix = '1') {
    const inst = createAppInstance(store, clock);
    const admin = await request(inst.app).post('/api/auth/register').send({
      name: `Admin ${suffix}`,
      email: `admin-${suffix}@stagepass.dev`,
      password: 'password123',
      adminSecret: 'admin-secret',
    });
    const rahul = await request(inst.app).post('/api/auth/register').send({
      name: `Rahul ${suffix}`,
      email: `rahul-${suffix}@stagepass.dev`,
      password: 'password123',
    });
    const meera = await request(inst.app).post('/api/auth/register').send({
      name: `Meera ${suffix}`,
      email: `meera-${suffix}@stagepass.dev`,
      password: 'password123',
    });
    const evt = await request(inst.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${admin.body.token}`)
      .send({
        eventCode: `RACE-${suffix}`,
        name: '7 PM Blockbuster Show',
        venue: 'PVR IMAX',
        venueTimeZone: 'Asia/Kolkata',
        category: 'theatre',
        dateTime: '2026-12-25T19:00:00.000Z',
        ticketPrice: 500,
        seatsAvailable,
      });
    return {
      adminToken: admin.body.token as string,
      rahulToken: rahul.body.token as string,
      meeraToken: meera.body.token as string,
      eventId: evt.body.event.id as string,
    };
  }

  it('proves barrier race across two app instances: 1 remaining seat gives exactly 1 win and 1 sold-out conflict', async () => {
    const { rahulToken, meeraToken, eventId } = await seedUsersAndEvent(1);
    const barrier = createBarrier(2);
    const appA = createAppInstance(store, clock, { beforeBookingCommit: barrier }).app;
    const appB = createAppInstance(store, clock, { beforeBookingCommit: barrier }).app;

    const [resA, resB] = await Promise.all([
      request(appA).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${rahulToken}`).send({ tickets: 1 }),
      request(appB).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${meeraToken}`).send({ tickets: 1 }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const loser = resA.status === 409 ? resA : resB;
    expect(loser.body.error.message).toBe('This event has sold out.');
    expect(loser.body.error.details.seatsAvailable).toBe(0);

    const confirmed = Array.from(store.bookings.values()).filter((b) => b.status === 'confirmed');
    const confirmedTickets = confirmed.reduce((sum, b) => sum + b.tickets, 0);
    expect(confirmed).toHaveLength(1);
    expect(store.events.get(eventId)!.seatsAvailable + confirmedTickets).toBe(1);
  });

  it('allows two concurrent 1-ticket buyers when 2 tickets fit, and resolves 3-ticket / two-2-ticket contention', async () => {
    const { rahulToken, meeraToken, eventId } = await seedUsersAndEvent(2);
    const barrier = createBarrier(2);
    const appA = createAppInstance(store, clock, { beforeBookingCommit: barrier }).app;
    const appB = createAppInstance(store, clock, { beforeBookingCommit: barrier }).app;

    const [resA, resB] = await Promise.all([
      request(appA).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${rahulToken}`).send({ tickets: 1 }),
      request(appB).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${meeraToken}`).send({ tickets: 1 }),
    ]);

    expect([resA.status, resB.status]).toEqual([201, 201]);
    expect(store.events.get(eventId)!.seatsAvailable).toBe(0);
    expect(store.bookings.size).toBe(2);

    // Scenario 2: 3 tickets remaining, two simultaneous requests for 2 tickets
    const seeded3 = await seedUsersAndEvent(3, '2');
    const appC = createAppInstance(store, clock).app;
    const appD = createAppInstance(store, clock).app;
    const [r1, r2] = await Promise.all([
      request(appC).post(`/api/events/${seeded3.eventId}/book`).set('Authorization', `Bearer ${seeded3.rahulToken}`).send({ tickets: 2 }),
      request(appD).post(`/api/events/${seeded3.eventId}/book`).set('Authorization', `Bearer ${seeded3.meeraToken}`).send({ tickets: 2 }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const loser = r1.status === 409 ? r1 : r2;
    expect(loser.body.error.message).toBe('Only 1 ticket is left');
    expect(store.events.get(seeded3.eventId)!.seatsAvailable).toBe(1);
  });

  it('proves crash-before-commit rollback, crash-after-commit outbox recovery over SSE, and double-cancel safety', async () => {
    const { rahulToken, meeraToken, eventId } = await seedUsersAndEvent(1);

    // 1. Crash before commit -> rolls back cleanly, second buyer can still buy
    store.failNextBookingCommit = true;
    const app1 = createAppInstance(store, clock).app;
    const crashRes = await request(app1)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ tickets: 1 });
    expect(crashRes.status).toBe(500);
    expect(store.events.get(eventId)!.seatsAvailable).toBe(1);
    expect(store.bookings.size).toBe(0);

    // 2. Crash right after commit (skipAutoDispatch = true) -> durable outbox survives & flushes via SSE
    const delayedInst = createAppInstance(store, clock, { skipAutoDispatch: true });
    const server = delayedInst.app.listen(0);
    try {
      const port = (server.address() as AddressInfo).port;
      const sseEvents: InventoryChangeEvent[] = [];
      const controller = new AbortController();

      const ssePromise = (async () => {
        const res = await fetch(`http://127.0.0.1:${port}/api/events/${eventId}/stream`, {
          headers: { Authorization: `Bearer ${meeraToken}` },
          signal: controller.signal,
        });
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          for (const line of buffer.split('\n')) {
            if (line.startsWith('data: ')) {
              sseEvents.push(JSON.parse(line.slice(6)));
              controller.abort();
              return;
            }
          }
        }
      })().catch(() => undefined);

      // Give SSE connection a moment to subscribe
      await new Promise((r) => setTimeout(r, 40));

      const winRes = await fetch(`http://127.0.0.1:${port}/api/events/${eventId}/book`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${meeraToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tickets: 1 }),
      });
      expect(winRes.status).toBe(201);
      const bookingBody = (await winRes.json()) as { booking: Booking };

      // Outbox still holds pending event because auto-dispatch was skipped ("crash after commit")
      expect(store.outbox.some((e) => e.deliveryStatus === 'pending')).toBe(true);

      // Outbox worker recovers and delivers over SSE
      const flushed = await delayedInst.outboxDispatcher.flushPending();
      expect(flushed).toBeGreaterThanOrEqual(1);
      await ssePromise;

      expect(sseEvents.length).toBeGreaterThanOrEqual(1);
      expect(sseEvents[0].eventId).toBe(eventId);
      expect(sseEvents[0].seatsAvailable).toBe(0);
      expect((sseEvents[0] as unknown as Record<string, unknown>).userId).toBeUndefined();

      // 3. Double cancel in two tabs simultaneously
      const [c1, c2] = await Promise.all([
        fetch(`http://127.0.0.1:${port}/api/bookings/${bookingBody.booking.id}/cancel`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${meeraToken}` },
        }),
        fetch(`http://127.0.0.1:${port}/api/bookings/${bookingBody.booking.id}/cancel`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${meeraToken}` },
        }),
      ]);
      expect([c1.status, c2.status].sort()).toEqual([200, 409]);
      expect(store.events.get(eventId)!.seatsAvailable).toBe(1);
    } finally {
      server.close();
    }
  });

  it('proves 50 concurrent 1-ticket requests against 10 tickets yield 10 confirmations, 40 conflicts, and zero seats left', async () => {
    const { eventId } = await seedUsersAndEvent(10);
    const instA = createAppInstance(store, clock).app;
    const instB = createAppInstance(store, clock).app;

    const buyerTokens: string[] = [];
    for (let i = 0; i < 50; i++) {
      const reg = await request(instA).post('/api/auth/register').send({
        name: `Buyer ${i}`,
        email: `buyer${i}@stagepass.dev`,
        password: 'password123',
      });
      buyerTokens.push(reg.body.token as string);
    }

    const responses = await Promise.all(
      buyerTokens.map((token, idx) =>
        request(idx % 2 === 0 ? instA : instB)
          .post(`/api/events/${eventId}/book`)
          .set('Authorization', `Bearer ${token}`)
          .send({ tickets: 1 })
      )
    );

    const wins = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(wins).toHaveLength(10);
    expect(conflicts).toHaveLength(40);
    expect(store.events.get(eventId)!.seatsAvailable).toBe(0);

    const confirmed = Array.from(store.bookings.values()).filter((b) => b.status === 'confirmed');
    expect(confirmed).toHaveLength(10);
    const totalConfirmedTickets = confirmed.reduce((sum, b) => sum + b.tickets, 0);
    expect(totalConfirmedTickets).toBe(10);
  });

  it('conserves seat balance when a buyer books at the exact instant another cancels, and enforces unique eventCode under concurrent admin creation', async () => {
    const { adminToken, rahulToken, meeraToken, eventId } = await seedUsersAndEvent(1, 'mix');
    const instA = createAppInstance(store, clock).app;
    const instB = createAppInstance(store, clock).app;

    const initialBooking = await request(instA)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ tickets: 1 });
    expect(initialBooking.status).toBe(201);
    expect(store.events.get(eventId)!.seatsAvailable).toBe(0);

    // Concurrent cancel by Rahul + purchase by Meera when 0 seats remain
    const [cancelRes, buyRes] = await Promise.all([
      request(instA)
        .post(`/api/bookings/${initialBooking.body.booking.id}/cancel`)
        .set('Authorization', `Bearer ${rahulToken}`),
      request(instB)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${meeraToken}`)
        .send({ tickets: 1 }),
    ]);

    expect(cancelRes.status).toBe(200);
    expect([201, 409]).toContain(buyRes.status);

    const confirmed = Array.from(store.bookings.values()).filter((b) => b.status === 'confirmed');
    const confirmedTickets = confirmed.reduce((sum, b) => sum + b.tickets, 0);
    expect(store.events.get(eventId)!.seatsAvailable + confirmedTickets).toBe(1);

    // Two admins simultaneously claim the same eventCode
    const [adm1, adm2] = await Promise.all([
      request(instA)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'DUP-RACE-99',
          name: 'Show A',
          venue: 'Hall A',
          category: 'concert',
          dateTime: '2026-12-29T18:00:00.000Z',
          ticketPrice: 400,
          seatsAvailable: 20,
        }),
      request(instB)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'dup-race-99',
          name: 'Show B',
          venue: 'Hall B',
          category: 'concert',
          dateTime: '2026-12-30T18:00:00.000Z',
          ticketPrice: 400,
          seatsAvailable: 20,
        }),
    ]);
    expect([adm1.status, adm2.status].sort()).toEqual([201, 409]);
  });
});
