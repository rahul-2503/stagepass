import React from 'react';
import { CalendarDays, LogOut, ShieldCheck, Ticket, Wifi, WifiOff } from 'lucide-react';

export function Navbar({ user, activeTab, onNavigate, onLogout, streamState }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#DED9CE] bg-[#F4F1EA]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Bold Editorial Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('events')}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2D105A] text-white shadow-sm transition group-hover:rotate-[-6deg]">
            <Ticket className="h-4 w-4" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-[#141413]">
            STAGE<span className="text-[#EE4D1E]">PASS</span>
          </span>
        </button>

        {user ? (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <nav
              aria-label="Primary navigation"
              className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#DED9CE] bg-white p-1 shadow-sm"
            >
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  activeTab === 'events'
                    ? 'bg-[#2D105A] text-white shadow-sm'
                    : 'text-[#5C5B57] hover:text-[#141413]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5" />
                  Upcoming Shows
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('bookings')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  activeTab === 'bookings'
                    ? 'bg-[#2D105A] text-white shadow-sm'
                    : 'text-[#5C5B57] hover:text-[#141413]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Ticket className="h-3.5 w-3.5" />
                  My Bookings
                </span>
              </button>

              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    activeTab === 'admin'
                      ? 'bg-[#EE4D1E] text-white shadow-sm'
                      : 'text-[#5C5B57] hover:text-[#141413]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin Studio
                  </span>
                </button>
              )}
            </nav>

            <span
              title="Real-time availability stream status"
              className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold md:inline-flex ${
                streamState === 'live'
                  ? 'bg-[#73EFE0] text-[#0E2422]'
                  : 'bg-[#FFE169] text-[#211A04]'
              }`}
            >
              {streamState === 'live' ? (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  Live
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  Syncing
                </>
              )}
            </span>

            <div className="flex items-center gap-2.5 pl-1">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-bold text-[#141413] leading-tight">
                  {user.name || user.email}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C5B57]">
                  {user.role}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#141413]/15 bg-white px-3.5 py-1.5 text-xs font-bold text-[#141413] transition hover:bg-[#141413] hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <span className="rounded-full bg-[#2D105A] px-4 py-1.5 text-xs font-bold tracking-wider text-white uppercase">
            Live Ticket Box Office
          </span>
        )}
      </div>
    </header>
  );
}
