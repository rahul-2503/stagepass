import React from 'react';

/**
 * Botanical hanging vine matching the clean flat-vector editorial illustration style.
 */
export function HangingFoliage({ className = '', flip = false }) {
  return (
    <svg
      viewBox="0 0 180 220"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${flip ? '-scale-x-100' : ''} ${className}`}
    >
      <path
        d="M84 0C82 48 64 98 44 162"
        stroke="#1B2A19"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M72 42C45 36 24 44 14 66C38 72 62 64 72 42Z"
        fill="#4E7835"
      />
      <path
        d="M72 42C52 50 32 58 14 66C38 72 62 64 72 42Z"
        fill="#2E5425"
        opacity="0.55"
      />
      <path
        d="M78 72C108 62 134 74 146 102C116 106 90 96 78 72Z"
        fill="#669342"
      />
      <path
        d="M58 104C28 96 10 112 6 140C32 142 54 128 58 104Z"
        fill="#3A632C"
      />
      <path
        d="M52 136C80 128 108 142 118 168C90 172 66 160 52 136Z"
        fill="#82A84A"
      />
      <path
        d="M42 164C22 178 18 200 32 216C52 204 56 184 42 164Z"
        fill="#4E7835"
      />
    </svg>
  );
}

/**
 * Multi-layer editorial venue pavilion illustration with parallax & floating live pills.
 */
export function HeroStageIllustration({ offset = { x: 0, y: 0 }, activeCount = 4 }) {
  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      {/* Subtle layered venue skyline */}
      <svg
        viewBox="0 0 640 420"
        fill="none"
        aria-hidden="true"
        className="h-full w-full transition-transform duration-300 ease-out"
        style={{
          transform: `translate3d(${offset.x * 8}px, ${offset.y * 6}px, 0)`,
        }}
      >
        {/* Warm sunlit clouds */}
        <ellipse cx="470" cy="95" rx="95" ry="30" fill="#FFFFFF" opacity="0.16" />
        <ellipse cx="145" cy="70" rx="75" ry="22" fill="#FFFFFF" opacity="0.14" />

        {/* Architectural amphitheatre / striped marquee tower */}
        <rect x="330" y="130" width="90" height="290" rx="8" fill="#EBF4FA" />
        <path d="M330 165L420 138V175L330 202V165Z" fill="#2A7FB8" opacity="0.32" />
        <path d="M330 230L420 203V240L330 267V230Z" fill="#2A7FB8" opacity="0.32" />
        <path d="M330 295L420 268V305L330 332V295Z" fill="#2A7FB8" opacity="0.32" />

        {/* Terracotta & timber balcony pavilion */}
        <rect x="440" y="180" width="165" height="240" rx="6" fill="#D55733" />
        <rect x="454" y="198" width="136" height="58" rx="4" fill="#FBF8F3" />
        <rect x="454" y="274" width="136" height="58" rx="4" fill="#FBF8F3" />
        <rect x="454" y="350" width="136" height="52" rx="4" fill="#23322D" />

        {/* Stage canopy structure on left */}
        <path d="M25 190L265 152V420H25V190Z" fill="#202C2A" />
        <path d="M18 190L275 148L285 162L24 204L18 190Z" fill="#EE4D1E" />
        <rect x="48" y="218" width="196" height="92" rx="6" fill="#FFFDF9" />
        {/* Stage performers silhouette */}
        <circle cx="108" cy="264" r="11" fill="#1C2725" />
        <path d="M96 310C96 290 120 290 120 310H96Z" fill="#EE4D1E" />
        <circle cx="152" cy="256" r="12" fill="#1C2725" />
        <path d="M138 310C138 286 166 286 166 310H138Z" fill="#1E88C7" />
        <circle cx="198" cy="266" r="10" fill="#1C2725" />
        <path d="M186 310C186 292 210 292 210 310H186Z" fill="#4E7835" />

        {/* Warm spotlights */}
        <polygon points="95,218 122,218 145,310 72,310" fill="#F5B841" opacity="0.18" />
        <polygon points="182,218 210,218 232,310 160,310" fill="#7DC3EA" opacity="0.22" />

        {/* Rounded botanical trees */}
        <circle cx="290" cy="340" r="56" fill="#2E5B29" />
        <circle cx="245" cy="368" r="46" fill="#4E7835" />
        <circle cx="348" cy="376" r="42" fill="#6D9B40" />
        <circle cx="430" cy="360" r="36" fill="#3B682E" />
        <circle cx="595" cy="348" r="48" fill="#2E5B29" />

        {/* Foreground host character checking passes */}
        <g transform="translate(362, 232)">
          <circle cx="34" cy="22" r="16" fill="#E8A986" />
          <path d="M18 18C20 4 48 4 50 20C44 12 24 12 18 18Z" fill="#231F20" />
          <path d="M18 44C18 36 52 36 56 54L64 114H14L18 44Z" fill="#EE4D1E" />
          <rect x="52" y="54" width="22" height="32" rx="4" fill="#171717" />
          <rect x="55" y="58" width="16" height="20" rx="2" fill="#7DC3EA" />
        </g>

        {/* Ground plaza */}
        <rect x="0" y="396" width="640" height="24" fill="#1E2925" opacity="0.18" />
      </svg>

      {/* Floating editorial status badges (inspired by Image 1's "Desk Booked" / "Room Booked" pills) */}
      <div
        className="animate-pill-float absolute left-6 bottom-24 hidden sm:flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#171717] shadow-lg shadow-[#114B6E]/15"
        style={{
          transform: `translate3d(${offset.x * -12}px, ${offset.y * -8}px, 0)`,
        }}
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#4E7835] text-[11px] text-white">
          ✓
        </span>
        <span>Tickets Confirmed · Instant Receipt</span>
      </div>

      <div
        className="animate-pill-float-delay absolute right-8 top-12 hidden sm:flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#171717] shadow-lg shadow-[#114B6E]/15"
        style={{
          transform: `translate3d(${offset.x * 14}px, ${offset.y * -10}px, 0)`,
        }}
      >
        <span className="h-2.5 w-2.5 rounded-full bg-[#EE4D1E] animate-pulse" />
        <span>{activeCount} Live Shows Syncing</span>
      </div>
    </div>
  );
}

/**
 * Warm vermilion-orange organizer illustration inspired by Image 2 ("A more invested team").
 */
export function AdminDeskIllustration() {
  return (
    <svg
      viewBox="0 0 380 240"
      fill="none"
      aria-hidden="true"
      className="h-44 w-auto select-none sm:h-52"
    >
      {/* Botanical leaves */}
      <path d="M12 180C22 128 64 118 86 150C64 176 34 188 12 180Z" fill="#2E5B29" />
      <path d="M312 16C328 52 350 76 374 88C346 102 318 84 304 42L312 16Z" fill="#4E7835" />

      {/* Organizer character */}
      <circle cx="116" cy="72" r="24" fill="#E3A582" />
      <path d="M94 64C96 42 134 40 142 62C126 52 104 54 94 64Z" fill="#4B2B1E" />
      {/* Blue glasses */}
      <rect x="116" y="66" width="18" height="11" rx="3" stroke="#1E88C7" strokeWidth="3" fill="#FFFFFF" fillOpacity="0.4" />
      {/* Crisp white shirt */}
      <path d="M74 198L88 106C92 92 138 92 146 112L174 166L154 198H74Z" fill="#FBF8F3" />
      {/* Arm reaching laptop */}
      <path d="M124 148L186 172L180 186L114 166Z" fill="#E3A582" />
      <rect x="150" y="156" width="10" height="16" rx="2" fill="#222222" />

      {/* Laptop & steaming mug & stacked books */}
      <path d="M174 188L238 188L264 120H254L230 178H174V188Z" fill="#22252A" />
      <rect x="268" y="154" width="24" height="34" rx="3" fill="#171717" />
      {/* Rising steam */}
      <path
        d="M276 146C272 138 282 130 278 122"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.65"
        className="animate-steam"
      />
      <path
        d="M286 148C284 140 292 132 288 124"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.5"
        className="animate-steam"
      />
      {/* Stacked passes/books */}
      <rect x="296" y="164" width="54" height="11" rx="2" fill="#7DC3EA" />
      <rect x="296" y="176" width="54" height="12" rx="2" fill="#D55733" stroke="#171717" strokeWidth="1.5" />
      {/* Desk surface */}
      <rect x="44" y="188" width="320" height="12" rx="3" fill="#1A1B1E" />
    </svg>
  );
}
