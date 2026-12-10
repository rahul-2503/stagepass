import { Request, Response } from 'express';
import { AuthService } from '../../application/AuthService';
import { loginSchema, registerSchema } from '../validators/schemas';

/**
 * HTTP controller for user registration and authentication.
 */
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response): Promise<void> => {
    const input = registerSchema.parse(req.body);
    const result = await this.authService.register(input);
    res.status(201).json(result);
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const input = loginSchema.parse(req.body);
    const result = await this.authService.login(input);
    res.status(200).json(result);
  };
}
