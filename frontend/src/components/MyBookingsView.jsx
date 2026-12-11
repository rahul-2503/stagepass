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
    <section className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0D0D0D] px-8 py-8 text-[#FAF9F6]">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.28em] text-[#C5A869]">
            Personal Pass Ledger
          </p>
          <h1 className="font-serif mt-1.5 text-4xl font-normal tracking-[-0.01em]">
            My Bookings
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadBookings()}
          style={{ '--atelier-fill': '#C5A869' }}
          className="btn-atelier inline-flex items-center gap-2 border border-white/30 bg-transparent px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#FAF9F6] hover:border-[#C5A869] hover:text-[#0F0F0F]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedback && (
        <p role="status" className="mt-5 border-l-2 border-[#B89B5E] bg-[#F2EFE9] px-5 py-3.5 text-xs font-medium text-[#0F0F0F]">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-5 border-l-2 border-[#7A1F28] bg-[#7A1F28]/5 px-5 py-3.5 text-xs font-medium text-[#7A1F28]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-6 space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse border border-[#E4DFD6] bg-[#F2EFE9]" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="mt-8 border border-[#E4DFD6] bg-white p-14 text-center">
          <Ticket className="mx-auto h-7 w-7 text-[#8E887E]" strokeWidth={1.25} />
          <h2 className="font-serif mt-4 text-2xl font-normal text-[#0F0F0F]">
            No bookings recorded
          </h2>
          <p className="mt-1.5 text-xs text-[#7A756D]">
            Select any upcoming performance to issue your synchronized atelier admission receipt.
          </p>
        </div>
      ) : (
        <div className="mt-6 divide-y divide-[#E4DFD6] border border-[#E4DFD6] bg-white">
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
                className={`flex flex-col justify-between gap-5 p-7 transition sm:flex-row sm:items-center ${
                  booking.status === 'confirmed' ? 'bg-white' : 'bg-[#FAF9F6]/80 opacity-85'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3 text-[10px] font-medium uppercase tracking-[0.22em]">
                    <span
                      className={`px-2.5 py-1 ${
                        booking.status === 'confirmed'
                          ? 'bg-[#0F0F0F] text-[#C5A869]'
                          : 'border border-[#D6D0C6] bg-[#F2EFE9] text-[#7A756D]'
                      }`}
                    >
                      {booking.status}
                    </span>
                    <span className="font-mono text-[#7A756D]">
                      {booking.eventCode} · #{booking.id.slice(0, 8)}
                    </span>
                  </div>

                  <h3 className="font-serif text-2xl font-normal text-[#0F0F0F]">
                    {booking.eventName}
                  </h3>

                  <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#5E5B55]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#8E887E]" />
                      {booking.eventVenue}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[#8E887E]" />
                      {formatted} ({zoneLabel})
                    </span>
                    {booking.paymentMethod && (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8E6F36]">
                        Paid · {booking.paymentMethod} ({booking.paymentRef})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 border-t border-[#E4DFD6] pt-4 sm:border-l sm:border-t-0 sm:pl-7 sm:pt-0">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-[#8E887E]">
                      {booking.tickets} ticket(s) × {formatPrice(booking.unitPrice)}
                    </p>
                    <p className="font-serif mt-0.5 text-2xl font-normal text-[#0F0F0F]">
                      {formatPrice(booking.totalPrice)}
                    </p>
                  </div>

                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancellingId === booking.id}
                      onClick={() => void handleCancel(booking)}
                      className="inline-flex items-center gap-1.5 border border-[#7A1F28]/40 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#7A1F28] transition hover:border-[#7A1F28] hover:bg-[#7A1F28] hover:text-[#FAF9F6] disabled:opacity-50"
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
