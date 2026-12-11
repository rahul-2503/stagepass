import { RequestHandler, Router } from 'express';
import { BookingController } from '../controllers/BookingController';
import { EventController } from '../controllers/EventController';
import { PaymentController } from '../controllers/PaymentController';
import { requireRole } from '../middlewares/authMiddleware';
import { asyncHandler } from '../middlewares/errorHandler';

export function createEventRoutes(
  eventController: EventController,
  bookingController: BookingController,
  authenticate: RequestHandler,
  paymentController?: PaymentController
): Router {
  const router = Router();
  const adminOnly = requireRole('admin');

  router.use(authenticate);

  // Register static routes before parameterized '/:id' so they are not treated as IDs.
  router.get('/stream', asyncHandler(eventController.streamAll));
  router.get('/search', asyncHandler(eventController.searchEvents));
  router.get('/', asyncHandler(eventController.getUpcomingEvents));
  router.get('/:id/stream', asyncHandler(eventController.streamByEventId));
  router.get('/:id/changes', asyncHandler(eventController.getChangesSince));
  router.get('/:id', asyncHandler(eventController.getEventById));

  router.post('/sync-live', adminOnly, asyncHandler(eventController.syncLiveEvents));
  router.post('/', adminOnly, asyncHandler(eventController.createEvent));
  router.put('/:id', adminOnly, asyncHandler(eventController.updateEvent));
  router.delete('/:id', adminOnly, asyncHandler(eventController.deleteEvent));
  router.post('/:id/add-seats', adminOnly, asyncHandler(eventController.addSeats));

  router.post('/:id/book', asyncHandler(bookingController.bookTickets));
  if (paymentController) {
    router.post('/:id/holds', asyncHandler(paymentController.createHold));
  }

  return router;
}
