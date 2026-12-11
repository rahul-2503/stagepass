import { randomUUID } from 'node:crypto';
import { Event } from '../domain/entities/Event';
import { InventoryChangeEvent } from '../domain/entities/InventoryChangeEvent';
import { GatewayOutcome, GatewaySettlement, TicketHold } from '../domain/entities/TicketHold';
import { ForbiddenError, NotFoundError } from '../domain/errors/DomainError';
import { IClock } from '../domain/ports/IClock';
import { IEventReader } from '../domain/ports/IEventRepository';
import { IHoldRepository } from '../domain/ports/IHoldRepository';
import {
  assertEventInFuture,
  assertQuoteMatches,
  assertSufficientSeats,
  buildConfirmedBooking,
} from './bookingGuards';
import { retryOnConcurrency } from './concurrency';
import { buildInventoryChangeEvent } from './inventoryEvents';
import { DEFAULT_VENUE_TIME_ZONE, requireWholeNumber } from './validation';

const DEFAULT_HOLD_TTL_MS = 5 * 60 * 1000;

export interface CreateHoldOptions {
  expectedPrice?: number;
  expectedScheduleRevision?: number;
  holdTtlMs?: number;
}

export interface CompletePaymentInput {
  holdId: string;
  method: 'card' | 'upi' | 'netbanking';
  instrumentLabel: string;
  outcome: GatewayOutcome;
  gatewayEventId?: string;
}

/**
 * Coordinates short-lived checkout holds, ETag-guarded expiry recovery, and deduplicated payment gateway settlement (Scenarios 23-26).
 */
export class PaymentHoldService {
  constructor(
    private readonly holdRepo: IHoldRepository,
    private readonly eventReader: IEventReader,
    private readonly clock: IClock,
    private readonly onInventoryChange?: (change: InventoryChangeEvent) => void
  ) {}

