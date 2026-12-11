import React from 'react';
import { CalendarDays, LogOut, ShieldCheck, Ticket, Wifi, WifiOff } from 'lucide-react';

export function Navbar({ user, activeTab, onNavigate, onLogout, streamState }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#EAE4DA] bg-[#F7F4EF]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-stretch justify-between px-4 sm:px-6 lg:px-8">
        {/* Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('events')}
          className="flex items-center gap-2.5 py-3.5 pr-4 text-left focus:outline-none"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#171717] text-white">
            <Ticket className="h-4 w-4" />
          </span>
          <span className="text-base font-extrabold tracking-tight text-[#171717]">
            STAGE<span className="font-normal text-[#5C5B57]">PASS</span>
          </span>
        </button>

        {user ? (
          <div className="flex flex-1 flex-wrap items-stretch justify-end">
            {/* Signature Vermilion Orange Navigation Ribbon */}
            <nav
              aria-label="Primary navigation"
              className="flex flex-wrap items-center gap-1 bg-[#EE4D1E] px-3 py-2 text-xs font-semibold tracking-wide text-white sm:px-5"
            >
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className={`rounded-full px-3.5 py-1.5 transition ${
                  activeTab === 'events'
                    ? 'bg-white text-[#171717] shadow-sm'
                    : 'text-white/95 hover:bg-white/15'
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
                className={`rounded-full px-3.5 py-1.5 transition ${
                  activeTab === 'bookings'
                    ? 'bg-white text-[#171717] shadow-sm'
                    : 'text-white/95 hover:bg-white/15'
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
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    activeTab === 'admin'
                      ? 'bg-white text-[#171717] shadow-sm'
                      : 'text-white/95 hover:bg-white/15'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin Studio
                  </span>
                </button>
              )}

              <span
                title="Real-time availability stream status"
                className="ml-1 hidden items-center gap-1.5 rounded-full bg-black/15 px-2.5 py-1 text-[11px] font-medium text-white md:inline-flex"
              >
                {streamState === 'live' ? (
                  <>
                    <Wifi className="h-3 w-3 text-[#C7F2A7]" />
                    Live
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 text-amber-200" />
                    Syncing
                  </>
                )}
              </span>
            </nav>

            {/* Solid Crisp White Action Block */}
            <div className="flex items-center gap-3 bg-white px-4 py-2 border-l border-[#EAE4DA]">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-[#171717] leading-tight">
                  {user.name || user.email}
                </p>
                <p className="text-[11px] uppercase tracking-wider text-[#5C5B57]">
                  {user.role}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE4DA] bg-[#F7F4EF] px-3 py-1.5 text-xs font-semibold text-[#171717] transition hover:border-[#171717] hover:bg-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center bg-[#EE4D1E] px-5 py-2 text-xs font-bold tracking-wider text-white uppercase">
            Live Ticket Box Office
          </div>
        )}
      </div>
    </header>
  );
}
