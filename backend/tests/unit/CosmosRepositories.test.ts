import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CosmosUserRepository } from '../../src/infrastructure/cosmos/CosmosUserRepository';
import { CosmosEventRepository } from '../../src/infrastructure/cosmos/CosmosEventRepository';
import { CosmosBookingRepository } from '../../src/infrastructure/cosmos/CosmosBookingRepository';
import { CosmosInventoryOutbox } from '../../src/infrastructure/cosmos/CosmosInventoryOutbox';
import { ConflictError } from '../../src/domain/errors/DomainError';
import { Event } from '../../src/domain/entities/Event';
import { Booking } from '../../src/domain/entities/Booking';
import { User } from '../../src/domain/entities/User';

function createMockContainer() {
  return {
    items: {
      create: vi.fn(),
      query: vi.fn(),
      batch: vi.fn(),
    },
    item: vi.fn(),
  };
}

describe('Cosmos DB Repositories', () => {
  let usersContainer: ReturnType<typeof createMockContainer>;
  let eventsBookingsContainer: ReturnType<typeof createMockContainer>;
  let eventCodesContainer: ReturnType<typeof createMockContainer>;

  beforeEach(() => {
    usersContainer = createMockContainer();
    eventsBookingsContainer = createMockContainer();
    eventCodesContainer = createMockContainer();
  });

  describe('CosmosUserRepository', () => {
    it('reads user by id, returning null when Cosmos returns 404', async () => {
      const repo = new CosmosUserRepository(usersContainer as never);
      usersContainer.item.mockReturnValueOnce({
        read: vi.fn().mockRejectedValue({ code: 404 }),
      });

      expect(await repo.findById('missing')).toBeNull();

      const stored: User = {
        id: 'u1',
        name: 'Asha',
        email: 'asha@example.com',
        role: 'user',
        createdAt: '2026-12-11T00:00:00.000Z',
      };
      usersContainer.item.mockReturnValueOnce({
        read: vi.fn().mockResolvedValue({ resource: { ...stored, _ts: 123 } }),
      });

      expect(await repo.findById('u1')).toEqual(stored);
    });

    it('queries user by email with parameterized SQL and maps 409 on create to ConflictError', async () => {
      const repo = new CosmosUserRepository(usersContainer as never);
      usersContainer.items.query.mockReturnValue({
        fetchAll: vi.fn().mockResolvedValue({ resources: [] }),
      });

      expect(await repo.findByEmail('asha@example.com')).toBeNull();
      expect(usersContainer.items.query).toHaveBeenCalledWith({
        query: 'SELECT * FROM c WHERE c.email = @email',
        parameters: [{ name: '@email', value: 'asha@example.com' }],
      });

      usersContainer.items.create.mockRejectedValue({ code: 409 });
      await expect(
        repo.create({
          id: 'u1',
          name: 'Asha',
          email: 'asha@example.com',
          role: 'user',
          createdAt: '2026-12-11T00:00:00.000Z',
        })
      ).rejects.toThrow(ConflictError);
    });
  });

  describe('CosmosEventRepository', () => {
    const sampleEvent: Event = {
      id: 'evt-1',
      eventCode: 'CON-101',
      name: 'Indie Night',
      venue: 'Hard Rock Cafe',
      category: 'concert',
      dateTime: '2026-12-25T19:00:00.000Z',
      ticketPrice: 999,
      seatsAvailable: 120,
      createdAt: '2026-12-11T10:00:00.000Z',
      updatedAt: '2026-12-11T10:00:00.000Z',
    };

    it('reserves global eventCode and creates event document, rolling back code on failure', async () => {
      const repo = new CosmosEventRepository(
        eventsBookingsContainer as never,
        eventCodesContainer as never
      );

      eventCodesContainer.items.create.mockResolvedValue({ resource: { id: 'CON-101' } });
      eventsBookingsContainer.items.create.mockResolvedValue({
        resource: { ...sampleEvent, eventId: sampleEvent.id, docType: 'EVENT', _etag: 'etag-new' },
      });

      const created = await repo.create(sampleEvent);
      expect(eventCodesContainer.items.create).toHaveBeenCalledWith({
        id: 'CON-101',
        eventId: 'evt-1',
      });
      expect(created.etag).toBe('etag-new');

      // Duplicate code reservation fails with ConflictError
      eventCodesContainer.items.create.mockRejectedValueOnce({ code: 409 });
      await expect(repo.create(sampleEvent)).rejects.toThrow(ConflictError);

      // Rollback code reservation if event write fails
      const deleteCodeMock = vi.fn().mockResolvedValue({});
      eventCodesContainer.items.create.mockResolvedValueOnce({ resource: { id: 'CON-101' } });
      eventCodesContainer.item.mockReturnValueOnce({ delete: deleteCodeMock });
      eventsBookingsContainer.items.create.mockRejectedValueOnce(new Error('Transient write error'));

      await expect(repo.create(sampleEvent)).rejects.toThrow('Transient write error');
      expect(deleteCodeMock).toHaveBeenCalledOnce();
    });

    it('builds parameterized SQL queries for findUpcoming and search', async () => {
      const repo = new CosmosEventRepository(
        eventsBookingsContainer as never,
        eventCodesContainer as never
      );
      eventsBookingsContainer.items.query.mockReturnValue({
        fetchAll: vi.fn().mockResolvedValue({ resources: [] }),
      });

      const now = new Date('2026-12-11T10:00:00.000Z');
      await repo.findUpcoming(now);

      expect(eventsBookingsContainer.items.query).toHaveBeenCalledWith({
        query: "SELECT * FROM c WHERE c.docType = 'EVENT' AND c.dateTime > @now ORDER BY c.dateTime ASC",
        parameters: [{ name: '@now', value: now.toISOString() }],
      });

      await repo.search(
        {
          name: 'Indie',
          venue: 'Cafe',
          category: 'Concert',
          minPrice: 500,
          maxPrice: 1500,
          startDate: '2026-12-20T00:00:00.000Z',
          endDate: '2026-12-30T00:00:00.000Z',
        },
        now
      );

      const searchCall = eventsBookingsContainer.items.query.mock.calls[1][0];
      expect(searchCall.query).toContain("c.docType = 'EVENT'");
      expect(searchCall.query).toContain('CONTAINS(LOWER(c.name), @name)');
      expect(searchCall.query).toContain('CONTAINS(LOWER(c.venue), @venue)');
      expect(searchCall.query).toContain('LOWER(c.category) = @category');
      expect(searchCall.parameters).toEqual(
        expect.arrayContaining([
          { name: '@name', value: 'indie' },
          { name: '@venue', value: 'cafe' },
          { name: '@category', value: 'concert' },
          { name: '@minPrice', value: 500 },
          { name: '@maxPrice', value: 1500 },
        ])
      );
    });

    it('uses ETag IfMatch when updating seats and maps 412 to ConflictError', async () => {
      const repo = new CosmosEventRepository(
        eventsBookingsContainer as never,
        eventCodesContainer as never
      );
      const replaceMock = vi.fn().mockRejectedValue({ code: 412 });
      eventsBookingsContainer.item.mockReturnValue({ replace: replaceMock });

      await expect(
        repo.updateSeats({ ...sampleEvent, etag: 'etag-1' })
      ).rejects.toThrow(ConflictError);

      expect(replaceMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'evt-1', docType: 'EVENT' }),
        { accessCondition: { type: 'IfMatch', condition: 'etag-1' } }
      );
    });
  });

  describe('CosmosBookingRepository', () => {
    const updatedEvent: Event = {
      id: 'evt-1',
      eventCode: 'CON-101',
      name: 'Indie Night',
      venue: 'Hard Rock Cafe',
      category: 'concert',
      dateTime: '2026-12-25T19:00:00.000Z',
      ticketPrice: 999,
      seatsAvailable: 118,
      createdAt: '2026-12-11T10:00:00.000Z',
      updatedAt: '2026-12-11T10:05:00.000Z',
      etag: 'etag-event-1',
    };

    const booking: Booking = {
      id: 'bkg-1',
      userId: 'user-1',
      eventId: 'evt-1',
      eventCode: 'CON-101',
      eventName: 'Indie Night',
      eventVenue: 'Hard Rock Cafe',
      eventDateTime: '2026-12-25T19:00:00.000Z',
      tickets: 2,
      unitPrice: 999,
      totalPrice: 1998,
      bookedAt: '2026-12-11T10:05:00.000Z',
      status: 'confirmed',
      etag: 'etag-bkg-1',
    };

    it('executes TransactionalBatch with ETag IfMatch on booking creation and maps 412 to ConflictError', async () => {
      const repo = new CosmosBookingRepository(eventsBookingsContainer as never);

      eventsBookingsContainer.items.batch.mockResolvedValueOnce({
        code: 200,
        result: [
          { statusCode: 200, eTag: 'etag-event-2' },
          { statusCode: 201, eTag: 'etag-bkg-1', resourceBody: { ...booking, docType: 'BOOKING' } },
        ],
      });

      const created = await repo.createBookingAndDecrementSeats(booking, updatedEvent);
      expect(eventsBookingsContainer.items.batch).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            operationType: 'Replace',
            id: 'evt-1',
            ifMatch: 'etag-event-1',
          }),
          expect.objectContaining({
            operationType: 'Create',
          }),
        ],
        'evt-1'
      );
      expect(created.etag).toBe('etag-bkg-1');

      eventsBookingsContainer.items.batch.mockResolvedValueOnce({
        code: 412,
        result: [{ statusCode: 412 }],
      });

      await expect(
        repo.createBookingAndDecrementSeats(booking, updatedEvent)
      ).rejects.toThrow(ConflictError);
    });

    it('executes TransactionalBatch with both ETags on cancellation and maps 412 to ConflictError', async () => {
      const repo = new CosmosBookingRepository(eventsBookingsContainer as never);
      const cancelled: Booking = {
        ...booking,
        status: 'cancelled',
        cancelledAt: '2026-12-12T10:00:00.000Z',
      };

      eventsBookingsContainer.items.batch.mockResolvedValueOnce({
        code: 200,
        result: [
          { statusCode: 200, eTag: 'etag-bkg-2', resourceBody: { ...cancelled, docType: 'BOOKING' } },
          { statusCode: 200, eTag: 'etag-event-2' },
        ],
      });

      const result = await repo.cancelBookingAndRestoreSeats(cancelled, updatedEvent);
      expect(result.status).toBe('cancelled');
      expect(eventsBookingsContainer.items.batch).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            operationType: 'Replace',
            id: 'bkg-1',
            ifMatch: 'etag-bkg-1',
          }),
          expect.objectContaining({
            operationType: 'Replace',
            id: 'evt-1',
            ifMatch: 'etag-event-1',
          }),
        ],
        'evt-1'
      );

      eventsBookingsContainer.items.batch.mockRejectedValueOnce({ code: 412 });
      await expect(
        repo.cancelBookingAndRestoreSeats(cancelled, updatedEvent)
      ).rejects.toThrow(ConflictError);
    });

    it('queries bookings by id and userId cleanly', async () => {
      const repo = new CosmosBookingRepository(eventsBookingsContainer as never);
      eventsBookingsContainer.items.query
        .mockReturnValueOnce({
          fetchAll: vi.fn().mockResolvedValue({
            resources: [{ ...booking, docType: 'BOOKING', _etag: 'b-etag' }],
          }),
        })
        .mockReturnValueOnce({
          fetchAll: vi.fn().mockResolvedValue({
            resources: [{ ...booking, docType: 'BOOKING', _etag: 'b-etag' }],
          }),
        });

      const found = await repo.findById('bkg-1');
      expect(found?.id).toBe('bkg-1');
      expect(found?.etag).toBe('b-etag');

      const list = await repo.findByUserId('user-1');
      expect(list).toHaveLength(1);
    });

    it('updates event with code change, deletes event, and releases code reservations', async () => {
      const eventRepo = new CosmosEventRepository(
        eventsBookingsContainer as never,
        eventCodesContainer as never
      );
      const replaceMock = vi.fn().mockResolvedValue({
        resource: { ...updatedEvent, eventCode: 'CON-999', docType: 'EVENT', _etag: 'etag-9' },
      });
      const deleteCodeMock = vi.fn().mockResolvedValue({});
      const deleteEventMock = vi.fn().mockResolvedValue({});
      const readEventMock = vi.fn().mockResolvedValue({
        resource: { ...updatedEvent, eventCode: 'CON-999', docType: 'EVENT' },
      });

      eventCodesContainer.items.create.mockResolvedValue({ resource: { id: 'CON-999' } });
      eventCodesContainer.item.mockReturnValue({ delete: deleteCodeMock });
      eventsBookingsContainer.item.mockReturnValue({
        replace: replaceMock,
        read: readEventMock,
        delete: deleteEventMock,
      });

      const updated = await eventRepo.update(
        { ...updatedEvent, eventCode: 'CON-999' },
        'CON-101'
      );
      expect(updated.eventCode).toBe('CON-999');
      expect(eventCodesContainer.item).toHaveBeenCalledWith('CON-101', 'CON-101');
      expect(deleteCodeMock).toHaveBeenCalledOnce();

      await eventRepo.delete('evt-1');
      expect(deleteEventMock).toHaveBeenCalledOnce();
      expect(eventCodesContainer.item).toHaveBeenCalledWith('CON-999', 'CON-999');
    });

    it('supports transactional idempotent booking intent + outbox persistence, archive, and pending outbox queries', async () => {
      const bookingRepo = new CosmosBookingRepository(eventsBookingsContainer as never);
      const eventRepo = new CosmosEventRepository(
        eventsBookingsContainer as never,
        eventCodesContainer as never
      );

      const outboxEvent = {
        id: 'outbox_evt-1_v2',
        eventId: 'evt-1',
        version: 2,
        seatsAvailable: 118,
        ticketPrice: 999,
        scheduleRevision: 1,
        status: 'active' as const,
        dateTime: '2026-12-25T19:00:00.000Z',
        venue: 'Hard Rock Cafe',
        venueTimeZone: 'Asia/Kolkata',
        name: 'Indie Night',
        occurredAt: '2026-12-11T10:05:00.000Z',
        deliveryStatus: 'pending' as const,
      };

      eventsBookingsContainer.items.batch.mockResolvedValueOnce({
        code: 200,
        result: [
          { statusCode: 200, eTag: 'etag-event-2' },
          { statusCode: 201, eTag: 'etag-bkg-1', resourceBody: { ...booking, docType: 'BOOKING' } },
          { statusCode: 201 },
          { statusCode: 201 },
        ],
      });

      await bookingRepo.createBookingAndDecrementSeats(booking, updatedEvent, {
        requestKey: 'req-1',
        outboxEvent,
      });

      expect(eventsBookingsContainer.items.batch).toHaveBeenCalledWith(
        [
          expect.objectContaining({ operationType: 'Replace', id: 'evt-1' }),
          expect.objectContaining({ operationType: 'Create' }),
          expect.objectContaining({
            operationType: 'Create',
            resourceBody: expect.objectContaining({
              docType: 'BOOKING_INTENT',
              requestKey: 'req-1',
              userId: 'user-1',
            }),
          }),
          expect.objectContaining({
            operationType: 'Create',
            resourceBody: expect.objectContaining({
              docType: 'INVENTORY_EVENT',
              version: 2,
              deliveryStatus: 'pending',
            }),
          }),
        ],
        'evt-1'
      );

      eventsBookingsContainer.items.query.mockReturnValueOnce({
        fetchAll: vi.fn().mockResolvedValue({
          resources: [{ docType: 'BOOKING_INTENT', requestKey: 'req-1', userId: 'user-1', eventId: 'evt-1', tickets: 2, booking, createdAt: '2026-12-11T10:05:00.000Z' }],
        }),
      });
      const intent = await bookingRepo.findByRequestKey('user-1', 'req-1');
      expect(intent?.booking.id).toBe('bkg-1');

      eventsBookingsContainer.items.query.mockReturnValueOnce({
        fetchAll: vi.fn().mockResolvedValue({ resources: [{ id: 'bkg-1' }] }),
      });
      expect(await eventRepo.hasBookings('evt-1')).toBe(true);

      eventsBookingsContainer.items.batch.mockResolvedValueOnce({
        code: 200,
        result: [{ statusCode: 200, resourceBody: { ...updatedEvent, status: 'archived', docType: 'EVENT' } }, { statusCode: 201 }],
      });
      const deleteCodeMock = vi.fn().mockResolvedValue({});
      eventCodesContainer.item.mockReturnValueOnce({ delete: deleteCodeMock });
      const archived = await eventRepo.archive(
        { ...updatedEvent, status: 'archived', archivedAt: '2026-12-11T12:00:00.000Z', version: 3 },
        'CON-101',
        { ...outboxEvent, id: 'outbox_evt-1_v3', version: 3, status: 'archived' }
      );
      expect(archived.status).toBe('archived');
      expect(deleteCodeMock).toHaveBeenCalledOnce();

      // Verify CosmosInventoryOutbox queries and marks delivered
      const outbox = new CosmosInventoryOutbox(eventsBookingsContainer as never);
      eventsBookingsContainer.items.query
        .mockReturnValueOnce({
          fetchAll: vi.fn().mockResolvedValue({ resources: [outboxEvent] }),
        })
        .mockReturnValueOnce({
          fetchAll: vi.fn().mockResolvedValue({ resources: [outboxEvent] }),
        });

      const changes = await outbox.findChangesSince('evt-1', 1);
      expect(changes).toHaveLength(1);
      expect(changes[0].version).toBe(2);

      const pending = await outbox.findPendingDeliveries();
      expect(pending).toHaveLength(1);

      const replaceOutboxMock = vi.fn().mockResolvedValue({});
      eventsBookingsContainer.item.mockReturnValue({
        read: vi.fn().mockResolvedValue({ resource: { ...outboxEvent, deliveryStatus: 'pending' } }),
        replace: replaceOutboxMock,
      });
      await outbox.markDelivered('evt-1', outboxEvent.id);
      expect(replaceOutboxMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: outboxEvent.id, deliveryStatus: 'delivered' })
      );
    });
  });
});
