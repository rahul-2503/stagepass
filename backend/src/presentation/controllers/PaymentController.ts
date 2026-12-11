import { Response } from 'express';
import { PaymentHoldService } from '../../application/PaymentHoldService';
import { UnauthorizedError } from '../../domain/errors/DomainError';
import { AuthenticatedRequest } from '../types/AuthenticatedRequest';
import { completeGatewaySchema, createHoldSchema } from '../validators/schemas';

/**
 * HTTP controller for checkout ticket holds, expiry release, and mock payment gateway settlement.
 */
export class PaymentController {
  constructor(private readonly holdService: PaymentHoldService) {}

  createHold = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user) throw new UnauthorizedError();
    const { tickets, expectedPrice, expectedScheduleRevision } = createHoldSchema.parse(req.body);
    const hold = await this.holdService.createHold(req.user.id, String(req.params.id), tickets, {
      expectedPrice,
      expectedScheduleRevision,
    });
    res.status(201).json({
      hold,
      redirectPath: `/pay/${hold.id}`,
    });
  };

  getHold = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user) throw new UnauthorizedError();
    const hold = await this.holdService.getHold(req.user.id, String(req.params.id));
    res.status(200).json({ hold });
  };

  releaseHold = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user) throw new UnauthorizedError();
    const hold = await this.holdService.releaseHold(req.user.id, String(req.params.id));
    res.status(200).json({ hold });
  };

  completeGatewayPayment = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user) throw new UnauthorizedError();
    const payload = completeGatewaySchema.parse(req.body);
    const settlement = await this.holdService.completeGatewayPayment(req.user.id, payload);
    const statusCode =
      settlement.status === 'confirmed'
        ? 200
        : settlement.status === 'refund_pending'
          ? 409
          : 402;
    res.status(statusCode).json({ settlement });
  };
}
