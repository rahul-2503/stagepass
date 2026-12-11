import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminStudioView } from './components/AdminStudioView';
import { AuthView } from './components/AuthView';
import { BookingModal } from './components/BookingModal';
import { CategoryStrip } from './components/CategoryStrip';
import { HangingFoliage, HeroStageIllustration } from './components/EditorialIllustrations';
import { EventCard } from './components/EventCard';
import { MyBookingsView } from './components/MyBookingsView';
import { Navbar } from './components/Navbar';
import { SearchBar } from './components/SearchBar';
import { useLiveEvents } from './hooks/useLiveEvents';
import { api, setUnauthorizedHandler } from './services/api';

const AUTH_STORAGE_KEY = 'stagepass_auth';
const PENDING_CHECKOUT_KEY = 'stagepass_pending_checkout';

const EMPTY_FILTERS = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  timeZone: 'Asia/Kolkata',
  minPrice: '',
  maxPrice: '',
};

function loadStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadPendingCheckout() {
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [auth, setAuth] = useState(loadStoredAuth);
  const [activeTab, setActiveTab] = useState('events');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);

  const [bookingModalState, setBookingModalState] = useState(null);
  const [resumeNotice, setResumeNotice] = useState(loadPendingCheckout);
  const [heroOffset, setHeroOffset] = useState({ x: 0, y: 0 });

  const authRef = useRef(auth);
  const modalRef = useRef(bookingModalState);
  authRef.current = auth;
  modalRef.current = bookingModalState;

  const {
    events,
    eventsById,
    loading,
    error,
    streamState,
    recentUpdates,
    refresh,
    patchFromConflict,
    patchEventDirect,
  } = useLiveEvents(auth?.token ?? null, appliedFilters);

  const handleLogout = useCallback((preservePending = false) => {
    if (!preservePending) {
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      setResumeNotice(null);
    }
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setAuth(null);
    setBookingModalState(null);
    setActiveTab('events');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      const currentAuth = authRef.current;
      const openModal = modalRef.current;
      if (openModal && currentAuth?.user) {
        const ticketInput = document.getElementById('booking-ticket-count');
        const pending = {
          userId: currentAuth.user.id,
          email: currentAuth.user.email,
          eventId: openModal.eventId,
          eventName: eventsById[openModal.eventId]?.name ?? openModal.fallbackEvent?.name,
          tickets: ticketInput?.value || openModal.initialTickets || '1',
          requestKey: openModal.initialRequestKey,
        };
        sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(pending));
        setResumeNotice(pending);
      }
      handleLogout(Boolean(openModal));
    });
    return () => setUnauthorizedHandler(null);
  }, [eventsById, handleLogout]);

  const handleAuthSuccess = async (result) => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(result));
    setAuth(result);

    const pending = loadPendingCheckout();
    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
    setResumeNotice(null);

    if (
      pending &&
      (pending.userId === result.user.id || pending.email === result.user.email)
    ) {
      try {
        const fresh = await api.getEventById(result.token, pending.eventId);
        if (fresh?.event) {
          patchEventDirect(fresh.event);
          setBookingModalState({
            eventId: fresh.event.id,
            fallbackEvent: fresh.event,
            initialTickets: pending.tickets,
            initialRequestKey: pending.requestKey,
          });
        }
      } catch {
        // Event no longer active; user remains safely on dashboard
      }
    }
  };

  const applyCategoryFilter = (catKey) => {
    const next = { ...filters, category: catKey };
    setFilters(next);
    setAppliedFilters(next);
    void refresh(next);
  };

  const activeModalEvent = bookingModalState
    ? eventsById[bookingModalState.eventId] ?? bookingModalState.fallbackEvent
    : null;

  return (
    <div className="min-h-screen bg-[#F7F4EF] text-[#171717]">
      <Navbar
        user={auth?.user ?? null}
        activeTab={activeTab}
        onNavigate={setActiveTab}
        onLogout={() => handleLogout(false)}
        streamState={streamState}
      />

      {!auth ? (
        <main>
          <AuthView onAuthSuccess={handleAuthSuccess} resumeNotice={resumeNotice} />
        </main>
      ) : (
        <main>
          {activeTab === 'events' && (
            <>
              {/* Editorial Sky Hero with Parallax Foliage & Venue Illustration */}
              <section
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - rect.left) / rect.width - 0.5;
                  const y = (e.clientY - rect.top) / rect.height - 0.5;
                  setHeroOffset({ x, y });
                }}
                onMouseLeave={() => setHeroOffset({ x: 0, y: 0 })}
                className="relative overflow-hidden bg-gradient-to-b from-[#1E88C7] via-[#2793D1] to-[#68B7E2] text-white"
              >
                <HangingFoliage className="animate-leaf-sway absolute -top-2 left-4 hidden h-40 w-32 md:block" />
                <HangingFoliage
                  flip
                  className="animate-leaf-sway-slow absolute -top-3 right-6 hidden h-44 w-36 lg:block"
                />

                <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-14">
                  <div className="relative z-10 lg:col-span-6">
                    <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-widest">
                      Real-Time Availability
                    </span>
                    <h1 className="mt-4 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
                      Get ready for live seats that update as you watch
                    </h1>
                    <p className="mt-4 max-w-lg text-sm leading-relaxed text-white/90 sm:text-base">
                      Explore concerts, summits, sports, and theatre across venues. Seat counts,
                      prices, and schedules synchronize automatically across browsers without refreshing.
                    </p>
                  </div>

                  <div className="relative z-10 h-64 sm:h-80 lg:col-span-6">
                    <HeroStageIllustration offset={heroOffset} activeCount={events.length} />
                  </div>
                </div>
              </section>

              <CategoryStrip
                activeCategory={filters.category}
                onSelectCategory={applyCategoryFilter}
              />

              <section className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
                <SearchBar
                  filters={filters}
                  onChange={setFilters}
                  loading={loading}
                  onSubmit={() => {
                    setAppliedFilters(filters);
                    void refresh(filters);
                  }}
                  onReset={() => {
                    setFilters(EMPTY_FILTERS);
                    setAppliedFilters(EMPTY_FILTERS);
                    void refresh(EMPTY_FILTERS);
                  }}
                />

                {error && (
                  <p role="alert" className="rounded-xl bg-[#EE4D1E]/10 px-4 py-3 text-xs font-semibold text-[#B92B07]">
                    {error}
                  </p>
                )}

                {loading && events.length === 0 ? (
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-72 animate-pulse rounded-2xl border border-[#EAE4DA] bg-white"
                      />
                    ))}
                  </div>
                ) : events.length === 0 ? (
                  <div className="rounded-2xl border border-[#EAE4DA] bg-white p-12 text-center">
                    <h3 className="text-lg font-extrabold text-[#171717]">No matching upcoming shows</h3>
                    <p className="mt-1 text-xs text-[#5C5B57]">
                      Try clearing your date, venue, or price filters to inspect all scheduled events.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {events.map((evt) => (
                      <EventCard
                        key={evt.id}
                        event={evt}
                        recentlyUpdated={Boolean(recentUpdates[evt.id])}
                        onBook={(selected) =>
                          setBookingModalState({
                            eventId: selected.id,
                            fallbackEvent: selected,
                          })
                        }
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === 'bookings' && (
            <MyBookingsView
              token={auth.token}
              onBookingCancelled={() => void refresh(appliedFilters)}
            />
          )}

          {activeTab === 'admin' && auth.user?.role === 'admin' && (
            <AdminStudioView
              token={auth.token}
              events={events}
              onRefresh={() => refresh(appliedFilters)}
              onEventUpdated={patchEventDirect}
            />
          )}
        </main>
      )}

      {activeModalEvent && auth && (
        <BookingModal
          event={activeModalEvent}
          token={auth.token}
          initialTickets={bookingModalState.initialTickets}
          initialRequestKey={bookingModalState.initialRequestKey}
          onClose={() => setBookingModalState(null)}
          onBookingConfirmed={() => void refresh(appliedFilters)}
          onConflictSnapshot={patchFromConflict}
          onRefreshEvent={async (id) => {
            const res = await api.getEventById(auth.token, id).catch(() => null);
            if (res?.event) patchEventDirect(res.event);
          }}
          onGoToBookings={() => setActiveTab('bookings')}
        />
      )}
    </div>
  );
}

export default App;
