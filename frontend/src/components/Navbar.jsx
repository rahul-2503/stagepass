import React from 'react';

export function Navbar({ user, activeTab, onNavigate, onLogout, streamState }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E4DFD6] bg-[#FAF9F6]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
        {/* Left: Atelier Hairline Navigation */}
        {user ? (
          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              data-active={activeTab === 'events'}
              onClick={() => onNavigate('events')}
              className={`nav-atelier pb-1 text-[11px] font-medium uppercase tracking-[0.22em] transition ${
                activeTab === 'events'
                  ? 'text-[#0F0F0F]'
                  : 'text-[#6B6760] hover:text-[#0F0F0F]'
              }`}
            >
              Upcoming Shows
            </button>

            <button
              type="button"
              data-active={activeTab === 'bookings'}
              onClick={() => onNavigate('bookings')}
              className={`nav-atelier pb-1 text-[11px] font-medium uppercase tracking-[0.22em] transition ${
                activeTab === 'bookings'
                  ? 'text-[#0F0F0F]'
                  : 'text-[#6B6760] hover:text-[#0F0F0F]'
              }`}
            >
              My Bookings
            </button>

            {user.role === 'admin' && (
              <button
                type="button"
                data-active={activeTab === 'admin'}
                onClick={() => onNavigate('admin')}
                className={`nav-atelier pb-1 text-[11px] font-medium uppercase tracking-[0.22em] transition ${
                  activeTab === 'admin'
                    ? 'text-[#0F0F0F]'
                    : 'text-[#6B6760] hover:text-[#0F0F0F]'
                }`}
              >
                Admin Studio
              </button>
            )}
          </nav>
        ) : (
          <span className="hidden text-[10px] font-medium uppercase tracking-[0.26em] text-[#7A756D] sm:inline-block">
            Synchronized Private Box Office
          </span>
        )}

        {/* Center Monogram & Haute-Couture Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('events')}
          className="group text-center focus:outline-none"
        >
          <span className="font-serif block text-2xl font-medium uppercase tracking-[0.34em] text-[#0F0F0F] transition group-hover:tracking-[0.38em] sm:text-[26px]">
            STAGEPASS
          </span>
          <span className="block text-[9px] font-medium uppercase tracking-[0.36em] text-[#8E887E]">
            Maison Box Office
          </span>
        </button>

        {/* Right: Live Sync Status & Sign Out */}
        {user ? (
          <div className="flex flex-wrap items-center gap-5">
            <span
              title="Real-time availability stream status"
              className="hidden items-center gap-2 text-[10px] font-medium uppercase tracking-[0.22em] text-[#4E4B46] md:inline-flex"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  streamState === 'live' ? 'bg-[#B89B5E] animate-pulse' : 'bg-[#8B6F2C]'
                }`}
              />
              {streamState === 'live' ? 'Live' : 'Syncing'}
            </span>

            <div className="hidden border-l border-[#E4DFD6] pl-4 text-right sm:block">
              <p className="font-serif text-sm font-medium leading-none text-[#0F0F0F]">
                {user.name || user.email}
              </p>
              <p className="mt-1 text-[9px] font-medium uppercase tracking-[0.24em] text-[#8E887E]">
                {user.role}
              </p>
            </div>

            <button
              type="button"
              onClick={onLogout}
              style={{ '--atelier-fill': '#0F0F0F' }}
              className="btn-atelier border border-[#0F0F0F]/30 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#0F0F0F] hover:border-[#0F0F0F] hover:text-[#FAF9F6]"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <span className="border border-[#E4DFD6] px-4 py-1.5 text-[10px] font-medium uppercase tracking-[0.26em] text-[#4E4B46]">
            Season 2026 · 2027
          </span>
        )}
      </div>
    </header>
  );
}
