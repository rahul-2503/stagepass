import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import { ApiError, api } from '../services/api';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';
import { getCategoryTheme } from '../utils/posterThemes';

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
  initialConfirmedBooking = null,
  onClose,
  onBookingConfirmed,
  onStartGatewayPayment,
  onConflictSnapshot,
  onRefreshEvent,
  onGoToBookings,
}) {
  const [rawTickets, setRawTickets] = useState(String(initialTickets));
  const [quotedPrice, setQuotedPrice] = useState(event.ticketPrice);
  const [quotedRevision, setQuotedRevision] = useState(event.scheduleRevision ?? 1);
  const [checkoutMode, setCheckoutMode] = useState(
    onStartGatewayPayment ? 'gateway' : 'express'
  );
  const [phase, setPhase] = useState(initialConfirmedBooking ? 'confirmed' : 'idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [quoteBanner, setQuoteBanner] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState(initialConfirmedBooking);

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

  const validateBeforeSubmit = () => {
    if (!isWholePositive) {
      setErrorMsg('Tickets must be a whole number of at least 1.');
      return false;
    }
    if (started) {
      setErrorMsg('Cannot book tickets for a past or already started event.');
      return false;
    }
    if (soldOut) {
      setErrorMsg('This event has sold out.');
      return false;
    }
    if (parsedNum > event.seatsAvailable) {
      setErrorMsg(
        event.seatsAvailable === 1
          ? 'Only 1 ticket is left'
          : `Only ${event.seatsAvailable} tickets are available`
      );
      return false;
    }
    return true;
  };

  const handleConflictError = (err) => {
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
  };

  const submitGatewayHold = async () => {
    if (inFlightRef.current || !validateBeforeSubmit()) return;

    inFlightRef.current = true;
    setPhase('checking');
    setErrorMsg('');

    try {
      const res = await api.createHold(token, event.id, {
        tickets: parsedNum,
        expectedPrice: quotedPrice,
        expectedScheduleRevision: quotedRevision,
      });
      onStartGatewayPayment?.(res.hold);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        handleConflictError(err);
      } else {
        setPhase('idle');
        setErrorMsg(err.message || 'Could not reserve hold for payment');
      }
    } finally {
      inFlightRef.current = false;
    }
  };

  const submitBooking = async () => {
    if (inFlightRef.current || !validateBeforeSubmit()) return;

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
        handleConflictError(err);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F0F0F]/70 p-4 backdrop-blur-sm"
    >
      <div className="animate-folio-enter relative w-full max-w-3xl overflow-hidden border border-[#E4DFD6] bg-[#FAF9F6] shadow-2xl">
        <button
          type="button"
          aria-label="Close booking dialog"
          onClick={onClose}
          className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center border border-[#E4DFD6] bg-[#FAF9F6] text-[#5E5B55] transition hover:border-[#0F0F0F] hover:text-[#0F0F0F]"
        >
          <X className="h-4 w-4" />
        </button>

        {phase === 'confirmed' && confirmedBooking ? (
          <div className="p-8 sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4DFD6] pb-6 pr-10">
              <div className="flex items-start gap-3.5">
                <CheckCircle2 className="mt-1 h-6 w-6 shrink-0 text-[#B89B5E]" />
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.26em] text-[#B89B5E]">
                    Booking Confirmed
                  </p>
                  <h2 id="booking-modal-title" className="font-serif mt-1 text-3xl font-normal text-[#0F0F0F]">
                    You&apos;re going to {confirmedBooking.eventName}
                  </h2>
                </div>
              </div>

              <span className="border border-[#0F0F0F] bg-[#F2EFE9] px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#0F0F0F]">
                Confirmed
              </span>
            </div>

            <div className="mt-6 bg-[#0F0F0F] p-7 text-[#FAF9F6]">
              <div className="grid gap-6 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.22em] text-[#9E9990]">
                    Booking ID
                  </p>
                  <p className="mt-1.5 font-mono text-xs font-medium break-all text-[#FAF9F6]">
                    {confirmedBooking.id}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.22em] text-[#9E9990]">
                    Tickets
                  </p>
                  <p className="font-serif mt-1 text-2xl font-normal text-[#FAF9F6]">
                    {confirmedBooking.tickets}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.22em] text-[#9E9990]">
                    Locked Total Paid
                  </p>
                  <p className="font-serif mt-1 text-2xl font-normal text-[#C5A869]">
                    {formatPrice(confirmedBooking.totalPrice)}
                  </p>
                </div>
              </div>

              {confirmedBooking.paymentMethod && (
                <p className="mt-4 border-t border-white/15 pt-3 text-[11px] uppercase tracking-[0.18em] text-[#C7C2B8]">
                  Settled via {confirmedBooking.paymentMethod.toUpperCase()} ·{' '}
                  {confirmedBooking.paymentRef}
                </p>
              )}
            </div>

            <div className="mt-7 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="border border-[#D6D0C6] bg-white px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0F0F0F] transition hover:border-[#0F0F0F]"
              >
                Keep Browsing
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToBookings?.();
                }}
                style={{ '--atelier-fill': '#B89B5E' }}
                className="btn-atelier bg-[#0F0F0F] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#FAF9F6] hover:text-[#0F0F0F]"
              >
                View My Bookings
              </button>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-12">
            {/* Left Dark Lookbook Photography Card & Live Seat Ledger */}
            <div className="relative flex flex-col justify-between overflow-hidden bg-[#0F0F0F] p-7 text-[#FAF9F6] md:col-span-5">
              <img
                src={theme.image}
                alt={event.name}
                className="absolute inset-0 h-full w-full object-cover object-center opacity-45"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/60 to-black/75" />

              <div className="relative z-10">
                <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-[#C5A869]">
                  {event.eventCode} · {theme.editionCode}
                </p>
                <h2 id="booking-modal-title" className="font-serif mt-2.5 text-2xl font-normal leading-snug text-[#FAF9F6]">
                  {event.name}
                </h2>
                <p className="mt-2 text-xs text-[#D6D0C6]">{event.venue}</p>
                <p className="mt-1 text-[11px] text-[#9E9990]">
                  {formatted} · {zoneLabel}
                </p>
              </div>

              <div className="relative z-10 mt-8 border border-white/15 bg-black/55 p-4 backdrop-blur-md">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[10px] uppercase tracking-[0.18em] text-[#9E9990]">
                    Live Seats Left
                  </span>
                  <span
                    data-testid="modal-seats-left"
                    className={`font-serif text-base font-medium ${
                      soldOut ? 'italic text-[#F29C9C]' : 'text-[#C5A869]'
                    }`}
                  >
                    {soldOut ? 'Sold Out' : event.seatsAvailable}
                  </span>
                </div>
                <div className="my-3 border-t border-white/15" />
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-[#C7C2B8]">
                    {isWholePositive ? parsedNum : 0} × {formatPrice(quotedPrice)}
                  </span>
                  <span className="font-serif text-xl font-normal text-[#FAF9F6]">
                    {formatPrice((isWholePositive ? parsedNum : 0) * quotedPrice)}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Alabaster Interactive Box Office Controls */}
            <div className="bg-[#FAF9F6] p-7 sm:p-9 md:col-span-7">
              <p className="text-[10px] font-medium uppercase tracking-[0.26em] text-[#B89B5E]">
                Private Box Office
              </p>
              <h3 className="font-serif mt-1.5 text-2xl font-normal text-[#0F0F0F]">
                Choose ticket quantity
              </h3>

              {quoteBanner && (
                <div
                  role="alert"
                  className="mt-4 border-l-2 border-[#B89B5E] bg-[#F2EFE9] p-4 text-xs text-[#0F0F0F]"
                >
                  <p className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B89B5E]" />
                    <span>{quoteBanner}</span>
                  </p>
                  <button
                    type="button"
                    onClick={acceptUpdatedQuote}
                    className="mt-3 border border-[#0F0F0F] bg-[#0F0F0F] px-4 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#FAF9F6] hover:bg-transparent hover:text-[#0F0F0F]"
                  >
                    Review & Accept Updated Details ({formatPrice(event.ticketPrice)})
                  </button>
                </div>
              )}

              <div className="mt-5">
                <label
                  htmlFor="booking-ticket-count"
                  className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                >
                  Number of Tickets
                </label>

                <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Decrease tickets"
                    onClick={() =>
                      handleTicketsChange(Math.max(1, (Number.isInteger(parsedNum) ? parsedNum : 1) - 1))
                    }
                    className="flex h-10 w-10 items-center justify-center border border-[#D6D0C6] bg-white text-[#0F0F0F] transition hover:border-[#0F0F0F]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>

                  <input
                    id="booking-ticket-count"
                    type="number"
                    step="any"
                    value={rawTickets}
                    onChange={(e) => handleTicketsChange(e.target.value)}
                    className="h-10 w-20 border border-[#D6D0C6] bg-white px-2 text-center font-serif text-lg font-medium text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                  />

                  <button
                    type="button"
                    aria-label="Increase tickets"
                    onClick={() =>
                      handleTicketsChange((Number.isInteger(parsedNum) ? parsedNum : 0) + 1)
                    }
                    className="flex h-10 w-10 items-center justify-center border border-[#D6D0C6] bg-white text-[#0F0F0F] transition hover:border-[#0F0F0F]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>

                  <div className="ml-auto flex gap-1.5">
                    {[1, 2, 3, 4].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleTicketsChange(q)}
                        className={`h-9 w-9 border text-xs font-medium transition ${
                          parsedNum === q
                            ? 'border-[#0F0F0F] bg-[#0F0F0F] text-[#FAF9F6]'
                            : 'border-[#E4DFD6] bg-white text-[#5E5B55] hover:border-[#0F0F0F] hover:text-[#0F0F0F]'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {onStartGatewayPayment && (
                <div className="mt-5">
                  <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]">
                    Settlement Method
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCheckoutMode('gateway')}
                      className={`flex items-center gap-2 border px-3 py-2.5 text-left text-[11px] font-medium transition ${
                        checkoutMode === 'gateway'
                          ? 'border-[#0F0F0F] bg-[#0F0F0F] text-[#FAF9F6]'
                          : 'border-[#E4DFD6] bg-white text-[#5E5B55] hover:border-[#0F0F0F]'
                      }`}
                    >
                      <CreditCard className="h-3.5 w-3.5 shrink-0 text-[#C5A869]" />
                      <span>UPI / Card Gateway</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCheckoutMode('express')}
                      className={`flex items-center gap-2 border px-3 py-2.5 text-left text-[11px] font-medium transition ${
                        checkoutMode === 'express'
                          ? 'border-[#0F0F0F] bg-[#0F0F0F] text-[#FAF9F6]'
                          : 'border-[#E4DFD6] bg-white text-[#5E5B55] hover:border-[#0F0F0F]'
                      }`}
                    >
                      <Zap className="h-3.5 w-3.5 shrink-0 text-[#C5A869]" />
                      <span>Instant Confirm</span>
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <p
                  role="alert"
                  className="mt-5 border-l-2 border-[#7A1F28] bg-[#7A1F28]/5 px-3.5 py-2.5 text-xs font-medium text-[#7A1F28]"
                >
                  {errorMsg}
                </p>
              )}

              {phase === 'network_uncertain' ? (
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => void verifyRecoveredIntent()}
                    style={{ '--atelier-fill': '#B89B5E' }}
                    className="btn-atelier inline-flex w-full items-center justify-center gap-2 bg-[#0F0F0F] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FAF9F6] hover:text-[#0F0F0F]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Checking your booking — Verify Booking Status
                  </button>
                </div>
              ) : (
                <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4DFD6] pt-5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="border border-[#D6D0C6] px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#5E5B55] transition hover:border-[#0F0F0F] hover:text-[#0F0F0F]"
                  >
                    Cancel
                  </button>

                  {checkoutMode === 'gateway' && onStartGatewayPayment ? (
                    <button
                      type="button"
                      disabled={phase === 'checking' || soldOut || started || Boolean(quoteBanner)}
                      onClick={() => void submitGatewayHold()}
                      style={{ '--atelier-fill': '#B89B5E' }}
                      className="btn-atelier inline-flex items-center gap-2 bg-[#0F0F0F] px-6 py-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#FAF9F6] hover:text-[#0F0F0F] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span>
                        {phase === 'checking'
                          ? 'Hold & Redirecting...'
                          : soldOut
                            ? 'Sold Out'
                            : started
                              ? 'Event Started'
                              : `Proceed to Pay (${formatPrice((isWholePositive ? parsedNum : 0) * quotedPrice)})`}
                      </span>
                      {!soldOut && !started && phase !== 'checking' && (
                        <ArrowRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={phase === 'checking' || soldOut || started || Boolean(quoteBanner)}
                      onClick={() => void submitBooking()}
                      style={{ '--atelier-fill': '#B89B5E' }}
                      className="btn-atelier bg-[#0F0F0F] px-6 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FAF9F6] hover:text-[#0F0F0F] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {phase === 'checking'
                        ? 'Checking seat availability...'
                        : soldOut
                          ? 'Sold Out'
                          : started
                            ? 'Event Started'
                            : `Confirm Booking (${formatPrice((isWholePositive ? parsedNum : 0) * quotedPrice)})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
