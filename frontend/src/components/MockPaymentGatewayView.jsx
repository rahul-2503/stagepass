import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { ApiError, api } from '../services/api';
import { formatEventDateTime, formatPrice } from '../utils/formatters';

function formatCountdown(ms) {
  if (ms <= 0) return '00:00';
  const totalSec = Math.ceil(ms / 1000);
  const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const sec = String(totalSec % 60).padStart(2, '0');
  return `${min}:${sec}`;
}

function buildQrMatrix(seedStr) {
  const size = 11;
  const cells = [];
  let acc = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    acc ^= seedStr.charCodeAt(i);
    acc = Math.imul(acc, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const isCorner =
        (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
      const isCornerBorder =
        (r < 4 && c < 4) || (r < 4 && c >= size - 4) || (r >= size - 4 && c < 4);
      if (isCorner) {
        cells.push({ r, c, on: !(r === 1 && c === 1) && !(r === 1 && c === size - 2) && !(r === size - 2 && c === 1) });
      } else if (isCornerBorder) {
        cells.push({ r, c, on: false });
      } else {
        acc ^= (r * 31 + c * 17) & 0xff;
        acc = Math.imul(acc, 16777619);
        cells.push({ r, c, on: (acc & 1) === 1 });
      }
    }
  }
  return cells;
}

