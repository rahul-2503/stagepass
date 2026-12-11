import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { AdminStudioView } from '../../src/components/AdminStudioView';
import { BookingModal } from '../../src/components/BookingModal';
import { EventCard } from '../../src/components/EventCard';
import { MyBookingsView } from '../../src/components/MyBookingsView';
import { ApiError, api } from '../../src/services/api';

vi.mock('../../src/services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    api: {
      ...actual.api,
      login: vi.fn(),
      register: vi.fn(),
      getUpcomingEvents: vi.fn(),
      searchEvents: vi.fn(),
      getEventById: vi.fn(),
      getEventChanges: vi.fn(),
      createEvent: vi.fn(),
      updateEvent: vi.fn(),
      deleteEvent: vi.fn(),
      syncLiveEvents: vi.fn(),
      addSeats: vi.fn(),
      createHold: vi.fn(),
      getHold: vi.fn(),
      releaseHold: vi.fn(),
      completeGatewayPayment: vi.fn(),
      bookTickets: vi.fn(),
      getMyBookings: vi.fn(),
      cancelBooking: vi.fn(),
      subscribeLiveStream: vi.fn(async () => new Promise(() => {})),
    },
  };
});

const futureEvent = {
  id: 'evt-1',
  eventCode: 'CON-101',
  name: 'Indie Night Live',
  venue: 'Mumbai Arena',
  venueTimeZone: 'Asia/Kolkata',
  category: 'concert',
  dateTime: '2028-12-25T18:00:00.000Z',
  ticketPrice: 500,
  seatsAvailable: 5,
  version: 2,
  metadataVersion: 1,
  scheduleRevision: 1,
  status: 'active',
};

