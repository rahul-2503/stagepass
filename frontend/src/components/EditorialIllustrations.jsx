import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { formatEventDateTime, formatPrice } from '../utils/formatters';
import { getCategoryTheme } from '../utils/posterThemes';

export function AtelierHeroShowcase({ events = [], onQuickBook, onSelectCategory }) {
  const featuredList =
    events.length > 0
      ? events.slice(0, 4)
      : [
          {
            id: 'lookbook-concert',
            name: 'Autumn Philharmonic & Acoustic Premieres',
            category: 'concert',
            venue: 'Palais Stage · Live Synchronization',
            dateTime: '2026-12-25T13:30:00.000Z',
            venueTimeZone: 'Asia/Kolkata',
            ticketPrice: 2499,
            seatsAvailable: 148,
            eventCode: 'ATELIER-01',
            version: 1,
          },
          {
            id: 'lookbook-conference',
            name: 'Architectural Tech & Design Colloquium',
            category: 'conference',
            venue: 'Travertine Pavilion Gallery',
            dateTime: '2027-01-01T04:30:00.000Z',
            venueTimeZone: 'Asia/Kolkata',
            ticketPrice: 1499,
            seatsAvailable: 200,
            eventCode: 'ATELIER-02',
            version: 1,
          },
        ];

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = activeIndex % featuredList.length;
  const activeEvent = featuredList[safeIndex];
  const theme = getCategoryTheme(activeEvent?.category);
  const hasRealEvents = events.length > 0;
  const soldOut = activeEvent.seatsAvailable <= 0;
  const { formatted, zoneLabel } = formatEventDateTime(
    activeEvent.dateTime,
    activeEvent.venueTimeZone
  );

  useEffect(() => {
    if (paused || featuredList.length <= 1) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % featuredList.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [paused, featuredList.length]);

  const handlePrimaryAction = () => {
    if (hasRealEvents && onQuickBook && !soldOut) {
      onQuickBook(activeEvent);
    } else if (onSelectCategory) {
      onSelectCategory(activeEvent.category);
    }
  };

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden bg-[#0D0D0D] text-[#FAF9F6]"
    >
      <div className="atelier-grain pointer-events-none absolute inset-0 z-10 opacity-40" />

      <div className="mx-auto grid max-w-7xl lg:h-[430px] lg:grid-cols-12">
        {/* Left Haute-Couture Typographic Column */}
        <div className="relative z-20 flex flex-col justify-between px-6 py-9 sm:px-10 lg:col-span-5 lg:py-10">
          <div>
            <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-[0.28em] text-[#C5A869]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C5A869] animate-pulse" />
              <span>
                {hasRealEvents
                  ? `Season Spotlight · ${events.length} Live Performances`
                  : 'Maison StagePass · Season 2026–27'}
              </span>
            </div>

            <div className="mt-5">
              <p className="text-[10px] font-medium uppercase tracking-[0.25em] text-[#A8A298]">
                {theme.editionCode} · {activeEvent.eventCode}
              </p>

              <h1 className="font-serif mt-2.5 text-3xl font-normal leading-[1.06] tracking-[-0.015em] text-[#FAF9F6] sm:text-4xl lg:text-[42px]">
                {activeEvent.name}
              </h1>

              <div className="mt-4 space-y-1 border-l border-[#403C36] pl-4 text-xs text-[#D6D0C6]">
                <p className="font-medium text-[#FAF9F6]">{activeEvent.venue}</p>
                <p>{formatted}</p>
                <p className="text-[10px] uppercase tracking-[0.16em] text-[#A8A298]">
                  {zoneLabel}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {/* Live Inventory Readout + Satin Sweep CTA */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-white/15 pt-5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-[#8E887E]">
                  Admission
                </p>
                <p className="font-serif text-2xl font-medium text-[#FAF9F6]">
                  {formatPrice(activeEvent.ticketPrice)}
                </p>
              </div>

              <div className="text-right">
                <p className="text-[10px] uppercase tracking-[0.22em] text-[#8E887E]">
                  Availability
                </p>
                <p className="font-serif text-xl italic text-[#C5A869]">
                  {soldOut ? 'Sold Out' : `${activeEvent.seatsAvailable} seats left`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                disabled={hasRealEvents && soldOut}
                onClick={handlePrimaryAction}
                style={{ '--atelier-fill': '#C5A869' }}
                className="btn-atelier inline-flex items-center gap-3 border border-[#FAF9F6]/60 bg-[#FAF9F6] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#0F0F0F] hover:border-[#C5A869] hover:text-[#0F0F0F] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>{soldOut ? 'Sold Out' : hasRealEvents ? 'Reserve Admission' : 'Explore Collection'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              {featuredList.length > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous featured performance"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + featuredList.length) % featuredList.length)
                    }
                    className="flex h-9 w-9 items-center justify-center border border-white/20 text-[#C7C2B8] transition hover:border-[#FAF9F6] hover:text-[#FAF9F6]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-2 font-serif text-sm tracking-widest text-[#9E9990]">
                    0{safeIndex + 1} / 0{featuredList.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Next featured performance"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % featuredList.length)}
                    className="flex h-9 w-9 items-center justify-center border border-white/20 text-[#C7C2B8] transition hover:border-[#FAF9F6] hover:text-[#FAF9F6]"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Full-Bleed Architectural Photograph */}
        <div className="relative h-[300px] overflow-hidden bg-[#161513] lg:col-span-7 lg:h-full">
          <img
            key={theme.image}
            src={theme.image}
            alt={activeEvent.name}
            className="animate-slow-drift h-full w-full object-cover object-center opacity-90 transition-opacity duration-700"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0D0D0D] via-[#0D0D0D]/20 to-transparent" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D0D0D]/70 via-transparent to-transparent" />

          {/* Interactive Lookbook Chapter Tabs inside bottom-right frame */}
          {featuredList.length > 1 && (
            <div className="absolute bottom-5 right-5 left-5 z-20 flex flex-wrap items-center justify-end gap-2">
              {featuredList.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`border px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.2em] backdrop-blur-md transition ${
                    idx === safeIndex
                      ? 'border-[#FAF9F6] bg-[#FAF9F6] text-[#0F0F0F]'
                      : 'border-white/25 bg-black/40 text-[#E5E0D8] hover:border-white/60'
                  }`}
                >
                  0{idx + 1} · {item.category}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function HeroBentoMosaic(props) {
  return <AtelierHeroShowcase {...props} />;
}
