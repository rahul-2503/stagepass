import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminStudioView } from './components/AdminStudioView';
import { AuthView } from './components/AuthView';
import { BookingModal } from './components/BookingModal';
import { CategoryStrip } from './components/CategoryStrip';
import { HeroBentoMosaic } from './components/EditorialIllustrations';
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
        // Event no longer active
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
    <div className="min-h-screen bg-[#F4F1EA] text-[#141413]">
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
              {/* Hero Bento Showcase */}
              <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
                <div className="grid items-center gap-8 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <div className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#2D105A] shadow-sm">
                      <span className="h-2 w-2 rounded-full bg-[#EE4D1E] animate-ping" />
                      <span>{events.length} Active Shows · Live Stream Sync</span>
                    </div>
                    <h1 className="font-display mt-4 text-4xl font-bold leading-[1.04] tracking-tight text-[#141413] sm:text-5xl">
                      Pick a poster. Claim your seats in real time.
                    </h1>
                    <p className="mt-4 text-sm leading-relaxed text-[#5C5B57] sm:text-base">
                      Hover any show poster for live 3D depth. Seat counts, prices, and schedules
                      synchronize automatically across every open browser without refreshing.
                    </p>
                  </div>

                  <div className="lg:col-span-7">
                    <HeroBentoMosaic
                      events={events}
                      onSelectCategory={applyCategoryFilter}
                      onQuickBook={(selected) =>
                        setBookingModalState({
                          eventId: selected.id,
                          fallbackEvent: selected,
                        })
                      }
                    />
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
                  <p role="alert" className="rounded-2xl bg-[#EE4D1E]/15 px-4 py-3 text-xs font-bold text-[#B92B07]">
                    {error}
                  </p>
                )}

                {loading && events.length === 0 ? (
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-80 animate-pulse rounded-3xl bg-[#DED9CE]/60"
                      />
                    ))}
                  </div>
                ) : events.length === 0 ? (
                  <div className="rounded-3xl border border-[#DED9CE] bg-white p-12 text-center shadow-sm">
                    <h3 className="font-display text-xl font-bold text-[#141413]">
                      No matching upcoming shows
                    </h3>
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
