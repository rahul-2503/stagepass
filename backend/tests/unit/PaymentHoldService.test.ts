import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentHoldService } from '../../src/application/PaymentHoldService';
import { Booking } from '../../src/domain/entities/Booking';
import { Event } from '../../src/domain/entities/Event';
import { GatewaySettlement, TicketHold } from '../../src/domain/entities/TicketHold';
import { ConcurrencyRetryError, ConflictError, ForbiddenError } from '../../src/domain/errors/DomainError';
import { IClock } from '../../src/domain/ports/IClock';
import { IEventReader } from '../../src/domain/ports/IEventRepository';
import { IHoldRepository } from '../../src/domain/ports/IHoldRepository';

describe('PaymentHoldService (Scenarios 23-26)', () => {
  let now: Date;
  let clock: IClock;
  let events: Map<string, Event>;
  let holds: Map<string, TicketHold>;
  let settlements: Map<string, GatewaySettlement>;
  let bookings: Map<string, Booking>;
  let publishedChanges: number[];
  let service: PaymentHoldService;

  beforeEach(() => {
    now = new Date('2026-12-11T12:00:00.000Z');
    clock = { now: () => new Date(now.getTime()) };
    events = new Map();
    holds = new Map();
    settlements = new Map();
    bookings = new Map();
    publishedChanges = [];

    events.set('evt-1', {
      id: 'evt-1',
      eventCode: 'CONF-REAL-01',
      name: 'Developer Week',
      venue: 'Santa Clara, CA',
      venueTimeZone: 'America/Los_Angeles',
      category: 'conference',
      dateTime: '2027-02-09T17:00:00.000Z',
      ticketPrice: 1250,
      seatsAvailable: 1,
      version: 1,
      metadataVersion: 1,
      scheduleRevision: 1,
      status: 'active',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      etag: 'e-1',
    });

    const eventReader: IEventReader = {
      findById: vi.fn(async (id) => {
        const e = events.get(id);
        return e && e.status !== 'archived' ? { ...e } : null;
      }),
      findUpcoming: vi.fn(async () => []),
      search: vi.fn(async () => []),
    };

    const holdRepo: IHoldRepository = {
      findHoldById: vi.fn(async (id) => {
        const h = holds.get(id);
        return h ? { ...h } : null;
      }),
      findExpiredActiveHolds: vi.fn(async (eventId, nowIso) =>
        Array.from(holds.values())
          .filter((h) => h.eventId === eventId && h.status === 'active' && h.expiresAt <= nowIso)
          .map((h) => ({ ...h }))
      ),
      findGatewaySettlement: vi.fn(async (gatewayEventId) => {
        const s = settlements.get(gatewayEventId);
        return s ? { ...s } : null;
      }),
      createHoldAndDecrementSeats: vi.fn(async (hold, updatedEvent) => {
        const curEvt = events.get(updatedEvent.id);
        if (!curEvt || curEvt.etag !== updatedEvent.etag) {
          throw new ConcurrencyRetryError('Event modified concurrently');
        }
        const savedEvt = { ...updatedEvent, etag: `e-${updatedEvent.version}` };
        const savedHold = { ...hold, etag: `h-${hold.id}-1` };
        events.set(updatedEvent.id, savedEvt);
        holds.set(hold.id, savedHold);
        return { ...savedHold };
      }),
      releaseHoldAndRestoreSeats: vi.fn(async (releasedHold, updatedEvent) => {
        const curHold = holds.get(releasedHold.id);
        const curEvt = events.get(updatedEvent.id);
        if (!curHold || curHold.etag !== releasedHold.etag || !curEvt || curEvt.etag !== updatedEvent.etag) {
          throw new ConcurrencyRetryError('Hold or event modified concurrently');
        }
        const savedEvt = { ...updatedEvent, etag: `e-${updatedEvent.version}` };
        const savedHold = { ...releasedHold, etag: `h-${releasedHold.id}-2` };
        events.set(updatedEvent.id, savedEvt);
        holds.set(releasedHold.id, savedHold);
        return { ...savedHold };
      }),
      confirmHoldWithBooking: vi.fn(async (confirmedHold, booking, settlement) => {
        const curHold = holds.get(confirmedHold.id);
        if (!curHold || curHold.etag !== confirmedHold.etag) {
          throw new ConcurrencyRetryError('Hold changed concurrently');
        }
        const savedHold = { ...confirmedHold, etag: `h-${confirmedHold.id}-3` };
        holds.set(confirmedHold.id, savedHold);
        bookings.set(booking.id, booking);
        settlements.set(settlement.gatewayEventId, settlement);
        return { hold: savedHold, booking, settlement };
      }),
      recordExpiredPaymentRefund: vi.fn(async (refundHold, settlement) => {
        holds.set(refundHold.id, { ...refundHold });
        settlements.set(settlement.gatewayEventId, settlement);
        return settlement;
      }),
    };

    service = new PaymentHoldService(holdRepo, eventReader, clock, (change) => {
      publishedChanges.push(change.version);
    });
  });

  it('Scenario 23 & 24: acquires 5-min hold atomically, expires so another buyer can claim, and stale cleanup cannot release Meera hold', async () => {
    const rahulHold = await service.createHold('rahul', 'evt-1', 1);
    expect(rahulHold.status).toBe('active');
    expect(events.get('evt-1')?.seatsAvailable).toBe(0);
    expect(publishedChanges).toEqual([2]);

    // Meera fails while Rahul's hold is still active
    await expect(service.createHold('meera', 'evt-1', 1)).rejects.toThrow(ConflictError);

    // Advance 6 minutes -> Rahul abandoned gateway tab; Meera tries and reclaims expired hold automatically
    now = new Date('2026-12-11T12:06:00.000Z');
    const meeraHold = await service.createHold('meera', 'evt-1', 1);
    expect(meeraHold.status).toBe('active');
    expect(meeraHold.userId).toBe('meera');
    expect(holds.get(rahulHold.id)?.status).toBe('expired');
    expect(events.get('evt-1')?.seatsAvailable).toBe(0);

    // Delayed release attempt on Rahul's stale hold MUST NOT disturb Meera's active hold
    await expect(service.releaseHold('rahul', rahulHold.id)).resolves.toMatchObject({
      id: rahulHold.id,
      status: 'expired',
    });
    expect(holds.get(meeraHold.id)?.status).toBe('active');
    expect(events.get('evt-1')?.seatsAvailable).toBe(0);
  });

  it('Scenario 25 & 26: confirms valid hold once with gatewayEventId deduplication, and records REFUND_PENDING if payment captures after hold expiry', async () => {
    const hold = await service.createHold('rahul', 'evt-1', 1);

    // Scenario 26: Duplicate gateway webhook settlement produces exact same booking once
    const first = await service.completeGatewayPayment('rahul', {
      holdId: hold.id,
      method: 'upi',
      instrumentLabel: 'rahul@okicici',
      outcome: 'captured',
      gatewayEventId: 'gw-evt-111',
    });
    expect(first.status).toBe('confirmed');
    expect(first.booking?.paymentMethod).toBe('upi');
    expect(first.booking?.paymentRef).toBe('rahul@okicici');

    const replay = await service.completeGatewayPayment('rahul', {
      holdId: hold.id,
      method: 'upi',
      instrumentLabel: 'rahul@okicici',
      outcome: 'captured',
      gatewayEventId: 'gw-evt-111',
    });
    expect(replay.booking?.id).toBe(first.booking?.id);
    expect(bookings.size).toBe(1);

    // Wrong user cannot inspect or settle Rahul's hold
    await expect(service.getHold('stranger', hold.id)).rejects.toThrow(ForbiddenError);

    // Scenario 25: New show with hold that expires before payment settles -> refund_pending
    events.get('evt-1')!.seatsAvailable = 1;
    const lateHold = await service.createHold('meera', 'evt-1', 1);
    now = new Date(Date.now() + 24 * 60 * 60 * 1000); // push far past hold expiry
    now = new Date(new Date(lateHold.expiresAt).getTime() + 10_000);

    const lateSettlement = await service.completeGatewayPayment('meera', {
      holdId: lateHold.id,
      method: 'card',
      instrumentLabel: 'Visa •••• 4242',
      outcome: 'captured',
      gatewayEventId: 'gw-evt-late-222',
    });
    expect(lateSettlement.status).toBe('refund_pending');
    expect(lateSettlement.booking).toBeUndefined();
    expect(lateSettlement.refundReference).toBeTruthy();
    expect(lateSettlement.message).toMatch(/refund pending/i);
  });
});
