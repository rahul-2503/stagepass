import React from 'react';
import { ArrowRight, Calendar, Clock, MapPin } from 'lucide-react';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';
import { getCategoryTheme } from '../utils/posterThemes';
import { CategoryPosterArt } from './EditorialIllustrations';
import { TiltPosterCard } from './TiltPosterCard';

export function EventCard({ event, recentlyUpdated, onBook }) {
  const soldOut = event.seatsAvailable <= 0;
  const started = hasEventStarted(event.dateTime);
  const disabled = soldOut || started || event.status === 'archived';
  const { formatted, zoneLabel } = formatEventDateTime(event.dateTime, event.venueTimeZone);
  const theme = getCategoryTheme(event.category);
  const capacityRatio = Math.min(100, Math.max(8, Math.round((event.seatsAvailable / 200) * 100)));

  return (
    <TiltPosterCard intensity={8} className="rounded-3xl">
      <article
        data-testid={`event-card-${event.id}`}
        className={`animate-pop-in group flex h-full flex-col justify-between overflow-hidden rounded-3xl p-6 shadow-md transition-shadow duration-300 hover:shadow-2xl ${theme.bg} ${theme.text}`}
      >
        <div>
          {/* Top Tag Chips matching reference style */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`rounded px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${theme.accentTag}`}>
                {event.category}
              </span>
              <span className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${theme.tagBg}`}>
                {event.eventCode}
              </span>
              <span className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${theme.tagBg}`}>
                v{event.version ?? 1}
              </span>
            </div>

            {recentlyUpdated && (
              <span className="animate-live-flash rounded-full bg-white px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#EE4D1E]">
                Live Updated
              </span>
            )}
          </div>

          {/* Giant Punchy Editorial Display Title */}
          <h3 className="font-display mt-4 text-2xl font-bold leading-[1.12] tracking-tight">
            {event.name}
          </h3>

          <div className={`mt-3 space-y-1.5 text-xs ${theme.subtext}`}>
            <p className="flex items-start gap-2 font-medium">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-85" />
              <span>{event.venue}</span>
            </p>
            <p className="flex items-start gap-2 font-medium">
              <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-85" />
              <span>{formatted}</span>
            </p>
            <p className="flex items-center gap-2 text-[11px] opacity-90">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Venue time: {zoneLabel}</span>
            </p>
          </div>

          {/* 3D Isometric Artwork Centerpiece */}
          <div className="tilt-pop my-4 flex h-32 items-center justify-center">
            <CategoryPosterArt
              category={event.category}
              className="h-full w-auto transition-transform duration-300 group-hover:scale-110"
            />
          </div>
        </div>

        {/* Bottom Price, Live Seat Bar, and Tactile CTA */}
        <div className={`border-t pt-4 ${theme.divider}`}>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className={`text-[10px] font-bold uppercase tracking-widest ${theme.subtext}`}>
                Ticket Price
              </p>
              <p className="font-display text-2xl font-bold">
                {formatPrice(event.ticketPrice)}
              </p>
            </div>

            <div className="text-right">
              <p className={`text-[10px] font-bold uppercase tracking-widest ${theme.subtext}`}>
                Seats Left
              </p>
              <p
                data-testid={`seats-count-${event.id}`}
                className={`font-display text-xl font-bold ${
                  recentlyUpdated ? 'animate-live-flash rounded-lg px-1.5' : ''
                }`}
              >
                {soldOut ? 'Sold Out' : event.seatsAvailable}
              </p>
            </div>
          </div>

          {/* Live Availability Bar */}
          <div className={`mt-2.5 h-1.5 w-full overflow-hidden rounded-full ${theme.meterBg}`}>
            <div
              className={`h-full rounded-full transition-all duration-500 ${theme.meterFill}`}
              style={{ width: `${soldOut ? 0 : capacityRatio}%` }}
            />
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onBook(event)}
            className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold tracking-wide transition ${
              disabled ? theme.btnDisabled : theme.btn
            }`}
          >
            {started ? 'Event Started' : soldOut ? 'Sold Out' : 'Book Tickets'}
            {!disabled && (
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            )}
          </button>
        </div>
      </article>
    </TiltPosterCard>
  );
}
