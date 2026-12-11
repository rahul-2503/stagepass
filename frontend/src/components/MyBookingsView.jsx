import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, MapPin, RefreshCw, Ticket, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';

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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE4DA] pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#EE4D1E]">
            Personal Receipts
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#171717]">
            My Bookings
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadBookings()}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE4DA] bg-white px-4 py-2 text-xs font-semibold text-[#171717] hover:border-[#171717]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedback && (
        <p role="status" className="mt-4 rounded-xl bg-[#4E7835]/15 px-4 py-3 text-xs font-semibold text-[#2E5B29]">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-[#EE4D1E]/10 px-4 py-3 text-xs font-semibold text-[#B92B07]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-6 grid gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl border border-[#EAE4DA] bg-white" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#EAE4DA] bg-white p-10 text-center">
          <Ticket className="mx-auto h-8 w-8 text-[#5C5B57]" />
          <h2 className="mt-3 text-lg font-bold text-[#171717]">No bookings yet</h2>
          <p className="mt-1 text-xs text-[#5C5B57]">
            Explore upcoming shows and confirm tickets to see your receipts here.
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
              <article
                key={booking.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EAE4DA] bg-white p-6 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                        booking.status === 'confirmed'
                          ? 'bg-[#4E7835]/15 text-[#2E5B29]'
                          : 'bg-[#F7F4EF] text-[#5C5B57]'
                      }`}
                    >
                      {booking.status}
                    </span>
                    <span className="font-mono text-[11px] text-[#5C5B57]">
                      {booking.eventCode} · #{booking.id.slice(0, 8)}
                    </span>
                  </div>

                  <h3 className="text-lg font-extrabold text-[#171717]">{booking.eventName}</h3>

                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5C5B57]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#EE4D1E]" />
                      {booking.eventVenue}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[#1E88C7]" />
                      {formatted} ({zoneLabel})
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5 border-t border-[#EAE4DA] pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                  <div>
                    <p className="text-[11px] font-semibold text-[#5C5B57]">
                      {booking.tickets} ticket(s) × {formatPrice(booking.unitPrice)}
                    </p>
                    <p className="text-xl font-extrabold text-[#171717]">
                      {formatPrice(booking.totalPrice)}
                    </p>
                  </div>

                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancellingId === booking.id}
                      onClick={() => void handleCancel(booking)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EE4D1E] px-4 py-2 text-xs font-bold text-[#EE4D1E] transition hover:bg-[#EE4D1E] hover:text-white disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {cancellingId === booking.id ? 'Cancelling...' : 'Cancel Booking'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