  async createHold(
    userId: string,
    eventId: string,
    tickets: number,
    options?: CreateHoldOptions
  ): Promise<TicketHold> {
    const validTickets = requireWholeNumber(tickets, 'Tickets', 1);
    await this.reclaimExpiredHolds(eventId).catch(() => undefined);

    return retryOnConcurrency(async () => {
      const event = await this.eventReader.findById(eventId);
      if (!event || event.status === 'archived') {
        throw new NotFoundError(`Event with id '${eventId}' was not found`);
      }

      const now = this.clock.now();
      assertEventInFuture(event, now, 'Cannot book tickets for a past or already started event');
      assertQuoteMatches(event, options);
      assertSufficientSeats(event, validTickets);

      const ttl = options?.holdTtlMs ?? DEFAULT_HOLD_TTL_MS;
      const nowIso = now.toISOString();
      const expiresAt = new Date(now.getTime() + ttl).toISOString();
      const hold: TicketHold = {
        id: randomUUID(),
        eventId: event.id,
        eventCode: event.eventCode,
        eventName: event.name,
        eventVenue: event.venue,
        eventDateTime: event.dateTime,
        venueTimeZone: event.venueTimeZone ?? DEFAULT_VENUE_TIME_ZONE,
        userId,
        tickets: validTickets,
        unitPrice: event.ticketPrice,
        totalAmount: Math.round(event.ticketPrice * validTickets * 100) / 100,
        currency: 'INR',
        ...(options?.expectedPrice !== undefined ? { expectedPrice: options.expectedPrice } : {}),
        ...(options?.expectedScheduleRevision !== undefined
          ? { expectedScheduleRevision: options.expectedScheduleRevision }
          : {}),
        status: 'active',
        expiresAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const updatedEvent: Event = {
        ...event,
        seatsAvailable: event.seatsAvailable - validTickets,
        version: (event.version ?? 1) + 1,
        updatedAt: nowIso,
      };
      const outboxEvent = buildInventoryChangeEvent(updatedEvent, nowIso);

      const saved = await this.holdRepo.createHoldAndDecrementSeats(hold, updatedEvent, outboxEvent);
      this.onInventoryChange?.(outboxEvent);
      return saved;
    }, 'Event inventory changed while acquiring checkout hold; please retry');
  }

  async getHold(userId: string, holdId: string): Promise<TicketHold> {
    const hold = await this.holdRepo.findHoldById(holdId);
    if (!hold) {
      throw new NotFoundError(`Checkout hold '${holdId}' was not found`);
    }
    if (hold.userId !== userId) {
      throw new ForbiddenError('Only the owner of this checkout session may access it');
    }
    if (hold.status === 'active' && new Date(hold.expiresAt).getTime() <= this.clock.now().getTime()) {
      return this.transitionHoldToReturned(hold, 'expired');
    }
    return hold;
  }

  async releaseHold(userId: string, holdId: string): Promise<TicketHold> {
    const hold = await this.holdRepo.findHoldById(holdId);
    if (!hold) {
      throw new NotFoundError(`Checkout hold '${holdId}' was not found`);
    }
    if (hold.userId !== userId) {
      throw new ForbiddenError('Only the owner of this checkout session may release it');
    }
    if (hold.status !== 'active') {
      return hold;
    }
    return this.transitionHoldToReturned(hold, 'released');
  }

  async reclaimExpiredHolds(eventId: string): Promise<void> {
    const nowIso = this.clock.now().toISOString();
    const expiredHolds = await this.holdRepo.findExpiredActiveHolds(eventId, nowIso);
    for (const stale of expiredHolds) {
      try {
        await this.transitionHoldToReturned(stale, 'expired');
      } catch {
        // Stale hold already claimed or released concurrently; safe no-op (Scenario 24).
      }
    }
  }

  async completeGatewayPayment(
    userId: string,
    input: CompletePaymentInput
  ): Promise<GatewaySettlement> {
    const hold = await this.holdRepo.findHoldById(input.holdId);
    if (!hold) {
      throw new NotFoundError(`Checkout hold '${input.holdId}' was not found`);
    }
    if (hold.userId !== userId) {
      throw new ForbiddenError('Only the owner of this checkout session may settle payment');
    }

    const gatewayEventId = input.gatewayEventId?.trim() || `gw_${input.holdId}_${input.outcome}`;
    const existingSettlement = await this.holdRepo.findGatewaySettlement(gatewayEventId, hold.eventId);
    if (existingSettlement) {
      return existingSettlement;
    }

    const now = this.clock.now();
    const nowIso = now.toISOString();

    if (input.outcome === 'failed') {
      if (hold.status === 'active') {
        await this.transitionHoldToReturned(hold, 'released').catch(() => undefined);
      }
      const failedSettlement: GatewaySettlement = {
        id: `gw_${gatewayEventId}`,
        gatewayEventId,
        holdId: hold.id,
        eventId: hold.eventId,
        userId,
        method: input.method,
        instrumentLabel: input.instrumentLabel,
        outcome: 'failed',
        status: 'failed',
        message: 'Payment was declined by the gateway. Reserved seats have been released.',
        settledAt: nowIso,
      };
      return this.holdRepo.recordExpiredPaymentRefund(
        { ...hold, updatedAt: nowIso },
        failedSettlement
      );
    }

    // Expired or already-released hold cannot mint admission (Scenario 25).
    const isExpired = new Date(hold.expiresAt).getTime() <= now.getTime();
    if (hold.status !== 'active' || isExpired) {
      if (hold.status === 'active' && isExpired) {
        await this.transitionHoldToReturned(hold, 'expired').catch(() => undefined);
      }
      const refundRef = `RFND-${randomUUID().slice(0, 8).toUpperCase()}`;
      const refundSettlement: GatewaySettlement = {
        id: `gw_${gatewayEventId}`,
        gatewayEventId,
        holdId: hold.id,
        eventId: hold.eventId,
        userId,
        method: input.method,
        instrumentLabel: input.instrumentLabel,
        outcome: 'captured',
        status: 'refund_pending',
        refundReference: refundRef,
        message: 'Booking unsuccessful. Hold expired before payment settled; refund pending.',
        settledAt: nowIso,
      };
      const updatedHold: TicketHold = {
        ...hold,
        status: 'refund_pending',
        gatewayMethod: input.method,
        gatewayRef: input.instrumentLabel,
        gatewayEventId,
        updatedAt: nowIso,
      };
      return this.holdRepo.recordExpiredPaymentRefund(updatedHold, refundSettlement);
    }

    return retryOnConcurrency(async () => {
      const latestHold = await this.holdRepo.findHoldById(hold.id);
      if (!latestHold) {
        throw new NotFoundError(`Checkout hold '${hold.id}' was not found`);
      }
      const dedup = await this.holdRepo.findGatewaySettlement(gatewayEventId, hold.eventId);
      if (dedup) {
        return dedup;
      }

      const eventSnapshot = await this.eventReader.findById(latestHold.eventId);
      const eventForBooking: Event = eventSnapshot ?? {
        id: latestHold.eventId,
        eventCode: latestHold.eventCode,
        name: latestHold.eventName,
        venue: latestHold.eventVenue,
        venueTimeZone: latestHold.venueTimeZone ?? DEFAULT_VENUE_TIME_ZONE,
        category: 'concert',
        dateTime: latestHold.eventDateTime,
        ticketPrice: latestHold.unitPrice,
        seatsAvailable: 0,
        createdAt: latestHold.createdAt,
        updatedAt: nowIso,
      };

      const booking = buildConfirmedBooking(userId, eventForBooking, latestHold.tickets, nowIso, {
        holdId: latestHold.id,
        paymentMethod: input.method,
        paymentRef: input.instrumentLabel,
      });

      const confirmedHold: TicketHold = {
        ...latestHold,
        status: 'confirmed',
        bookingId: booking.id,
        gatewayMethod: input.method,
        gatewayRef: input.instrumentLabel,
        gatewayEventId,
        updatedAt: nowIso,
      };

      const settlement: GatewaySettlement = {
        id: `gw_${gatewayEventId}`,
        gatewayEventId,
        holdId: latestHold.id,
        eventId: latestHold.eventId,
        userId,
        method: input.method,
        instrumentLabel: input.instrumentLabel,
        outcome: 'captured',
        status: 'confirmed',
        booking,
        message: `Payment captured via ${input.method.toUpperCase()} (${input.instrumentLabel}).`,
        settledAt: nowIso,
      };

      const result = await this.holdRepo.confirmHoldWithBooking(confirmedHold, booking, settlement);
      return result.settlement;
    }, 'Checkout hold changed concurrently; please retry');
  }

  private async transitionHoldToReturned(
    hold: TicketHold,
    targetStatus: 'released' | 'expired'
  ): Promise<TicketHold> {
    return retryOnConcurrency(async () => {
      const currentHold = await this.holdRepo.findHoldById(hold.id);
      if (!currentHold || currentHold.status !== 'active') {
        return currentHold ?? hold;
      }

      const event = await this.eventReader.findById(currentHold.eventId);
      if (!event) {
        return currentHold;
      }

      const nowIso = this.clock.now().toISOString();
      const updatedHold: TicketHold = {
        ...currentHold,
        status: targetStatus,
        updatedAt: nowIso,
      };
      const updatedEvent: Event = {
        ...event,
        seatsAvailable: event.seatsAvailable + currentHold.tickets,
        version: (event.version ?? 1) + 1,
        updatedAt: nowIso,
      };
      const outboxEvent = buildInventoryChangeEvent(updatedEvent, nowIso);

      const saved = await this.holdRepo.releaseHoldAndRestoreSeats(
        updatedHold,
        updatedEvent,
        outboxEvent
      );
      this.onInventoryChange?.(outboxEvent);
      return saved;
    }, 'Hold or event changed concurrently during release');
  }
}
