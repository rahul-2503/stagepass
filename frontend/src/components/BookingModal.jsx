import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus, RefreshCw, Ticket, X } from 'lucide-react';
import { ApiError, api } from '../services/api';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';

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

  // One stable requestKey per purchase intent; regenerated when user alters quantity or starts fresh.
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
      // Not saved yet: safe to retry with the same requestKey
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/50 p-4 backdrop-blur-sm"
    >
      <div className="animate-card-reveal relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#EAE4DA] bg-[#F7F4EF] shadow-2xl">
        <button
          type="button"
          aria-label="Close booking dialog"
          onClick={onClose}
          className="absolute right-4 top-4 z-10 rounded-full border border-[#EAE4DA] bg-white p-2 text-[#5C5B57] transition hover:text-[#171717]"
        >
          <X className="h-4 w-4" />
        </button>

        {phase === 'confirmed' && confirmedBooking ? (
          <div className="bg-white p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#4E7835] text-white">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#4E7835]">
                  Booking Confirmed
                </p>
                <h2 id="booking-modal-title" className="text-2xl font-extrabold text-[#171717]">
                  You&apos;re going to {confirmedBooking.eventName}
                </h2>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-[#EAE4DA] bg-[#F7F4EF] p-5">
              <div className="grid gap-4 text-xs sm:grid-cols-3">
                <div>
                  <p className="font-semibold text-[#5C5B57]">Booking ID</p>
                  <p className="mt-1 font-mono font-bold text-[#171717] break-all">
                    {confirmedBooking.id}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#5C5B57]">Tickets</p>
                  <p className="mt-1 text-base font-extrabold text-[#171717]">
                    {confirmedBooking.tickets}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#5C5B57]">Locked Total Paid</p>
                  <p className="mt-1 text-base font-extrabold text-[#2E5B29]">
                    {formatPrice(confirmedBooking.totalPrice)}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#EAE4DA] bg-white px-5 py-2.5 text-xs font-bold text-[#171717] hover:border-[#171717]"
              >
                Keep Browsing
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToBookings?.();
                }}
                className="rounded-full bg-[#EE4D1E] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#D84014]"
              >
                View My Bookings
              </button>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-12">
            {/* Left Live Perforated Ticket Stub Preview */}
            <div className="flex flex-col justify-between bg-[#1E88C7] p-6 text-white md:col-span-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
                  <Ticket className="h-3.5 w-3.5" />
                  {event.eventCode}
                </span>
                <h2 id="booking-modal-title" className="mt-4 text-xl font-extrabold leading-snug">
                  {event.name}
                </h2>
                <p className="mt-2 text-xs text-white/90">{event.venue}</p>
                <p className="mt-1 text-xs text-white/80">
                  {formatted} · {zoneLabel}
                </p>
              </div>

              <div className="mt-6 rounded-xl bg-white p-4 text-[#171717] shadow-md">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#5C5B57]">Live Seats Left</span>
                  <span
                    data-testid="modal-seats-left"
                    className={`font-extrabold ${soldOut ? 'text-[#B92B07]' : 'text-[#2E5B29]'}`}
                  >
                    {soldOut ? 'Sold Out' : event.seatsAvailable}
                  </span>
                </div>
                <div className="my-3 border-t border-dashed border-[#EAE4DA]" />
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#5C5B57]">
                    {isWholePositive ? parsedNum : 0} × {formatPrice(quotedPrice)}
                  </span>
                  <span className="text-lg font-extrabold text-[#171717]">
                    {formatPrice((isWholePositive ? parsedNum : 0) * quotedPrice)}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Interactive Checkout Form */}
            <div className="bg-white p-6 md:col-span-7">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#EE4D1E]">
                Checkout Reservation
              </p>
              <h3 className="mt-1 text-lg font-extrabold text-[#171717]">
                Choose ticket quantity
              </h3>

              {quoteBanner && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                >
                  <p className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EE4D1E]" />
                    <span>{quoteBanner}</span>
                  </p>
                  <button
                    type="button"
                    onClick={acceptUpdatedQuote}
                    className="mt-2 rounded-full bg-[#171717] px-3.5 py-1 text-[11px] font-bold text-white hover:bg-[#EE4D1E]"
                  >
                    Review & Accept Updated Details ({formatPrice(event.ticketPrice)})
                  </button>
                </div>
              )}

              <div className="mt-5">
                <label
                  htmlFor="booking-ticket-count"
                  className="block text-xs font-semibold text-[#5C5B57]"
                >
                  Number of Tickets
                </label>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease tickets"
                    onClick={() =>
                      handleTicketsChange(Math.max(1, (Number.isInteger(parsedNum) ? parsedNum : 1) - 1))
                    }
                    className="rounded-xl border border-[#EAE4DA] bg-[#F7F4EF] p-2.5 text-[#171717] hover:border-[#171717]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    id="booking-ticket-count"
                    type="number"
                    step="any"
                    value={rawTickets}
                    onChange={(e) => handleTicketsChange(e.target.value)}
                    className="w-24 rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/60 px-3 py-2 text-center text-sm font-bold text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Increase tickets"
                    onClick={() =>
                      handleTicketsChange((Number.isInteger(parsedNum) ? parsedNum : 0) + 1)
                    }
                    className="rounded-xl border border-[#EAE4DA] bg-[#F7F4EF] p-2.5 text-[#171717] hover:border-[#171717]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl bg-[#EE4D1E]/10 px-3.5 py-2.5 text-xs font-semibold text-[#B92B07]"
                >
                  {errorMsg}
                </p>
              )}

              {phase === 'network_uncertain' ? (
                <div className="mt-5 space-y-2">
                  <button
                    type="button"
                    onClick={() => void verifyRecoveredIntent()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1E88C7] px-5 py-3 text-xs font-bold text-white hover:bg-[#156EA6]"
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
                    className="rounded-full border border-[#EAE4DA] px-5 py-2.5 text-xs font-bold text-[#5C5B57] hover:border-[#171717] hover:text-[#171717]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={phase === 'checking' || soldOut || started || Boolean(quoteBanner)}
                    onClick={() => void submitBooking()}
                    className="inline-flex items-center gap-2 rounded-full bg-[#EE4D1E] px-6 py-2.5 text-xs font-bold text-white transition hover:bg-[#D84014] disabled:cursor-not-allowed disabled:opacity-60"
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
