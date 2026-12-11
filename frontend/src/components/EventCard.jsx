import React from 'react';
import { ArrowRight, Calendar, Clock, MapPin } from 'lucide-react';
import { formatEventDateTime, formatPrice, hasEventStarted } from '../utils/formatters';

export function EventCard({ event, recentlyUpdated, onBook }) {
  const soldOut = event.seatsAvailable <= 0;
  const started = hasEventStarted(event.dateTime);
  const disabled = soldOut || started || event.status === 'archived';
  const { formatted, zoneLabel } = formatEventDateTime(event.dateTime, event.venueTimeZone);

  return (
    <article
      data-testid={`event-card-${event.id}`}
      className="animate-card-reveal group flex flex-col justify-between rounded-2xl border border-[#EAE4DA] bg-white p-6 transition duration-200 hover:-translate-y-0.5 hover:border-[#1E88C7]/50 hover:shadow-md"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-[#1E88C7]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#156EA6]">
            {event.category}
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[#5C5B57]">
              {event.eventCode}
            </span>
            <span className="rounded bg-[#F7F4EF] px-1.5 py-0.5 font-mono text-[10px] text-[#5C5B57]">
              v{event.version ?? 1}
            </span>
          </div>
        </div>

        <h3 className="mt-4 text-lg font-extrabold tracking-tight text-[#171717]">
          {event.name}
        </h3>

        <div className="mt-3 space-y-2 text-xs text-[#5C5B57]">
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EE4D1E]" />
            <span>{event.venue}</span>
          </p>
          <p className="flex items-start gap-2">
            <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E88C7]" />
            <span>{formatted}</span>
          </p>
          <p className="flex items-center gap-2 text-[11px]">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#4E7835]" />
            <span>Venue time: {zoneLabel}</span>
          </p>
        </div>
      </div>

      <div className="mt-6 border-t border-[#EAE4DA] pt-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5B57]">
              Ticket Price
            </p>
            <p className="text-xl font-extrabold text-[#171717]">
              {formatPrice(event.ticketPrice)}
            </p>
          </div>

          <div
            className={`rounded-xl px-3 py-1.5 text-right transition ${
              recentlyUpdated ? 'animate-live-flash ring-1 ring-[#EE4D1E]/40' : ''
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5B57]">
              Seats Left
            </p>
            <p
              data-testid={`seats-count-${event.id}`}
              className={`text-base font-extrabold ${
                soldOut
                  ? 'text-[#B92B07]'
                  : event.seatsAvailable <= 10
                    ? 'text-[#EE4D1E]'
                    : 'text-[#2E5B29]'
              }`}
            >
              {soldOut ? 'Sold Out' : event.seatsAvailable}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onBook(event)}
          className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition ${
            disabled
              ? 'cursor-not-allowed border border-[#EAE4DA] bg-[#F7F4EF] text-[#5C5B57]'
              : 'bg-[#EE4D1E] text-white hover:bg-[#D84014]'
          }`}
        >
          {started ? 'Event Started' : soldOut ? 'Sold Out' : 'Book Tickets'}
          {!disabled && (
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          )}
        </button>
      </div>
    </article>
  );
}
