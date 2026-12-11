import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import {
  applyConflictDetails,
  applyInventoryChange,
  reconcileSnapshotAndBuffer,
} from '../utils/liveSync';

function hasActiveFilters(filters) {
  return Object.entries(filters).some(([k, v]) => {
    if (k === 'timeZone') return false;
    return v !== undefined && v !== null && String(v).trim() !== '';
  });
}

/**
 * Live inventory hook implementing subscribe-and-buffer before snapshot V,
 * strict version ordering, gap recovery via /changes, and reconnect/visibility catch-up.
 */
export function useLiveEvents(token, filters) {
  const [eventsById, setEventsById] = useState({});
  const [visibleIds, setVisibleIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [streamState, setStreamState] = useState('connecting');
  const [recentUpdates, setRecentUpdates] = useState({});

  const eventsRef = useRef({});
  const snapshotReadyRef = useRef(false);
  const bufferRef = useRef([]);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const markUpdated = useCallback((eventId) => {
    setRecentUpdates((prev) => ({ ...prev, [eventId]: Date.now() }));
    setTimeout(() => {
      setRecentUpdates((prev) => {
        const next = { ...prev };
        delete next[eventId];
        return next;
      });
    }, 1500);
  }, []);

  const fetchSnapshot = useCallback(
    async (activeFilters = filtersRef.current) => {
      if (!token) return;
      setLoading(true);
      setError('');
      try {
        const res = hasActiveFilters(activeFilters)
          ? await api.searchEvents(token, activeFilters)
          : await api.getUpcomingEvents(token);
        const list = res.events ?? [];
        const { eventsById: reconciled, reloadIds } = reconcileSnapshotAndBuffer(
          list,
          bufferRef.current
        );
        bufferRef.current = [];
        snapshotReadyRef.current = true;
        eventsRef.current = reconciled;
        setEventsById(reconciled);
        setVisibleIds(list.map((e) => e.id));

        for (const id of reloadIds) {
          void catchUpEvent(id, reconciled[id]?.version ?? 0);
        }
      } catch (err) {
        setError(err.message || 'Unable to load upcoming events');
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  const catchUpEvent = useCallback(
    async (eventId, fromVersion) => {
      if (!token) return;
      try {
        const { changes } = await api.getEventChanges(token, eventId, fromVersion);
        let nextMap = eventsRef.current;
        let missed = false;
        for (const change of changes ?? []) {
          const res = applyInventoryChange(nextMap, change);
          nextMap = res.eventsById;
          if (res.needsReload) {
            missed = true;
            break;
          }
          if (res.updated) {
            markUpdated(eventId);
          }
        }
        if (missed) {
          const fresh = await api.getEventById(token, eventId);
          if (fresh?.event) {
            nextMap = { ...nextMap, [eventId]: fresh.event };
            markUpdated(eventId);
          }
        }
        eventsRef.current = nextMap;
        setEventsById(nextMap);
      } catch {
        // Fallback: full snapshot refresh on catch-up error
        await fetchSnapshot();
      }
    },
    [token, fetchSnapshot, markUpdated]
  );

  const patchFromConflict = useCallback(
    (eventId, details) => {
      const next = applyConflictDetails(eventsRef.current, eventId, details);
      eventsRef.current = next;
      setEventsById(next);
      markUpdated(eventId);
    },
    [markUpdated]
  );

  const patchEventDirect = useCallback(
    (event) => {
      if (!event?.id) return;
      const next = { ...eventsRef.current, [event.id]: event };
      eventsRef.current = next;
      setEventsById(next);
      setVisibleIds((prev) => (prev.includes(event.id) ? prev : [...prev, event.id]));
      markUpdated(event.id);
    },
    [markUpdated]
  );

  useEffect(() => {
    if (!token) {
      eventsRef.current = {};
      setEventsById({});
      setVisibleIds([]);
      snapshotReadyRef.current = false;
      bufferRef.current = [];
      return undefined;
    }

    let cancelled = false;
    let reconnectTimer = null;
    let streamController = null;
    snapshotReadyRef.current = false;
    bufferRef.current = [];

    const connectStream = async () => {
      if (cancelled) return;
      streamController?.abort();
      streamController = new AbortController();
      setStreamState('connecting');
      try {
        await api.subscribeLiveStream(token, {
          signal: streamController.signal,
          onConnected: () => {
            if (!cancelled) setStreamState('live');
          },
          onChange: (change) => {
            if (cancelled) return;
            if (!snapshotReadyRef.current) {
              bufferRef.current.push(change);
              return;
            }
            const res = applyInventoryChange(eventsRef.current, change);
            eventsRef.current = res.eventsById;
            if (res.updated) {
              setEventsById(res.eventsById);
              setVisibleIds((prev) =>
                change.status === 'archived'
                  ? prev.filter((id) => id !== change.eventId)
                  : prev.includes(change.eventId)
                    ? prev
                    : [...prev, change.eventId]
              );
              markUpdated(change.eventId);
            } else if (res.needsReload) {
              void catchUpEvent(res.eventId, res.fromVersion ?? 0);
            }
          },
        });
      } catch {
        // Handled by reconnect below
      }
      if (!cancelled) {
        setStreamState('reconnecting');
        reconnectTimer = setTimeout(() => {
          void fetchSnapshot();
          void connectStream();
        }, 1200);
      }
    };

    // Start SSE stream (buffering) FIRST, then fetch authoritative snapshot
    void connectStream();
    void fetchSnapshot();

    const onResume = () => {
      if (document.visibilityState === 'hidden') return;
      void fetchSnapshot();
    };
    window.addEventListener('online', onResume);
    document.addEventListener('visibilitychange', onResume);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      streamController?.abort();
      window.removeEventListener('online', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [token, fetchSnapshot, catchUpEvent, markUpdated]);

  const events = visibleIds
    .map((id) => eventsById[id])
    .filter((evt) => evt && evt.status !== 'archived');

  return {
    events,
    eventsById,
    loading,
    error,
    streamState,
    recentUpdates,
    refresh: fetchSnapshot,
    patchFromConflict,
    patchEventDirect,
  };
}
