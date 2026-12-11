import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { AuthService } from '../../src/application/AuthService';
import { EventService } from '../../src/application/EventService';
import { BookingService } from '../../src/application/BookingService';
import { ITokenVerifier, IAuthGateway } from '../../src/domain/ports/IAuthGateway';
import { IUserRepository } from '../../src/domain/ports/IUserRepository';
import { IEventRepository } from '../../src/domain/ports/IEventRepository';
import { IBookingRepository } from '../../src/domain/ports/IBookingRepository';
import { IClock } from '../../src/domain/ports/IClock';
import { User, AuthenticatedUser } from '../../src/domain/entities/User';
import { Event, EventSearchCriteria } from '../../src/domain/entities/Event';
import { Booking, BookingIntent } from '../../src/domain/entities/Booking';
import { InventoryChangeEvent } from '../../src/domain/entities/InventoryChangeEvent';
import { IInventoryOutbox } from '../../src/domain/ports/IInventoryOutbox';
import { LiveAvailabilityHub } from '../../src/infrastructure/live/LiveAvailabilityHub';
import { ConflictError, UnauthorizedError } from '../../src/domain/errors/DomainError';

describe('REST API Integration (Express + Supertest)', () => {
  let nowDate: Date;
  let users: Map<string, User>;
  let passwords: Map<string, string>;
  let events: Map<string, Event>;
  let bookings: Map<string, Booking>;
  let intents: Map<string, BookingIntent>;
  let outbox: InventoryChangeEvent[];
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    nowDate = new Date('2026-12-11T10:00:00.000Z');
    users = new Map();
    passwords = new Map();
    events = new Map();
    bookings = new Map();
    intents = new Map();
    outbox = [];

    const clock: IClock = { now: () => nowDate };

    const userRepo: IUserRepository = {
      findById: async (id) => users.get(id) ?? null,
      findByEmail: async (email) =>
        Array.from(users.values()).find((u) => u.email === email) ?? null,
      create: async (user) => {
        users.set(user.id, user);
        return user;
      },
    };

    const authGateway: IAuthGateway = {
      registerUser: async ({ name, email, password, role }) => {
        const uid = `uid-${users.size + 1}`;
        passwords.set(email, password);
        return { uid, name, email, role, token: `token:${uid}:${role}` };
      },
      loginUser: async (email, password) => {
        const user = Array.from(users.values()).find((u) => u.email === email);
        if (!user || passwords.get(email) !== password) {
          throw new UnauthorizedError('Invalid email or password');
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
      verifyToken: async (token: string): Promise<AuthenticatedUser> => {
        const parts = token.split(':');
        if (parts.length !== 3 || parts[0] !== 'token') {
          throw new UnauthorizedError('Invalid or expired token');
        }
        const user = users.get(parts[1]);
        if (!user) {
          throw new UnauthorizedError('Unknown user token');
        }
        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    };

    const liveHub = new LiveAvailabilityHub();
    const inventoryOutbox: IInventoryOutbox = {
      findChangesSince: async (eventId, sinceVersion) =>
        outbox
          .filter((c) => c.eventId === eventId && c.version > sinceVersion)
          .sort((a, b) => a.version - b.version),
      findPendingDeliveries: async () =>
        outbox.filter((c) => c.deliveryStatus === 'pending').sort((a, b) => a.version - b.version),
      markDelivered: async (_eventId, changeId) => {
        const item = outbox.find((c) => c.id === changeId);
        if (item) item.deliveryStatus = 'delivered';
      },
    };

    const eventRepo: IEventRepository = {
      findById: async (id) => {
        const e = events.get(id);
        return e && e.status !== 'archived' ? e : null;
      },
      findByIdIncludingArchived: async (id) => events.get(id) ?? null,
      findUpcoming: async (now) =>
        Array.from(events.values())
          .filter((e) => e.status !== 'archived' && new Date(e.dateTime) > now)
          .sort((a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime()),
      search: async (criteria: EventSearchCriteria, now) =>
        Array.from(events.values()).filter((e) => {
          if (e.status === 'archived') return false;
          if (!criteria.includePast && new Date(e.dateTime) <= now) return false;
          if (criteria.name && !e.name.toLowerCase().includes(criteria.name.toLowerCase())) return false;
          if (criteria.venue && !e.venue.toLowerCase().includes(criteria.venue.toLowerCase())) return false;
          if (criteria.category && e.category.toLowerCase() !== criteria.category.toLowerCase()) return false;
          if (criteria.minPrice !== undefined && e.ticketPrice < criteria.minPrice) return false;
          if (criteria.maxPrice !== undefined && e.ticketPrice > criteria.maxPrice) return false;
          if (criteria.startDate && new Date(e.dateTime) < new Date(criteria.startDate)) return false;
          if (criteria.endDate && new Date(e.dateTime) > new Date(criteria.endDate)) return false;
          return true;
        }),
      create: async (event) => {
        for (const existing of events.values()) {
          if (
            existing.status !== 'archived' &&
            existing.eventCode.toUpperCase() === event.eventCode.toUpperCase()
          ) {
            throw new ConflictError(`Event code '${event.eventCode}' already exists`);
          }
        }
        events.set(event.id, event);
        return event;
      },
      update: async (event, _prev, outboxEvent) => {
        for (const existing of events.values()) {
          if (
            existing.status !== 'archived' &&
            existing.id !== event.id &&
            existing.eventCode.toUpperCase() === event.eventCode.toUpperCase()
          ) {
            throw new ConflictError(`Event code '${event.eventCode}' already exists`);
          }
        }
        events.set(event.id, event);
        if (outboxEvent) outbox.push(outboxEvent);
        return event;
      },
      hasBookings: async (eventId) =>
        Array.from(bookings.values()).some((b) => b.eventId === eventId),
      archive: async (event, _releaseCode, outboxEvent) => {
        events.set(event.id, event);
        if (outboxEvent) outbox.push(outboxEvent);
        return event;
      },
      delete: async (id) => {
        events.delete(id);
      },
      updateSeats: async (event, options) => {
        events.set(event.id, event);
        if (options?.outboxEvent) outbox.push(options.outboxEvent);
        return event;
      },
    };

    const bookingRepo: IBookingRepository = {
      findById: async (id) => bookings.get(id) ?? null,
      findByUserId: async (userId) =>
        Array.from(bookings.values())
          .filter((b) => b.userId === userId)
          .sort((a, b) => new Date(b.bookedAt).getTime() - new Date(a.bookedAt).getTime()),
      findByRequestKey: async (userId, requestKey) =>
        intents.get(`${userId}:${requestKey}`) ?? null,
      createBookingAndDecrementSeats: async (booking, updatedEvent, options) => {
        events.set(updatedEvent.id, updatedEvent);
        bookings.set(booking.id, booking);
        if (options?.requestKey) {
          intents.set(`${booking.userId}:${options.requestKey}`, {
            id: `idem:${booking.userId}:${options.requestKey}`,
            userId: booking.userId,
            eventId: booking.eventId,
            requestKey: options.requestKey,
            tickets: booking.tickets,
            expectedPrice: options.expectedPrice,
            expectedScheduleRevision: options.expectedScheduleRevision,
            booking,
            createdAt: booking.bookedAt,
          });
        }
        if (options?.outboxEvent) outbox.push(options.outboxEvent);
        return booking;
      },
      cancelBookingAndRestoreSeats: async (cancelledBooking, updatedEvent, outboxEvent) => {
        events.set(updatedEvent.id, updatedEvent);
        bookings.set(cancelledBooking.id, cancelledBooking);
        if (outboxEvent) outbox.push(outboxEvent);
        return cancelledBooking;
      },
    };

    const publish = (change: InventoryChangeEvent) => liveHub.publish(change);
    const authService = new AuthService(userRepo, authGateway, clock, 'admin-secret');
    const eventService = new EventService(eventRepo, clock, publish);
    const bookingService = new BookingService(bookingRepo, eventRepo, clock, publish);

    app = createApp({
      authService,
      eventService,
      bookingService,
      tokenVerifier,
      corsOrigin: 'http://localhost:5173',
      inventoryOutbox,
      liveHub,
    });
  });

  async function registerAndGetTokens() {
    const adminRes = await request(app).post('/api/auth/register').send({
      name: 'Admin',
      email: 'admin@stagepass.dev',
      password: 'password123',
      adminSecret: 'admin-secret',
    });
    const userRes = await request(app).post('/api/auth/register').send({
      name: 'Riya',
      email: 'riya@stagepass.dev',
      password: 'password123',
    });
    const otherRes = await request(app).post('/api/auth/register').send({
      name: 'Kabir',
      email: 'kabir@stagepass.dev',
      password: 'password123',
    });
    return {
      adminToken: adminRes.body.token as string,
      userToken: userRes.body.token as string,
      otherToken: otherRes.body.token as string,
    };
  }

  it('registers, logs in, and rejects protected endpoints without Bearer token', async () => {
    const unauth = await request(app).get('/api/events');
    expect(unauth.status).toBe(401);

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Riya',
      email: 'riya@stagepass.dev',
      password: 'password123',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTruthy();
    expect(regRes.body.user.role).toBe('user');

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'riya@stagepass.dev',
      password: 'password123',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();
  });

  it('enforces admin-only RBAC on create, update, delete, and add-seats endpoints', async () => {
    const { adminToken, userToken } = await registerAndGetTokens();

    const userCreate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        eventCode: 'CON-1',
        name: 'Concert',
        venue: 'Arena',
        category: 'concert',
        dateTime: '2026-12-25T18:00:00.000Z',
        ticketPrice: 500,
        seatsAvailable: 50,
      });
    expect(userCreate.status).toBe(403);

    const adminCreate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CON-1',
        name: 'Concert',
        venue: 'Arena',
        category: 'concert',
        dateTime: '2026-12-25T18:00:00.000Z',
        ticketPrice: 500,
        seatsAvailable: 50,
      });
    expect(adminCreate.status).toBe(201);
    const eventId = adminCreate.body.event.id;

    // Duplicate event code returns 409
    const duplicate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'con-1',
        name: 'Another',
        venue: 'Arena 2',
        category: 'concert',
        dateTime: '2026-12-26T18:00:00.000Z',
        ticketPrice: 700,
        seatsAvailable: 20,
      });
    expect(duplicate.status).toBe(409);

    // Regular user cannot update, add seats, or delete
    expect(
      (
        await request(app)
          .put(`/api/events/${eventId}`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ name: 'Hacked' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/api/events/${eventId}/add-seats`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ seats: 10 })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/events/${eventId}`)
          .set('Authorization', `Bearer ${userToken}`)
      ).status
    ).toBe(403);

    // Admin adds seats and updates event
    const addSeatsRes = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 50 });
    expect(addSeatsRes.status).toBe(200);
    expect(addSeatsRes.body.event.seatsAvailable).toBe(100);

    const updateRes = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketPrice: 750 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.event.ticketPrice).toBe(750);

    const delRes = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
  });

  it('lists upcoming events and supports multi-criteria search without colliding with :id route', async () => {
    const { adminToken, userToken } = await registerAndGetTokens();

    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'PAST-1',
        name: 'Past Event',
        venue: 'Old Hall',
        category: 'theatre',
        dateTime: '2026-12-01T18:00:00.000Z',
        ticketPrice: 300,
        seatsAvailable: 10,
      });

    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SPT-10',
        name: 'Champions League Screening',
        venue: 'Mumbai Arena',
        category: 'sports',
        dateTime: '2026-12-22T20:00:00.000Z',
        ticketPrice: 1200,
        seatsAvailable: 80,
      });

    const listRes = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.events).toHaveLength(1);
    expect(listRes.body.events[0].eventCode).toBe('SPT-10');

    const searchRes = await request(app)
      .get('/api/events/search?category=sports&minPrice=1000&maxPrice=1500&venue=mumbai')
      .set('Authorization', `Bearer ${userToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.events).toHaveLength(1);

    const sameDayRes = await request(app)
      .get('/api/events/search?startDate=2026-12-22&endDate=2026-12-22')
      .set('Authorization', `Bearer ${userToken}`);
    expect(sameDayRes.status).toBe(200);
    expect(sameDayRes.body.events).toHaveLength(1);
    expect(sameDayRes.body.events[0].eventCode).toBe('SPT-10');

    const badQuery = await request(app)
      .get('/api/events/search?minPrice=not-a-number')
      .set('Authorization', `Bearer ${userToken}`);
    expect(badQuery.status).toBe(400);
  });

  it('executes full booking, my-bookings listing, owner-only cancel, and double-cancel protection', async () => {
    const { adminToken, userToken, otherToken } = await registerAndGetTokens();

    const createRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'THR-9',
        name: 'Hamlet Live',
        venue: 'Prithvi Theatre',
        category: 'theatre',
        dateTime: '2026-12-24T19:00:00.000Z',
        ticketPrice: 600,
        seatsAvailable: 5,
      });
    const eventId = createRes.body.event.id;

    // Invalid fractional ticket count rejected with 400
    const badTickets = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1.5 });
    expect(badTickets.status).toBe(400);

    // Valid booking
    const bookRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.booking.totalPrice).toBe(1800);
    expect(bookRes.body.booking.status).toBe('confirmed');
    const bookingId = bookRes.body.booking.id;

    // Overbooking rejected with 409
    const overbook = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ tickets: 3 });
    expect(overbook.status).toBe(409);

    // My bookings
    const myRes = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myRes.status).toBe(200);
    expect(myRes.body.bookings).toHaveLength(1);

    // Other user cannot cancel
    const forbiddenCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbiddenCancel.status).toBe(403);

    // Owner cancels
    const cancelRes = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.booking.status).toBe('cancelled');

    // Cannot cancel twice
    const secondCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(secondCancel.status).toBe(409);

    // Seats restored to 5
    const eventAfter = await request(app)
      .get(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(eventAfter.body.event.seatsAvailable).toBe(5);
  });

  it('serves health check and returns clean JSON errors for unknown routes, bad JSON, and empty Bearer tokens', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok' });

    const notFound = await request(app).get('/api/nonexistent');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('ROUTE_NOT_FOUND');

    const emptyBearer = await request(app)
      .get('/api/events')
      .set('Authorization', 'Bearer   ');
    expect(emptyBearer.status).toBe(401);

    const malformedJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken');
    expect(malformedJson.status).toBe(400);
    expect(malformedJson.body.error.code).toBe('INVALID_JSON');
  });

  it('supports idempotent booking recovery, stale-quote conflict details, archived cancel, and public changes catch-up', async () => {
    const { adminToken, userToken, otherToken } = await registerAndGetTokens();

    const createRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'LIVE-1',
        name: 'Live Sync Concert',
        venue: 'Jio World',
        venueTimeZone: 'Asia/Kolkata',
        category: 'concert',
        dateTime: '2026-12-28T14:00:00.000Z',
        ticketPrice: 500,
        seatsAvailable: 1,
      });
    expect(createRes.status).toBe(201);
    const eventId = createRes.body.event.id;
    expect(createRes.body.event.version).toBe(1);

    // Buyer 1 books with requestKey while price is 500
    const bookRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'checkout-key-1')
      .send({ tickets: 1, expectedPrice: 500, expectedScheduleRevision: 1 });
    expect(bookRes.status).toBe(201);

    // Replaying identical requestKey after sellout recovers original booking
    const replayRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1, requestKey: 'checkout-key-1', expectedPrice: 500, expectedScheduleRevision: 1 });
    expect(replayRes.status).toBe(201);
    expect(replayRes.body.booking.id).toBe(bookRes.body.booking.id);

    // Recovery via GET /api/bookings/me?requestKey=...
    const recoverRes = await request(app)
      .get('/api/bookings/me?requestKey=checkout-key-1')
      .set('Authorization', `Bearer ${userToken}`);
    expect(recoverRes.status).toBe(200);
    expect(recoverRes.body.bookings).toHaveLength(1);
    expect(recoverRes.body.bookings[0].id).toBe(bookRes.body.booking.id);

    // Buyer 2 cannot see Buyer 1's requestKey and gets SOLD_OUT conflict with live snapshot details
    const otherRecover = await request(app)
      .get('/api/bookings/me?requestKey=checkout-key-1')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherRecover.body.bookings).toHaveLength(0);

    const soldOutRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ tickets: 1 });
    expect(soldOutRes.status).toBe(409);
    expect(soldOutRes.body.error.message).toBe('This event has sold out.');
    expect(soldOutRes.body.error.details.reason).toBe('SOLD_OUT');
    expect(soldOutRes.body.error.details.seatsAvailable).toBe(0);

    // Catch-up changes API returns public-only updates with zero PII
    const changesRes = await request(app)
      .get(`/api/events/${eventId}/changes?sinceVersion=1`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(changesRes.status).toBe(200);
    expect(changesRes.body.changes).toHaveLength(1);
    expect(changesRes.body.changes[0].version).toBe(2);
    expect(changesRes.body.changes[0].seatsAvailable).toBe(0);
    expect(changesRes.body.changes[0].userId).toBeUndefined();
    expect(changesRes.body.changes[0].bookingId).toBeUndefined();

    // Admin removes event with existing booking -> archived instead of deleted, owner can still cancel
    const archiveRes = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(archiveRes.status).toBe(200);

    const listAfterArchive = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);
    expect(listAfterArchive.body.events).toHaveLength(0);

    const cancelAfterArchive = await request(app)
      .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelAfterArchive.status).toBe(200);
    expect(cancelAfterArchive.body.booking.status).toBe('cancelled');
  });
});
