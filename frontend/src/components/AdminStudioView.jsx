import React, { useRef, useState } from 'react';
import { Edit3, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ApiError, api } from '../services/api';
import { formatEventDateTime, formatPrice } from '../utils/formatters';
import { getCategoryTheme } from '../utils/posterThemes';

function toDatetimeLocalValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function createKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `seat-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const EMPTY_FORM = {
  eventCode: '',
  name: '',
  venue: '',
  venueTimeZone: 'Asia/Kolkata',
  category: 'concert',
  dateTime: '',
  ticketPrice: '',
  seatsAvailable: '',
};

export function AdminStudioView({ token, events, onRefresh, onEventUpdated }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingEvent, setEditingEvent] = useState(null);
  const [codeError, setCodeError] = useState('');
  const [formError, setFormError] = useState('');
  const [conflictEvent, setConflictEvent] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  const [seatInputs, setSeatInputs] = useState({});
  const [syncingFeeds, setSyncingFeeds] = useState(false);
  const seatRequestKeysRef = useRef({});

  const handleSyncFeeds = async () => {
    setSyncingFeeds(true);
    setFormError('');
    setFeedback('');
    try {
      const res = await api.syncLiveEvents(token);
      await onRefresh?.();
      setFeedback(
        `Synced live conferences & sports (${res.added} added, ${res.skipped} already synced via ${(res.sources ?? []).join(', ')}).`
      );
    } catch (err) {
      setFormError(err.message || 'Failed to sync external feeds');
    } finally {
      setSyncingFeeds(false);
    }
  };

  const previewTheme = getCategoryTheme(form.category);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingEvent(null);
    setCodeError('');
    setFormError('');
    setConflictEvent(null);
  };

  const startEdit = (evt) => {
    setEditingEvent(evt);
    setForm({
      eventCode: evt.eventCode,
      name: evt.name,
      venue: evt.venue,
      venueTimeZone: evt.venueTimeZone ?? 'Asia/Kolkata',
      category: evt.category,
      dateTime: toDatetimeLocalValue(evt.dateTime),
      ticketPrice: String(evt.ticketPrice),
      seatsAvailable: String(evt.seatsAvailable),
    });
    setCodeError('');
    setFormError('');
    setConflictEvent(null);
    setFeedback('');
  };

  const reloadConflictSnapshot = async () => {
    if (!editingEvent) return;
    try {
      const fresh = conflictEvent || (await api.getEventById(token, editingEvent.id)).event;
      startEdit(fresh);
      onEventUpdated?.(fresh);
      setFeedback(`Reloaded latest details (metadata v${fresh.metadataVersion ?? 1}).`);
    } catch (err) {
      setFormError(err.message || 'Could not reload latest event');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setCodeError('');
    setFormError('');
    setConflictEvent(null);
    setFeedback('');
    setSaving(true);

    try {
      const isoDate = new Date(form.dateTime).toISOString();
      if (editingEvent) {
        const res = await api.updateEvent(token, editingEvent.id, {
          eventCode: form.eventCode,
          name: form.name,
          venue: form.venue,
          venueTimeZone: form.venueTimeZone,
          category: form.category,
          dateTime: isoDate,
          ticketPrice: Number(form.ticketPrice),
          expectedMetadataVersion: editingEvent.metadataVersion ?? 1,
        });
        onEventUpdated?.(res.event);
        await onRefresh?.();
        setFeedback(`Updated "${res.event.name}" (live seats kept at ${res.event.seatsAvailable}).`);
        resetForm();
      } else {
        const res = await api.createEvent(token, {
          eventCode: form.eventCode,
          name: form.name,
          venue: form.venue,
          venueTimeZone: form.venueTimeZone,
          category: form.category,
          dateTime: isoDate,
          ticketPrice: Number(form.ticketPrice),
          seatsAvailable: Number(form.seatsAvailable),
        });
        onEventUpdated?.(res.event);
        await onRefresh?.();
        setFeedback(`Created "${res.event.name}" (${res.event.eventCode}).`);
        resetForm();
      }
    } catch (err) {
      const msg = err.message || 'Failed to save event';
      if (err instanceof ApiError && err.details?.reason === 'METADATA_CONFLICT') {
        setConflictEvent(err.details.event ?? null);
        setFormError(msg);
      } else if (msg.toLowerCase().includes('code')) {
        setCodeError(msg);
      } else {
        setFormError(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddSeats = async (eventId, explicitAmount) => {
    const raw = explicitAmount ?? seatInputs[eventId] ?? '50';
    const seats = Number(raw);
    if (!Number.isInteger(seats) || seats < 1) {
      setFormError('Seats to add must be a whole number of at least 1.');
      return;
    }

    if (!seatRequestKeysRef.current[eventId]) {
      seatRequestKeysRef.current[eventId] = createKey();
    }
    const requestKey = seatRequestKeysRef.current[eventId];

    setFormError('');
    setFeedback('');
    try {
      const res = await api.addSeats(token, eventId, seats, requestKey);
      delete seatRequestKeysRef.current[eventId];
      onEventUpdated?.(res.event);
      setFeedback(`Added ${seats} seats to "${res.event.name}" (${res.event.seatsAvailable} available).`);
    } catch (err) {
      setFormError(err.message || 'Failed to add seats');
    }
  };

  const handleDelete = async (evt) => {
    setFormError('');
    setFeedback('');
    try {
      const res = await api.deleteEvent(token, evt.id);
      if (editingEvent?.id === evt.id) {
        resetForm();
      }
      await onRefresh();
      setFeedback(
        res.archived
          ? `Removed "${evt.name}" from public listings (existing bookings archived for holders).`
          : `Removed "${evt.name}".`
      );
    } catch (err) {
      setFormError(err.message || 'Failed to delete event');
    }
  };

  return (
    <section className="mx-auto max-w-7xl space-y-8 px-5 py-8 sm:px-8">
      {/* Dark Architectural Organizer Masthead */}
      <div className="relative overflow-hidden bg-[#0D0D0D] px-8 py-9 text-[#FAF9F6]">
        <img
          src={previewTheme.image}
          alt={form.category}
          className="absolute inset-0 h-full w-full object-cover object-center opacity-30"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0D0D0D] via-[#0D0D0D]/85 to-transparent" />

        <div className="relative z-10 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <p className="text-[10px] font-medium uppercase tracking-[0.28em] text-[#C5A869]">
              Atelier Administration · Concurrency-Safe Studio
            </p>
            <h1 className="font-serif mt-2 text-4xl font-normal tracking-[-0.01em]">
              StagePass Organizer Studio
            </h1>
            <p className="mt-2.5 text-xs leading-relaxed text-[#D0CAC0] sm:text-sm">
              Curate new performances, adjust pricing or schedules without overwriting live seat sales,
              expand venue capacities with retry protection, and archive concluded shows.
            </p>
          </div>

          <button
            type="button"
            disabled={syncingFeeds}
            onClick={() => void handleSyncFeeds()}
            style={{ '--atelier-fill': '#C5A869' }}
            className="btn-atelier inline-flex items-center gap-2 border border-[#C5A869]/60 bg-transparent px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FAF9F6] hover:text-[#0F0F0F] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingFeeds ? 'animate-spin' : ''}`} />
            {syncingFeeds ? 'Syncing Feeds...' : 'Sync Live Feeds (Confs.tech + ESPN)'}
          </button>
        </div>
      </div>

      {feedback && (
        <p
          role="status"
          className="border-l-2 border-[#B89B5E] bg-[#F2EFE9] px-5 py-3.5 text-xs font-medium text-[#0F0F0F]"
        >
          {feedback}
        </p>
      )}
      {formError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-[#7A1F28] bg-[#7A1F28]/5 px-5 py-3.5 text-xs font-medium text-[#7A1F28]"
        >
          <span>{formError}</span>
          {conflictEvent && (
            <button
              type="button"
              onClick={() => void reloadConflictSnapshot()}
              className="inline-flex items-center gap-1.5 border border-[#0F0F0F] bg-[#0F0F0F] px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#FAF9F6] hover:bg-transparent hover:text-[#0F0F0F]"
            >
              <RefreshCw className="h-3 w-3" />
              Reload Latest Details
            </button>
          )}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Underline Studio Form & Live Editorial Preview */}
        <div className="space-y-6 lg:col-span-5">
          <form onSubmit={handleSubmit} className="border border-[#E4DFD6] bg-white p-7">
            <div className="flex items-center justify-between border-b border-[#E4DFD6] pb-4">
              <h2 className="font-serif text-2xl font-normal text-[#0F0F0F]">
                {editingEvent ? `Edit ${editingEvent.eventCode}` : 'Create New Show'}
              </h2>
              {editingEvent && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#7A1F28] underline underline-offset-4"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="admin-code"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Event Code
                </label>
                <input
                  id="admin-code"
                  required
                  value={form.eventCode}
                  onChange={(e) => {
                    setForm({ ...form, eventCode: e.target.value });
                    setCodeError('');
                  }}
                  placeholder="CON-2027-09"
                  className={`mt-1.5 w-full border-0 border-b bg-transparent py-2 text-xs text-[#0F0F0F] placeholder:text-[#A39E94] focus:outline-none ${
                    codeError
                      ? 'border-[#7A1F28]'
                      : 'border-[#D2CCC0] focus:border-[#0F0F0F]'
                  }`}
                />
                {codeError && (
                  <p id="admin-code-error" role="alert" className="mt-1.5 text-[11px] font-medium text-[#7A1F28]">
                    {codeError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="admin-category"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Category
                </label>
                <select
                  id="admin-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                >
                  <option value="concert">Concert</option>
                  <option value="conference">Conference</option>
                  <option value="sports">Sports</option>
                  <option value="theatre">Theatre</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="admin-name"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Event Name
                </label>
                <input
                  id="admin-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Symphony Under the Stars"
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-xs text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="admin-venue"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Venue
                </label>
                <input
                  id="admin-venue"
                  required
                  value={form.venue}
                  onChange={(e) => setForm({ ...form, venue: e.target.value })}
                  placeholder="Jio World Garden, Mumbai"
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-xs text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-datetime"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Date &amp; Time
                </label>
                <input
                  id="admin-datetime"
                  type="datetime-local"
                  required
                  value={form.dateTime}
                  onChange={(e) => setForm({ ...form, dateTime: e.target.value })}
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-tz"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Venue Time Zone
                </label>
                <select
                  id="admin-tz"
                  value={form.venueTimeZone}
                  onChange={(e) => setForm({ ...form, venueTimeZone: e.target.value })}
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                  <option value="Europe/London">Europe/London (UK)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="admin-price"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Ticket Price (₹)
                </label>
                <input
                  id="admin-price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.ticketPrice}
                  onChange={(e) => setForm({ ...form, ticketPrice: e.target.value })}
                  placeholder="1499"
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-xs text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
                />
              </div>

              {!editingEvent ? (
                <div>
                  <label
                    htmlFor="admin-seats"
                    className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                  >
                    Initial Seats
                  </label>
                  <input
                    id="admin-seats"
                    type="number"
                    min="0"
                    required
                    value={form.seatsAvailable}
                    onChange={(e) => setForm({ ...form, seatsAvailable: e.target.value })}
                    placeholder="100"
                    className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-xs text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
                  />
                </div>
              ) : (
                <div className="flex flex-col justify-center border border-[#E4DFD6] bg-[#FAF9F6] px-3 py-2 text-[11px] text-[#5E5B55]">
                  <span>
                    Live Seats: <strong className="text-[#0F0F0F]">{editingEvent.seatsAvailable}</strong>
                  </span>
                  <span>Metadata rev: v{editingEvent.metadataVersion ?? 1}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              style={{ '--atelier-fill': '#B89B5E' }}
              className="btn-atelier mt-7 inline-flex w-full items-center justify-center gap-2 bg-[#0F0F0F] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#FAF9F6] hover:text-[#0F0F0F] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingEvent ? 'Save Metadata Changes' : 'Publish New Show'}
            </button>
          </form>

          {/* Editorial Lookbook Preview Tile */}
          <div className="relative overflow-hidden border border-[#E4DFD6] bg-[#0F0F0F] p-6 text-[#FAF9F6]">
            <img
              src={previewTheme.image}
              alt={form.category}
              className="absolute inset-0 h-full w-full object-cover object-center opacity-45"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/65" />
            <div className="relative z-10">
              <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-[#C5A869]">
                Lookbook Preview · {form.category}
              </p>
              <p className="font-serif mt-2 text-2xl font-normal">
                {form.name || 'Untitled Performance'}
              </p>
              <p className="mt-1 text-xs text-[#D6D0C6]">
                {form.venue || 'Venue & City'} · {form.ticketPrice ? formatPrice(form.ticketPrice) : '₹0'}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Manage Existing Season Performances */}
        <div className="space-y-4 lg:col-span-7">
          {events.map((evt) => {
            const { formatted, zoneLabel } = formatEventDateTime(evt.dateTime, evt.venueTimeZone);
            return (
              <div
                key={evt.id}
                data-testid="admin-event-row"
                className="border border-[#E4DFD6] bg-white p-6 transition hover:border-[#0F0F0F]/45"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-medium uppercase tracking-[0.2em]">
                      <span className="bg-[#0F0F0F] px-2.5 py-1 text-[#FAF9F6]">
                        {evt.category}
                      </span>
                      <span className="text-[#8E887E]">{evt.eventCode}</span>
                      <span className="border border-[#E4DFD6] px-2 py-0.5 text-[#5E5B55]">
                        v{evt.version ?? 1} · meta v{evt.metadataVersion ?? 1}
                      </span>
                    </div>
                    <h3 className="font-serif mt-2.5 text-2xl font-normal text-[#0F0F0F]">
                      {evt.name}
                    </h3>
                    <p className="mt-1 text-xs text-[#5E5B55]">
                      {evt.venue} · {formatted} ({zoneLabel})
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-serif text-2xl font-medium text-[#0F0F0F]">
                      {formatPrice(evt.ticketPrice)}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-[#7A756D]">
                      {evt.seatsAvailable} seats left
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4DFD6] pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      aria-label={`Seats to add for ${evt.eventCode}`}
                      value={seatInputs[evt.id] ?? '50'}
                      onChange={(e) => {
                        delete seatRequestKeysRef.current[evt.id];
                        setSeatInputs({ ...seatInputs, [evt.id]: e.target.value });
                      }}
                      className="w-16 border border-[#D6D0C6] bg-[#FAF9F6] px-2.5 py-1.5 text-center text-xs font-medium text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddSeats(evt.id)}
                      className="inline-flex items-center gap-1.5 border border-[#0F0F0F] bg-[#FAF9F6] px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0F0F0F] transition hover:bg-[#0F0F0F] hover:text-[#FAF9F6]"
                    >
                      <Plus className="h-3 w-3" />
                      Add Seats
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(evt)}
                      className="inline-flex items-center gap-1.5 border border-[#D6D0C6] px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0F0F0F] transition hover:border-[#0F0F0F]"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(evt)}
                      className="inline-flex items-center gap-1.5 border border-[#7A1F28]/30 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7A1F28] transition hover:border-[#7A1F28] hover:bg-[#7A1F28] hover:text-[#FAF9F6]"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
