import { Booking } from '../entities/Booking';
import { Event } from '../entities/Event';
import { InventoryChangeEvent } from '../entities/InventoryChangeEvent';
import { GatewaySettlement, TicketHold } from '../entities/TicketHold';

export interface IHoldRepository {
  findHoldById(holdId: string): Promise<TicketHold | null>;
  findExpiredActiveHolds(eventId: string, nowIso: string): Promise<TicketHold[]>;
  findGatewaySettlement(gatewayEventId: string, eventId: string): Promise<GatewaySettlement | null>;
  createHoldAndDecrementSeats(
    hold: TicketHold,
    updatedEvent: Event,
    outboxEvent?: InventoryChangeEvent
  ): Promise<TicketHold>;
  releaseHoldAndRestoreSeats(
    releasedHold: TicketHold,
    updatedEvent: Event,
    outboxEvent?: InventoryChangeEvent
  ): Promise<TicketHold>;
  confirmHoldWithBooking(
    confirmedHold: TicketHold,
    booking: Booking,
    settlement: GatewaySettlement
  ): Promise<{ hold: TicketHold; booking: Booking; settlement: GatewaySettlement }>;
  recordExpiredPaymentRefund(
    refundHold: TicketHold,
    settlement: GatewaySettlement
  ): Promise<GatewaySettlement>;
}
