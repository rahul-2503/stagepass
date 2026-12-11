import { RequestHandler, Router } from 'express';
import { PaymentController } from '../controllers/PaymentController';
import { asyncHandler } from '../middlewares/errorHandler';

export function createPaymentRoutes(
  controller: PaymentController,
  authenticate: RequestHandler
): { holdRouter: Router; gatewayRouter: Router } {
  const holdRouter = Router();
  holdRouter.use(authenticate);
  holdRouter.get('/:id', asyncHandler(controller.getHold));
  holdRouter.post('/:id/release', asyncHandler(controller.releaseHold));

  const gatewayRouter = Router();
  gatewayRouter.use(authenticate);
  gatewayRouter.post('/gateway/complete', asyncHandler(controller.completeGatewayPayment));

  return { holdRouter, gatewayRouter };
}
