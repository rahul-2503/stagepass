import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminStudioView } from './components/AdminStudioView';
import { AuthView } from './components/AuthView';
import { BookingModal } from './components/BookingModal';
import { CategoryStrip } from './components/CategoryStrip';
import { AtelierHeroShowcase } from './components/EditorialIllustrations';
import { EventCard } from './components/EventCard';
import { MockPaymentGatewayView } from './components/MockPaymentGatewayView';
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

function extractHoldIdFromPath() {
  if (typeof window === 'undefined') return null;
  const match = /^\/pay\/([^/]+)\/?$/.exec(window.location.pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

export function App() {
  const [auth, setAuth] = useState(loadStoredAuth);
  const [activeTab, setActiveTab] = useState('events');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);

  const [bookingModalState, setBookingModalState] = useState(null);
  const [gatewaySession, setGatewaySession] = useState(() => {
    const holdId = extractHoldIdFromPath();
    return holdId ? { holdId, initialHold: null } : null;
  });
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

  const navigateUrl = useCallback((path) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const holdId = extractHoldIdFromPath();
      setGatewaySession(holdId ? { holdId, initialHold: null } : null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleLogout = useCallback(
    (preservePending = false) => {
      if (!preservePending) {
        sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
        setResumeNotice(null);
      }
      localStorage.removeItem(AUTH_STORAGE_KEY);
      setAuth(null);
      setBookingModalState(null);
      setGatewaySession(null);
      navigateUrl('/');
      setActiveTab('events');
    },
    [navigateUrl]
  );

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

  const handleStartGatewayPayment = (hold) => {
    setBookingModalState(null);
    setGatewaySession({ holdId: hold.id, initialHold: hold });
    navigateUrl(`/pay/${encodeURIComponent(hold.id)}`);
  };

  const activeModalEvent = bookingModalState
    ? eventsById[bookingModalState.eventId] ?? bookingModalState.fallbackEvent
    : null;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#0F0F0F]">
      <Navbar
        user={auth?.user ?? null}
        activeTab={activeTab}
        onNavigate={(tab) => {
          setGatewaySession(null);
          navigateUrl('/');
          setActiveTab(tab);
        }}
        onLogout={() => handleLogout(false)}
        streamState={streamState}
      />

      {!auth ? (
        <main>
          <AuthView onAuthSuccess={handleAuthSuccess} resumeNotice={resumeNotice} />
        </main>
      ) : gatewaySession ? (
        <main>
          <MockPaymentGatewayView
            token={auth.token}
            holdId={gatewaySession.holdId}
            initialHold={gatewaySession.initialHold}
            onPaymentConfirmed={(booking) => {
              setGatewaySession(null);
              navigateUrl('/');
              void refresh(appliedFilters);
              const evtFallback = eventsById[booking.eventId] ?? {
                id: booking.eventId,
                eventCode: booking.eventCode,
                name: booking.eventName,
                venue: booking.eventVenue,
                dateTime: booking.eventDateTime,
                venueTimeZone: booking.venueTimeZone,
                category: 'concert',
                ticketPrice: booking.unitPrice,
                seatsAvailable: 0,
              };
              setBookingModalState({
                eventId: booking.eventId,
                fallbackEvent: evtFallback,
                initialConfirmedBooking: booking,
              });
            }}
            onCancelledReturn={() => {
              setGatewaySession(null);
              navigateUrl('/');
              void refresh(appliedFilters);
            }}
          />
        </main>
      ) : (
        <main>
          {activeTab === 'events' && (
            <>
              <AtelierHeroShowcase
                events={events}
                onSelectCategory={applyCategoryFilter}
                onQuickBook={(selected) =>
                  setBookingModalState({
                    eventId: selected.id,
                    fallbackEvent: selected,
                  })
                }
              />

              <CategoryStrip
                activeCategory={filters.category}
                onSelectCategory={applyCategoryFilter}
              />

              <section className="mx-auto max-w-7xl space-y-8 px-5 py-10 sm:px-8">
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
                  <p role="alert" className="border-l-2 border-[#7A1F28] bg-[#7A1F28]/5 px-4 py-3 text-xs font-medium text-[#7A1F28]">
                    {error}
                  </p>
                )}

                {loading && events.length === 0 ? (
                  <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-96 animate-pulse border border-[#E4DFD6] bg-[#F2EFE9]"
                      />
                    ))}
                  </div>
                ) : events.length === 0 ? (
                  <div className="border border-[#E4DFD6] bg-white p-14 text-center">
                    <h3 className="font-serif text-2xl font-normal text-[#0F0F0F]">
                      No matching upcoming shows
                    </h3>
                    <p className="mt-2 text-xs text-[#7A756D]">
                      Clear your date, venue, or price criteria to view the full seasonal catalogue.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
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

      {auth && activeModalEvent && (
        <BookingModal
          event={activeModalEvent}
          token={auth.token}
          initialTickets={bookingModalState.initialTickets ?? '1'}
          initialRequestKey={bookingModalState.initialRequestKey}
          initialConfirmedBooking={bookingModalState.initialConfirmedBooking ?? null}
          onClose={() => setBookingModalState(null)}
          onStartGatewayPayment={handleStartGatewayPayment}
          onBookingConfirmed={(booking) => {
            patchEventDirect({
              ...activeModalEvent,
              seatsAvailable: Math.max(0, activeModalEvent.seatsAvailable - booking.tickets),
            });
            void refresh(appliedFilters);
          }}
          onConflictSnapshot={(id, details) => patchFromConflict(id, details)}
          onRefreshEvent={() => refresh(appliedFilters)}
          onGoToBookings={() => setActiveTab('bookings')}
        />
      )}

      <footer className="mt-16 border-t border-[#E4DFD6] bg-[#FAF9F6] py-8 text-center">
        <p className="font-serif text-base tracking-[0.28em] uppercase text-[#0F0F0F]">
          STAGEPASS
        </p>
        <p className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.22em] text-[#8E887E]">
          Authoritative Ledger · Optimistic Concurrency &amp; Live Synchronization
        </p>
      </footer>
    </div>
  );
}

export default App;
