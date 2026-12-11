import React, { useRef, useState } from 'react';
import { Edit3, Plus, PlusCircle, RefreshCw, Trash2 } from 'lucide-react';
import { ApiError, api } from '../services/api';
import { formatEventDateTime, formatPrice } from '../utils/formatters';
import { getCategoryTheme } from '../utils/posterThemes';
import { CategoryPosterArt } from './EditorialIllustrations';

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
    <section className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Bold Deep Indigo Organizer Banner with Live 3D Art */}
      <div className="flex flex-col items-center justify-between gap-6 overflow-hidden rounded-3xl bg-[#2D105A] px-8 py-6 text-white shadow-xl md:flex-row">
        <div className="max-w-lg">
          <span className="inline-block rounded bg-[#FF6E8D] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#1D083B]">
            Admin Studio
          </span>
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight">
            StagePass Organizer Studio
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#D6C5F4] sm:text-sm">
            Create vibrant shows, update titles or prices without overwriting live bookings, add
            seats with retry safety, and archive sold shows cleanly.
          </p>
        </div>
        <CategoryPosterArt category={form.category} className="h-32 w-56 shrink-0" />
      </div>

      {feedback && (
        <p role="status" className="rounded-2xl bg-[#73EFE0] px-4 py-3 text-xs font-bold text-[#0E2422]">
          {feedback}
        </p>
      )}
      {formError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#EE4D1E]/15 px-4 py-3 text-xs font-bold text-[#B92B07]"
        >
          <span>{formError}</span>
          {conflictEvent && (
            <button
              type="button"
              onClick={() => void reloadConflictSnapshot()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#EE4D1E]"
            >
              <RefreshCw className="h-3 w-3" />
              Reload Latest Details
            </button>
          )}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Create / Edit Form + Live Poster Preview */}
        <div className="space-y-4 lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="rounded-3xl border border-[#DED9CE] bg-white p-6 shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-[#DED9CE] pb-3">
              <h2 className="font-display text-xl font-bold text-[#141413]">
                {editingEvent ? `Edit ${editingEvent.eventCode}` : 'Create New Show'}
              </h2>
              {editingEvent && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-bold text-[#EE4D1E] hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="admin-code" className="block text-[11px] font-bold text-[#5C5B57]">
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
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs text-[#141413] focus:outline-none ${
                    codeError
                      ? 'border-[#EE4D1E] bg-[#EE4D1E]/5'
                      : 'border-[#DED9CE] bg-[#F4F1EA]/60 focus:border-[#2D105A] focus:bg-white'
                  }`}
                />
                {codeError && (
                  <p id="admin-code-error" role="alert" className="mt-1 text-[11px] font-bold text-[#B92B07]">
                    {codeError}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="admin-category" className="block text-[11px] font-bold text-[#5C5B57]">
                  Category
                </label>
                <select
                  id="admin-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                >
                  <option value="concert">Concert</option>
                  <option value="conference">Conference</option>
                  <option value="sports">Sports</option>
                  <option value="theatre">Theatre</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="admin-name" className="block text-[11px] font-bold text-[#5C5B57]">
                  Event Name
                </label>
                <input
                  id="admin-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Symphony Under the Stars"
                  className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="admin-venue" className="block text-[11px] font-bold text-[#5C5B57]">
                  Venue
                </label>
                <input
                  id="admin-venue"
                  required
                  value={form.venue}
                  onChange={(e) => setForm({ ...form, venue: e.target.value })}
                  placeholder="Jio World Garden, Mumbai"
                  className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="admin-datetime" className="block text-[11px] font-bold text-[#5C5B57]">
                  Date &amp; Time
                </label>
                <input
                  id="admin-datetime"
                  type="datetime-local"
                  required
                  value={form.dateTime}
                  onChange={(e) => setForm({ ...form, dateTime: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="admin-tz" className="block text-[11px] font-bold text-[#5C5B57]">
                  Venue Time Zone
                </label>
                <select
                  id="admin-tz"
                  value={form.venueTimeZone}
                  onChange={(e) => setForm({ ...form, venueTimeZone: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                  <option value="Europe/London">Europe/London (UK)</option>
                </select>
              </div>

              <div>
                <label htmlFor="admin-price" className="block text-[11px] font-bold text-[#5C5B57]">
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
                  className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                />
              </div>

              {!editingEvent ? (
                <div>
                  <label htmlFor="admin-seats" className="block text-[11px] font-bold text-[#5C5B57]">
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
                    className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                  />
                </div>
              ) : (
                <div className="flex flex-col justify-center rounded-xl bg-[#F4F1EA] px-3 py-2 text-[11px] text-[#5C5B57]">
                  <span>Live Seats: <strong>{editingEvent.seatsAvailable}</strong></span>
                  <span>Metadata rev: v{editingEvent.metadataVersion ?? 1}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2D105A] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#EE4D1E] disabled:opacity-60"
            >
              <PlusCircle className="h-4 w-4" />
              {saving ? 'Saving...' : editingEvent ? 'Save Metadata Changes' : 'Publish New Show'}
            </button>
          </form>

          {/* Live Poster Preview Tile */}
          <div className={`rounded-3xl p-5 shadow-md transition-colors ${previewTheme.bg} ${previewTheme.text}`}>
            <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${previewTheme.accentTag}`}>
              Live Poster Preview · {form.category}
            </span>
            <p className="font-display mt-2 text-lg font-bold">
              {form.name || 'Your New Event Title'}
            </p>
            <p className={`text-xs ${previewTheme.subtext}`}>
              {form.venue || 'Venue & City'} · {form.ticketPrice ? formatPrice(form.ticketPrice) : '₹0'}
            </p>
          </div>
        </div>

        {/* Manage Live Shows */}
        <div className="space-y-3.5 lg:col-span-7">
          {events.map((evt) => {
            const { formatted, zoneLabel } = formatEventDateTime(evt.dateTime, evt.venueTimeZone);
            const t = getCategoryTheme(evt.category);
            return (
              <div
                key={evt.id}
                className="rounded-3xl border border-[#DED9CE] bg-white p-5 shadow-sm transition hover:shadow-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${t.bg} ${t.text}`}>
                        {evt.category}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-[#2D105A]">
                        {evt.eventCode}
                      </span>
                      <span className="rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-semibold text-[#5C5B57]">
                        v{evt.version ?? 1} · meta v{evt.metadataVersion ?? 1}
                      </span>
                    </div>
                    <h3 className="font-display mt-1.5 text-lg font-bold text-[#141413]">{evt.name}</h3>
                    <p className="text-xs text-[#5C5B57]">
                      {evt.venue} · {formatted} ({zoneLabel})
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-display text-lg font-bold text-[#141413]">
                      {formatPrice(evt.ticketPrice)}
                    </p>
                    <p className="text-xs font-extrabold text-[#0E2422]">
                      {evt.seatsAvailable} seats left
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#DED9CE] pt-3">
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
                      className="w-16 rounded-full border border-[#DED9CE] bg-[#F4F1EA]/70 px-3 py-1 text-center text-xs font-bold text-[#141413]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddSeats(evt.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#73EFE0] px-3.5 py-1.5 text-xs font-bold text-[#0E2422] transition hover:bg-[#5ce0d0]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Seats
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(evt)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#DED9CE] bg-[#F4F1EA] px-3.5 py-1.5 text-xs font-bold text-[#141413] hover:border-[#141413]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(evt)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#EE4D1E]/10 px-3.5 py-1.5 text-xs font-bold text-[#B92B07] hover:bg-[#EE4D1E] hover:text-white"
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
