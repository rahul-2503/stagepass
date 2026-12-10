import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BookingService } from '../../src/application/BookingService';
import { IEventReader } from '../../src/domain/ports/IEventRepository';
import { IBookingRepository } from '../../src/domain/ports/IBookingRepository';
import { IClock } from '../../src/domain/ports/IClock';
import { Event } from '../../src/domain/entities/Event';
import { Booking } from '../../src/domain/entities/Booking';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../src/domain/errors/DomainError';

describe('BookingService', () => {
  let currentNow: Date;
  let events: Map<string, Event>;
  let bookings: Map<string, Booking>;
  let eventReader: IEventReader;
  let bookingRepo: IBookingRepository;
  let clock: IClock;
  let bookingService: BookingService;

  beforeEach(() => {
    currentNow = new Date('2026-12-11T10:00:00.000Z');
    events = new Map<string, Event>();
    bookings = new Map<string, Booking>();

    events.set('evt-upcoming', {
      id: 'evt-upcoming',
      eventCode: 'CON-100',
      name: 'Coldplay World Tour',
      venue: 'DY Patil Stadium',
      category: 'concert',
      dateTime: '2026-12-20T18:00:00.000Z',
      ticketPrice: 2499.5,
      seatsAvailable: 10,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      etag: 'etag-1',
    });

    events.set('evt-past', {
      id: 'evt-past',
      eventCode: 'CON-001',
      name: 'Past Gig',
      venue: 'Old Club',
      category: 'concert',
      dateTime: '2026-12-11T09:59:59.000Z',
      ticketPrice: 500,
      seatsAvailable: 25,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      etag: 'etag-past',
    });

    eventReader = {
      findById: vi.fn(async (id: string) => {
        const e = events.get(id);
        return e ? { ...e } : null;
      }),
      findUpcoming: vi.fn(async () => []),
      search: vi.fn(async () => []),
    };

    bookingRepo = {
      findById: vi.fn(async (id: string) => {
        const b = bookings.get(id);
        return b ? { ...b } : null;
      }),
      findByUserId: vi.fn(async (userId: string) =>
        Array.from(bookings.values())
          .filter((b) => b.userId === userId)
          .sort((a, b) => new Date(b.bookedAt).getTime() - new Date(a.bookedAt).getTime())
      ),
      createBookingAndDecrementSeats: vi.fn(async (booking: Booking, updatedEvent: Event) => {
        events.set(updatedEvent.id, { ...updatedEvent });
        bookings.set(booking.id, { ...booking });
        return { ...booking };
      }),
      cancelBookingAndRestoreSeats: vi.fn(async (cancelledBooking: Booking, updatedEvent: Event) => {
        events.set(updatedEvent.id, { ...updatedEvent });
        bookings.set(cancelledBooking.id, { ...cancelledBooking });
        return { ...cancelledBooking };
      }),
    };

    clock = { now: () => currentNow };
    bookingService = new BookingService(bookingRepo, eventReader, clock);
  });

  describe('bookTickets', () => {
    it('creates a confirmed booking with locked total price and decreases available seats', async () => {
      const booking = await bookingService.bookTickets('user-1', 'evt-upcoming', 3);

      expect(booking.id).toBeTruthy();
      expect(booking.userId).toBe('user-1');
      expect(booking.eventId).toBe('evt-upcoming');
      expect(booking.eventCode).toBe('CON-100');
      expect(booking.tickets).toBe(3);
      expect(booking.unitPrice).toBe(2499.5);
      expect(booking.totalPrice).toBe(7498.5);
      expect(booking.bookedAt).toBe(currentNow.toISOString());
      expect(booking.status).toBe('confirmed');

      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(7);
    });

    it('preserves historical booking totalPrice even if event ticketPrice changes later', async () => {
      const booking = await bookingService.bookTickets('user-1', 'evt-upcoming', 2);

      // Simulate admin updating ticketPrice later
      const existing = events.get('evt-upcoming')!;
      events.set('evt-upcoming', { ...existing, ticketPrice: 5000 });

      const userBookings = await bookingService.getMyBookings('user-1');
      expect(userBookings[0].id).toBe(booking.id);
      expect(userBookings[0].totalPrice).toBe(4999);
    });

    it('rejects non-whole-number, zero, or negative ticket counts without changing seats', async () => {
      for (const badCount of [0, -1, 1.5, NaN]) {
        await expect(
          bookingService.bookTickets('user-1', 'evt-upcoming', badCount)
        ).rejects.toThrow(ValidationError);
      }

      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(10);
      expect(bookingRepo.createBookingAndDecrementSeats).not.toHaveBeenCalled();
    });

    it('rejects booking exceeding seatsAvailable without changing seats', async () => {
      await expect(
        bookingService.bookTickets('user-1', 'evt-upcoming', 11)
      ).rejects.toThrow(ConflictError);

      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(10);
      expect(bookingRepo.createBookingAndDecrementSeats).not.toHaveBeenCalled();
    });

    it('rejects booking for past or already-started events', async () => {
      await expect(
        bookingService.bookTickets('user-1', 'evt-past', 1)
      ).rejects.toThrow(ValidationError);

      // Exact start time is also considered started
      currentNow = new Date('2026-12-20T18:00:00.000Z');
      await expect(
        bookingService.bookTickets('user-1', 'evt-upcoming', 1)
      ).rejects.toThrow(ValidationError);

      expect(events.get('evt-past')?.seatsAvailable).toBe(25);
    });

    it('throws NotFoundError when event does not exist', async () => {
      await expect(
        bookingService.bookTickets('user-1', 'unknown-event', 1)
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('getMyBookings', () => {
    it('returns only the logged-in user bookings sorted newest first', async () => {
      await bookingService.bookTickets('user-1', 'evt-upcoming', 1);
      currentNow = new Date('2026-12-11T11:00:00.000Z');
      await bookingService.bookTickets('user-2', 'evt-upcoming', 2);
      currentNow = new Date('2026-12-11T12:00:00.000Z');
      const secondForUser1 = await bookingService.bookTickets('user-1', 'evt-upcoming', 2);

      const user1Bookings = await bookingService.getMyBookings('user-1');
      expect(user1Bookings).toHaveLength(2);
      expect(user1Bookings[0].id).toBe(secondForUser1.id);
      expect(user1Bookings.every((b) => b.userId === 'user-1')).toBe(true);
    });
  });

  describe('cancelBooking', () => {
    it('cancels a confirmed booking before event starts and restores seats', async () => {
      const booking = await bookingService.bookTickets('user-1', 'evt-upcoming', 4);
      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(6);

      currentNow = new Date('2026-12-12T09:00:00.000Z');
      const cancelled = await bookingService.cancelBooking('user-1', booking.id);

      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.cancelledAt).toBe(currentNow.toISOString());
      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(10);
    });

    it('forbids cancelling a booking owned by another user', async () => {
      const booking = await bookingService.bookTickets('user-1', 'evt-upcoming', 2);

      await expect(
        bookingService.cancelBooking('user-2', booking.id)
      ).rejects.toThrow(ForbiddenError);

      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(8);
    });

    it('prevents cancelling the same booking twice (no double seat refund)', async () => {
      const booking = await bookingService.bookTickets('user-1', 'evt-upcoming', 3);
      await bookingService.cancelBooking('user-1', booking.id);

      await expect(
        bookingService.cancelBooking('user-1', booking.id)
      ).rejects.toThrow(ConflictError);

      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(10);
    });

    it('rejects cancellation after the event has started', async () => {
      const booking = await bookingService.bookTickets('user-1', 'evt-upcoming', 2);
      currentNow = new Date('2026-12-20T18:00:00.000Z');

      await expect(
        bookingService.cancelBooking('user-1', booking.id)
      ).rejects.toThrow(ValidationError);

      expect(events.get('evt-upcoming')?.seatsAvailable).toBe(8);
    });

    it('throws NotFoundError when booking does not exist', async () => {
      await expect(
        bookingService.cancelBooking('user-1', 'non-existent-booking')
      ).rejects.toThrow(NotFoundError);
    });
  });
});
