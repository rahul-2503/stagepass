import { describe, expect, it } from 'vitest';
import {
  applyConflictDetails,
  applyInventoryChange,
  reconcileSnapshotAndBuffer,
} from '../../src/utils/liveSync';

const baseEvent = {
  id: 'evt-1',
  eventCode: 'CON-1',
  name: 'Indie Concert',
  venue: 'Mumbai Arena',
  venueTimeZone: 'Asia/Kolkata',
  category: 'concert',
  dateTime: '2026-12-25T18:00:00.000Z',
  ticketPrice: 500,
  seatsAvailable: 10,
  version: 41,
  metadataVersion: 1,
  scheduleRevision: 1,
  status: 'active',
};

describe('liveSync version stream reconciliation', () => {
  it('applies exact next version (V + 1) in place and skips duplicate or older versions', () => {
    const initial = { 'evt-1': { ...baseEvent } };

    // Duplicate v41 -> ignored
    const dup = applyInventoryChange(initial, {
      eventId: 'evt-1',
      version: 41,
      seatsAvailable: 8,
      ticketPrice: 500,
      scheduleRevision: 1,
      status: 'active',
      dateTime: baseEvent.dateTime,
      venue: baseEvent.venue,
      venueTimeZone: 'Asia/Kolkata',
      name: baseEvent.name,
    });
    expect(dup.updated).toBe(false);
    expect(dup.needsReload).toBe(false);
    expect(dup.eventsById['evt-1'].seatsAvailable).toBe(10);

    // Exact next v42 -> applied in place
    const next = applyInventoryChange(initial, {
      eventId: 'evt-1',
      version: 42,
      seatsAvailable: 7,
      ticketPrice: 500,
      scheduleRevision: 1,
      status: 'active',
      dateTime: baseEvent.dateTime,
      venue: baseEvent.venue,
      venueTimeZone: 'Asia/Kolkata',
      name: baseEvent.name,
    });
    expect(next.updated).toBe(true);
    expect(next.needsReload).toBe(false);
    expect(next.eventsById['evt-1'].version).toBe(42);
    expect(next.eventsById['evt-1'].seatsAvailable).toBe(7);
  });

  it('flags needsReload without advancing global version when out-of-order v43 arrives before v42', () => {
    const initial = { 'evt-1': { ...baseEvent, version: 41 } };

    const outOfOrder = applyInventoryChange(initial, {
      eventId: 'evt-1',
      version: 43,
      seatsAvailable: 5,
      ticketPrice: 500,
      scheduleRevision: 1,
      status: 'active',
      dateTime: baseEvent.dateTime,
      venue: baseEvent.venue,
      venueTimeZone: 'Asia/Kolkata',
      name: baseEvent.name,
    });

    expect(outOfOrder.updated).toBe(false);
    expect(outOfOrder.needsReload).toBe(true);
    expect(outOfOrder.eventsById['evt-1'].version).toBe(41);
  });

  it('buffers SSE changes while loading snapshot V and applies newer changes in order', () => {
    const snapshot = [{ ...baseEvent, version: 41, seatsAvailable: 10 }];
    const buffered = [
      {
        eventId: 'evt-1',
        version: 43,
        seatsAvailable: 6,
        ticketPrice: 500,
        scheduleRevision: 1,
        status: 'active',
        dateTime: baseEvent.dateTime,
        venue: baseEvent.venue,
        venueTimeZone: 'Asia/Kolkata',
        name: baseEvent.name,
      },
      {
        eventId: 'evt-1',
        version: 40,
        seatsAvailable: 12,
        ticketPrice: 500,
        scheduleRevision: 1,
        status: 'active',
        dateTime: baseEvent.dateTime,
        venue: baseEvent.venue,
        venueTimeZone: 'Asia/Kolkata',
        name: baseEvent.name,
      },
      {
        eventId: 'evt-1',
        version: 42,
        seatsAvailable: 8,
        ticketPrice: 500,
        scheduleRevision: 1,
        status: 'active',
        dateTime: baseEvent.dateTime,
        venue: baseEvent.venue,
        venueTimeZone: 'Asia/Kolkata',
        name: baseEvent.name,
      },
    ];

    const result = reconcileSnapshotAndBuffer(snapshot, buffered);
    expect(result.reloadIds).toEqual([]);
    expect(result.eventsById['evt-1'].version).toBe(43);
    expect(result.eventsById['evt-1'].seatsAvailable).toBe(6);
  });

  it('immediately updates event availability and price from 409 conflict details before SSE arrives', () => {
    const initial = { 'evt-1': { ...baseEvent, version: 41, seatsAvailable: 1, ticketPrice: 500 } };

    const updated = applyConflictDetails(initial, 'evt-1', {
      reason: 'SOLD_OUT',
      seatsAvailable: 0,
      currentVersion: 42,
      ticketPrice: 650,
      scheduleRevision: 2,
    });

    expect(updated['evt-1'].seatsAvailable).toBe(0);
    expect(updated['evt-1'].version).toBe(42);
    expect(updated['evt-1'].ticketPrice).toBe(650);
    expect(updated['evt-1'].scheduleRevision).toBe(2);
  });
});
