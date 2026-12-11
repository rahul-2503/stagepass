const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'NETWORK_ERROR', details, isNetworkError = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.isNetworkError = isNetworkError;
  }
}

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

async function requestJson(path, { method = 'GET', token, body, headers = {}, timeoutMs = 15000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw new ApiError(data?.error?.message || `Request failed with status ${res.status}`, {
        status: res.status,
        code: data?.error?.code || 'HTTP_ERROR',
        details: data?.error?.details,
      });
    }
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      err?.name === 'AbortError'
        ? 'Request timed out while checking with the server'
        : 'Connection lost while contacting the server',
      { isNetworkError: true }
    );
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  register(payload) {
    return requestJson('/auth/register', { method: 'POST', body: payload });
  },
  login(payload) {
    return requestJson('/auth/login', { method: 'POST', body: payload });
  },
  getUpcomingEvents(token) {
    return requestJson('/events', { token });
  },
  searchEvents(token, filters) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v).trim());
      }
    }
    const qs = params.toString();
    return requestJson(`/events/search${qs ? `?${qs}` : ''}`, { token });
  },
  getEventById(token, id) {
    return requestJson(`/events/${encodeURIComponent(id)}`, { token });
  },
  getEventChanges(token, id, sinceVersion = 0) {
    return requestJson(`/events/${encodeURIComponent(id)}/changes?sinceVersion=${sinceVersion}`, {
      token,
    });
  },
  syncLiveEvents(token) {
    return requestJson('/events/sync-live', { method: 'POST', token });
  },
  createEvent(token, payload) {
    return requestJson('/events', { method: 'POST', token, body: payload });
  },
  updateEvent(token, id, payload) {
    return requestJson(`/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      token,
      body: payload,
    });
  },
  deleteEvent(token, id) {
    return requestJson(`/events/${encodeURIComponent(id)}`, { method: 'DELETE', token });
  },
  addSeats(token, id, seats, requestKey) {
    return requestJson(`/events/${encodeURIComponent(id)}/add-seats`, {
      method: 'POST',
      token,
      headers: requestKey ? { 'Idempotency-Key': requestKey } : {},
      body: { seats, ...(requestKey ? { requestKey } : {}) },
    });
  },
  createHold(token, eventId, { tickets, expectedPrice, expectedScheduleRevision }) {
    return requestJson(`/events/${encodeURIComponent(eventId)}/holds`, {
      method: 'POST',
      token,
      body: {
        tickets,
        ...(expectedPrice !== undefined ? { expectedPrice } : {}),
        ...(expectedScheduleRevision !== undefined ? { expectedScheduleRevision } : {}),
      },
    });
  },
  getHold(token, holdId) {
    return requestJson(`/holds/${encodeURIComponent(holdId)}`, { token });
  },
  releaseHold(token, holdId) {
    return requestJson(`/holds/${encodeURIComponent(holdId)}/release`, {
      method: 'POST',
      token,
    });
  },
  completeGatewayPayment(token, payload) {
    return requestJson('/payments/gateway/complete', {
      method: 'POST',
      token,
      body: payload,
    });
  },
  bookTickets(token, eventId, { tickets, requestKey, expectedPrice, expectedScheduleRevision }) {
    return requestJson(`/events/${encodeURIComponent(eventId)}/book`, {
      method: 'POST',
      token,
      headers: requestKey ? { 'Idempotency-Key': requestKey } : {},
      body: {
        tickets,
        ...(requestKey ? { requestKey } : {}),
        ...(expectedPrice !== undefined ? { expectedPrice } : {}),
        ...(expectedScheduleRevision !== undefined ? { expectedScheduleRevision } : {}),
      },
    });
  },
  getMyBookings(token, requestKey) {
    const qs = requestKey ? `?requestKey=${encodeURIComponent(requestKey)}` : '';
    return requestJson(`/bookings/me${qs}`, { token });
  },
  cancelBooking(token, bookingId) {
    return requestJson(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      token,
    });
  },
  async subscribeLiveStream(token, { eventId, onChange, onConnected, onError, signal }) {
    const path = eventId ? `/events/${encodeURIComponent(eventId)}/stream` : '/events/stream';
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    if (!res.ok || !res.body) {
      if (res.status === 401 && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw new ApiError(`Live stream failed (${res.status})`, { status: res.status });
    }
    onConnected?.();

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (line.startsWith('data:')) {
          const jsonText = line.slice(5).trim();
          if (jsonText) {
            try {
              onChange(JSON.parse(jsonText));
            } catch (err) {
              onError?.(err);
            }
          }
        }
      }
    }
  },
};
