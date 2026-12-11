import { Booking } from './Booking';

export type HoldStatus = 'active' | 'confirmed' | 'released' | 'expired' | 'refund_pending';

export interface TicketHold {
  id: string;
  eventId: string;
  eventCode: string;
  eventName: string;
  eventVenue: string;
  eventDateTime: string;
  venueTimeZone?: string;
  userId: string;
  tickets: number;
  unitPrice: number;
  totalAmount: number;
  currency: string;
  expectedPrice?: number;
  expectedScheduleRevision?: number;
  status: HoldStatus;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  bookingId?: string;
  gatewayMethod?: string;
  gatewayRef?: string;
  gatewayEventId?: string;
  etag?: string;
}

export type GatewayOutcome = 'captured' | 'failed';

export interface GatewaySettlement {
  id: string;
  gatewayEventId: string;
  holdId: string;
  eventId: string;
  userId: string;
  method: 'card' | 'upi' | 'netbanking';
  instrumentLabel: string;
  outcome: GatewayOutcome;
  status: 'confirmed' | 'failed' | 'refund_pending';
  booking?: Booking;
  refundReference?: string;
  message: string;
  settledAt: string;
}