describe('StagePass Frontend Components & Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('disables Book button when event is sold out or already started and shows venue time zone', () => {
    const onBook = vi.fn();
    const { rerender } = render(
      <EventCard event={{ ...futureEvent, seatsAvailable: 0 }} onBook={onBook} />
    );

    expect(screen.getByRole('button', { name: /sold out/i })).toBeDisabled();
    expect(screen.getByText(/Asia\/Kolkata/i)).toBeInTheDocument();

    rerender(
      <EventCard
        event={{ ...futureEvent, dateTime: '2020-01-01T10:00:00.000Z' }}
        onBook={onBook}
      />
    );
    expect(screen.getByRole('button', { name: /event started/i })).toBeDisabled();
  });

  it('validates invalid ticket counts without calling API, handles Wi-Fi drop recovery with same requestKey, and prompts on price change', async () => {
    const user = userEvent.setup();
    const onConflictSnapshot = vi.fn();
    const onBookingConfirmed = vi.fn();

    render(
      <BookingModal
        event={futureEvent}
        token="jwt-1"
        onClose={() => {}}
        onBookingConfirmed={onBookingConfirmed}
        onConflictSnapshot={onConflictSnapshot}
      />
    );

    const input = screen.getByLabelText(/number of tickets/i);

    // Invalid fractional / zero / exceeding available
    await user.clear(input);
    await user.type(input, '1.5');
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/whole number/i);
    expect(api.bookTickets).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, '7');
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/only 5 tickets are available/i);
    expect(api.bookTickets).not.toHaveBeenCalled();

    // Valid quantity -> Price change 409 conflict
    await user.clear(input);
    await user.type(input, '2');
    vi.mocked(api.bookTickets).mockRejectedValueOnce(
      new ApiError('Ticket price changed from ₹500 to ₹650. Please confirm the updated total.', {
        status: 409,
        code: 'CONFLICT',
        details: {
          reason: 'PRICE_CHANGED',
          currentPrice: 650,
          currentVersion: 3,
          scheduleRevision: 2,
          seatsAvailable: 5,
        },
      })
    );
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    expect(await screen.findByText(/ticket price changed/i)).toBeInTheDocument();
    expect(onConflictSnapshot).toHaveBeenCalledWith(
      'evt-1',
      expect.objectContaining({ currentPrice: 650 })
    );

    await user.click(screen.getByRole('button', { name: /review & accept updated details/i }));

    // Wi-Fi drop mid-request -> shows Checking your booking and recovers original receipt via requestKey
    vi.mocked(api.bookTickets).mockRejectedValueOnce(
      new ApiError('Connection lost', { isNetworkError: true })
    );
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    const sentRequestKey = vi.mocked(api.bookTickets).mock.calls[1][2].requestKey;
    const verifyBtn = await screen.findByRole('button', { name: /checking your booking/i });

    vi.mocked(api.getMyBookings).mockResolvedValueOnce({
      bookings: [
        {
          id: 'bkg-recovered-9',
          eventName: 'Indie Night Live',
          tickets: 2,
          totalPrice: 1300,
          status: 'confirmed',
        },
      ],
    });

    await user.click(verifyBtn);
    await waitFor(() => {
      expect(api.getMyBookings).toHaveBeenCalledWith('jwt-1', sentRequestKey);
    });
    expect(await screen.findByText(/booking confirmed/i)).toBeInTheDocument();
    expect(screen.getByText('bkg-recovered-9')).toBeInTheDocument();
  });

  it('renders MyBookings with Cancel button only for confirmed future bookings and forwards cancellations', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getMyBookings).mockResolvedValueOnce({
      bookings: [
        {
          id: 'bkg-1',
          eventCode: 'CON-101',
          eventName: 'Indie Night Live',
          eventVenue: 'Mumbai Arena',
          eventDateTime: '2028-12-25T18:00:00.000Z',
          venueTimeZone: 'Asia/Kolkata',
          tickets: 2,
          unitPrice: 500,
          totalPrice: 1000,
          status: 'confirmed',
        },
        {
          id: 'bkg-2',
          eventCode: 'CON-001',
          eventName: 'Already Cancelled Show',
          eventVenue: 'Old Hall',
          eventDateTime: '2028-12-26T18:00:00.000Z',
          venueTimeZone: 'Asia/Kolkata',
          tickets: 1,
          unitPrice: 300,
          totalPrice: 300,
          status: 'cancelled',
        },
      ],
    });
    vi.mocked(api.cancelBooking).mockResolvedValueOnce({
      booking: {
        id: 'bkg-1',
        eventCode: 'CON-101',
        eventName: 'Indie Night Live',
        eventVenue: 'Mumbai Arena',
        eventDateTime: '2028-12-25T18:00:00.000Z',
        venueTimeZone: 'Asia/Kolkata',
        tickets: 2,
        unitPrice: 500,
        totalPrice: 1000,
        status: 'cancelled',
      },
    });

    render(<MyBookingsView token="jwt-1" />);

    const cancelButtons = await screen.findAllByRole('button', { name: /cancel booking/i });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]);
    await waitFor(() => {
      expect(api.cancelBooking).toHaveBeenCalledWith('jwt-1', 'bkg-1');
    });
    expect(await screen.findByText(/cancelled 2 ticket/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
  });

  it('shows inline duplicate eventCode error and reloads on admin metadata conflict without overwriting seatsAvailable', async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn(async () => {});

    vi.mocked(api.createEvent).mockRejectedValueOnce(
      new ApiError("Event code 'CON-101' already exists", { status: 409 })
    );

    render(<AdminStudioView token="admin-jwt" events={[futureEvent]} onRefresh={onRefresh} />);

    await user.type(screen.getByLabelText(/event code/i), 'CON-101');
    await user.type(screen.getByLabelText(/event name/i), 'Duplicate Code Show');
    await user.type(screen.getByLabelText(/^venue$/i), 'Hall');
    await user.type(screen.getByLabelText(/date & time/i), '2028-12-30T19:00');
    await user.type(screen.getByLabelText(/ticket price/i), '500');
    await user.type(screen.getByLabelText(/initial seats/i), '20');

    await user.click(screen.getByRole('button', { name: /publish new show/i }));
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();

    // Edit flow: does not send seatsAvailable, handles METADATA_CONFLICT reload
    await user.click(screen.getByRole('button', { name: /^edit$/i }));
    vi.mocked(api.updateEvent).mockRejectedValueOnce(
      new ApiError('Event details were modified by another admin. Please reload before saving.', {
        status: 409,
        details: {
          reason: 'METADATA_CONFLICT',
          event: { ...futureEvent, name: 'Updated By Peer Admin', metadataVersion: 2, seatsAvailable: 3 },
        },
      })
    );

    await user.click(screen.getByRole('button', { name: /save metadata changes/i }));
    expect(api.updateEvent).toHaveBeenCalledWith(
      'admin-jwt',
      'evt-1',
      expect.not.objectContaining({ seatsAvailable: expect.anything() })
    );

    const reloadBtn = await screen.findByRole('button', { name: /reload latest details/i });
    await user.click(reloadBtn);
    expect(screen.getByLabelText(/event name/i)).toHaveValue('Updated By Peer Admin');

    // Add seats sends idempotent requestKey
    vi.mocked(api.addSeats).mockResolvedValueOnce({
      event: { ...futureEvent, seatsAvailable: 55 },
    });
    await user.click(screen.getByRole('button', { name: /add seats/i }));
    expect(api.addSeats).toHaveBeenCalledWith(
      'admin-jwt',
      'evt-1',
      50,
      expect.any(String)
    );
  });

  it('preserves pending checkout across 401 expiry for same user and discards if a different user signs in', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'stagepass_auth',
      JSON.stringify({
        token: 'expired-token',
        user: { id: 'u1', name: 'Rahul', email: 'rahul@stagepass.dev', role: 'user' },
      })
    );
    vi.mocked(api.getUpcomingEvents).mockResolvedValue({ events: [futureEvent] });
    vi.mocked(api.getEventById).mockResolvedValue({ event: futureEvent });

    const { unmount } = render(<App />);

    const card = await screen.findByTestId('event-card-evt-1');
    await user.click(within(card).getByRole('button', { name: /book tickets/i }));
    const qtyInput = screen.getByLabelText(/number of tickets/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, '2');

    // Simulate expired session state saved on 401 before fresh page/login mount
    sessionStorage.setItem(
      'stagepass_pending_checkout',
      JSON.stringify({
        userId: 'u1',
        email: 'rahul@stagepass.dev',
        eventId: 'evt-1',
        eventName: 'Indie Night Live',
        tickets: '2',
        requestKey: 'rk-expired-1',
      })
    );
    localStorage.removeItem('stagepass_auth');
    unmount();

    // 1. Different user (Meera) signs in -> must NOT open Rahul's checkout modal
    const view2 = render(<App />);
    expect(screen.getByText(/session expired while reserving/i)).toBeInTheDocument();

    vi.mocked(api.login).mockResolvedValueOnce({
      token: 'meera-token',
      user: { id: 'u2', name: 'Meera', email: 'meera@stagepass.dev', role: 'user' },
    });
    await user.clear(screen.getByLabelText(/email address/i));
    await user.type(screen.getByLabelText(/email address/i), 'meera@stagepass.dev');
    await user.type(screen.getByLabelText(/password/i), 'pass123');
    await user.click(screen.getByRole('button', { name: /sign in to stagepass/i }));

    await waitFor(() => {
      expect(screen.getByText('meera@stagepass.dev'.split('@')[0] === 'meera' ? 'Meera' : '')).toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    view2.unmount();

    // 2. Original user (Rahul) signs back in -> checkout resumes with preserved quantity 2
    localStorage.removeItem('stagepass_auth');
    sessionStorage.setItem(
      'stagepass_pending_checkout',
      JSON.stringify({
        userId: 'u1',
        email: 'rahul@stagepass.dev',
        eventId: 'evt-1',
        eventName: 'Indie Night Live',
        tickets: '2',
        requestKey: 'rk-expired-1',
      })
    );
    render(<App />);
    vi.mocked(api.login).mockResolvedValueOnce({
      token: 'rahul-token',
      user: { id: 'u1', name: 'Rahul', email: 'rahul@stagepass.dev', role: 'user' },
    });
    await user.clear(screen.getByLabelText(/email address/i));
    await user.type(screen.getByLabelText(/email address/i), 'rahul@stagepass.dev');
    await user.type(screen.getByLabelText(/password/i), 'pass123');
    await user.click(screen.getByRole('button', { name: /sign in to stagepass/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/number of tickets/i)).toHaveValue(2);
  });

  it('creates an escrow hold, redirects to StagePass Pay Card/UPI gateway, and confirms admission upon settlement', async () => {
    const user = userEvent.setup();
    window.history.pushState({}, '', '/');
    localStorage.setItem(
      'stagepass_auth',
      JSON.stringify({
        token: 'buyer-tok',
        user: { id: 'u1', name: 'Rahul', email: 'rahul@stagepass.dev', role: 'user' },
      })
    );
    vi.mocked(api.getUpcomingEvents).mockResolvedValue({ events: [futureEvent] });
    vi.mocked(api.createHold).mockResolvedValueOnce({
      hold: {
        id: 'hold-777',
        eventId: 'evt-1',
        eventCode: 'CON-101',
        eventName: 'Indie Night Live',
        eventVenue: 'Mumbai Arena',
        eventDateTime: '2028-12-25T18:00:00.000Z',
        venueTimeZone: 'Asia/Kolkata',
        userId: 'u1',
        tickets: 2,
        unitPrice: 500,
        totalAmount: 1000,
        currency: 'INR',
        status: 'active',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      },
      redirectPath: '/pay/hold-777',
    });
    vi.mocked(api.getHold).mockResolvedValueOnce({
      hold: {
        id: 'hold-777',
        eventId: 'evt-1',
        eventCode: 'CON-101',
        eventName: 'Indie Night Live',
        eventVenue: 'Mumbai Arena',
        eventDateTime: '2028-12-25T18:00:00.000Z',
        venueTimeZone: 'Asia/Kolkata',
        userId: 'u1',
        tickets: 2,
        unitPrice: 500,
        totalAmount: 1000,
        currency: 'INR',
        status: 'active',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      },
    });
    vi.mocked(api.completeGatewayPayment).mockResolvedValueOnce({
      settlement: {
        id: 'gw_1',
        status: 'confirmed',
        booking: {
          id: 'bkg-gw-88',
          eventId: 'evt-1',
          eventCode: 'CON-101',
          eventName: 'Indie Night Live',
          eventVenue: 'Mumbai Arena',
          eventDateTime: '2028-12-25T18:00:00.000Z',
          venueTimeZone: 'Asia/Kolkata',
          tickets: 2,
          unitPrice: 500,
          totalPrice: 1000,
          status: 'confirmed',
          paymentMethod: 'upi',
          paymentRef: 'rahul@okicici',
        },
      },
    });

    render(<App />);

    const card = await screen.findByTestId('event-card-evt-1');
    await user.click(within(card).getByRole('button', { name: /book tickets/i }));

    await user.click(screen.getByRole('button', { name: /proceed to pay/i }));

    // Redirected to /pay/hold-777 hosted gateway with Card & UPI tabs
    expect(await screen.findByText(/StagePass Pay · Mock Payment Gateway Redirect/i)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/pay/hold-777');

    // Toggle to Card tab to verify interactive Visa form, then back to UPI
    await user.click(screen.getByRole('button', { name: /credit \/ debit card/i }));
    expect(screen.getByLabelText(/card number/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /upi \/ qr code/i }));
    expect(screen.getByLabelText(/enter upi id \/ vpa/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /pay ₹1,000 via upi/i }));

    expect(await screen.findByText(/booking confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/settled via upi/i)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });
});
