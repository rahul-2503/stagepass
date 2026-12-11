import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus, RefreshCw, Ticket, X } from 'lucide-react';
import { ApiError, api } from '../services/api';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';
import { getCategoryTheme } from '../utils/posterThemes';
import { CategoryPosterArt } from './EditorialIllustrations';
import { TiltPosterCard } from './TiltPosterCard';

function createRequestKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function BookingModal({
  event,
  token,
  initialTickets = '1',
  initialRequestKey,
  onClose,
  onBookingConfirmed,
  onConflictSnapshot,
  onRefreshEvent,
  onGoToBookings,
}) {
  const [rawTickets, setRawTickets] = useState(String(initialTickets));
  const [quotedPrice, setQuotedPrice] = useState(event.ticketPrice);
  const [quotedRevision, setQuotedRevision] = useState(event.scheduleRevision ?? 1);
  const [phase, setPhase] = useState('idle'); // idle | checking | network_uncertain | confirmed
  const [errorMsg, setErrorMsg] = useState('');
  const [quoteBanner, setQuoteBanner] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  const requestKeyRef = useRef(initialRequestKey || createRequestKey());
  const inFlightRef = useRef(false);

  const parsedNum = Number(rawTickets);
  const isWholePositive =
    rawTickets.trim() !== '' &&
    Number.isFinite(parsedNum) &&
    Number.isInteger(parsedNum) &&
    parsedNum >= 1;

  const { formatted, zoneLabel } = formatEventDateTime(event.dateTime, event.venueTimeZone);
  const started = hasEventStarted(event.dateTime);
  const soldOut = event.seatsAvailable <= 0;
  const theme = getCategoryTheme(event.category);

  const handleTicketsChange = (nextVal) => {
    setRawTickets(String(nextVal));
    setErrorMsg('');
    if (phase === 'network_uncertain') {
      setPhase('idle');
    }
    requestKeyRef.current = createRequestKey();
  };

  const acceptUpdatedQuote = () => {
    setQuotedPrice(event.ticketPrice);
    setQuotedRevision(event.scheduleRevision ?? 1);
    setQuoteBanner('');
    setErrorMsg('');
    requestKeyRef.current = createRequestKey();
  };

  const verifyRecoveredIntent = async () => {
    setPhase('checking');
    setErrorMsg('');
    try {
      const res = await api.getMyBookings(token, requestKeyRef.current);
      const existing = res.bookings?.[0];
      if (existing) {
        setConfirmedBooking(existing);
        setPhase('confirmed');
        onBookingConfirmed?.(existing);
        return;
      }
      await submitBooking();
    } catch (err) {
      if (err instanceof ApiError && err.isNetworkError) {
        setPhase('network_uncertain');
        setErrorMsg('Still waiting to confirm connection. Checking your booking...');
      } else {
        setPhase('idle');
        setErrorMsg(err.message || 'Could not verify booking status');
      }
    }
  };

  useEffect(() => {
    if (phase !== 'network_uncertain') return undefined;
    const onOnline = () => {
      void verifyRecoveredIntent();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  });

  const submitBooking = async () => {
    if (inFlightRef.current) return;

    if (!isWholePositive) {
      setErrorMsg('Tickets must be a whole number of at least 1.');
      return;
    }
    if (started) {
      setErrorMsg('Cannot book tickets for a past or already started event.');
      return;
    }
    if (soldOut) {
      setErrorMsg('This event has sold out.');
      return;
    }
    if (parsedNum > event.seatsAvailable) {
      setErrorMsg(
        event.seatsAvailable === 1
          ? 'Only 1 ticket is left'
          : `Only ${event.seatsAvailable} tickets are available`
      );
      return;
    }

    inFlightRef.current = true;
    setPhase('checking');
    setErrorMsg('');

    try {
      const res = await api.bookTickets(token, event.id, {
        tickets: parsedNum,
        requestKey: requestKeyRef.current,
        expectedPrice: quotedPrice,
        expectedScheduleRevision: quotedRevision,
      });
      setConfirmedBooking(res.booking);
      setPhase('confirmed');
      onBookingConfirmed?.(res.booking);
    } catch (err) {
      if (err instanceof ApiError && err.isNetworkError) {
        setPhase('network_uncertain');
        setErrorMsg(
          'Checking your booking — your connection dropped while confirming. Click verify once online.'
        );
      } else if (err instanceof ApiError && err.status === 409) {
        setPhase('idle');
        if (err.details) {
          onConflictSnapshot?.(event.id, err.details);
        } else {
          void onRefreshEvent?.(event.id);
        }

        if (err.details?.reason === 'PRICE_CHANGED' || err.details?.reason === 'SCHEDULE_CHANGED') {
          setQuoteBanner(err.message);
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setPhase('idle');
        setErrorMsg(err.message || 'Booking could not be completed');
      }
    } finally {
      inFlightRef.current = false;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/60 p-4 backdrop-blur-sm"
    >
      <div className="animate-pop-in relative w-full max-w-2xl overflow-hidden rounded-3xl border border-[#DED9CE] bg-white shadow-2xl">
        <button
          type="button"
          aria-label="Close booking dialog"
          onClick={onClose}
          className="absolute right-4 top-4 z-10 rounded-full border border-[#DED9CE] bg-white p-2 text-[#5C5B57] transition hover:text-[#141413]"
        >
          <X className="h-4 w-4" />
        </button>

        {phase === 'confirmed' && confirmedBooking ? (
          <div className="p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#73EFE0] text-[#0E2422]">
                  <CheckCircle2 className="h-6 w-6" />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#0E2422]">
                    Booking Confirmed
                  </p>
                  <h2 id="booking-modal-title" className="font-display text-2xl font-bold text-[#141413]">
                    You&apos;re going to {confirmedBooking.eventName}
                  </h2>
                </div>
              </div>

              <span className="animate-stamp rounded-xl border-2 border-[#0E2422] bg-[#FFE169] px-3.5 py-1 text-xs font-extrabold uppercase tracking-widest text-[#211A04]">
                Confirmed
              </span>
            </div>

            <div className={`mt-6 rounded-2xl p-6 ${theme.bg} ${theme.text}`}>
              <div className="grid gap-4 text-xs sm:grid-cols-3">
                <div>
                  <p className={`font-semibold ${theme.subtext}`}>Booking ID</p>
                  <p className="mt-1 font-mono font-bold break-all">
                    {confirmedBooking.id}
                  </p>
                </div>
                <div>
                  <p className={`font-semibold ${theme.subtext}`}>Tickets</p>
                  <p className="font-display mt-1 text-xl font-bold">
                    {confirmedBooking.tickets}
                  </p>
                </div>
                <div>
                  <p className={`font-semibold ${theme.subtext}`}>Locked Total Paid</p>
                  <p className="font-display mt-1 text-xl font-bold">
                    {formatPrice(confirmedBooking.totalPrice)}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#DED9CE] bg-white px-5 py-2.5 text-xs font-bold text-[#141413] hover:border-[#141413]"
              >
                Keep Browsing
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToBookings?.();
                }}
                className="rounded-full bg-[#2D105A] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#EE4D1E]"
              >
                View My Bookings
              </button>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-12">
            {/* Left Interactive 3D Poster Ticket Stub */}
            <div className={`flex flex-col justify-between p-6 md:col-span-5 ${theme.bg} ${theme.text}`}>
              <div>
                <span className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${theme.accentTag}`}>
                  <Ticket className="h-3.5 w-3.5" />
                  {event.eventCode}
                </span>
                <h2 id="booking-modal-title" className="font-display mt-3 text-xl font-bold leading-snug">
                  {event.name}
                </h2>
                <p className={`mt-1.5 text-xs ${theme.subtext}`}>{event.venue}</p>
                <p className={`mt-1 text-[11px] ${theme.subtext}`}>
                  {formatted} · {zoneLabel}
                </p>
              </div>

              <div className="my-3 flex h-24 items-center justify-center">
                <CategoryPosterArt category={event.category} className="h-full w-auto" />
              </div>

              <TiltPosterCard intensity={6} className="rounded-2xl bg-white p-4 text-[#141413] shadow-lg">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#5C5B57]">Live Seats Left</span>
                  <span
                    data-testid="modal-seats-left"
                    className={`font-display text-sm font-bold ${soldOut ? 'text-[#B92B07]' : 'text-[#0E2422]'}`}
                  >
                    {soldOut ? 'Sold Out' : event.seatsAvailable}
                  </span>
                </div>
                <div className="my-2.5 border-t border-dashed border-[#DED9CE]" />
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#5C5B57]">
                    {isWholePositive ? parsedNum : 0} × {formatPrice(quotedPrice)}
                  </span>
                  <span className="font-display text-lg font-bold text-[#141413]">
                    {formatPrice((isWholePositive ? parsedNum : 0) * quotedPrice)}
                  </span>
                </div>
              </TiltPosterCard>
            </div>

            {/* Right Interactive Checkout Controls */}
            <div className="bg-white p-6 md:col-span-7">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#EE4D1E]">
                Interactive Checkout
              </p>
              <h3 className="font-display mt-1 text-xl font-bold text-[#141413]">
                Choose ticket quantity
              </h3>

              {quoteBanner && (
                <div
                  role="alert"
                  className="mt-4 rounded-2xl bg-[#FFE169] p-3.5 text-xs text-[#211A04]"
                >
                  <p className="flex items-start gap-2 font-bold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EE4D1E]" />
                    <span>{quoteBanner}</span>
                  </p>
                  <button
                    type="button"
                    onClick={acceptUpdatedQuote}
                    className="mt-2.5 rounded-full bg-[#141413] px-4 py-1.5 text-[11px] font-bold text-white hover:bg-[#EE4D1E]"
                  >
                    Review & Accept Updated Details ({formatPrice(event.ticketPrice)})
                  </button>
                </div>
              )}

              <div className="mt-5">
                <label
                  htmlFor="booking-ticket-count"
                  className="block text-xs font-bold text-[#5C5B57]"
                >
                  Number of Tickets
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease tickets"
                    onClick={() =>
                      handleTicketsChange(Math.max(1, (Number.isInteger(parsedNum) ? parsedNum : 1) - 1))
                    }
                    className="rounded-xl border border-[#DED9CE] bg-[#F4F1EA] p-2.5 text-[#141413] transition hover:border-[#141413]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    id="booking-ticket-count"
                    type="number"
                    step="any"
                    value={rawTickets}
                    onChange={(e) => handleTicketsChange(e.target.value)}
                    className="w-20 rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-center text-sm font-extrabold text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Increase tickets"
                    onClick={() =>
                      handleTicketsChange((Number.isInteger(parsedNum) ? parsedNum : 0) + 1)
                    }
                    className="rounded-xl border border-[#DED9CE] bg-[#F4F1EA] p-2.5 text-[#141413] transition hover:border-[#141413]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>

                  {/* Quick-select tactile quantity chips */}
                  <div className="ml-auto flex gap-1.5">
                    {[1, 2, 3, 4].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleTicketsChange(q)}
                        className={`h-8 w-8 rounded-full text-xs font-bold transition ${
                          parsedNum === q
                            ? 'bg-[#2D105A] text-white'
                            : 'bg-[#F4F1EA] text-[#141413] hover:bg-[#73EFE0]'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl bg-[#EE4D1E]/10 px-3.5 py-2.5 text-xs font-bold text-[#B92B07]"
                >
                  {errorMsg}
                </p>
              )}

              {phase === 'network_uncertain' ? (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => void verifyRecoveredIntent()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2D105A] px-5 py-3 text-xs font-bold text-white hover:bg-[#EE4D1E]"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Checking your booking — Verify Booking Status
                  </button>
                </div>
              ) : (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full border border-[#DED9CE] px-5 py-2.5 text-xs font-bold text-[#5C5B57] hover:border-[#141413] hover:text-[#141413]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={phase === 'checking' || soldOut || started || Boolean(quoteBanner)}
                    onClick={() => void submitBooking()}
                    className="inline-flex items-center gap-2 rounded-full bg-[#2D105A] px-6 py-2.5 text-xs font-bold text-white transition hover:bg-[#EE4D1E] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {phase === 'checking'
                      ? 'Checking seat availability...'
                      : soldOut
                        ? 'Sold Out'
                        : started
                          ? 'Event Started'
                          : `Confirm Booking (${formatPrice((isWholePositive ? parsedNum : 0) * quotedPrice)})`}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
