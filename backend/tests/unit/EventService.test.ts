import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventService } from '../../src/application/EventService';
import { IEventRepository } from '../../src/domain/ports/IEventRepository';
import { IClock } from '../../src/domain/ports/IClock';
import { Event, EventSearchCriteria } from '../../src/domain/entities/Event';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../src/domain/errors/DomainError';

describe('EventService', () => {
  const fixedNow = new Date('2026-12-11T10:00:00.000Z');
    let bookedEvents: Set<string>;
    let events: Map<string, Event>;
    let eventRepo: IEventRepository;
    let clock: IClock;
    let eventService: EventService;

    beforeEach(() => {
      events = new Map<string, Event>();
      bookedEvents = new Set<string>();

      eventRepo = {
        findById: vi.fn(async (id: string) => {
          const e = events.get(id);
          return e && e.status !== 'archived' ? e : null;
        }),
        findByIdIncludingArchived: vi.fn(async (id: string) => events.get(id) ?? null),
        findUpcoming: vi.fn(async (now: Date) =>
          Array.from(events.values())
            .filter((e) => e.status !== 'archived' && new Date(e.dateTime).getTime() > now.getTime())
            .sort((a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime())
        ),
        search: vi.fn(async (criteria: EventSearchCriteria, now: Date) => {
          return Array.from(events.values()).filter((e) => {
            if (e.status === 'archived') {
              return false;
            }
            if (!criteria.includePast && new Date(e.dateTime).getTime() <= now.getTime()) {
              return false;
            }
            if (criteria.name && !e.name.toLowerCase().includes(criteria.name.toLowerCase())) {
              return false;
            }
            if (criteria.venue && !e.venue.toLowerCase().includes(criteria.venue.toLowerCase())) {
              return false;
            }
            if (criteria.category && e.category.toLowerCase() !== criteria.category.toLowerCase()) {
              return false;
            }
            if (criteria.minPrice !== undefined && e.ticketPrice < criteria.minPrice) {
              return false;
            }
            if (criteria.maxPrice !== undefined && e.ticketPrice > criteria.maxPrice) {
              return false;
            }
            if (criteria.startDate && new Date(e.dateTime) < new Date(criteria.startDate)) {
              return false;
            }
            if (criteria.endDate && new Date(e.dateTime) > new Date(criteria.endDate)) {
              return false;
            }
            return true;
          });
        }),
        create: vi.fn(async (event: Event) => {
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
        }),
        update: vi.fn(async (event: Event) => {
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
          return event;
        }),
        delete: vi.fn(async (id: string) => {
          events.delete(id);
        }),
        hasBookings: vi.fn(async (eventId: string) => bookedEvents.has(eventId)),
        archive: vi.fn(async (event: Event) => {
          events.set(event.id, event);
          return event;
        }),
        updateSeats: vi.fn(async (event: Event) => {
          events.set(event.id, event);
          return event;
        }),
      };

      clock = { now: () => fixedNow };
      eventService = new EventService(eventRepo, clock);
    });

  describe('createEvent', () => {
    it('creates a valid event with generated UUID and timestamps', async () => {
      const created = await eventService.createEvent({
        eventCode: '  CON-101 ',
        name: '  Arijit Singh Live ',
        venue: ' DY Patil Stadium ',
        category: 'concert',
        dateTime: '2026-12-25T18:30:00.000Z',
        ticketPrice: 1499,
        seatsAvailable: 500,
      });

      expect(created.id).toBeTruthy();
      expect(created.eventCode).toBe('CON-101');
      expect(created.name).toBe('Arijit Singh Live');
      expect(created.venue).toBe('DY Patil Stadium');
      expect(created.ticketPrice).toBe(1499);
      expect(created.seatsAvailable).toBe(500);
      expect(created.version).toBe(1);
      expect(created.metadataVersion).toBe(1);
      expect(created.scheduleRevision).toBe(1);
      expect(created.status).toBe('active');
      expect(created.venueTimeZone).toBe('Asia/Kolkata');
      expect(created.createdAt).toBe(fixedNow.toISOString());
    });

    it('rejects duplicate eventCode regardless of case with ConflictError', async () => {
      await eventService.createEvent({
        eventCode: 'CON-101',
        name: 'First Show',
        venue: 'Arena',
        category: 'concert',
        dateTime: '2026-12-25T18:30:00.000Z',
        ticketPrice: 999,
        seatsAvailable: 100,
      });

      await expect(
        eventService.createEvent({
          eventCode: 'con-101',
          name: 'Second Show',
          venue: 'Other Arena',
          category: 'concert',
          dateTime: '2026-12-26T18:30:00.000Z',
          ticketPrice: 999,
          seatsAvailable: 100,
        })
      ).rejects.toThrow(ConflictError);
    });

    it('rejects invalid price, fractional seats, negative seats, or invalid dateTime', async () => {
      await expect(
        eventService.createEvent({
          eventCode: 'E1',
          name: 'Show',
          venue: 'Hall',
          category: 'theatre',
          dateTime: '2026-12-25T18:30:00.000Z',
          ticketPrice: -10,
          seatsAvailable: 10,
        })
      ).rejects.toThrow(ValidationError);

      await expect(
        eventService.createEvent({
          eventCode: 'E2',
          name: 'Show',
          venue: 'Hall',
          category: 'theatre',
          dateTime: '2026-12-25T18:30:00.000Z',
          ticketPrice: 100,
          seatsAvailable: 10.5,
        })
      ).rejects.toThrow(ValidationError);

      await expect(
        eventService.createEvent({
          eventCode: 'E3',
          name: 'Show',
          venue: 'Hall',
          category: 'theatre',
          dateTime: 'not-a-date',
          ticketPrice: 100,
          seatsAvailable: 10,
        })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('getUpcomingEvents & searchEvents', () => {
    beforeEach(async () => {
      events.set('past-1', {
        id: 'past-1',
        eventCode: 'PAST-1',
        name: 'Yesterday Show',
        venue: 'Old Hall',
        category: 'theatre',
        dateTime: '2026-12-10T18:00:00.000Z',
        ticketPrice: 300,
        seatsAvailable: 20,
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });
      events.set('up-2', {
        id: 'up-2',
        eventCode: 'SPT-2',
        name: 'IPL Finals',
        venue: 'Wankhede Stadium',
        category: 'sports',
        dateTime: '2026-12-28T14:00:00.000Z',
        ticketPrice: 2500,
        seatsAvailable: 200,
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });
      events.set('up-1', {
        id: 'up-1',
        eventCode: 'CNF-1',
        name: 'JS Conf India',
        venue: 'Bangalore BIEC',
        category: 'conference',
        dateTime: '2026-12-15T09:00:00.000Z',
        ticketPrice: 1200,
        seatsAvailable: 150,
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });
    });

    it('returns only upcoming events sorted by dateTime ascending', async () => {
      const upcoming = await eventService.getUpcomingEvents();
      expect(upcoming.map((e) => e.id)).toEqual(['up-1', 'up-2']);
    });

    it('filters events by name, venue, category, date range, and price range', async () => {
      const results = await eventService.searchEvents({
        name: 'conf',
        venue: 'bangalore',
        category: 'conference',
        minPrice: 1000,
        maxPrice: 1500,
        startDate: '2026-12-14T00:00:00.000Z',
        endDate: '2026-12-20T00:00:00.000Z',
      });

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('up-1');
    });

    it('treats date-only endDate as inclusive end-of-day (23:59:59.999Z)', async () => {
      const results = await eventService.searchEvents({
        startDate: '2026-12-15',
        endDate: '2026-12-15',
      });

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('up-1');
    });

    it('supports venue timeZone midnight boundaries and exact maxPrice inclusive filtering', async () => {
      // Saturday Dec 19 01:30 AM IST = Dec 18 20:00Z
      events.set('ist-early', {
        id: 'ist-early',
        eventCode: 'IST-1',
        name: 'Midnight Afterparty',
        venue: 'Mumbai Club',
        venueTimeZone: 'Asia/Kolkata',
        category: 'concert',
        dateTime: '2026-12-18T20:00:00.000Z',
        ticketPrice: 1200,
        seatsAvailable: 50,
        version: 1,
        metadataVersion: 1,
        scheduleRevision: 1,
        status: 'active',
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });
      // Saturday Dec 19 11:30 PM IST = Dec 19 18:00Z
      events.set('ist-late', {
        id: 'ist-late',
        eventCode: 'IST-2',
        name: 'Late Saturday Show',
        venue: 'Mumbai Arena',
        venueTimeZone: 'Asia/Kolkata',
        category: 'concert',
        dateTime: '2026-12-19T18:00:00.000Z',
        ticketPrice: 1500,
        seatsAvailable: 50,
        version: 1,
        metadataVersion: 1,
        scheduleRevision: 1,
        status: 'active',
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });
      // Sunday Dec 20 00:30 AM IST = Dec 19 19:00Z
      events.set('ist-next-day', {
        id: 'ist-next-day',
        eventCode: 'IST-3',
        name: 'Sunday Early Show',
        venue: 'Mumbai Arena',
        venueTimeZone: 'Asia/Kolkata',
        category: 'concert',
        dateTime: '2026-12-19T19:00:00.000Z',
        ticketPrice: 1000,
        seatsAvailable: 50,
        version: 1,
        metadataVersion: 1,
        scheduleRevision: 1,
        status: 'active',
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });

      const satAll = await eventService.searchEvents({
        startDate: '2026-12-19',
        endDate: '2026-12-19',
        timeZone: 'Asia/Kolkata',
        maxPrice: 1200,
      });

      expect(satAll.map((e) => e.id)).toEqual(['ist-early']);
    });

    it('rejects inverted price or date ranges with ValidationError', async () => {
      await expect(
        eventService.searchEvents({ minPrice: 500, maxPrice: 100 })
      ).rejects.toThrow(ValidationError);

      await expect(
        eventService.searchEvents({
          startDate: '2026-12-30T00:00:00.000Z',
          endDate: '2026-12-20T00:00:00.000Z',
        })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('updateEvent, deleteEvent, and addSeats', () => {
    beforeEach(() => {
      events.set('evt-1', {
        id: 'evt-1',
        eventCode: 'CON-1',
        name: 'Rock Night',
        venue: 'Phoenix',
        category: 'concert',
        dateTime: '2026-12-20T19:00:00.000Z',
        ticketPrice: 800,
        seatsAvailable: 50,
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });
      events.set('evt-2', {
        id: 'evt-2',
        eventCode: 'CON-2',
        name: 'Jazz Night',
        venue: 'Blue Frog',
        category: 'concert',
        dateTime: '2026-12-22T19:00:00.000Z',
        ticketPrice: 900,
        seatsAvailable: 40,
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      });
    });

    it('updates event details and passes previousEventCode when eventCode changes', async () => {
      const updated = await eventService.updateEvent('evt-1', {
        eventCode: 'CON-1-NEW',
        name: 'Rock Night Reloaded',
      });

      expect(updated.eventCode).toBe('CON-1-NEW');
      expect(updated.name).toBe('Rock Night Reloaded');
      expect(eventRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'evt-1', eventCode: 'CON-1-NEW' }),
        'CON-1',
        expect.objectContaining({ eventId: 'evt-1' })
      );
    });

    it('preserves concurrent live seat sales when saving metadata edit and rejects stale metadataVersion', async () => {
      // Simulate sales reducing seatsAvailable from 50 to 42 while form was open with expectedMetadataVersion=1
      const existing = events.get('evt-1')!;
      events.set('evt-1', { ...existing, seatsAvailable: 42, version: 3, metadataVersion: 1, scheduleRevision: 1 });

      const updated = await eventService.updateEvent('evt-1', {
        name: 'Rock Night (Sold Fast)',
        seatsAvailable: 50,
        expectedMetadataVersion: 1,
      });

      // Live seat count 42 must NOT be overwritten by stale 50
      expect(updated.seatsAvailable).toBe(42);
      expect(updated.name).toBe('Rock Night (Sold Fast)');
      expect(updated.metadataVersion).toBe(2);
      expect(updated.version).toBe(4);
      expect(updated.scheduleRevision).toBe(1);

      // Concurrent edit with stale metadataVersion=1 now fails with ConflictError
      await expect(
        eventService.updateEvent('evt-1', {
          name: 'Conflicting Title',
          expectedMetadataVersion: 1,
        })
      ).rejects.toThrow(ConflictError);
    });

    it('increments scheduleRevision when price, venue, or dateTime changes', async () => {
      const existing = events.get('evt-1')!;
      events.set('evt-1', { ...existing, version: 1, metadataVersion: 1, scheduleRevision: 1 });

      const updated = await eventService.updateEvent('evt-1', {
        ticketPrice: 950,
      });

      expect(updated.scheduleRevision).toBe(2);
      expect(updated.metadataVersion).toBe(2);
      expect(updated.version).toBe(2);
    });

    it('archives events that have existing bookings instead of hard deleting them', async () => {
      const existing = events.get('evt-1')!;
      events.set('evt-1', { ...existing, version: 1, metadataVersion: 1, scheduleRevision: 1, status: 'active' });
      bookedEvents.add('evt-1');

      await eventService.deleteEvent('evt-1');

      const stored = events.get('evt-1');
      expect(stored?.status).toBe('archived');
      expect(stored?.archivedAt).toBe(fixedNow.toISOString());
      expect(await eventService.getUpcomingEvents()).toHaveLength(1);
      await expect(eventService.getEventById('evt-1')).rejects.toThrow(NotFoundError);
    });

    it('rejects updating eventCode to a code owned by another event', async () => {
      await expect(
        eventService.updateEvent('evt-1', { eventCode: 'con-2' })
      ).rejects.toThrow(ConflictError);
    });

    it('throws NotFoundError when updating, deleting, or adding seats to a non-existent event', async () => {
      await expect(eventService.updateEvent('missing', { name: 'X' })).rejects.toThrow(NotFoundError);
      await expect(eventService.deleteEvent('missing')).rejects.toThrow(NotFoundError);
      await expect(eventService.addSeats('missing', 10)).rejects.toThrow(NotFoundError);
    });

    it('deletes an existing event', async () => {
      await eventService.deleteEvent('evt-1');
      expect(events.has('evt-1')).toBe(false);
    });

    it('adds whole number seats >= 1 and rejects invalid seat counts', async () => {
      const updated = await eventService.addSeats('evt-1', 50);
      expect(updated.seatsAvailable).toBe(100);

      await expect(eventService.addSeats('evt-1', 0)).rejects.toThrow(ValidationError);
      await expect(eventService.addSeats('evt-1', -5)).rejects.toThrow(ValidationError);
      await expect(eventService.addSeats('evt-1', 2.5)).rejects.toThrow(ValidationError);
    });

    it('protects addSeats against duplicate retries with requestKey and concurrent sales', async () => {
      const seatIntents = new Map<string, { seatsAdded: number; event: Event }>();
      let firstCollision = true;

      eventRepo.findSeatAdditionByRequestKey = vi.fn(
        async (actorId: string, eventId: string, requestKey: string) =>
          seatIntents.get(`${actorId}:${eventId}:${requestKey}`) ?? null
      );
      eventRepo.updateSeats = vi.fn(async (event: Event, opts) => {
        if (firstCollision) {
          firstCollision = false;
          // Simulate a customer buying 2 tickets concurrently before retry reads fresh state
          const cur = events.get(event.id)!;
          events.set(event.id, { ...cur, seatsAvailable: cur.seatsAvailable - 2, version: 2 });
          const { ConcurrencyRetryError } = await import('../../src/domain/errors/DomainError');
          throw new ConcurrencyRetryError();
        }
        events.set(event.id, event);
        if (opts?.requestKey && opts.actorId && opts.addedSeats !== undefined) {
          seatIntents.set(`${opts.actorId}:${event.id}:${opts.requestKey}`, {
            seatsAdded: opts.addedSeats,
            event,
          });
        }
        return event;
      });

      const first = await eventService.addSeats('evt-1', 50, {
        actorId: 'admin-1',
        requestKey: 'seat-req-1',
      });
      // Initial 50 - 2 sold concurrently + 50 added = 98
      expect(first.seatsAvailable).toBe(98);

      // Replay with same key returns same state without adding another 50
      const replay = await eventService.addSeats('evt-1', 50, {
        actorId: 'admin-1',
        requestKey: 'seat-req-1',
      });
      expect(replay.seatsAvailable).toBe(98);

      // Reusing same key with different seat count fails
      await expect(
        eventService.addSeats('evt-1', 25, {
          actorId: 'admin-1',
          requestKey: 'seat-req-1',
        })
      ).rejects.toThrow(ConflictError);
    });
  });
});
