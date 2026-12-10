import { RequestHandler, Router } from 'express';
import { BookingController } from '../controllers/BookingController';
import { EventController } from '../controllers/EventController';
import { requireRole } from '../middlewares/authMiddleware';
import { asyncHandler } from '../middlewares/errorHandler';

export function createEventRoutes(
  eventController: EventController,
  bookingController: BookingController,
  authenticate: RequestHandler
): Router {
  const router = Router();
  const adminOnly = requireRole('admin');

  router.use(authenticate);

  // Register static '/search' before parameterized '/:id' so 'search' is not treated as an ID.
  router.get('/search', asyncHandler(eventController.searchEvents));
  router.get('/', asyncHandler(eventController.getUpcomingEvents));
  router.get('/:id', asyncHandler(eventController.getEventById));

  router.post('/', adminOnly, asyncHandler(eventController.createEvent));
  router.put('/:id', adminOnly, asyncHandler(eventController.updateEvent));
  router.delete('/:id', adminOnly, asyncHandler(eventController.deleteEvent));
  router.post('/:id/add-seats', adminOnly, asyncHandler(eventController.addSeats));

  router.post('/:id/book', asyncHandler(bookingController.bookTickets));

  return router;
}
