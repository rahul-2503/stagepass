import React from 'react';
import { ArrowRight, Calendar, Clock, MapPin } from 'lucide-react';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';
import { getCategoryTheme } from '../utils/posterThemes';

export function EventCard({ event, recentlyUpdated, onBook }) {
  const soldOut = event.seatsAvailable <= 0;
  const started = hasEventStarted(event.dateTime);
  const disabled = soldOut || started || event.status === 'archived';
  const { formatted, zoneLabel } = formatEventDateTime(event.dateTime, event.venueTimeZone);
  const theme = getCategoryTheme(event.category);
  const capacityRatio = Math.min(100, Math.max(6, Math.round((event.seatsAvailable / 200) * 100)));

  return (
    <article
      data-testid={`event-card-${event.id}`}
      className="animate-editorial-reveal group flex h-full flex-col justify-between border border-[#E4DFD6] bg-white transition-colors duration-500 hover:border-[#0F0F0F]/45"
    >
      <div>
        {/* Lookbook Architectural Photograph Container */}
        <div className="relative aspect-[4/3.6] overflow-hidden bg-[#141413]">
          <img
            src={theme.image}
            alt={event.name}
            className="h-full w-full object-cover object-center transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.05]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />

          {/* Top Left Archive Code & Version */}
          <div className="absolute left-3.5 top-3.5 flex items-center gap-1.5">
            <span className="bg-[#FAF9F6]/95 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.2em] text-[#0F0F0F] backdrop-blur-sm">
              {event.eventCode}
            </span>
            <span className="bg-[#0F0F0F]/80 px-2 py-1 text-[10px] font-medium tracking-[0.16em] text-[#E4DFD6] backdrop-blur-sm">
              v{event.version ?? 1}
            </span>
          </div>

          {/* Live Sync Flash Indicator */}
          {recentlyUpdated && (
            <span className="animate-live-flash absolute right-3.5 top-3.5 border border-[#C5A869]/70 bg-[#0F0F0F]/90 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.22em] text-[#C5A869] backdrop-blur-sm">
              Live Updated
            </span>
          )}

          {/* Sliding Silk Whisper on Hover */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-full border-t border-white/15 bg-[#0F0F0F]/80 px-4 py-2.5 backdrop-blur-md transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0">
            <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-[#E4DFD6]">
              {disabled
                ? started
                  ? 'Performance Concluded'
                  : 'All Admissions Claimed'
                : `${theme.editionCode} · Live Atomic Booking`}
            </p>
          </div>
        </div>

        {/* Minimalist Gallery Typography */}
        <div className="p-6 pb-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.26em] text-[#8E887E]">
            {event.category}
          </p>

          <h3 className="font-serif mt-2 text-[26px] font-normal leading-[1.15] tracking-[-0.01em] text-[#0F0F0F]">
            {event.name}
          </h3>

          <div className="mt-4 space-y-1.5 text-xs text-[#5E5B55]">
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8E887E]" />
              <span>{event.venue}</span>
            </p>
            <p className="flex items-start gap-2">
              <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8E887E]" />
              <span>{formatted}</span>
            </p>
            <p className="flex items-center gap-2 text-[11px] text-[#8E887E]">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Venue time: {zoneLabel}</span>
            </p>
            {event.sourceUrl && (
              <p className="pt-0.5 text-[10px] font-medium uppercase tracking-[0.18em]">
                <a
                  href={event.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#8E6F36] underline underline-offset-4 hover:text-[#0F0F0F]"
                >
                  Official Listing ↗
                </a>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Hairline Price, Seat Gauge & Satin Action */}
      <div className="px-6 pb-6 pt-2">
        <div className="border-t border-[#E4DFD6] pt-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[9px] font-medium uppercase tracking-[0.24em] text-[#8E887E]">
                Ticket Price
              </p>
              <p className="font-serif mt-0.5 text-2xl font-medium text-[#0F0F0F]">
                {formatPrice(event.ticketPrice)}
              </p>
            </div>

            <div className="text-right">
              <p className="text-[9px] font-medium uppercase tracking-[0.24em] text-[#8E887E]">
                Seats Left
              </p>
              <p
                data-testid={`seats-count-${event.id}`}
                className={`font-serif mt-0.5 text-xl font-medium ${
                  soldOut ? 'italic text-[#7A1F28]' : 'text-[#0F0F0F]'
                } ${recentlyUpdated ? 'animate-live-flash px-1' : ''}`}
              >
                {soldOut ? 'Sold Out' : event.seatsAvailable}
              </p>
            </div>
          </div>

          <div className="mt-3 h-[2px] w-full bg-[#ECE7DE]">
            <div
              className={`h-full transition-all duration-500 ${
                soldOut ? 'bg-[#7A1F28]' : 'bg-[#0F0F0F]'
              }`}
              style={{ width: `${soldOut ? 0 : capacityRatio}%` }}
            />
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onBook(event)}
            style={{ '--atelier-fill': '#0F0F0F' }}
            className={`btn-atelier mt-5 inline-flex w-full items-center justify-center gap-2.5 border px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.24em] transition ${
              disabled
                ? 'cursor-not-allowed border-[#E4DFD6] bg-[#F5F2EC] text-[#9E9990]'
                : 'border-[#0F0F0F] bg-transparent text-[#0F0F0F] hover:text-[#FAF9F6]'
            }`}
          >
            <span>{started ? 'Event Started' : soldOut ? 'Sold Out' : 'Book Tickets'}</span>
            {!disabled && (
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
