import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, MapPin, RefreshCw, Ticket, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';
import { TiltPosterCard } from './TiltPosterCard';

export function MyBookingsView({ token, onBookingCancelled }) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getMyBookings(token);
      setBookings(res.bookings ?? []);
    } catch (err) {
      setError(err.message || 'Unable to load your bookings');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleCancel = async (booking) => {
    if (cancellingId === booking.id) return;
    setCancellingId(booking.id);
    setFeedback('');
    setError('');
    try {
      const res = await api.cancelBooking(token, booking.id);
      setBookings((prev) =>
        prev.map((item) => (item.id === booking.id ? res.booking : item))
      );
      setFeedback(`Cancelled ${booking.tickets} ticket(s) for ${booking.eventName}.`);
      onBookingCancelled?.();
    } catch (err) {
      setError(err.message || 'Unable to cancel booking');
      await loadBookings();
    } finally {
      setCancellingId('');
    }
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#2D105A] px-7 py-6 text-white shadow-lg">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF6E8D]">
            Personal Receipts
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold tracking-tight">
            My Bookings
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadBookings()}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#1D083B] transition hover:bg-[#FFE169]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedback && (
        <p role="status" className="mt-4 rounded-2xl bg-[#73EFE0] px-4 py-3 text-xs font-bold text-[#0E2422]">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-2xl bg-[#EE4D1E]/15 px-4 py-3 text-xs font-bold text-[#B92B07]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-6 grid gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-3xl border border-[#DED9CE] bg-white" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-[#DED9CE] bg-white p-12 text-center shadow-sm">
          <Ticket className="mx-auto h-9 w-9 text-[#2D105A]" />
          <h2 className="font-display mt-3 text-xl font-bold text-[#141413]">No bookings yet</h2>
          <p className="mt-1 text-xs text-[#5C5B57]">
            Explore upcoming shows and confirm tickets to collect your interactive receipts here.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {bookings.map((booking) => {
            const started = hasEventStarted(booking.eventDateTime);
            const canCancel = booking.status === 'confirmed' && !started;
            const { formatted, zoneLabel } = formatEventDateTime(
              booking.eventDateTime,
              booking.venueTimeZone
            );

            return (
              <TiltPosterCard key={booking.id} intensity={4} className="rounded-3xl">
                <article
                  className={`flex flex-col justify-between gap-4 rounded-3xl border p-6 shadow-sm sm:flex-row sm:items-center ${
                    booking.status === 'confirmed'
                      ? 'border-[#DED9CE] bg-white'
                      : 'border-[#DED9CE] bg-[#F4F1EA]/70'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          booking.status === 'confirmed'
                            ? 'bg-[#73EFE0] text-[#0E2422]'
                            : 'bg-[#DED9CE] text-[#5C5B57]'
                        }`}
                      >
                        {booking.status}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-[#5C5B57]">
                        {booking.eventCode} · #{booking.id.slice(0, 8)}
                      </span>
                    </div>

                    <h3 className="font-display text-xl font-bold text-[#141413]">
                      {booking.eventName}
                    </h3>

                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5C5B57]">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#EE4D1E]" />
                        {booking.eventVenue}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[#2D105A]" />
                        {formatted} ({zoneLabel})
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 border-t border-dashed border-[#DED9CE] pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                    <div>
                      <p className="text-[11px] font-semibold text-[#5C5B57]">
                        {booking.tickets} ticket(s) × {formatPrice(booking.unitPrice)}
                      </p>
                      <p className="font-display text-2xl font-bold text-[#141413]">
                        {formatPrice(booking.totalPrice)}
                      </p>
                    </div>

                    {canCancel && (
                      <button
                        type="button"
                        disabled={cancellingId === booking.id}
                        onClick={() => void handleCancel(booking)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FFE169] px-4 py-2 text-xs font-bold text-[#211A04] transition hover:bg-[#EE4D1E] hover:text-white disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {cancellingId === booking.id ? 'Cancelling...' : 'Cancel Booking'}
                      </button>
                    )}
                  </div>
                </article>
              </TiltPosterCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
