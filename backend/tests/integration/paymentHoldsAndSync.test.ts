import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { AuthService } from '../../src/application/AuthService';
import { BookingService } from '../../src/application/BookingService';
import { EventService } from '../../src/application/EventService';
import { PaymentHoldService } from '../../src/application/PaymentHoldService';
import { Booking } from '../../src/domain/entities/Booking';
import { Event } from '../../src/domain/entities/Event';
import { GatewaySettlement, TicketHold } from '../../src/domain/entities/TicketHold';
import { User } from '../../src/domain/entities/User';
import { ConflictError } from '../../src/domain/errors/DomainError';
import { ITokenVerifier } from '../../src/domain/ports/IAuthGateway';
import { IBookingRepository } from '../../src/domain/ports/IBookingRepository';
import { IClock } from '../../src/domain/ports/IClock';
import { IEventRepository } from '../../src/domain/ports/IEventRepository';
import { IHoldRepository } from '../../src/domain/ports/IHoldRepository';
import { IUserRepository } from '../../src/domain/ports/IUserRepository';
import { RealEventFeedImporter } from '../../src/infrastructure/feeds/RealEventFeedImporter';

describe('HTTP Payment Holds, Gateway Settlement & Live Feed Sync', () => {
  let now: Date;
  let events: Map<string, Event>;
  let holds: Map<string, TicketHold>;
  let settlements: Map<string, GatewaySettlement>;
  let bookings: Map<string, Booking>;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    now = new Date('2026-12-11T10:00:00.000Z');
    events = new Map();
    holds = new Map();
    settlements = new Map();
    bookings = new Map();
    const users = new Map<string, User>();
    const clock: IClock = { now: () => new Date(now.getTime()) };

    const userRepo: IUserRepository = {
      findById: async (id) => users.get(id) ?? null,
      findByEmail: async () => null,
      create: async (u) => {
        users.set(u.id, u);
        return u;
      },
    };

    const eventRepo: IEventRepository = {
      findById: async (id) => {
        const e = events.get(id);
        return e && e.status !== 'archived' ? { ...e } : null;
      },
      findUpcoming: async () => Array.from(events.values()).filter((e) => e.status !== 'archived'),
      search: async () => [],
      create: async (e) => {
        if (Array.from(events.values()).some((x) => x.eventCode === e.eventCode)) {
          throw new ConflictError('Duplicate event code');
        }
        const saved = { ...e, etag: `etag-${e.id}-1` };
        events.set(e.id, saved);
        return { ...saved };
      },
      update: async (e) => e,
      delete: async (id) => {
        events.delete(id);
      },
      updateSeats: async (e) => e,
    };

    const bookingRepo: IBookingRepository = {
      findById: async (id) => bookings.get(id) ?? null,
      findByUserId: async (uid) => Array.from(bookings.values()).filter((b) => b.userId === uid),
      createBookingAndDecrementSeats: async (b, e) => {
        events.set(e.id, e);
        bookings.set(b.id, b);
        return b;
      },
      cancelBookingAndRestoreSeats: async (b, e) => {
        events.set(e.id, e);
        bookings.set(b.id, b);
        return b;
      },
    };

    const holdRepo: IHoldRepository = {
      findHoldById: async (id) => (holds.get(id) ? { ...holds.get(id)! } : null),
      findExpiredActiveHolds: async (eid, nowIso) =>
        Array.from(holds.values()).filter((h) => h.eventId === eid && h.status === 'active' && h.expiresAt <= nowIso),
      findGatewaySettlement: async (gwId) => settlements.get(gwId) ?? null,
      createHoldAndDecrementSeats: async (h, e) => {
        const savedEvt = { ...e, etag: `etag-${e.id}-${e.version}` };
        const savedHold = { ...h, etag: `het-${h.id}` };
        events.set(e.id, savedEvt);
        holds.set(h.id, savedHold);
        return { ...savedHold };
      },
      releaseHoldAndRestoreSeats: async (h, e) => {
        events.set(e.id, { ...e, etag: `etag-${e.id}-${e.version}` });
        holds.set(h.id, { ...h });
        return h;
      },
      confirmHoldWithBooking: async (h, b, s) => {
        holds.set(h.id, h);
        bookings.set(b.id, b);
        settlements.set(s.gatewayEventId, s);
        return { hold: h, booking: b, settlement: s };
      },
      recordExpiredPaymentRefund: async (h, s) => {
        holds.set(h.id, h);
        settlements.set(s.gatewayEventId, s);
        return s;
      },
    };

    const tokenVerifier: ITokenVerifier = {
      verifyToken: async (tok) => {
        if (tok === 'admin-tok') return { id: 'admin-1', email: 'a@x.com', role: 'admin', name: 'Admin' };
        return { id: 'user-1', email: 'u@x.com', role: 'user', name: 'Rahul' };
      },
    };

    const eventService = new EventService(eventRepo, clock);
    const paymentHoldService = new PaymentHoldService(holdRepo, eventRepo, clock);
    const bookingService = new BookingService(
      bookingRepo,
      eventRepo,
      clock,
      undefined,
      (id) => paymentHoldService.reclaimExpiredHolds(id)
    );
    const importer = new RealEventFeedImporter(async () => new Response('[]', { status: 200 }));

    app = createApp({
      authService: new AuthService(userRepo, { registerUser: vi.fn(), loginUser: vi.fn() } as never, clock),
      eventService,
      bookingService,
      tokenVerifier,
      corsOrigin: '*',
      paymentHoldService,
      realEventImporter: importer,
    });
  });

  it('requires admin for /api/events/sync-live and supports hold -> UPI gateway completion & release', async () => {
    const denied = await request(app)
      .post('/api/events/sync-live')
      .set('Authorization', 'Bearer user-tok');
    expect(denied.status).toBe(403);

    const synced = await request(app)
      .post('/api/events/sync-live')
      .set('Authorization', 'Bearer admin-tok');
    expect(synced.status).toBe(200);
    expect(synced.body.added).toBeGreaterThanOrEqual(8);

    const targetEvent = synced.body.events[0];
    const startSeats = targetEvent.seatsAvailable;

    // 1. Acquire hold -> redirects to /pay/:holdId and decrements seats immediately
    const holdRes = await request(app)
      .post(`/api/events/${targetEvent.id}/holds`)
      .set('Authorization', 'Bearer user-tok')
      .send({ tickets: 2 });
    expect(holdRes.status).toBe(201);
    expect(holdRes.body.redirectPath).toBe(`/pay/${holdRes.body.hold.id}`);
    expect(events.get(targetEvent.id)?.seatsAvailable).toBe(startSeats - 2);

    // 2. Release hold -> restores seats cleanly
    const relRes = await request(app)
      .post(`/api/holds/${holdRes.body.hold.id}/release`)
      .set('Authorization', 'Bearer user-tok');
    expect(relRes.status).toBe(200);
    expect(relRes.body.hold.status).toBe('released');
    expect(events.get(targetEvent.id)?.seatsAvailable).toBe(startSeats);

    // 3. Acquire second hold & settle via UPI gateway
    const holdRes2 = await request(app)
      .post(`/api/events/${targetEvent.id}/holds`)
      .set('Authorization', 'Bearer user-tok')
      .send({ tickets: 1 });
    expect(holdRes2.status).toBe(201);

    const payRes = await request(app)
      .post('/api/payments/gateway/complete')
      .set('Authorization', 'Bearer user-tok')
      .send({
        holdId: holdRes2.body.hold.id,
        method: 'upi',
        instrumentLabel: 'rahul@okicici',
        outcome: 'captured',
        gatewayEventId: 'gw-http-1',
      });
    expect(payRes.status).toBe(200);
    expect(payRes.body.settlement.status).toBe('confirmed');
    expect(payRes.body.settlement.booking.paymentMethod).toBe('upi');
    expect(payRes.body.settlement.booking.paymentRef).toBe('rahul@okicici');
  });
});
