/**
 * Pure state-reconciliation utilities for ordered SSE live availability streams,
 * buffer-before-snapshot startup, out-of-order version recovery, and 409 conflict patching.
 */

export function applyInventoryChange(eventsById, change) {
  const existing = eventsById[change.eventId];

  if (!existing) {
    if (change.status === 'archived') {
      return { eventsById, updated: false, needsReload: false };
    }
    if (change.version === 1) {
      return {
        eventsById: {
          ...eventsById,
          [change.eventId]: {
            id: change.eventId,
            eventCode: change.eventCode ?? '',
            name: change.name,
            venue: change.venue,
            venueTimeZone: change.venueTimeZone ?? 'Asia/Kolkata',
            category: change.category ?? 'event',
            dateTime: change.dateTime,
            ticketPrice: change.ticketPrice,
            seatsAvailable: change.seatsAvailable,
            version: change.version,
            metadataVersion: 1,
            scheduleRevision: change.scheduleRevision ?? 1,
            status: change.status ?? 'active',
          },
        },
        updated: true,
        needsReload: false,
      };
    }
    return {
      eventsById,
      updated: false,
      needsReload: true,
      eventId: change.eventId,
      fromVersion: 0,
    };
  }

  const currentVersion = existing.version ?? 1;

  if (change.version <= currentVersion) {
    return { eventsById, updated: false, needsReload: false };
  }

  if (change.version > currentVersion + 1) {
    return {
      eventsById,
      updated: false,
      needsReload: true,
      eventId: change.eventId,
      fromVersion: currentVersion,
    };
  }

  const nextEvent = {
    ...existing,
    seatsAvailable: change.seatsAvailable,
    ticketPrice: change.ticketPrice ?? existing.ticketPrice,
    scheduleRevision: change.scheduleRevision ?? existing.scheduleRevision,
    status: change.status ?? existing.status,
    dateTime: change.dateTime ?? existing.dateTime,
    venue: change.venue ?? existing.venue,
    venueTimeZone: change.venueTimeZone ?? existing.venueTimeZone,
    name: change.name ?? existing.name,
    version: change.version,
  };

  return {
    eventsById: {
      ...eventsById,
      [change.eventId]: nextEvent,
    },
    updated: true,
    needsReload: false,
  };
}

export function reconcileSnapshotAndBuffer(snapshotEvents, bufferedChanges) {
  let eventsById = {};
  for (const evt of snapshotEvents) {
    eventsById[evt.id] = { ...evt };
  }

  const sorted = [...bufferedChanges].sort((a, b) => {
    if (a.eventId !== b.eventId) return a.eventId.localeCompare(b.eventId);
    return a.version - b.version;
  });

  const reloadSet = new Set();
  for (const change of sorted) {
    const res = applyInventoryChange(eventsById, change);
    eventsById = res.eventsById;
    if (res.needsReload && res.eventId) {
      reloadSet.add(res.eventId);
    }
  }

  return {
    eventsById,
    reloadIds: Array.from(reloadSet),
  };
}

export function applyConflictDetails(eventsById, eventId, details) {
  const existing = eventsById[eventId];
  if (!existing || !details) {
    return eventsById;
  }

  const nextVersion =
    typeof details.currentVersion === 'number'
      ? Math.max(existing.version ?? 1, details.currentVersion)
      : existing.version;

  return {
    ...eventsById,
    [eventId]: {
      ...existing,
      ...(typeof details.seatsAvailable === 'number'
        ? { seatsAvailable: details.seatsAvailable }
        : {}),
      ...(typeof details.currentPrice === 'number'
        ? { ticketPrice: details.currentPrice }
        : typeof details.ticketPrice === 'number'
          ? { ticketPrice: details.ticketPrice }
          : {}),
      ...(typeof details.scheduleRevision === 'number'
        ? { scheduleRevision: details.scheduleRevision }
        : {}),
      ...(typeof details.dateTime === 'string' ? { dateTime: details.dateTime } : {}),
      ...(typeof details.venue === 'string' ? { venue: details.venue } : {}),
      ...(typeof details.venueTimeZone === 'string'
        ? { venueTimeZone: details.venueTimeZone }
        : {}),
      version: nextVersion,
    },
  };
}
