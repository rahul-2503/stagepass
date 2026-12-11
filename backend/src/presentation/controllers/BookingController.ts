import { Response } from 'express';
import { BookingService } from '../../application/BookingService';
import { UnauthorizedError } from '../../domain/errors/DomainError';
import { AuthenticatedRequest } from '../types/AuthenticatedRequest';
import { bookTicketsSchema } from '../validators/schemas';

/**
 * HTTP controller for ticket booking, personal booking history, recovery, and cancellations.
 */
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  bookTickets = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const { tickets, requestKey, expectedPrice, expectedScheduleRevision } =
      bookTicketsSchema.parse(req.body);
    const headerKey = req.header('idempotency-key')?.trim() || undefined;

    const booking = await this.bookingService.bookTickets(
      req.user.id,
      String(req.params.id),
      tickets,
      {
        requestKey: requestKey?.trim() || headerKey,
        expectedPrice,
        expectedScheduleRevision,
      }
    );
    res.status(201).json({ booking });
  };

  getMyBookings = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const requestKey =
      typeof req.query.requestKey === 'string' ? req.query.requestKey.trim() : '';
    if (requestKey) {
      const booking = await this.bookingService.getBookingByRequestKey(req.user.id, requestKey);
      res.status(200).json({ bookings: booking ? [booking] : [] });
      return;
    }
    const bookings = await this.bookingService.getMyBookings(req.user.id);
    res.status(200).json({ bookings });
  };

  cancelBooking = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const booking = await this.bookingService.cancelBooking(
      req.user.id,
      String(req.params.id)
    );
    res.status(200).json({ booking });
  };
}
