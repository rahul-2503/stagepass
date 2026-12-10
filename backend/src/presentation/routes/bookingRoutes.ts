import { RequestHandler, Router } from 'express';
import { BookingController } from '../controllers/BookingController';
import { asyncHandler } from '../middlewares/errorHandler';

export function createBookingRoutes(
  controller: BookingController,
  authenticate: RequestHandler
): Router {
  const router = Router();

  router.use(authenticate);

  router.get('/me', asyncHandler(controller.getMyBookings));
  router.post('/:id/cancel', asyncHandler(controller.cancelBooking));

  return router;
}
