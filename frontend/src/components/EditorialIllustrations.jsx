import React from 'react';

/**
 * 3D isometric & geometric vector illustrations tailored to each event category.
 */
export function CategoryPosterArt({ category, className = '' }) {
  const key = String(category ?? '').trim().toLowerCase();

  if (key === 'concert') {
    return (
      <svg viewBox="0 0 220 130" fill="none" aria-hidden="true" className={className}>
        {/* Wireframe geometric crystal stage inspired by reference */}
        <polygon points="110,14 176,48 152,112 68,112 44,48" stroke="#FF6E8D" strokeWidth="1.8" opacity="0.85" />
        <polygon points="110,14 146,48 110,112 74,48" stroke="#FF9DB3" strokeWidth="1.4" opacity="0.65" />
        <line x1="44" y1="48" x2="176" y2="48" stroke="#FF6E8D" strokeWidth="1.5" opacity="0.8" />
        <line x1="74" y1="48" x2="152" y2="112" stroke="#FF6E8D" strokeWidth="1.2" opacity="0.5" />
        <line x1="146" y1="48" x2="68" y2="112" stroke="#FF6E8D" strokeWidth="1.2" opacity="0.5" />
        {/* 3D vinyl / stage character centerpiece */}
        <circle cx="110" cy="64" r="24" fill="#44B2F5" />
        <ellipse cx="110" cy="64" rx="24" ry="8" fill="#1D083B" opacity="0.22" />
        <circle cx="102" cy="58" r="4" fill="#FFFFFF" />
        <circle cx="118" cy="58" r="4" fill="#FFFFFF" />
        <circle cx="103" cy="58" r="2" fill="#141413" />
        <circle cx="119" cy="58" r="2" fill="#141413" />
        <path d="M103 71C106 75 114 75 117 71" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        {/* Orbiting crystal shards */}
        <polygon points="34,26 42,32 34,38 26,32" stroke="#FF9DB3" strokeWidth="1.5" className="animate-float-slow" />
        <polygon points="188,82 197,89 188,96 179,89" stroke="#FFE169" strokeWidth="1.5" className="animate-float-reverse" />
      </svg>
    );
  }

  if (key === 'conference') {
    return (
      <svg viewBox="0 0 220 130" fill="none" aria-hidden="true" className={className}>
        {/* 3D isometric stacked blocks + glowing magenta/teal wireframe plane */}
        <path d="M56 76L110 48L164 76L110 104L56 76Z" fill="#0E2422" />
        <path d="M56 76L110 104V120L56 92V76Z" fill="#1A3E3B" />
        <path d="M164 76L110 104V120L164 92V76Z" fill="#2A5B56" />
        {/* Floating translucent beam */}
        <polygon points="78,34 142,20 142,82 78,96" fill="#EC4899" fillOpacity="0.45" stroke="#EC4899" strokeWidth="1.6" />
        <circle cx="110" cy="48" r="14" fill="#FFFFFF" />
        <circle cx="110" cy="48" r="6" fill="#0E2422" />
        <circle cx="168" cy="36" r="5" fill="#FFE169" className="animate-float-slow" />
        <circle cx="48" cy="42" r="4" fill="#EC4899" className="animate-float-reverse" />
      </svg>
    );
  }

  if (key === 'sports') {
    return (
      <svg viewBox="0 0 220 130" fill="none" aria-hidden="true" className={className}>
        {/* 3D stadium orbit rings + golden/coral match ball */}
        <ellipse cx="110" cy="70" rx="76" ry="30" stroke="#211A04" strokeWidth="2.2" strokeDasharray="6 6" />
        <ellipse cx="110" cy="70" rx="54" ry="20" fill="#F59E0B" fillOpacity="0.35" stroke="#211A04" strokeWidth="2" />
        <circle cx="110" cy="54" r="24" fill="#EE4D1E" />
        <path d="M94 40C106 50 106 62 94 70" stroke="#FFE169" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M126 40C114 50 114 62 126 70" stroke="#FFE169" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="164" cy="34" r="7" fill="#2D105A" className="animate-float-slow" />
        <rect x="40" y="30" width="12" height="12" rx="3" transform="rotate(20 40 30)" fill="#211A04" className="animate-float-reverse" />
      </svg>
    );
  }

  // Theatre / default
  return (
    <svg viewBox="0 0 220 130" fill="none" aria-hidden="true" className={className}>
      {/* Stylized 3D layered stage masks & geometric arch */}
      <path d="M52 108C52 60 168 60 168 108" stroke="#270D36" strokeWidth="3" strokeLinecap="round" opacity="0.35" />
      <g className="animate-float-slow">
        <rect x="58" y="30" width="52" height="62" rx="22" transform="rotate(-10 58 30)" fill="#8A3FFC" />
        <circle cx="77" cy="56" r="3.5" fill="#FFFFFF" />
        <circle cx="93" cy="53" r="3.5" fill="#FFFFFF" />
        <path d="M77 71C83 76 92 75 97 68" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <g className="animate-float-reverse">
        <rect x="108" y="34" width="52" height="62" rx="22" transform="rotate(10 108 34)" fill="#270D36" />
        <circle cx="126" cy="58" r="3.5" fill="#FFE169" />
        <circle cx="142" cy="61" r="3.5" fill="#FFE169" />
        <path d="M123 76C129 72 138 73 142 78" stroke="#FFE169" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/**
 * Interactive tilted bento poster mosaic directly inspired by the uploaded reference grid.
 */
export function HeroBentoMosaic({ events = [], onSelectCategory, onQuickBook }) {
  const sample = (cat) =>
    events.find((e) => e.category?.toLowerCase() === cat) ?? null;

  const concert = sample('concert');
  const conf = sample('conference');
  const sports = sample('sports');
  const theatre = sample('theatre');

  return (
    <div className="relative mx-auto grid max-w-2xl grid-cols-12 gap-3.5 p-2 select-none">
      {/* Main Featured Deep Indigo Poster Card */}
      <button
        type="button"
        onClick={() => (concert ? onQuickBook?.(concert) : onSelectCategory?.('concert'))}
        className="group relative col-span-12 overflow-hidden rounded-2xl bg-[#2D105A] p-6 text-left text-white shadow-xl transition duration-300 hover:-translate-y-1 hover:rotate-[-0.6deg] sm:col-span-7"
      >
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
            Live Now
          </span>
          <span className="rounded bg-[#FF6E8D] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1E083D]">
            {concert ? `${concert.seatsAvailable} Left` : 'Concert'}
          </span>
        </div>
        <h3 className="font-display mt-3 text-xl font-bold leading-tight tracking-tight sm:text-2xl">
          {concert ? concert.name : 'Headline Stadium Tours'}
        </h3>
        <p className="mt-1 text-xs text-[#D6C5F4]">
          {concert ? concert.venue : 'Instant atomic ticket lock'}
        </p>
        <div className="mt-2 h-28">
          <CategoryPosterArt category="concert" className="h-full w-full transition-transform duration-300 group-hover:scale-105" />
        </div>
      </button>

      {/* Right Column Stacked Mint + Yellow Tiles */}
      <div className="col-span-12 flex flex-col gap-3.5 sm:col-span-5">
        <button
          type="button"
          onClick={() => (conf ? onQuickBook?.(conf) : onSelectCategory?.('conference'))}
          className="group flex-1 overflow-hidden rounded-2xl bg-[#73EFE0] p-4 text-left text-[#0E2422] shadow-lg transition duration-300 hover:-translate-y-1 hover:rotate-[1deg]"
        >
          <span className="inline-block rounded bg-[#0E2422] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
            Conference
          </span>
          <p className="font-display mt-2 text-base font-bold leading-snug">
            {conf ? conf.name : 'Tech & AI Summits'}
          </p>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[11px] font-bold">
              {conf ? `${conf.seatsAvailable} seats →` : 'Explore →'}
            </span>
            <CategoryPosterArt category="conference" className="h-14 w-24 transition-transform group-hover:scale-110" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => (sports ? onQuickBook?.(sports) : onSelectCategory?.('sports'))}
          className="group flex-1 overflow-hidden rounded-2xl bg-[#FFE169] p-4 text-left text-[#211A04] shadow-lg transition duration-300 hover:-translate-y-1 hover:rotate-[-1deg]"
        >
          <span className="inline-block rounded bg-[#211A04] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FFE169]">
            Sports
          </span>
          <p className="font-display mt-2 text-base font-bold leading-snug">
            {sports ? sports.name : 'T20 Stadium Clash'}
          </p>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[11px] font-bold">
              {sports ? `${sports.seatsAvailable} seats →` : 'Explore →'}
            </span>
            <CategoryPosterArt category="sports" className="h-14 w-24 transition-transform group-hover:scale-110" />
          </div>
        </button>
      </div>

      {/* Bottom Lilac + Coral Strip */}
      <button
        type="button"
        onClick={() => (theatre ? onQuickBook?.(theatre) : onSelectCategory?.('theatre'))}
        className="group col-span-12 flex items-center justify-between gap-4 rounded-2xl bg-[#F2D5FF] px-5 py-3.5 text-left text-[#270D36] shadow-md transition duration-300 hover:-translate-y-0.5 hover:rotate-[0.5deg]"
      >
        <div>
          <span className="inline-block rounded bg-[#270D36] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
            Theatre &amp; Stage
          </span>
          <p className="font-display mt-1 text-base font-bold">
            {theatre ? theatre.name : 'Evening Drama & Live Stage'}
          </p>
        </div>
        <CategoryPosterArt category="theatre" className="h-14 w-28 shrink-0 transition-transform group-hover:scale-110" />
      </button>
    </div>
  );
}
