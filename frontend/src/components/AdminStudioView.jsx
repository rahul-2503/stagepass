import React, { useRef, useState } from 'react';
import { Edit3, Plus, PlusCircle, RefreshCw, Trash2 } from 'lucide-react';
import { ApiError, api } from '../services/api';
import { formatEventDateTime, formatPrice } from '../utils/formatters';
import { AdminDeskIllustration } from './EditorialIllustrations';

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
  const seatRequestKeysRef = useRef({});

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
        // Never send seatsAvailable on metadata updates so live sales are preserved.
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
        setFeedback(`Created "${res.event.name}" (${res.event.eventCode}).`);
        resetForm();
      }
      await onRefresh();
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

    setFormError('');
    setFeedback('');
    try {
      const res = await api.addSeats(
        token,
        eventId,
        seats,
        seatRequestKeysRef.current[eventId]
      );
      delete seatRequestKeysRef.current[eventId];
      onEventUpdated?.(res.event);
      setFeedback(`Added ${seats} seats to ${res.event.eventCode} (now ${res.event.seatsAvailable}).`);
      await onRefresh();
    } catch (err) {
      setFormError(err.message || 'Could not add seats');
    }
  };

  const handleDelete = async (evt) => {
    setFormError('');
    setFeedback('');
    try {
      await api.deleteEvent(token, evt.id);
      setFeedback(
        `Removed "${evt.name}" from upcoming discovery (existing bookings stay cancellable until start).`
      );
      if (editingEvent?.id === evt.id) {
        resetForm();
      }
      await onRefresh();
    } catch (err) {
      setFormError(err.message || 'Could not remove event');
    }
  };

  return (
    <section className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Vermilion Editorial Organizer Banner inspired by Image 2 */}
      <div className="flex flex-col items-center justify-between gap-6 overflow-hidden rounded-2xl bg-[#EE4D1E] px-8 py-6 text-white md:flex-row">
        <div className="max-w-lg">
          <span className="text-xs font-extrabold tracking-widest opacity-90">03.</span>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
            StagePass Organizer Studio
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-white/90 sm:text-sm">
            Create upcoming shows, safely update prices or titles without overwriting concurrent
            ticket sales, add capacity with retry protection, and archive listings cleanly.
          </p>
        </div>
        <AdminDeskIllustration />
      </div>

      {feedback && (
        <p role="status" className="rounded-xl bg-[#4E7835]/15 px-4 py-3 text-xs font-semibold text-[#2E5B29]">
          {feedback}
        </p>
      )}
      {formError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#EE4D1E]/10 px-4 py-3 text-xs font-semibold text-[#B92B07]"
        >
          <span>{formError}</span>
          {conflictEvent && (
            <button
              type="button"
              onClick={() => void reloadConflictSnapshot()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#171717] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#EE4D1E]"
            >
              <RefreshCw className="h-3 w-3" />
              Reload Latest Details
            </button>
          )}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Create / Edit Form */}
        <form
          onSubmit={handleSubmit}
          className="h-fit rounded-2xl border border-[#EAE4DA] bg-white p-6 shadow-sm lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-[#EAE4DA] pb-3">
            <h2 className="text-lg font-extrabold text-[#171717]">
              {editingEvent ? `Edit ${editingEvent.eventCode}` : 'Create New Show'}
            </h2>
            {editingEvent && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#1E88C7] hover:underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="admin-code" className="block text-[11px] font-semibold text-[#5C5B57]">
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
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs text-[#171717] focus:outline-none ${
                  codeError
                    ? 'border-[#EE4D1E] bg-[#EE4D1E]/5'
                    : 'border-[#EAE4DA] bg-[#F7F4EF]/50 focus:border-[#1E88C7] focus:bg-white'
                }`}
              />
              {codeError && (
                <p id="admin-code-error" role="alert" className="mt-1 text-[11px] font-semibold text-[#B92B07]">
                  {codeError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="admin-category" className="block text-[11px] font-semibold text-[#5C5B57]">
                Category
              </label>
              <select
                id="admin-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
              >
                <option value="concert">Concert</option>
                <option value="conference">Conference</option>
                <option value="sports">Sports</option>
                <option value="theatre">Theatre</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="admin-name" className="block text-[11px] font-semibold text-[#5C5B57]">
                Event Name
              </label>
              <input
                id="admin-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Symphony Under the Stars"
                className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="admin-venue" className="block text-[11px] font-semibold text-[#5C5B57]">
                Venue
              </label>
              <input
                id="admin-venue"
                required
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
                placeholder="Jio World Garden, Mumbai"
                className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-datetime" className="block text-[11px] font-semibold text-[#5C5B57]">
                Date &amp; Time
              </label>
              <input
                id="admin-datetime"
                type="datetime-local"
                required
                value={form.dateTime}
                onChange={(e) => setForm({ ...form, dateTime: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-tz" className="block text-[11px] font-semibold text-[#5C5B57]">
                Venue Time Zone
              </label>
              <select
                id="admin-tz"
                value={form.venueTimeZone}
                onChange={(e) => setForm({ ...form, venueTimeZone: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                <option value="Europe/London">Europe/London (UK)</option>
              </select>
            </div>

            <div>
              <label htmlFor="admin-price" className="block text-[11px] font-semibold text-[#5C5B57]">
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
                className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
              />
            </div>

            {!editingEvent ? (
              <div>
                <label htmlFor="admin-seats" className="block text-[11px] font-semibold text-[#5C5B57]">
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
                  className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
                />
              </div>
            ) : (
              <div className="flex flex-col justify-center rounded-xl bg-[#F7F4EF] px-3 py-2 text-[11px] text-[#5C5B57]">
                <span>Live Seats: <strong>{editingEvent.seatsAvailable}</strong></span>
                <span>Metadata rev: v{editingEvent.metadataVersion ?? 1}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#EE4D1E] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#D84014] disabled:opacity-60"
          >
            <PlusCircle className="h-4 w-4" />
            {saving ? 'Saving...' : editingEvent ? 'Save Metadata Changes' : 'Publish New Show'}
          </button>
        </form>

        {/* Manage Live Shows */}
        <div className="space-y-3 lg:col-span-7">
          {events.map((evt) => {
            const { formatted, zoneLabel } = formatEventDateTime(evt.dateTime, evt.venueTimeZone);
            return (
              <div
                key={evt.id}
                className="rounded-2xl border border-[#EAE4DA] bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#156EA6]">
                        {evt.eventCode}
                      </span>
                      <span className="rounded-full bg-[#F7F4EF] px-2 py-0.5 text-[10px] font-semibold text-[#5C5B57]">
                        v{evt.version ?? 1} · meta v{evt.metadataVersion ?? 1}
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-extrabold text-[#171717]">{evt.name}</h3>
                    <p className="text-xs text-[#5C5B57]">
                      {evt.venue} · {formatted} ({zoneLabel})
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-sm font-extrabold text-[#171717]">
                      {formatPrice(evt.ticketPrice)}
                    </p>
                    <p className="text-xs font-bold text-[#2E5B29]">
                      {evt.seatsAvailable} seats left
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE4DA] pt-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      aria-label={`Seats to add for ${evt.eventCode}`}
                      value={seatInputs[evt.id] ?? '50'}
                      onChange={(e) => {
                        delete seatRequestKeysRef.current[evt.id];
                        setSeatInputs({ ...seatInputs, [evt.id]: e.target.value });
                      }}
                      className="w-20 rounded-full border border-[#EAE4DA] bg-[#F7F4EF]/60 px-3 py-1 text-center text-xs font-semibold text-[#171717]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddSeats(evt.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#4E7835] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#3A5E25]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Seats
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(evt)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#EAE4DA] bg-[#F7F4EF] px-3.5 py-1.5 text-xs font-semibold text-[#171717] hover:border-[#171717]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(evt)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#EE4D1E]/40 px-3.5 py-1.5 text-xs font-semibold text-[#B92B07] hover:bg-[#EE4D1E] hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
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