function formatCardDigits(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export function MockPaymentGatewayView({
  token,
  holdId,
  initialHold = null,
  onPaymentConfirmed,
  onCancelledReturn,
}) {
  const [hold, setHold] = useState(initialHold);
  const [loadingHold, setLoadingHold] = useState(!initialHold);
  const [method, setMethod] = useState('upi');
  const [upiId, setUpiId] = useState('rahul@okicici');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('12/29');
  const [cardCvv, setCardCvv] = useState('842');
  const [cardName, setCardName] = useState('Rahul Sharma');
  const [bankName, setBankName] = useState('HDFC Bank');

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [gatewayAlert, setGatewayAlert] = useState(null);

  useEffect(() => {
    window.scrollTo?.(0, 0);
    let active = true;
    const load = async () => {
      try {
        const res = await api.getHold(token, holdId);
        if (active && res?.hold) setHold(res.hold);
      } catch (err) {
        if (active) {
          setGatewayAlert({
            tone: 'error',
            title: 'Checkout session unavailable',
            message: err.message || 'Could not load payment hold',
          });
        }
      } finally {
        if (active) setLoadingHold(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [holdId, token]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const qrCells = useMemo(() => buildQrMatrix(`${holdId}:${hold?.totalAmount ?? 0}`), [holdId, hold?.totalAmount]);

  if (loadingHold) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-16 text-center">
        <p className="text-[10px] font-medium uppercase tracking-[0.26em] text-[#8E887E]">
          Connecting to StagePass Pay
        </p>
        <h1 className="font-serif mt-3 text-3xl text-[#0F0F0F]">
          Preparing Encrypted Checkout Session...
        </h1>
      </div>
    );
  }

  if (!hold) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16">
        <div className="border border-[#7A1F28]/30 bg-white p-8">
          <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-[#7A1F28]">
            Payment Session Unavailable
          </p>
          <h1 className="font-serif mt-2 text-3xl text-[#0F0F0F]">
            {gatewayAlert?.message || 'Unable to inspect this payment session.'}
          </h1>
          <button
            type="button"
            onClick={onCancelledReturn}
            className="mt-6 inline-flex items-center gap-2 border border-[#0F0F0F] bg-[#0F0F0F] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FAF9F6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Box Office
          </button>
        </div>
      </div>
    );
  }

  const remainingMs = Math.max(0, new Date(hold.expiresAt).getTime() - nowMs);
  const expiredLocal = remainingMs <= 0 || hold.status === 'expired';
  const { formatted, zoneLabel } = formatEventDateTime(hold.eventDateTime, hold.venueTimeZone);

  const deriveInstrumentLabel = () => {
    if (method === 'upi') return upiId.trim() || 'buyer@okicici';
    if (method === 'card') {
      const digits = cardNumber.replace(/\D/g, '');
      return `Visa •••• ${digits.slice(-4) || '4242'}`;
    }
    return bankName;
  };

  const handleSettle = async (outcome) => {
    setSubmitting(true);
    setGatewayAlert(null);
    const instrumentLabel = deriveInstrumentLabel();
    const gatewayEventId = `gw_${hold.id}_${method}_${outcome}_${Date.now()}`;

    try {
      const res = await api.completeGatewayPayment(token, {
        holdId: hold.id,
        method,
        instrumentLabel,
        outcome,
        gatewayEventId,
      });

      if (res.settlement?.status === 'confirmed' && res.settlement?.booking) {
        onPaymentConfirmed(res.settlement.booking);
        return;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.details === undefined) {
        setGatewayAlert({
          tone: 'refund',
          title: 'Hold Expired Before Payment Captured',
          message:
            err.message ||
            'Booking unsuccessful. Hold expired before payment settled; automatic refund has been queued.',
        });
      } else {
        setGatewayAlert({
          tone: err instanceof ApiError && err.status === 409 ? 'refund' : 'error',
          title:
            err instanceof ApiError && err.status === 409
              ? 'Hold Expired — Refund Obligation Recorded'
              : 'Payment Declined at Gateway',
          message: err.message || 'Payment could not be completed. Reserved seats were released.',
        });
      }
      // Refresh hold state cleanly
      try {
        const latest = await api.getHold(token, hold.id);
        if (latest?.hold) setHold(latest.hold);
      } catch {
        // ignore
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReleaseAndReturn = async () => {
    setSubmitting(true);
    try {
      if (hold.status === 'active') {
        await api.releaseHold(token, hold.id);
      }
    } catch {
      // Safe if already released/expired
    } finally {
      setSubmitting(false);
      onCancelledReturn();
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      {/* Redirected Gateway Security Masthead */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border border-[#E4DFD6] bg-[#0D0D0D] px-6 py-4 text-[#FAF9F6]">
        <div className="flex items-center gap-3">
          <Lock className="h-4 w-4 text-[#C5A869]" />
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.26em] text-[#C5A869]">
              StagePass Pay · Mock Payment Gateway Redirect
            </p>
            <p className="text-xs text-[#D6D0C6]">
              Hosted URL <span className="font-mono text-[#FAF9F6]">/pay/{hold.id.slice(0, 8)}</span> ·
              Encrypted Sandbox Settlement
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 border border-white/20 px-3.5 py-1.5 text-[11px] font-medium tracking-[0.16em]">
            <Clock className="h-3.5 w-3.5 text-[#C5A869]" />
            <span>
              {expiredLocal ? 'HOLD EXPIRED' : `HOLD ${formatCountdown(remainingMs)}`}
            </span>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleReleaseAndReturn()}
            className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D6D0C6] underline underline-offset-4 hover:text-[#FAF9F6]"
          >
            Cancel &amp; Release Seats
          </button>
        </div>
      </div>

      <div className="grid border border-[#E4DFD6] bg-white lg:grid-cols-12">
        {/* Left: Locked Order Escrow Summary */}
        <aside className="flex flex-col justify-between bg-[#0F0F0F] p-8 text-[#FAF9F6] lg:col-span-5">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-[#C5A869]">
              Escrow Hold Summary · {hold.eventCode}
            </p>
            <h1 className="font-serif mt-3 text-3xl font-normal leading-tight text-[#FAF9F6]">
              {hold.eventName}
            </h1>
            <p className="mt-2.5 text-xs text-[#C7C2B8]">{hold.eventVenue}</p>
            <p className="mt-1 text-[11px] text-[#9E9990]">
              {formatted} · {zoneLabel}
            </p>

            <div className="mt-8 space-y-3 border-t border-white/15 pt-6 text-xs">
              <div className="flex justify-between">
                <span className="text-[#9E9990]">Held Admissions</span>
                <span className="font-medium text-[#FAF9F6]">{hold.tickets} ticket(s)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9E9990]">Unit Admission</span>
                <span className="font-medium text-[#FAF9F6]">{formatPrice(hold.unitPrice)}</span>
              </div>
              <div className="flex justify-between border-t border-white/15 pt-3">
                <span className="text-[10px] uppercase tracking-[0.22em] text-[#C5A869]">
                  Total Payable
                </span>
                <span className="font-serif text-3xl font-normal text-[#FAF9F6]">
                  {formatPrice(hold.totalAmount)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-8 border border-white/15 bg-white/5 p-4 text-[11px] leading-relaxed text-[#C7C2B8]">
            <p className="flex items-center gap-2 font-medium text-[#C5A869]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Temporary Hold Active ({hold.status.toUpperCase()})
            </p>
            <p className="mt-1.5">
              These tickets are temporarily locked for 5 minutes. Abandoning checkout releases the
              inventory automatically after expiry so no seats remain stranded.
            </p>
          </div>
        </aside>

        {/* Right: UPI / Card / NetBanking Instrument Terminal */}
        <div className="bg-[#FAF9F6] p-8 sm:p-10 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-6 border-b border-[#E4DFD6] pb-3.5">
            <button
              type="button"
              data-active={method === 'upi'}
              onClick={() => setMethod('upi')}
              className={`nav-atelier inline-flex items-center gap-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] ${
                method === 'upi' ? 'text-[#0F0F0F]' : 'text-[#8E887E] hover:text-[#0F0F0F]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              UPI / QR Code
            </button>

            <button
              type="button"
              data-active={method === 'card'}
              onClick={() => setMethod('card')}
              className={`nav-atelier inline-flex items-center gap-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] ${
                method === 'card' ? 'text-[#0F0F0F]' : 'text-[#8E887E] hover:text-[#0F0F0F]'
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              Credit / Debit Card
            </button>

            <button
              type="button"
              data-active={method === 'netbanking'}
              onClick={() => setMethod('netbanking')}
              className={`nav-atelier inline-flex items-center gap-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] ${
                method === 'netbanking' ? 'text-[#0F0F0F]' : 'text-[#8E887E] hover:text-[#0F0F0F]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              NetBanking
            </button>
          </div>

          {method === 'upi' && (
            <div className="mt-7 grid gap-6 sm:grid-cols-12 sm:items-center">
              <div className="flex flex-col items-center border border-[#E4DFD6] bg-white p-5 sm:col-span-5">
                <svg
                  viewBox="0 0 11 11"
                  className="h-32 w-32 text-[#0F0F0F]"
                  shapeRendering="crispEdges"
                  aria-label="Mock UPI QR Code"
                >
                  {qrCells.map((cell) =>
                    cell.on ? (
                      <rect
                        key={`${cell.r}-${cell.c}`}
                        x={cell.c}
                        y={cell.r}
                        width={1}
                        height={1}
                        fill="currentColor"
                      />
                    ) : null
                  )}
                </svg>
                <p className="mt-3 text-[9px] font-medium uppercase tracking-[0.2em] text-[#8E887E]">
                  Scan with GPay · PhonePe · BHIM
                </p>
              </div>

              <div className="space-y-4 sm:col-span-7">
                <div>
                  <label
                    htmlFor="gw-upi-id"
                    className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                  >
                    Enter UPI ID / VPA
                  </label>
                  <input
                    id="gw-upi-id"
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="rahul@okicici"
                    className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2.5 text-sm text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                  />
                </div>

                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#8E887E]">
                    Quick Test VPAs
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {['rahul@okicici', 'meera@ybl', 'studio@okhdfcbank'].map((vpa) => (
                      <button
                        key={vpa}
                        type="button"
                        onClick={() => setUpiId(vpa)}
                        className={`border px-3 py-1 text-[11px] transition ${
                          upiId === vpa
                            ? 'border-[#0F0F0F] bg-[#0F0F0F] text-[#FAF9F6]'
                            : 'border-[#D6D0C6] bg-white text-[#5E5B55] hover:border-[#0F0F0F]'
                        }`}
                      >
                        {vpa}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {method === 'card' && (
            <div className="mt-7 space-y-6">
              {/* Live Luxury Metal Card Preview */}
              <div className="border border-[#2A2824] bg-[#0F0F0F] p-6 text-[#FAF9F6]">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.26em] text-[#C5A869]">
                  <span>StagePass Atelier Card</span>
                  <span>VISA INFINITE</span>
                </div>
                <p className="mt-6 font-mono text-lg tracking-[0.22em] text-[#FAF9F6]">
                  {cardNumber || '•••• •••• •••• ••••'}
                </p>
                <div className="mt-5 flex justify-between text-[11px] uppercase tracking-[0.2em] text-[#C7C2B8]">
                  <span>{cardName || 'CARDHOLDER'}</span>
                  <span>EXP {cardExpiry || 'MM/YY'}</span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="gw-card-number"
                    className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                  >
                    Card Number
                  </label>
                  <input
                    id="gw-card-number"
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardDigits(e.target.value))}
                    placeholder="4242 4242 4242 4242"
                    className="mt-1 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 font-mono text-sm text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="gw-card-expiry"
                    className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                  >
                    Expiry (MM/YY)
                  </label>
                  <input
                    id="gw-card-expiry"
                    type="text"
                    maxLength={5}
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    className="mt-1 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-sm text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="gw-card-cvv"
                    className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                  >
                    Security Code (CVV)
                  </label>
                  <input
                    id="gw-card-cvv"
                    type="password"
                    maxLength={4}
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value)}
                    className="mt-1 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-sm text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="gw-card-name"
                    className="block text-[10px] font-medium uppercase tracking-[0.2em] text-[#7A756D]"
                  >
                    Cardholder Name
                  </label>
                  <input
                    id="gw-card-name"
                    type="text"
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    className="mt-1 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2 text-sm text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {method === 'netbanking' && (
            <div className="mt-7 grid grid-cols-2 gap-3">
              {['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank'].map((bank) => (
                <button
                  key={bank}
                  type="button"
                  onClick={() => setBankName(bank)}
                  className={`border p-4 text-left text-xs font-medium transition ${
                    bankName === bank
                      ? 'border-[#0F0F0F] bg-[#0F0F0F] text-[#FAF9F6]'
                      : 'border-[#E4DFD6] bg-white text-[#0F0F0F] hover:border-[#0F0F0F]'
                  }`}
                >
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#8E887E]">
                    Corporate / Retail
                  </p>
                  <p className="mt-1 font-serif text-base">{bank}</p>
                </button>
              ))}
            </div>
          )}

          {gatewayAlert && (
            <div
              role="alert"
              className="mt-6 border-l-2 border-[#7A1F28] bg-[#7A1F28]/5 p-4 text-xs text-[#7A1F28]"
            >
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {gatewayAlert.title}
              </p>
              <p className="mt-1">{gatewayAlert.message}</p>
            </div>
          )}

          {/* Primary Payment Capture & Sandbox Simulator Controls */}
          <div className="mt-8 space-y-3 border-t border-[#E4DFD6] pt-6">
            <button
              type="button"
              disabled={submitting || hold.status === 'released' || hold.status === 'refund_pending'}
              onClick={() => void handleSettle('captured')}
              style={{ '--atelier-fill': '#B89B5E' }}
              className="btn-atelier inline-flex w-full items-center justify-center gap-3 bg-[#0F0F0F] px-6 py-4 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#FAF9F6] hover:text-[#0F0F0F] disabled:opacity-45"
            >
              <span>
                {submitting
                  ? 'Authorizing Payment...'
                  : `Pay ${formatPrice(hold.totalAmount)} via ${method.toUpperCase()}`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSettle('failed')}
                className="border border-[#7A1F28]/35 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7A1F28] transition hover:border-[#7A1F28] hover:bg-[#7A1F28] hover:text-[#FAF9F6]"
              >
                Simulate Bank Decline
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleReleaseAndReturn()}
                className="border border-[#D6D0C6] bg-white px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#5E5B55] transition hover:border-[#0F0F0F] hover:text-[#0F0F0F]"
              >
                Return to StagePass
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
